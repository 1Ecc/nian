// 在试周历的纯数据整理：日期加减、一周七天、横条排进几行、点出来的筛选命中谁。
// 日期一律用 YYYY-MM-DD 字符串，按 UTC 算，避免时区把日子挪一天。

const toDate = (day) => new Date(`${day}T00:00:00Z`);
const toDay = (d) => d.toISOString().slice(0, 10);

export function addDays(day, n) {
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toDay(d);
}

export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);

/** 那一周的周一。 */
export function mondayOf(day) {
  const dow = (toDate(day).getUTCDay() + 6) % 7;
  return addDays(day, -dow);
}

export const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
export const monthOf = (day) => Number(day.slice(5, 7));
export const dateOf = (day) => Number(day.slice(8, 10));

/** 12 月 7 日 – 13 日；跨月时两头都写月份。 */
export function weekTitle(ws) {
  const we = addDays(ws, 6);
  const tail = monthOf(we) === monthOf(ws) ? `${dateOf(we)} 日` : `${monthOf(we)} 月 ${dateOf(we)} 日`;
  return `${monthOf(ws)} 月 ${dateOf(ws)} 日 – ${tail}`;
}

/** 12-04 / 2026-12-04 都认成 YYYY-MM-DD；只有月日时按今天补年份（跨年往前推）。 */
export function normalizeDay(raw, today) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{2}-\d{2}$/.test(s)) {
    const year = Number(today.slice(0, 4));
    const guess = `${year}-${s}`;
    return guess > today ? `${year - 1}-${s}` : guess;
  }
  return '';
}

/** 能翻到的最早一周：最早开始的那件事所在的周，最多往回 12 周。 */
export function weekRange(items, today) {
  const thisWeek = mondayOf(today);
  const floor = addDays(thisWeek, -84);
  const earliest = items.reduce((min, x) => (x.startDay < min ? x.startDay : min), thisWeek);
  const lastEnd = items.reduce((max, x) => (x.endDay > max ? x.endDay : max), today);
  const min = mondayOf(earliest) < floor ? floor : mondayOf(earliest);
  // 往后最多看到「还在做的事」收尾的那一周，至少能看下一周
  const max = mondayOf(lastEnd) > thisWeek ? mondayOf(lastEnd) : addDays(thisWeek, 7);
  return { thisWeek, min, max };
}

/**
 * 周历上的每一件事：还在试的（live）和最近结算过的（成了 / 停掉）。
 * live 的结束日 = 开始日 + 总天数 - 1，没有开始日时按「今天是第几天」倒推。
 */
export function calendarItems(follow, today) {
  const live = (follow.trials || []).filter((t) => !t.result).map((t) => {
    const startDay = t.startDay || addDays(today, 1 - (Number(t.day) || 1));
    const total = Math.max(1, Number(t.total) || 1);
    const steps = t.steps || [];
    return {
      // 没收尾的事一直延到今天：过了计划结束日也还在「这一周」里，等你验收。
      id: t.id, title: t.title, live: true, due: Boolean(t.due), startDay, endDay: [addDays(startDay, total - 1), today].sort().at(-1),
      done: steps.filter((s) => s.done).length, total: steps.length,
    };
  });
  const past = (follow.history || []).map((h) => ({
    id: h.id, title: h.title, live: false, result: h.result === 'go' ? 'win' : 'stop', startDay: h.startDay, endDay: h.endDay < h.startDay ? h.startDay : h.endDay,
  }));
  return [...live, ...past];
}

export const overlapsWeek = (x, ws) => x.startDay <= addDays(ws, 6) && x.endDay >= ws;

/** 筛选命中：点日期 = 那天还在做的；点横条 = 只看这一件。 */
export function matchesFilter(x, filter) {
  if (!filter) return true;
  if (filter.type === 'day') return x.startDay <= filter.day && x.endDay >= filter.day;
  return x.id === filter.id;
}

export const MAX_LANES = 5;

/**
 * 这一周的横条：前一件收尾了，后一件就接在同一行，周历不会无限变高。
 * 每条带上在七列里的起止列（1..7）和两头是否跨到别的周。
 */
export function layoutWeek(items, ws) {
  const we = addDays(ws, 6);
  const inWeek = items.filter((x) => overlapsWeek(x, ws))
    .sort((a, b) => a.startDay.localeCompare(b.startDay) || b.endDay.localeCompare(a.endDay));
  const lanes = [];
  const bars = inWeek.map((x) => {
    let lane = lanes.findIndex((end) => end < x.startDay);
    if (lane < 0) { lane = lanes.length; lanes.push(x.endDay); } else lanes[lane] = x.endDay;
    const from = x.startDay < ws ? ws : x.startDay;
    const to = x.endDay > we ? we : x.endDay;
    return {
      ...x, lane, colStart: daysBetween(ws, from) + 1, colEnd: daysBetween(ws, to) + 2,
      contLeft: x.startDay < ws, contRight: x.endDay > we,
    };
  });
  return {
    bars: bars.filter((b) => b.lane < MAX_LANES),
    hidden: bars.filter((b) => b.lane >= MAX_LANES).length,
    lanes: Math.min(lanes.length, MAX_LANES),
  };
}

/** 每天记过几笔：所有在试的事的随手记按日子数一数，最多画 4 个点。 */
export function inkByDay(follow, today) {
  const ink = {};
  for (const t of follow.trials || []) {
    for (const n of t.notes || []) {
      const d = normalizeDay(n.at, today);
      if (d) ink[d] = Math.min(4, (ink[d] || 0) + 1);
    }
  }
  return ink;
}
