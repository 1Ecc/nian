// 卡片与跟进的纯函数，今日、跟进、信号共用。
import { formatAt } from './format.js';

export function toEpochMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    if (/^\d+$/.test(val.trim())) return Number(val.trim());
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function cardDecision(card) {
  if (!card?.decision) return null;
  if (typeof card.decision === 'string') return card.decision;
  return card.decision.v || null;
}

export function cardReason(card) {
  if (card?.reason) return card.reason;
  if (card?.decision && typeof card.decision === 'object') return card.decision.reason || '';
  return '';
}

export function normalizeSignals(signals) {
  return (signals || []).map((s) => ({
    src: s?.src || s?.from || '来源',
    title: s?.title || s?.text || '',
    when: s?.when || formatAt(s?.at),
    url: s?.url || '',
  })).filter((s) => s.title);
}

export function computeEnergySummary(state) {
  const active = (state.follow?.trials || []).filter((t) => !t.result);
  const usedHours = +(active.reduce((sum, t) => sum + (Number(t.weeklyHours) || 0), 0)).toFixed(1);
  const maxSlots = state.follow?.slots?.maxSlots || 1;
  const budget = state.me?.conditions?.invest?.hoursPerWeek ?? state.follow?.slots?.weeklyBudgetHours ?? null;
  const remainingHours = budget == null ? null : Math.max(0, +(budget - usedHours).toFixed(1));
  const isFull = active.length >= maxSlots;
  const allowOverCap = Boolean(state.me?.conditions?.invest?.allowOverCap ?? state.follow?.slots?.allowOverCap);
  return {
    maxSlots,
    usedSlots: active.length,
    isFull,
    budget,
    usedHours,
    remainingHours,
    allowOverCap,
    /** 槽位满了或这周时间排满了，且没允许超出上限：要给用户三条路（加时间 / 换掉一个 / 照样开）。 */
    needsRoom: (isFull || (active.length > 0 && remainingHours === 0)) && !allowOverCap,
  };
}

export function getDueTrials(state) {
  const fromToday = (state.today?.dueTrials || []).map((d) => ({
    id: d.id,
    title: d.title,
    goal: d.goal || '',
    day: d.day,
    total: d.total,
    pass: d.pass || '',
    stop: d.stop || '',
  }));
  const seen = new Set(fromToday.map((d) => d.id));
  const fromTrials = (state.follow?.trials || [])
    .filter((t) => !t.result && (t.due || t.day >= t.total) && !seen.has(t.id))
    .map((t) => ({
      id: t.id,
      title: t.title,
      goal: t.goal || '',
      day: t.day,
      total: t.total,
      pass: t.pass || '',
      stop: t.stop || '',
    }));
  return [...fromToday, ...fromTrials];
}
