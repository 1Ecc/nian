// 给前端的数据：一次取全“今日、跟进、信号、我”四页要用的东西；信号页的明细另有接口按需取。
import { channels } from './push.js';
import { getProfile, profileReady } from './profile.js';
import { dayOf, evidenceUrl, daysBetween, shiftDay } from './util.js';

import { getMe } from './me.js';
import { funnel } from './signals.js';
import { trialDay, waitView } from './follow-views.js';
import { buildFollow } from './follow-state.js';
export { funnel, listItems, listShifts } from './signals.js';

const fmt = (n) => Number(n).toLocaleString('en-US');
const slotOrder = { awaken: 0, main: 1, wild: 2 };

function cardsOf(db, day) {
  return db.all(
    `SELECT c.id, c.body, c.shift_id, d.verdict, d.reason, d.decided_at FROM cards c LEFT JOIN decisions d ON d.card_id = c.id WHERE c.day = ? ORDER BY c.rank`,
    day,
  ).map(r => {
    const body = JSON.parse(r.body);
    if (body.signals) body.signals = body.signals.map(it => ({ ...it, url: evidenceUrl(it.url) }));
    return { id: r.id, shiftId: r.shift_id, ...body, decision: r.verdict ? { v: r.verdict, reason: r.reason, at: r.decided_at } : null };
  });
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

  const trialRows = db.all('SELECT * FROM trials ORDER BY start_day DESC, id');
  const trying = trialRows.filter((t) => !t.result || (t.result_at && daysBetween(t.result_at.slice(0, 10), day) <= 7)).map((t) => {
    const dayNo = trialDay(t, day);
    return {
      id: t.id, goal: t.goal, title: t.title, day: dayNo, total: t.total_days, steps: JSON.parse(t.steps), pass: t.pass, stop: t.stop,
      result: t.result, fromToday: t.start_day === day, due: !t.result && dayNo >= t.total_days,
    };
  });
  const waitRows = db.all('SELECT * FROM waits WHERE closed_at IS NULL ORDER BY start_day DESC');
  const waiting = waitRows.map(w => ({ ...waitView(w), since: daysBetween(w.start_day, day) }));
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
  // cardsOf 已按 rank 排序，稳定排序保留同槽位内的顺序。
  const todayCards = cards.map((c) => ({ ...c, slot: c.slot || 'main' }))
    .sort((a, b) => slotOrder[a.slot] - slotOrder[b.slot]);
  const coreCards = todayCards.filter((c) => c.slot === 'awaken' || c.slot === 'main');
  const finishedAt = coreCards.every((c) => c.decision)
    ? coreCards.reduce((last, c) => !last || c.decision.at > last ? c.decision.at : last, null)
    : null;
  const seenAt = db.kvGet(`seen:${day}`);

  const followDrops = db.all('SELECT id, text, status, created_at FROM drops ORDER BY created_at DESC LIMIT 20').map((d) => ({
    id: d.id, text: d.text, status: d.status === 'new' ? '收到。读完后，下一次的卡里给你结论。' : d.status === 'queued' ? '正在读。' : d.status,
    createdAt: d.created_at,
  }));
  const drops = followDrops.map(({ id, text, status }) => ({ id, text, status }));
  const counts = { today: funnel(db, day, day), week: funnel(db, weekFrom, day) };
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
    seenAt,
    finishedAt: lastDecided,
    today: {
      day,
      scannedCount: stats.scanned || 0,
      qualifiedCount: todayCards.filter((c) => c.slot === 'main').length,
      status: runRow?.stage || '',
      statusReason: runRow?.note || runRow?.error || '',
      seenAt,
      finishedAt,
      cards: todayCards,
      dueTrials: trying.filter((t) => t.due).map(({ id, title, goal, day, total, pass, stop }) => ({ id, title, goal, day, total, pass, stop })),
      backlogCards: backlog,
      awakenedWaits: [],
    },
    follow: buildFollow(db, { day, profile, trialRows, waitRows, drops: followDrops }),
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
    funnel: counts,
    drops,
    signals: { funnel: counts, shifts: counts.today.formed, emerging: counts.today.emerging, sources, drops },
    me: getMe(db, config),
    push: {
      channels: channels(config).map((c) => ({ id: c.id, name: c.name })),
      last: lastPush ? { day: lastPush.day, channel: lastPush.channel, body: lastPush.body, sentAt: lastPush.sent_at, ok: Boolean(lastPush.ok), error: lastPush.error } : null,
    },
  };
}
