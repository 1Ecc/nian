// 给前端的数据：一次取全“今日、跟进、信号、我”四页要用的东西；信号页的明细另有接口按需取。
import { visibleItems, visibleSources } from './visibility.js';
import { firstRoundStatus } from './first-round.js';
import { firstMeetStatus } from './platform-welcome.js';
import { openDialog } from './me-dialog.js';
import { learnedToday } from './discoveries.js';
import { DAILY_LIMIT_NOTE } from './llm/budget.js';
import { memberSignals } from './signal-cache.js';
import { channels, safePushError } from './push.js';
import { getProfile, profileMissing, profileReady } from './profile.js';
import { dayOf, daysBetween, shiftDay } from './util.js';
import { getSettings } from './settings.js';
import { sourceRunnable, sourceWebsite } from './pipeline/sources.js';

import { cardWhy } from './memory-context.js';
import { ensureMe, getMe } from './me.js';
import { sourceStats, sourcesView } from './source-pool.js';
import { funnel, listShifts } from './signals.js';
import { cardSnapshot, trialDay, waitView } from './follow-views.js';
import { buildFollow } from './follow-state.js';
export { funnel, listItems, listShifts } from './signals.js';

const fmt = (n) => Number(n).toLocaleString('en-US');
const slotOrder = { awaken: 0, main: 1, wild: 2 };

function reasonForEmptyDay(run, stats, llm) {
  if (run?.stage === 'failed') return 'run_failed';
  if (stats.pending?.missing === 'provider' || (llm.name === 'none' && run?.stage !== 'done')) return 'no_model';
  if (run?.stage === 'done' || run?.stage === 'awaiting-public') {
    if (stats.emptyReason === 'daily_token_limit' || run.note === DAILY_LIMIT_NOTE) return 'daily_token_limit';
    if (stats.translate) return stats.translate.emptyReason ?? 'no_match';
  }
  return 'not_yet';
}

function cardsOf(db, from, to) {
  return db.all(
    `SELECT c.id, c.day, c.body, c.refs_json, c.shift_id, d.verdict, d.reason, d.decided_at FROM cards c LEFT JOIN decisions d ON d.card_id = c.id AND d.user_id = c.user_id
     WHERE c.user_id = $user AND c.day BETWEEN ? AND ? ORDER BY c.day DESC, c.rank`,
    from, to,
  ).map(r => {
    const card = cardSnapshot(r.body);
    return { day: r.day, card: { id: r.id, shiftId: r.shift_id, ...card, why: cardWhy(r.refs_json, card.slot),
      decision: r.verdict ? { v: r.verdict, reason: r.reason, at: r.decided_at } : null } };
  });
}

// 用户每天花在拍板上的时间：从当天第一次看到卡，到当天最后一次拍板。按拍板发生的那天算，
// 补拍前几天的卡也算在今天。单日最多记 30 分钟，避免页面一直开着把数字撑大。
function minutesSpent(db, tz, from, to) {
  const lastByDay = new Map();
  for (const row of db.all('SELECT decided_at FROM decisions WHERE user_id = $user ORDER BY decided_at')) {
    const d = dayOf(new Date(row.decided_at), tz);
    if (d >= from && d <= to) lastByDay.set(d, row.decided_at);
  }
  let ms = 0;
  const seenByDay = new Map(db.all('SELECT k, v FROM user_kv WHERE user_id = $user AND k BETWEEN ? AND ?', `seen:${from}`, `seen:${to}`)
    .map(row => [row.k.slice(5), JSON.parse(row.v)]));
  for (const [d, last] of lastByDay) {
    const seen = seenByDay.get(d);
    if (seen) ms += Math.min(30 * 60000, Math.max(0, Date.parse(last) - Date.parse(seen)));
  }
  return ms;
}

