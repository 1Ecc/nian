import { visibleItems, visibleShifts } from './visibility.js';
import { followWaitView, isWork, ledgerView, trialView } from './follow-views.js';
import { dayOf, daysBetween, shiftDay } from './util.js';

const byDate = (a, b) => a.date.localeCompare(b.date);
const mark = (date, title) => ({ date, title });
const ledgerMark = (entry) => mark(entry.day, entry.title);

function achievement(id, family, name, rarity, desc, target, events) {
  const reached = [...events].sort(byDate)[target - 1];
  return {
    id: `ach-${id}`, family, name, rarity, desc, target, progress: Math.min(events.length, target),
    unlocked: Boolean(reached), unlockedAt: reached?.date ?? null, sourceTitle: reached?.title ?? '',
  };
}

function distinctGoals(events) {
  const goals = new Set();
  return [...events].sort(byDate).filter(({ goal }) => {
    const key = goal?.trim();
    if (!key || goals.has(key)) return false;
    goals.add(key);
    return true;
  });
}

function passStreak(outcomes, target) {
  let best = [];
  let streak = [];
  for (const outcome of outcomes) {
    if (outcome.good) streak.push(outcome);
    else streak = [];
    if (streak.length > best.length) best = [...streak];
    if (best.length === target) break;
  }
  return best;
}

function passOutcomes(entries, feedback) {
  const reviews = new Map();
  for (const event of feedback) {
    if (event.entity_type === 'ledger' && ['ledger_good_pass', 'ledger_missed'].includes(event.event_type)) {
      reviews.set(event.entity_id, event);
    }
  }
  return entries.filter((entry) => entry.verdict === 'pass').reverse().flatMap((entry) => {
    const review = reviews.get(entry.id);
    const good = review ? review.event_type === 'ledger_good_pass' : entry.tag === '放对了';
    if (!good && !review && !entry.can_reopen && entry.tag !== '放早了') return [];
    return [{ good, ...mark(review?.created_at.slice(0, 10) ?? entry.day, entry.title) }];
  }).sort(byDate);
}

function achievements(db, entries, wins, trialRows, feedback, outcomes) {
  const trialsByLedger = new Map(trialRows.map((trial) => [`l-${trial.id}`, trial]));
  const trialStarts = trialRows.map((trial) => ({ ...mark(trial.start_day, trial.title), goal: trial.goal }));
  const completedGoals = wins.map((entry) => {
    const card = JSON.parse(entry.card_body ?? '{}');
    return { ...ledgerMark(entry), goal: trialsByLedger.get(entry.id)?.goal || card.goal, wild: card.slot === 'wild' || card.ambitionType === 'wildcard' };
  });
  const quickWins = wins.filter((entry) => {
    const trial = trialsByLedger.get(entry.id);
    if (!trial) return false;
    const elapsed = daysBetween(trial.start_day, entry.day);
    return elapsed >= 0 && elapsed <= 1;
  }).map(ledgerMark);
  const fromFeedback = (type) => feedback.filter((e) => e.event_type === type).map((e) =>
    mark(e.created_at.slice(0, 10), JSON.parse(e.payload_json).title || ''));
  const seeds = db.all("SELECT start_day, title FROM waits WHERE user_id = $user AND origin = 'wish'").map((w) => mark(w.start_day, w.title));
  const wakeups = db.all(`SELECT COALESCE(c.day, w.status_day, substr(w.last_checked_at, 1, 10), w.start_day) AS day, w.title
    FROM waits w LEFT JOIN cards c ON c.id = w.awakened_card_id AND c.user_id=w.user_id WHERE w.user_id = $user AND (w.hit = 1 OR c.id IS NOT NULL)`).map(ledgerMark);
  const matured = db.all(`SELECT day,title FROM ${visibleShifts} WHERE sent_to_wait_id IS NOT NULL AND stage='formed'`).map(ledgerMark);
  const good = outcomes.filter((o) => o.good);
  return [
    achievement('first-win', '出手', '第一炮', '常规', '完成第 1 件在试并成功收口', 1, wins.map(ledgerMark)),
    achievement('one-night', '出手', '一晚出活', '进阶', '从开始试做到当天或次日做成作品', 1, quickWins),
    achievement('cut-4h', '出手', '手起刀落', '进阶', '确认一次「砍到 4 小时」的方案调整', 1, fromFeedback('cut_4h')),
    achievement('prompt-launch', '出手', '借力开工', '常规', '记录一次用开工指令启动项目', 1, fromFeedback('prompt_launch')),
    achievement('good-pass', '清醒', '没被带节奏', '常规', '放过的项目中，有 1 件后来确认放对了', 1, good),
    achievement('five-pass', '清醒', '五连拒坑', '稀有', '连续 5 次确认放对了', 5, passStreak(outcomes, 5)),
    achievement('clean-stop', '清醒', '及时收手', '常规', '主动停掉 1 件在试', 1,
      entries.filter((e) => e.verdict === 'try' && e.tag === '试过，停了').map(ledgerMark)),
    achievement('reopen-pick', '清醒', '回头捡漏', '进阶', '捡回 1 条历史记录', 1,
      entries.filter((e) => e.reopened_at).map((e) => mark(e.reopened_at, e.title))),
    achievement('plant-seed', '守候', '种下种子', '常规', '主动把 1 个念头放进守候', 1, seeds),
    achievement('wait-wind', '守候', '等到风来', '稀有', '有 1 件守候等到了条件', 1, wakeups),
    achievement('promote-emerging', '守候', '盯到成形', '进阶', '有 1 条送进守候的预告后来成形', 1, matured),
    achievement('cross-field', '破圈', '换个战场', '进阶', '在 3 个不同方向开始试做', 3, distinctGoals(trialStarts)),
    achievement('wild-hunter', '破圈', '野卡猎手', '稀有', '从破圈野卡做成 1 件作品', 1, completedGoals.filter((entry) => entry.wild)),
    achievement('dual-track', '破圈', '双线开花', '稀有', '在 2 个不同方向做成作品', 2, distinctGoals(completedGoals)),
  ];
}

