// 它先开口：每天早上主动推一条消息，点开就是当天的卡。
// Web 阶段走微信（Server酱或企业微信群机器人）；小程序和原生 App 阶段的通道见 docs/规划.md。
// 没有够格的事、也没有到期要问的事时不推。
import { daysBetween, nowIso } from './util.js';

const fmt = (n) => Number(n).toLocaleString('en-US');

/** 当天这条晨间消息该说什么。没什么可说时返回 null，并带上不推的原因。 */
export function buildMorning(db, config, day) {
  const run = db.get('SELECT stage, stats FROM runs WHERE day = ?', day);
  if (!run || run.stage !== 'done') return { message: null, why: '今天的卡还没准备好' };
  const scanned = JSON.parse(run.stats).scanned || 0;
  const slots = db.all('SELECT body FROM cards WHERE day = ?', day).map((c) => JSON.parse(c.body).slot || 'main');
  const mainCount = slots.filter((slot) => slot === 'main').length;
  const awakenCount = slots.filter((slot) => slot === 'awaken').length;
  const due = db.all('SELECT total_days, start_day FROM trials WHERE result IS NULL')
    .filter((t) => daysBetween(t.start_day, day) + 1 >= t.total_days).length;
  if (!mainCount && !awakenCount && !due) return { message: null, why: `今天看了 ${fmt(scanned)} 条，没有够格的事，就不打扰你了` };
  const parts = [mainCount
    ? `早。从昨晚到现在替你看了 ${fmt(scanned)} 条，值得你拍板的有 ${mainCount} 件。`
    : '早。今天没有新的事要拍板。'];
  if (awakenCount) parts.push(`你等的 ${awakenCount} 件事有动静了。`);
  if (due) parts.push(`${mainCount || awakenCount ? '另有' : '有'} ${due} 件试做到期了，等你说结果。`);
  return { message: { title: '拍板', body: parts.join(''), url: `${config.publicUrl}/#/today` }, why: '' };
}

// ---------- 通道 ----------

// Server酱：把消息推到个人微信。免费版每天 5 条，够一天一推。
async function viaServerchan(key, msg, fetchImpl) {
  const sc3 = key.match(/^sctp(\d+)t/);
  const url = sc3 ? `https://${sc3[1]}.push.ft07.com/send/${key}.send` : `https://sctapi.ftqq.com/${key}.send`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: msg.title, desp: `${msg.body}\n\n[打开今天的卡](${msg.url})` }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data.code !== undefined && data.code !== 0)) throw new Error(`Server酱返回 ${res.status}${data.message ? `：${data.message}` : ''}`);
}

// 企业微信群机器人：推到一个企业微信群里。
async function viaWecom(webhook, msg, fetchImpl) {
  if (new URL(webhook).hostname !== 'qyapi.weixin.qq.com') throw new Error('企业微信机器人地址不对');
  const res = await fetchImpl(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msgtype: 'markdown', markdown: { content: `**${msg.title}**\n${msg.body}\n[打开今天的卡](${msg.url})` } }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.errcode) throw new Error(`企业微信返回 ${res.status}${data.errmsg ? `：${data.errmsg}` : ''}`);
}

export function channels(config) {
  const list = [];
  if (config.push.serverchanKey) list.push({ id: 'serverchan', name: '微信（Server酱）', send: (m, f) => viaServerchan(config.push.serverchanKey, m, f) });
  if (config.push.wecomWebhook) list.push({ id: 'wecom', name: '企业微信群机器人', send: (m, f) => viaWecom(config.push.wecomWebhook, m, f) });
  return list;
}

/** 发到所有已配置的通道，每个通道的结果都记一行。错误信息里不带密钥。 */
export async function sendAll({ db, config, day, message, fetchImpl = fetch, test = false }) {
  const results = [];
  for (const ch of channels(config)) {
    let ok = 1;
    let error = null;
    try {
      await ch.send(message, fetchImpl);
    } catch (err) {
      ok = 0;
      error = String(err.message || err).slice(0, 200);
    }
    // 测试消息单独记，不算当天的晨间推送。
    db.run('INSERT INTO pushes (day, channel, title, body, sent_at, ok, error) VALUES (?, ?, ?, ?, ?, ?, ?)', day, test ? 'test' : ch.id, message.title, message.body, nowIso(), ok, error);
    results.push({ channel: ch.id, name: ch.name, ok: Boolean(ok), error });
  }
  return results;
}

/** 晨间推送，一天只做一次。没什么可说、或没配通道时，也记一行，说明为什么没推。 */
export async function morningPush({ db, config, day, fetchImpl = fetch }) {
  if (db.get(`SELECT 1 AS x FROM pushes WHERE day = ? AND channel != 'test'`, day)) return { done: true };
  const { message, why } = buildMorning(db, config, day);
  const note = (channel, body) => db.run('INSERT INTO pushes (day, channel, title, body, sent_at, ok) VALUES (?, ?, ?, ?, ?, 1)', day, channel, '拍板', body, nowIso());
  if (!message) {
    if (why === '今天的卡还没准备好') return { done: false, why };
    note('skip', why);
    return { done: true, skipped: why };
  }
  if (!channels(config).length) {
    note('none', message.body);
    return { done: true, skipped: '还没配置推送通道', message };
  }
  return { done: true, message, results: await sendAll({ db, config, day, message, fetchImpl }) };
}
