import { recentLearned } from './me-learned.js';
import { safeText, sensitive, injection } from './memory-text.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { feedback } from './feedback.js';
import { UserError } from './follow.js';
import { replaceCondition, updateInvestment } from './me-profile.js';
import { getProfile } from './profile.js';
import { hasProfileText } from './profile-values.js';
import { DimensionDraft, investment } from './pipeline/schemas.js';
import { dayOf, nowIso, shiftDay } from './util.js';
import { directionId, directions } from './memory-directions.js';
import { effectiveMemory, invalidateMemory, memoryConditions, memoryFingerprint, memoryKey, memoryView, portraitFingerprint, migrateMemory, projectMemory, retireMemory, saveFact, saveIntent } from './memory.js';

export function input(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const entry = issue.path.reduce((item, key) => item?.[key], value);
    if (typeof entry === 'string') {
      if (sensitive.test(entry)) throw new UserError('这里不能记手机号、证件号这类隐私，请去掉后再试');
      if (injection.test(entry)) throw new UserError('请去掉给模型的指令，只写你自己的情况');
      if (issue.code === 'too_big') throw new UserError('这句太长了，写短一点试试');
      if (!entry.trim() || !safeText(entry)) throw new UserError('这句看不出具体想做什么，换个说法试试');
    }
    throw new UserError('填写的内容不符合要求，请检查后再试');
  }
  return result.data;
}

export function ensureMe(db, config, day = dayOf(new Date(), config.tz)) {
  if (!db.kvGet('memory_migrated')) db.tx(() => migrateMemory(db, getProfile(db, config, day), day));
}

const canonicalDirection = id => directions.find(d => d.id === directionId(id));
const inDirection = (row, id) => JSON.parse(row.source_refs_json).some(ref => directionId(ref.dimension) === id);

function directionRows(db, id, day) {
  const { intents, facts } = effectiveMemory(db, day);
  return {
    intents: intents.filter(i => JSON.parse(i.tags_json).includes(id)),
    backgrounds: facts.filter(f => f.kind === 'background' && inDirection(f, id)),
  };
}

function dimensionView(db, direction, rows, events) {
  const { intents, backgrounds } = rows;
  const goals = intents.map(row => row.text);
  const about = [...backgrounds].reverse().map(row => row.text).join('\n');
  const saved = db.kvGet(`memory_dimension_summary:${direction.id}`);
  const legacy = saved === null && (goals.length || about) ? db.all('SELECT id,summary FROM me_dimensions WHERE user_id=$user AND lit=1 ORDER BY updated_at DESC,rowid DESC')
    .find(row => directionId(row.id) === direction.id && hasProfileText(row.summary))?.summary : '';
  const dated = [...intents, ...backgrounds, ...events].map(row => row.updated_at ?? row.created_at);
  return { id: direction.id, name: direction.name, lit: Boolean(about || goals.length || saved || events.length),
    updatedAt: dated.sort().at(-1) ?? null, about, goals, summary: saved || legacy || goals[0] || about.slice(0, 240),
    timeline: events.map(e => ({ id: e.id, dateLabel: e.date_label, kind: e.kind,
      title: e.title, detail: e.detail, revocable: Boolean(e.revocable), createdAt: e.created_at })) };
}

function activeEvents(db) {
  return db.all('SELECT * FROM me_dimension_events WHERE user_id=$user AND revoked=0 ORDER BY created_at DESC,rowid DESC');
}

export function dimension(db, id, day = nowIso().slice(0, 10)) {
  const direction = canonicalDirection(id);
  if (!direction) throw new UserError('没有这个维度', 404);
  return dimensionView(db, direction, directionRows(db, direction.id, day), activeEvents(db).filter(e => directionId(e.dim_id) === direction.id));
}

export function proposalView(p) {
  return { id: p.id, targetType: p.target_type, dimId: p.dim_id, condKey: p.cond_key, addText: p.add_text,
    appendAbout: p.append_about, timelineTitle: p.timeline_title, timelineDesc: p.timeline_desc,
    text: p.text, evidence: p.evidence, status: p.status, createdAt: p.created_at };
}