export function buildState({ db, config, llm, day, ctx, now = () => new Date() }) {
  ensureMe(db, config, day);
  const profile = getProfile(db, config, day);
  const settings = getSettings(db, config, profile);
  profile.pushTime = settings.pushTime;
  const runRow = db.get('SELECT * FROM user_runs WHERE user_id = $user AND day = ?', day);
  const stats = runRow ? JSON.parse(runRow.stats) : {};
  const recentCards = cardsOf(db, shiftDay(day, -3), day);
  const cards = recentCards.filter(row => row.day === day).map(row => row.card);
  // 前三天里没拍板的卡：还留在「今日」底下，过了三天不再出现。
  // 今天才补拍的也留着，这样拍完能看到结果、留理由、改主意。
  const backlog = recentCards.filter(row => row.day !== day && (!row.card.decision || dayOf(new Date(row.card.decision.at), config.tz) === day))
    .map(row => ({ ...row.card, day: row.day }));
  const weekFrom = shiftDay(day, -6);
  const monthFrom = `${day.slice(0, 8)}01`;

  const trialRows = db.all('SELECT * FROM trials WHERE user_id = $user ORDER BY start_day DESC, id');
  const trying = trialRows.filter((t) => !t.result || (t.result_at && daysBetween(t.result_at.slice(0, 10), day) <= 7)).map((t) => {
    const dayNo = trialDay(t, day);
    return {
      id: t.id, goal: t.goal, title: t.title, day: dayNo, total: t.total_days, steps: JSON.parse(t.steps), pass: t.pass, stop: t.stop,
      result: t.result, fromToday: t.start_day === day, due: !t.result && dayNo >= t.total_days,
    };
  });
  const waitRows = db.all('SELECT * FROM waits WHERE user_id = $user AND closed_at IS NULL ORDER BY start_day DESC');
  const waiting = waitRows.map(w => ({ ...waitView(w), since: daysBetween(w.start_day, day) }));
  const entries = db.all('SELECT * FROM ledger WHERE user_id = $user ORDER BY day DESC, id LIMIT 60').map((e) => ({
    id: e.id, v: e.verdict, title: e.title, when: e.day, outcome: e.outcome, tag: e.tag, canReopen: Boolean(e.can_reopen), reopened: Boolean(e.reopened_at),
  }));
  const decisionsThisMonth = db.get('SELECT COUNT(*) AS n FROM decisions d JOIN cards c ON c.id = d.card_id AND c.user_id = d.user_id WHERE d.user_id = $user AND c.day >= ?', monthFrom).n;
  const scannedThisMonth = db.get(`SELECT COUNT(*) AS n FROM ${visibleItems} WHERE day >= ?`, monthFrom).n;
  const minutes = Math.round(minutesSpent(db, config.tz, monthFrom, day) / 60000);

  const canManage = db.user?.role === 'owner';
  const statsOf = sourceStats(db, visibleItems, day);
  const staleBefore = Date.now() - 36 * 60 * 60 * 1000;
  const sources = db.all(`WITH scanned AS (
    SELECT source_id, COUNT(*) AS n, COUNT(*) FILTER (WHERE NULLIF(shift_id, '') IS NOT NULL
      OR (public_shift_id IS NULL AND shared_shift_id=legacy_shift_id AND rescued=0)) AS used
    FROM ${visibleItems} WHERE day BETWEEN ? AND ? GROUP BY source_id
  ), picked AS (
    SELECT i.source_id, COUNT(DISTINCT c.id) AS n FROM cards c JOIN ${visibleItems} i ON i.shift_id = c.shift_id
    WHERE c.user_id=$user AND c.day BETWEEN ? AND ? GROUP BY i.source_id
  ) SELECT s.*, COALESCE(scanned.n, 0) AS scanned, COALESCE(scanned.used, 0) AS used, COALESCE(picked.n, 0) AS picked
    FROM ${visibleSources} s LEFT JOIN scanned ON scanned.source_id = s.id LEFT JOIN picked ON picked.source_id = s.id
    ORDER BY s.builtin DESC, s.created_at`, weekFrom, day, weekFrom, day).map(s => {
      const cfg = JSON.parse(s.config);
      const isPublic = s.owner_user_id === null && Boolean(s.builtin);
      let funnelX = null;
      try { funnelX = s.fetch_stats ? JSON.parse(s.fetch_stats) : null; } catch { funnelX = null; }
      return {
        public: isPublic, origin: s.origin || (isPublic ? 'system' : 'private'), used: s.used, cards: s.picked, funnel: funnelX,
        ...statsOf(s.id, isPublic),
        removable: isPublic ? canManage && s.origin !== 'system' : !s.builtin,
        id: s.id, kind: s.kind, name: s.name, desc: s.descr, on: Boolean(s.enabled), builtin: Boolean(s.builtin),
        runnable: sourceRunnable({ ...s, config: cfg }, config),
        scanned: s.scanned, picked: s.picked, ratio: s.scanned > 0 ? +(s.picked / s.scanned * 100).toFixed(1) : null,
        lastSuccessAt: s.last_ok_at, lastErrorAt: s.last_error_at, consecutiveFailures: s.consecutive_failures || 0, error: s.last_error,
        ...(isPublic && { health: { lastOkAt: s.last_ok_at, consecutiveFailures: s.consecutive_failures || 0,
          lastError: s.last_error, stale: !(Date.parse(s.last_ok_at) >= staleBefore) } }),
        websiteUrl: sourceWebsite(s, cfg),
      };
    });

  const lastPush = config.pushEnabled && db.get(`SELECT day, channel, body, sent_at, ok, error FROM pushes WHERE user_id = $user AND channel != 'test' ORDER BY id DESC LIMIT 1`);
  const lastDecided = cards.length && cards.every((c) => c.decision)
    ? cards.reduce((last, c) => c.decision.at > last ? c.decision.at : last, '')
    : null;
  // cardsOf 已按 rank 排序，稳定排序保留同槽位内的顺序。
  const todayCards = cards.map((c) => ({ ...c, slot: c.slot || 'main' }))
    .sort((a, b) => slotOrder[a.slot] - slotOrder[b.slot]);
  const coreCards = todayCards.filter((c) => c.slot === 'awaken' || c.slot === 'main');
  const mainCards = todayCards.filter(c => c.slot === 'main').length;
  const finishedAt = coreCards.every((c) => c.decision)
    ? coreCards.reduce((last, c) => !last || c.decision.at > last ? c.decision.at : last, null)
    : null;
  const seenAt = db.kvGet(`seen:${day}`);

  const dropRows = db.all(`SELECT id, text, status, created_at, dest,
    CASE WHEN json_valid(article) THEN json_extract(article, '$.quality') END AS quality,
    CASE WHEN json_valid(article) THEN NULLIF(json_extract(article, '$.title'), '') END AS title,
    CASE WHEN json_valid(article) THEN json_extract(article, '$.chars') END AS chars
    FROM drops WHERE user_id = $user ORDER BY created_at DESC, rowid DESC LIMIT 20`);
  const followDrops = dropRows.map((d) => ({
    id: d.id, text: d.text, status: d.status === 'new' ? '收到。读完后，下一次的卡里给你结论。' : d.status === 'queued' ? '正在读。' : d.status,
    createdAt: d.created_at,
  }));
  const drops = followDrops.map(({ id, text, status, createdAt }, i) => {
    const { dest, quality, title, chars } = dropRows[i];
    return { id, text, status, at: createdAt, dest, quality, title, chars };
  });
  const { counts, emergingItems } = memberSignals(db, config, day, 'state', {}, () => ({
    counts: { today: funnel(db, day, day), week: funnel(db, weekFrom, day) },
    emergingItems: listShifts(db, { from: day, to: day, stage: 'emerging' }),
  }));
  const { eligible, used, reason, attemptsLeft, waitingPublic } = firstRoundStatus({ db, config, llm, day, ctx });
  const emptyNote = cards.length ? '' : (db.kvGet(`empty:${day}`) || '');
  return {
    brand: 'nian',
    firstRound: { eligible, used, reason, attemptsLeft, ...(waitingPublic && { waitingPublic: true }) },
    firstMeet: firstMeetStatus({ db, config, llm, day, ctx }),
    settings,
    day,
    maxCards: config.maxCards,
    llm: { provider: llm.name, live: llm.live },
    profile,
    profileReady: profileReady(profile),
    profileMissing: profileMissing(profile),
    run: runRow ? { stage: runRow.stage, note: runRow.note, partial: Boolean(stats.partial), error: runRow.error, scanned: stats.scanned || 0, startedAt: runRow.started_at, finishedAt: runRow.finished_at } : null,
    cards,
    backlog,
    emptyNote,
    seenAt,
    finishedAt: lastDecided,
    today: {
      day,
      learned: learnedToday(db, day),
      scannedCount: stats.scanned || 0,
      qualifiedCount: mainCards,
      nearMisses: mainCards ? [] : db.kvGet(`near:${day}`, []).slice(0, 3),
      status: runRow?.stage || '',
      statusReason: runRow?.note || runRow?.error || '',
      emptyNote,
      emptyReason: cards.length ? null : reasonForEmptyDay(runRow, stats, llm),
      seenAt,
      finishedAt,
      cards: todayCards,
      dueTrials: trying.filter((t) => t.due).map(({ id, title, goal, day, total, pass, stop }) => ({ id, title, goal, day, total, pass, stop })),
      backlogCards: backlog,
      awakenedWaits: [],
    },
    follow: buildFollow(db, { day, tz: config.tz, profile, trialRows, waitRows, drops: followDrops }),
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
    sourcesView: sourcesView(db, config, day, runRow, stats, counts.today),
    funnel: counts,
    drops,
    signals: { funnel: counts, shifts: counts.today.formed, emerging: counts.today.emerging, emergingItems, sources, drops },
    me: { ...getMe(db, config, day), openDialog: openDialog(db, now()) },
    push: {
      channels: channels(config).map((c) => ({ id: c.id, name: c.name })),
      last: lastPush ? { day: lastPush.day, channel: lastPush.channel, body: lastPush.body, sentAt: lastPush.sent_at, ok: Boolean(lastPush.ok), error: safePushError(lastPush.error) } : null,
    },
  };
}
