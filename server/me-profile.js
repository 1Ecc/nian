import { conditionKinds, memoryKey, memoryRows, recordsNoBottomLine, recordNoBottomLine, recordInvest, retireMemory, saveFact, saveIntent } from './memory.js';
import { hasProfileText } from './profile-values.js';

export function hoursFromDays(days) {
  return Math.round(days.reduce((sum, hours) => sum + hours, 0) * 10) / 10;
}

/** 调用方持有事务，档案和设置的晨间时刻一起更新。 */
export function writeProfile(db, previous, next) {
  db.kvSet('profile', next);
  if (!previous.confirmed && next.confirmed) db.kvSet('needs_backfill', true);
  if (previous.pushTime !== next.pushTime) {
    db.kvSet('settings', { ...db.kvGet('settings'), pushTime: next.pushTime });
  }
}

export function updateInvestment(db, edit, meta) {
  const previous = db.kvGet('me_conditions')?.invest ?? {};
  const invest = { ...previous };
  for (const [key, value] of Object.entries(edit)) if (value !== undefined) invest[key] = value;
  for (const key of ['hoursPerWeek', 'budgetPerMonth']) {
    if (edit[key] === null) delete invest[key];
  }
  if (edit.days) invest.hoursPerWeek = hoursFromDays(edit.days);
  else if (edit.hoursPerWeek !== undefined && (meta?.clearDays || edit.hoursPerWeek !== previous.hoursPerWeek)) delete invest.days;
  recordInvest(db, invest, meta);
}

export function replaceCondition(db, key, values, meta = {}) {
  const kind = conditionKinds[key];
  const existing = memoryRows(db, 'fact').filter(f => f.kind === kind && f.state === 'active' && !f.intent_id && !f.valid_until && !(kind === 'bottom_line' && recordsNoBottomLine(f.text)));
  const keep = new Set();
  for (const value of values) {
    const text = typeof value === 'string' ? value.trim() : value.text.trim();
    if (kind === 'bottom_line' && recordsNoBottomLine(text)) {
      recordNoBottomLine(db, meta);
      continue;
    }
    if (!hasProfileText(text) || keep.has(memoryKey(text))) continue;
    keep.add(memoryKey(text));
    const row = existing.find(f => memoryKey(f.text) === memoryKey(text));
    const fromAuto = value.fromAuto;
    if (!row || row.text !== text || (fromAuto !== undefined && Boolean(row.source_type === 'inferred' || JSON.parse(row.source_refs_json).some(r => r.fromAuto)) !== fromAuto)) {
      saveFact(db, row?.id, { kind, text }, { ...meta, refs: [...(meta.refs ?? []), { condition: key, fromAuto: Boolean(fromAuto) }] });
    }
  }
  for (const row of existing) {
    if (!keep.has(memoryKey(row.text))) retireMemory(db, 'fact', row.id, meta);
  }
}

export function replaceLegacyGoals(db, goals, previous) {
  const active = memoryRows(db, 'intent').filter(row => row.state === 'active' && !row.completed);
  const keep = new Set(goals.map(memoryKey));
  const visible = new Set(previous.map(memoryKey));
  for (const row of active) {
    const key = memoryKey(row.text);
    if (visible.has(key) && !keep.has(key)) retireMemory(db, 'intent', row.id);
  }
  const existing = new Set(active.map(i => memoryKey(i.text)));
  for (const text of [...goals].reverse()) {
    const key = memoryKey(text);
    if (existing.has(key)) continue;
    existing.add(key);
    saveIntent(db, null, { text, tags: ['far'] }, { refs: [{ dimension: 'other' }] });
  }
}

export function replaceLegacyLearned(db, learned) {
  const wanted = new Map(learned.filter(v => !v.off).map(v => [memoryKey(v.t), v]));
  for (const row of memoryRows(db, 'fact')) {
    if (row.state !== 'active' || !JSON.parse(row.source_refs_json).some(ref => ref.legacyLearned)) continue;
    const key = memoryKey(row.text);
    if (wanted.has(key)) wanted.delete(key);
    else retireMemory(db, 'fact', row.id);
  }
  for (const { t, e } of wanted.values()) {
    saveFact(db, null, { kind: 'preference', text: t }, { sourceType: 'inferred', refs: [{ legacyLearned: true }], evidence: e ? [{ quote: e }] : [] });
  }
}
