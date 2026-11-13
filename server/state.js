// 给前端的数据：一次取全“今日、跟进、信号、我”四页要用的东西；信号页的明细另有接口按需取。
import { channels } from './push.js';
import { getProfile, profileReady } from './profile.js';
import { dayOf, daysBetween, shiftDay } from './util.js';

const fmt = (n) => Number(n).toLocaleString('en-US');

function cardsOf(db, day) {
  return db.all(
    `SELECT c.id, c.body, c.shift_id, d.verdict, d.reason, d.decided_at FROM cards c LEFT JOIN decisions d ON d.card_id = c.id WHERE c.day = ? ORDER BY c.rank`,
    day,
  ).map((r) => ({ id: r.id, shiftId: r.shift_id, ...JSON.parse(r.body), decision: r.verdict ? { v: r.verdict, reason: r.reason, at: r.decided_at } : null }));
}

/** 筛选漏斗：看了多少、各种去向各多少、归并成几个变化、写成几张卡。 */
export function funnel(db, from, to) {
  const fates = Object.fromEntries(db.all('SELECT fate, COUNT(*) AS n FROM items WHERE day >= ? AND day <= ? GROUP BY fate', from, to).map((r) => [r.fate, r.n]));
  const scanned = Object.values(fates).reduce((a, b) => a + b, 0);
  return {
    from,
    to,
    scanned,
    dup: fates.dup || 0,
    weak: fates.weak || 0,
    offtopic: fates.offtopic || 0,
    pending: fates.new || 0,
    relevant: fates.shift || 0,
    shifts: db.get('SELECT COUNT(*) AS n FROM shifts WHERE day >= ? AND day <= ?', from, to).n,
    cards: db.get('SELECT COUNT(*) AS n FROM cards WHERE day >= ? AND day <= ?', from, to).n,
  };
}

// 用户每天花在拍板上的时间：从当天第一次看到卡，到当天最后一次拍板。按拍板发生的那天算，
// 补拍前几天的卡也算在今天。单日最多记 30 分钟，避免页面一直开着把数字撑大。
function minutesSpent(db, tz, from, to) {
  const lastByDay = new Map();
  for (const row of db.all('SELECT decided_at FROM decisions ORDER BY decided_at')) {
    const d = dayOf(new Date(row.decided_at), tz);
    if (d >= from && d <= to) lastByDay.set(d, row.decided_at);
  }
  let ms = 0;
  for (const [d, last] of lastByDay) {
    const seen = db.kvGet(`seen:${d}`);
    if (seen) ms += Math.min(30 * 60000, Math.max(0, Date.parse(last) - Date.parse(seen)));
  }
  return ms;
}

export function buildState({ db, config, llm, day }) {
  const profile = getProfile(db, config);
  const runRow = db.get('SELECT * FROM runs WHERE day = ?', day);
  const stats = runRow ? JSON.parse(runRow.stats) : {};
  const cards = cardsOf(db, day);
  // 前三天里没拍板的卡：还留在「今日」底下，过了三天不再出现。
  // 今天才补拍的也留着，这样拍完能看到结果、留理由、改主意。
  const backlog = db.all('SELECT DISTINCT day FROM cards WHERE day >= ? AND day < ? ORDER BY day DESC', shiftDay(day, -3), day)
    .flatMap((r) => cardsOf(db, r.day)
      .filter((c) => !c.decision || dayOf(new Date(c.decision.at), config.tz) === day)
      .map((c) => ({ ...c, day: r.day })));
  const weekFrom = shiftDay(day, -6);
  const monthFrom = `${day.slice(0, 8)}01`;

  const trying = db.all('SELECT * FROM trials ORDER BY start_day DESC, id').filter((t) => !t.result || daysBetween(t.result_at.slice(0, 10), day) <= 7).map((t) => {
    const dayNo = Math.min(t.total_days, daysBetween(t.start_day, day) + 1);
    return {
      id: t.id, goal: t.goal, title: t.title, day: dayNo, total: t.total_days, steps: JSON.parse(t.steps), pass: t.pass, stop: t.stop,
      result: t.result, fromToday: t.start_day === day, due: !t.result && dayNo >= t.total_days,
    };
  });
  const waiting = db.all('SELECT * FROM waits WHERE closed_at IS NULL ORDER BY start_day DESC').map((w) => ({
    id: w.id, title: w.title, waitFor: w.wait_for, since: daysBetween(w.start_day, day), status: w.status, hit: Boolean(w.hit),
  }));
  const entries = db.all('SELECT * FROM ledger ORDER BY day DESC, id LIMIT 60').map((e) => ({
    id: e.id, v: e.verdict, title: e.title, when: e.day, outcome: e.outcome, tag: e.tag, canReopen: Boolean(e.can_reopen), reopened: Boolean(e.reopened_at),
  }));
  const decisionsThisMonth = db.get('SELECT COUNT(*) AS n FROM decisions d JOIN cards c ON c.id = d.card_id WHERE c.day >= ?', monthFrom).n;
  const scannedThisMonth = db.get('SELECT COUNT(*) AS n FROM items WHERE day >= ?', monthFrom).n;
  const minutes = Math.round(minutesSpent(db, config.tz, monthFrom, day) / 60000);

  const sources = db.all('SELECT * FROM sources ORDER BY builtin DESC, created_at').map((s) => ({
    id: s.id, kind: s.kind, name: s.name, desc: s.descr, on: Boolean(s.enabled), builtin: Boolean(s.builtin), runnable: s.kind !== 'x-account',
    scanned: db.get('SELECT COUNT(*) AS n FROM items WHERE source_id = ? AND day >= ?', s.id, weekFrom).n,
    picked: db.get('SELECT COUNT(DISTINCT c.id) AS n FROM cards c JOIN items i ON i.shift_id = c.shift_id WHERE i.source_id = ? AND c.day >= ?', s.id, weekFrom).n,
    lastOkAt: s.last_ok_at, error: s.last_error,
  }));

  const lastPush = db.get(`SELECT day, channel, body, sent_at, ok, error FROM pushes WHERE channel != 'test' ORDER BY id DESC LIMIT 1`);
  const lastDecided = cards.length && cards.every((c) => c.decision)
    ? db.get('SELECT MAX(d.decided_at) AS t FROM decisions d JOIN cards c ON c.id = d.card_id WHERE c.day = ?', day).t
    : null;

  return {
    day,
    maxCards: config.maxCards,
    llm: { provider: llm.name, live: llm.live },
    profile,
    profileReady: profileReady(profile),
    run: runRow ? { stage: runRow.stage, note: runRow.note, error: runRow.error, scanned: stats.scanned || 0, startedAt: runRow.started_at, finishedAt: runRow.finished_at } : null,
    cards,
    backlog,
    emptyNote: cards.length ? '' : (db.kvGet(`empty:${day}`) || ''),
    seenAt: db.kvGet(`seen:${day}`),
    finishedAt: lastDecided,
    trying,
    waiting,
    ledger: {
      month: `${Number(day.slice(5, 7))} 月`,
      stats: [
        { n: `${decisionsThisMonth} 次`, l: '你拍板' },
        { n: `${minutes} 分钟`, l: '你一共花的时间' },
        { n: `${fmt(scannedThisMonth)} 条`, l: '它替你看的' },
      ],
      entries,
    },
    sources,
    funnel: { today: funnel(db, day, day), week: funnel(db, weekFrom, day) },
    drops: db.all('SELECT id, text, status, created_at FROM drops ORDER BY created_at DESC LIMIT 20').map((d) => ({
      id: d.id, text: d.text, status: d.status === 'new' ? '收到。读完后，下一次的卡里给你结论。' : d.status === 'queued' ? '正在读。' : d.status,
    })),
    push: {
      channels: channels(config).map((c) => ({ id: c.id, name: c.name })),
      last: lastPush ? { day: lastPush.day, channel: lastPush.channel, body: lastPush.body, sentAt: lastPush.sent_at, ok: Boolean(lastPush.ok), error: lastPush.error } : null,
    },
  };
}

