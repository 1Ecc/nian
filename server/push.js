// 它先开口：每天早上主动推一条消息，点开就是当天的卡。
// Web 阶段走微信（Server酱或企业微信群机器人）；小程序和原生 App 阶段的通道见 docs/规划.md。
// 没有够格的事、也没有到期要问的事时不推。
import path from 'node:path';
import { readSecret, secretsRoot } from './secrets.js';
import { daysBetween, nowIso } from './util.js';
import { PushResponseError, guardedFetch, parseNotifyUrl, validWecomWebhook } from './push-channels.js';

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

export { validWecomWebhook };

export function safePushError(value) {
  if (!value) return null;
  // 旧推送记录可能带有上游原文。只保留本地文案和 HTTP 状态。
  return String(value).match(/^(?:Server酱|企业微信|ntfy|Bark)返回 [1-5]\d{2}(?=[:：\s]|$)/)?.[0] || '推送失败，请检查通道配置';
}

export function readPushSettings(config, user = config.user) {
  const file = path.join(secretsRoot(config, user), 'push.json');
  return readSecret(file, '推送配置格式不正确') ?? (user ? {} : config.push ?? {});
}

/** 已配置的所有通道：旧的 SendKey / 企业微信字段按 schan:// 与 wecom 处理，再加上 notifyUrls 里的通知地址。 */
export function channels(config) {
  if (!config.pushEnabled) return [];
  const { serverchanKey, wecomWebhook, notifyUrls = [] } = config.push ?? {};
  const raws = [serverchanKey && { id: 'serverchan', raw: `schan://${serverchanKey}` }, wecomWebhook && { id: 'wecom', raw: wecomWebhook },
    ...notifyUrls.map((raw) => ({ raw }))].filter(Boolean);
  const list = [];
  for (const { id, raw } of raws) {
    try {
      const parsed = parseNotifyUrl(raw);
      if (list.some((c) => c.id === (id || parsed.id))) continue;
      list.push({ id: id || parsed.id, name: id ? parsed.adapterName : parsed.name,
        send: (m, f) => parsed.send(m, guardedFetch(f, parsed, { allowFakeIp: !config.allowRemote })) });
    } catch { /* 坏掉的地址不影响其他通道 */ }
  }
  return list;
}

/** 发到所有已配置的通道，每个通道的结果都记一行。错误信息里不带密钥。 */
export async function sendAll({ db, config, day, message, fetchImpl = fetch, test = false, selected = channels(config) }) {
  if (!config.pushEnabled) return [];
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
  if (!config.pushEnabled) return { skipped: '推送通知已下线' };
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
