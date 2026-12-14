import { daysBetween, evidenceUrl } from './util.js';

export function trialDay(t, day) {
  return Math.min(t.total_days, daysBetween(t.start_day, day) + 1);
}

export function trialView(t, today) {
  const day = trialDay(t, today);
  return {
    id: t.id, cardId: t.card_id, goal: t.goal, title: t.title, day, total: t.total_days, startDay: t.start_day,
    weeklyHours: t.weekly_hours, tier: t.tier, serial: t.serial, steps: JSON.parse(t.steps),
    pass: t.pass, stop: t.stop, notes: JSON.parse(t.notes_json), due: !t.result && day >= t.total_days,
  };
}

export function waitView(w) {
  return {
    id: w.id, title: w.title, waitFor: w.wait_for, origin: w.origin, ...(w.origin === 'memory' && { intentId: w.intent_id }),
    readyItems: JSON.parse(w.ready_items_json),
    missingItems: JSON.parse(w.missing_items_json), lastCheckedAt: w.last_checked_at, status: w.status, hit: Boolean(w.hit),
  };
}

export function followWaitView(w, today) {
  const { lastCheckedAt, ...wait } = waitView(w);
  return { ...wait, cardId: w.card_id, sinceDays: daysBetween(w.start_day, today), lastChecked: lastCheckedAt };
}

export function ledgerView(e) {
  return {
    id: e.id, cardId: e.card_id, verdict: e.verdict, title: e.title, day: e.day, outcome: e.outcome, tag: e.tag,
    evidenceUrl: evidenceUrl(e.evidence_url), impact: e.impact, canReopen: Boolean(e.can_reopen),
    reopened: Boolean(e.reopened_at), serial: e.serial, svgIcon: e.svg_icon || '',
  };
}

export const isWork = (e) => e.verdict === 'try' && e.tag === '试过，成了';

export function cardSnapshot(body) {
  if (!body) return null;
  const card = JSON.parse(body);
  const safeLink = (ref) => ({ ...ref, url: evidenceUrl(ref?.url) });
  if (Array.isArray(card.signals)) card.signals = card.signals.map(safeLink);
  if (Array.isArray(card.recipe?.references)) card.recipe.references = card.recipe.references.map(safeLink);
  return card;
}