const FATES = new Set(['dup', 'weak', 'offtopic', 'shift', 'new']);

/** 信号页的明细：某个范围内刷到的条目，按去向、来源、关键词筛。 */
export function listItems(db, { from, to, fate, source, shift, q, limit = 60, offset = 0 }) {
  const where = ['i.day >= ?', 'i.day <= ?'];
  const args = [from, to];
  if (fate && FATES.has(fate)) { where.push('i.fate = ?'); args.push(fate); }
  if (source) { where.push('i.source_id = ?'); args.push(source); }
  if (shift) { where.push('i.shift_id = ?'); args.push(shift); }
  if (q) { where.push('(i.title LIKE ? OR i.summary LIKE ? OR i.author LIKE ?)'); const like = `%${q.replace(/[%_]/g, '')}%`; args.push(like, like, like); }
  const sql = `FROM items i LEFT JOIN shifts s ON s.id = i.shift_id WHERE ${where.join(' AND ')}`;
  const total = db.get(`SELECT COUNT(*) AS n ${sql}`, ...args).n;
  const rows = db.all(
    `SELECT i.id, i.title, i.url, i.author, i.source_id, i.published_at, i.day, i.score, i.fate, i.fate_reason, i.rescued, i.summary,
            s.title AS shift_title, s.fate AS shift_fate, s.fate_reason AS shift_reason
     ${sql} ORDER BY i.day DESC, i.rescued DESC, COALESCE(i.score, 50) DESC, i.id LIMIT ? OFFSET ?`,
    ...args, Math.min(200, Number(limit) || 60), Math.max(0, Number(offset) || 0),
  );
  return {
    total,
    items: rows.map((r) => ({
      id: r.id, title: r.title, url: r.url, from: r.author, source: r.source_id, at: r.published_at, day: r.day, score: r.score, summary: r.summary,
      fate: r.fate, reason: r.fate_reason, rescued: Boolean(r.rescued),
      shift: r.shift_title ? { title: r.shift_title, fate: r.shift_fate, reason: r.shift_reason } : null,
    })),
  };
}

/** 信号页的“变化”列表：归并出了什么，各自是写成了卡还是被略过，理由是什么。 */
export function listShifts(db, { from, to }) {
  return db.all(
    `SELECT s.*, c.body FROM shifts s LEFT JOIN cards c ON c.id = s.card_id WHERE s.day >= ? AND s.day <= ?
     ORDER BY s.day DESC, CASE s.fate WHEN 'card' THEN 0 WHEN 'pool' THEN 1 ELSE 2 END, s.item_count DESC, s.id`,
    from, to,
  ).map((s) => ({
    id: s.id, day: s.day, title: s.title, shift: s.shift, who: s.who, kind: s.kind, count: s.item_count,
    fate: s.fate, reason: s.fate_reason, cardTitle: s.body ? JSON.parse(s.body).title : '',
  }));
}
