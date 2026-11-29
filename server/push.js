// 它先开口：每天早上主动推一条消息，点开就是当天的卡。
// Web 阶段走微信（Server酱或企业微信群机器人）；小程序和原生 App 阶段的通道见 docs/规划.md。
// 没有够格的事、也没有到期要问的事时不推。
import path from 'node:path';
import { readSecret, secretsRoot } from './secrets.js';
import { daysBetween, nowIso } from './util.js';

const fmt = (n) => Number(n).toLocaleString('en-US');
const NOT_READY = '今天的卡还没准备好';
export const PUSH_TITLE = '小念';
const ACTIVE_STAGES = new Set(['fetching', 'sifting', 'translating']);

/** 当天这条晨间消息该说什么。没什么可说时返回 null，并带上不推的原因。 */
export function buildMorning(db, config, day) {
  const run = db.get('SELECT stage, stats FROM user_runs WHERE user_id = $user AND day = ?', day);
  if (ACTIVE_STAGES.has(run?.stage)) return { message: null, why: NOT_READY };
  const ready = run?.stage === 'done';
  const scanned = ready ? JSON.parse(run.stats).scanned || 0 : 0;
  const slots = ready ? db.all('SELECT body FROM cards WHERE user_id = $user AND day = ?', day).map((c) => JSON.parse(c.body).slot || 'main') : [];
  const mainCount = slots.filter((slot) => slot === 'main').length;
  const awakenCount = slots.filter((slot) => slot === 'awaken').length;
  const due = db.all('SELECT total_days, start_day FROM trials WHERE user_id = $user AND result IS NULL')
    .filter((t) => daysBetween(t.start_day, day) + 1 >= t.total_days).length;
  if (!ready && !due) return { message: null, why: NOT_READY };
  if (!mainCount && !awakenCount && !due) return { message: null, why: `今天看了 ${fmt(scanned)} 条，没有够格的事，就不打扰你了` };
  const parts = [!ready ? '早。' : mainCount
    ? `早。从昨晚到现在替你看了 ${fmt(scanned)} 条，值得你拍板的有 ${mainCount} 件。`
    : '早。今天没有新的事要拍板。'];
  if (awakenCount) parts.push(`你等的 ${awakenCount} 件事有动静了。`);
  if (due) parts.push(`${mainCount || awakenCount ? '另有' : '有'} ${due} 件试做到期了，等你说结果。`);
  return { message: { title: PUSH_TITLE, body: parts.join(''), url: `${config.publicUrl}/#/today` }, why: '' };
}

// ---------- 通道 ----------

export function validWecomWebhook(value) {
  if (!/^https:\/\//i.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && url.hostname === 'qyapi.weixin.qq.com'
    && !url.username && !url.password && !url.port && !url.hash;
}

export function safePushError(value) {
  if (!value) return null;
  // 旧推送记录可能带有上游原文。只保留本地文案和 HTTP 状态。
  return String(value).match(/^(?:Server酱|企业微信)返回 [1-5]\d{2}(?=[:：\s]|$)/)?.[0] || '推送失败，请检查通道配置';
}

class PushResponseError extends Error {}

// Server酱：把消息推到个人微信。免费版每天 5 条，够一天一推。
async function viaServerchan(key, msg, fetchImpl) {
  const sc3 = key.match(/^sctp(\d+)t/);
  const url = sc3 ? `https://${sc3[1]}.push.ft07.com/send/${key}.send` : `https://sctapi.ftqq.com/${key}.send`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: msg.title, desp: `${msg.body}\n\n[打开今天的卡](${msg.url})` }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data.code !== undefined && data.code !== 0)) throw new PushResponseError(`Server酱返回 ${res.status}`);
}

// 企业微信群机器人：推到一个企业微信群里。
async function viaWecom(webhook, msg, fetchImpl) {
  if (!validWecomWebhook(webhook)) throw new Error('企业微信机器人地址不对');
  const res = await fetchImpl(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msgtype: 'markdown', markdown: { content: `**${msg.title}**\n${msg.body}\n[打开今天的卡](${msg.url})` } }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.errcode) throw new PushResponseError(`企业微信返回 ${res.status}`);
}

export function readPushSettings(config, user = config.user) {
  const file = path.join(secretsRoot(config, user), 'push.json');
  return readSecret(file, '推送配置格式不正确') ?? (user ? {} : config.push ?? {});
}

export function channels(config) {
  const { serverchanKey, wecomWebhook } = config.push ?? {};
  const list = [];
  if (serverchanKey) list.push({ id: 'serverchan', name: '微信（Server酱）', send: (m, f) => viaServerchan(serverchanKey, m, f) });
  if (wecomWebhook) list.push({ id: 'wecom', name: '企业微信群机器人', send: (m, f) => viaWecom(wecomWebhook, m, f) });
  return list;
}

/** 发到所有已配置的通道，每个通道的结果都记一行。错误信息里不带密钥。 */
export async function sendAll({ db, config, day, message, fetchImpl = fetch, test = false, selected = channels(config) }) {
  const results = [];
  for (const ch of selected) {
    let ok = 1;
    let error = null;
    try {
      await ch.send(message, fetchImpl);
    } catch (err) {
      ok = 0;
      error = safePushError(err instanceof PushResponseError ? err.message : '推送失败');
    }
    // 测试消息单独记，不算当天的晨间推送。
    db.run('INSERT INTO pushes (user_id, day, channel, title, body, sent_at, ok, error) VALUES ($user,?, ?, ?, ?, ?, ?, ?)', day, test ? 'test' : ch.id, message.title, message.body, nowIso(), ok, error);
    results.push({ channel: ch.id, name: ch.name, ok: Boolean(ok), error });
  }
  return results;
}

/** 每个通道每天成功一次，失败通道可以单独重试。 */
export async function morningPush({ db, config, day, fetchImpl = fetch }) {
  const successful = new Set(db.all("SELECT channel FROM pushes WHERE user_id = $user AND day = ? AND ok = 1 AND channel <> 'test'", day).map(p => p.channel));
  const { message, why } = buildMorning(db, config, day);
  const note = (channel, body) => db.run('INSERT INTO pushes (user_id, day, channel, title, body, sent_at, ok) VALUES ($user,?, ?, ?, ?, ?, 1)', day, channel, PUSH_TITLE, body, nowIso());
  if (!message) {
    if (why === NOT_READY) return { done: false, why };
    if (successful.size) return { done: true };
    note('skip', why);
    return { done: true, skipped: why };
  }
  const configured = channels(config);
  if (!configured.length) {
    if (successful.has('none')) return { done: true };
    note('none', message.body);
    return { done: true, skipped: '还没配置推送通道', message };
  }
  const selected = configured.filter(ch => !successful.has(ch.id));
  if (!selected.length) return { done: true };
  const results = await sendAll({ db, config, day, message, fetchImpl, selected });
  return { done: results.every(r => r.ok), message, results };
}