export function getMe(db, config, day = dayOf(new Date(), config.tz)) {
  ensureMe(db, config, day);
  const events = Map.groupBy(activeEvents(db), e => directionId(e.dim_id));
  const dimensions = directions.map(d => dimensionView(db, d, directionRows(db, d.id, day), events.get(d.id) ?? []))
    .sort((a, b) => Number(b.lit) - Number(a.lit) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  const effective = effectiveMemory(db, day);
  const conditions = memoryConditions(effective);
  const { byText, blockedWeek } = weeklyWontHits(db, day);
  const pendingDiscoveries = db.all("SELECT * FROM learned_proposals WHERE user_id=$user AND status='pending' ORDER BY created_at DESC,rowid").map(proposalView);
  return {
    dimensions,
    conditions: { ...conditions, wont: conditions.wont.map(row => ({ ...row, blocked: byText.get(row.text.trim()) ?? 0 })) },
    pendingDiscoveries, learned: recentLearned(db),
    portrait: portraitView(db.kvGet('me_portrait'), portraitFingerprint(effective)),
    stats: { ...meStats(db), blockedWeek },
    memory: memoryView(db, day),
  };
}

function weeklyWontHits(db, day) {
  const byText = new Map();
  let blockedWeek = 0;
  for (let offset = 0; offset < 7; offset++) {
    const counts = db.kvGet(`wont_hits:${shiftDay(day, -offset)}`, {});
    for (const [text, count] of Object.entries(counts)) {
      if (!hasProfileText(text)) continue;
      byText.set(text, (byText.get(text) ?? 0) + count);
      blockedWeek += count;
    }
  }
  return { byText, blockedWeek };
}

function portraitView(saved, basis) {
  if (!saved) return null;
  const { headline, tags, lines, writtenAt } = saved;
  const visible = lines.filter(line => safeText(line.text));
  if (!safeText(headline) || !visible.length) return null;
  return { id: saved.id ?? null, headline, tags: tags.filter(safeText), lines: visible, writtenAt, stale: saved.basis !== basis };
}

function meStats(db) {
  const since = db.get(`SELECT MIN(t) AS t FROM (
    SELECT MIN(created_at) AS t FROM me_dimension_events WHERE user_id=$user
    UNION ALL SELECT MIN(created_at) FROM me_revisions WHERE user_id=$user
    UNION ALL SELECT MIN(decided_at) FROM decisions WHERE user_id=$user
    UNION ALL SELECT created_at FROM users WHERE id=$user)`)?.t ?? null;
  // 聊过的次数：记下过东西的对话会话（修订的证据里带 sessionId），加上早于记忆、没有修订可查的旧版方向对话。
  const talks = db.get(`SELECT
    (SELECT COUNT(DISTINCT json_extract(e.value, '$.sessionId')) FROM me_revisions r, json_each(r.evidence_json) e
      WHERE r.user_id=$user AND r.source_type='dialog')
    + (SELECT COUNT(*) FROM me_dimension_events d WHERE d.user_id=$user AND d.kind='dialog' AND NOT EXISTS (
      SELECT 1 FROM me_revisions r, json_each(r.evidence_json) e WHERE r.user_id=$user AND json_extract(e.value, '$.eventId')=d.id)) AS n`).n;
  const decisions = db.get('SELECT COUNT(*) AS n FROM decisions WHERE user_id=$user').n;
  return { since, talks, decisions };
}

export function cleanDimensionDraft({ about, goals, summary }) {
  return { about: hasProfileText(about) ? about : '', goals: goals.filter(hasProfileText), summary: hasProfileText(summary) ? summary : '' };
}

function removeDirection(db, row, id, meta) {
  const tags = JSON.parse(row.tags_json).filter(tag => tag !== id);
  if (tags.length) saveIntent(db, row.id, { tags }, meta);
  else retireMemory(db, 'intent', row.id, meta);
}

export function storeDimension(db, id, draft, { day, kind, title, detail = '', addedAbout = '', addedGoal = '', addedSummary = '', refs = [] }) {
  id = dimension(db, id, day).id;
  const { about, goals, summary } = cleanDimensionDraft(input(DimensionDraft, draft));
  if (![...goals, ...about.split('\n'), summary].every(safeText)) throw new UserError('请去掉隐私信息、指令或无意义的内容');
  const at = nowIso();
  const eventId = randomUUID();
  const meta = { by: { dialog: 'dialog', auto: 'inferred' }[kind] ?? 'user',
    sourceType: kind === 'auto' ? 'inferred' : 'said', refs: [{ dimension: id }, ...refs], evidence: [{ eventId }, ...refs] };
  const { intents, backgrounds } = directionRows(db, id, day);
  const byText = new Map(effectiveMemory(db, day).intents.map(row => [memoryKey(row.text), row]));
  const keep = new Set(goals.map(memoryKey));
  for (const row of intents) if (!keep.has(memoryKey(row.text))) removeDirection(db, row, id, meta);
  for (const text of [...goals].reverse()) {
    const row = byText.get(memoryKey(text));
    if (!row) {
      const added = saveIntent(db, null, { text, tags: [id], ...(id === 'far' && kind === 'dialog' && { stage: '在等' }) }, meta);
      byText.set(memoryKey(text), added);
    } else {
      const tags = JSON.parse(row.tags_json);
      if (!tags.includes(id)) saveIntent(db, row.id, { tags: [...tags, id] }, { ...meta, refs: undefined, sourceType: undefined });
    }
  }
  const existing = new Map(backgrounds.map(row => [memoryKey(row.text), row]));
  const unchanged = about === [...backgrounds].reverse().map(row => row.text).join('\n');
  if (!unchanged) {
    const lines = [...new Set(about.split('\n').map(s => s.trim()).filter(hasProfileText))];
    const wanted = new Set(lines.map(memoryKey));
    for (const row of backgrounds) {
      if (wanted.has(memoryKey(row.text))) continue;
      const kept = JSON.parse(row.source_refs_json).filter(ref => directionId(ref.dimension) !== id);
      if (kept.some(ref => ref.dimension)) saveFact(db, row.id, {}, { ...meta, refs: kept, sourceType: undefined });
      else retireMemory(db, 'fact', row.id, meta);
    }
    for (const line of lines) {
      if (!existing.has(memoryKey(line)) && !keep.has(memoryKey(line))) saveFact(db, null, { kind: 'background', text: line }, meta);
    }
  }
  db.kvSet(`memory_dimension_summary:${id}`, summary);
  db.run(`INSERT INTO me_dimension_events (user_id,id,dim_id,date_label,kind,title,detail,revocable,added_about,added_goal,added_summary,created_at)
    VALUES ($user,?,?,?,?,?,?,?,?,?,?,?)`, eventId, id, day, kind, title, detail, Number(kind === 'auto'),
  addedAbout, hasProfileText(addedGoal) ? addedGoal : '', addedSummary, at);
}

export function resetDimension(db, id, day) {
  id = dimension(db, id, day).id;
  const aliases = db.all('SELECT id FROM me_dimensions WHERE user_id=$user').map(d => d.id).filter(alias => directionId(alias) === id);
  const { intents, backgrounds } = directionRows(db, id, day);
  for (const row of intents) removeDirection(db, row, id);
  for (const row of backgrounds) {
    const refs = JSON.parse(row.source_refs_json).filter(ref => directionId(ref.dimension) !== id);
    if (refs.some(ref => ref.dimension)) saveFact(db, row.id, {}, { refs });
    else retireMemory(db, 'fact', row.id);
  }
  db.kvSet(`memory_dimension_summary:${id}`, '');
  for (const alias of new Set([...aliases, id, ...activeEvents(db).map(e => e.dim_id).filter(alias => directionId(alias) === id)])) {
    db.run('UPDATE me_dimension_events SET revoked=1 WHERE user_id=$user AND dim_id=?', alias);
    db.run('DELETE FROM me_dialog_sessions WHERE user_id=$user AND dim_id=?', alias);
  }
}

export function revokeEvent(db, id, eventId, day) {
  const dim = dimension(db, id, day);
  const e = db.get('SELECT * FROM me_dimension_events WHERE user_id=$user AND id=?', eventId);
  if (!e || directionId(e.dim_id) !== dim.id) throw new UserError('没有这条动态', 404);
  if (!e.revocable) throw new UserError('只能撤回自动补充的动态', 409);
  if (e.revoked) return;
  const { intents, backgrounds } = directionRows(db, dim.id, day);
  for (const row of intents) if (row.text === e.added_goal) removeDirection(db, row, dim.id);
  for (const row of backgrounds) if (row.text === e.added_about) retireMemory(db, 'fact', row.id);
  if (dim.summary === e.added_summary) db.kvSet(`memory_dimension_summary:${dim.id}`, '');
  db.run('UPDATE me_dimension_events SET revoked=1 WHERE user_id=$user AND id=?', eventId);
  feedback(db, 'revoke', 'dimension_event', eventId, { dimId: dim.id });
}

const entry = z.string().trim().min(1).max(200).refine(safeText);
const entries = z.array(z.union([entry, z.strictObject({ text: entry, fromAuto: z.boolean().optional() })])).max(40);
const patch = z.strictObject({ invest: z.strictObject({
  hoursPerWeek: investment.hoursPerWeek.nullable().optional(), budgetPerMonth: investment.budgetPerMonth.nullable().optional(),
  days: z.array(z.number().min(0).max(24)).length(7).optional(), allowOverCap: z.boolean().optional(),
}).optional(), have: entries.optional(), wont: entries.optional(), limits: entries.optional() });
export function storeConditions(db, body, meta) {
  const edit = input(patch, body);
  if (!Object.keys(edit).length || (edit.invest && !Object.keys(edit.invest).length)) throw new UserError('请选择要更新的条件');
  if (edit.invest) updateInvestment(db, edit.invest, { ...meta, clearDays: true });
  for (const key of ['have', 'wont', 'limits']) if (edit[key]) replaceCondition(db, key, edit[key], meta);
}

export function updateMe(db, config, fn, { day = dayOf(new Date(), config.tz), confirm = true } = {}) {
  ensureMe(db, config, day);
  return db.tx(() => {
    const before = memoryFingerprint(effectiveMemory(db, day));
    const result = fn();
    projectMemory(db, day, { confirm });
    if (before !== memoryFingerprint(effectiveMemory(db, day))) invalidateMemory(db);
    return result;
  });
}