export function trialSlots(db, profile, openTrials) {
  const invest = db.kvGet('me_conditions')?.invest;
  const weeklyBudgetHours = invest?.hoursPerWeek ?? (profile.hours > 0 ? profile.hours : null);
  const usedWeeklyHours = openTrials.reduce((sum, t) => sum + t.weekly_hours, 0);
  const maxSlots = Math.max(1, Math.min(4, Math.floor(weeklyBudgetHours / 4) || 2));
  const usedSlots = openTrials.length;
  const remainingWeeklyHours = weeklyBudgetHours == null ? null : Math.max(0, +(weeklyBudgetHours - usedWeeklyHours).toFixed(1));
  return {
    maxSlots, usedSlots, weeklyBudgetHours, usedWeeklyHours, remainingWeeklyHours,
    allowOverCap: invest?.allowOverCap ?? false,
    isFull: usedSlots >= maxSlots || remainingWeeklyHours === 0,
  };
}

/** 周历要翻回去看的：最近 12 周里已经结算（成了 / 停掉）的试做，按开始日排。 */
function trialHistory(trialRows, day, tz) {
  const from = shiftDay(day, -84);
  return trialRows
    .filter((t) => (t.result === 'go' || t.result === 'stop') && t.result_at)
    .map((t) => {
      const ended = dayOf(new Date(t.result_at), tz);
      return { id: t.id, title: t.title, startDay: t.start_day, endDay: ended > day ? day : ended, result: t.result };
    })
    .filter((t) => t.endDay >= from)
    .sort((a, b) => a.startDay.localeCompare(b.startDay));
}

/** 印谱：最近 35 天每天拍了哪几块板（按拍板当天算），没拍的天不出现。 */
function decisionSeals(db, day, tz) {
  const from = shiftDay(day, -34);
  const byDay = new Map();
  for (const row of db.all('SELECT verdict, decided_at FROM decisions WHERE user_id = $user ORDER BY decided_at')) {
    // 拍板时间取的是真实时钟；晚于「今天」（测试或时钟漂移）就算在今天
    const at = dayOf(new Date(row.decided_at), tz);
    const d = at > day ? day : at;
    if (d < from) continue;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(row.verdict);
  }
  return [...byDay].map(([d, verdicts]) => ({ day: d, verdicts }));
}

export function buildFollow(db, { day, tz, profile, trialRows, waitRows, drops }) {
  const openTrials = trialRows.filter((t) => t.result === null);
  const trials = openTrials.map((t) => trialView(t, day));
  const entries = db.all(`SELECT l.*, c.body AS card_body FROM ledger l LEFT JOIN cards c
    ON c.id = l.card_id AND c.user_id=l.user_id AND l.verdict = 'try' AND l.tag = '试过，成了' WHERE l.user_id = $user ORDER BY l.day DESC, l.rowid DESC`);
  const wins = entries.filter(isWork);
  const works = wins.map((e) => ({
    id: e.id, ledgerId: e.id, cardId: e.card_id, serial: e.serial, title: e.title, date: e.day,
    impact: e.impact, svgIcon: e.svg_icon || '',
  }));
  const feedback = db.all(`SELECT event_type, entity_type, entity_id, created_at, payload_json FROM feedback_events
    WHERE user_id = $user AND event_type IN ('cut_4h', 'prompt_launch', 'ledger_good_pass', 'ledger_missed') ORDER BY created_at, rowid`);
  const outcomes = passOutcomes(entries, feedback);
  return {
    slots: trialSlots(db, profile, openTrials),
    trials,
    history: trialHistory(trialRows, day, tz),
    seals: decisionSeals(db, day, tz),
    waits: waitRows.map((w) => followWaitView(w, day)),
    drops,
    stats: {
      worksCount: works.length,
      decidedCount: db.get('SELECT COUNT(*) AS n FROM decisions WHERE user_id = $user').n,
      filteredNoise: db.get(`SELECT COUNT(*) AS n FROM ${visibleItems} WHERE fate IN ('dup','weak','offtopic')`).n,
      savedHours: entries.reduce((sum, e) => sum + e.saved_hours, 0) + outcomes.filter((o) => o.good).length * 4,
    },
    achievements: achievements(db, entries, wins, trialRows, feedback, outcomes),
    works,
    records: entries.map((e) => {
      const { id, cardId, day: date, title, outcome, tag, evidenceUrl, canReopen, reopened } = ledgerView(e);
      const kind = e.verdict === 'try' ? (isWork(e) ? 'win' : 'stop') : 'pass';
      return { id, cardId, kind, title, date, outcome, tag, evidenceUrl, canReopen, reopened };
    }),
  };
}
