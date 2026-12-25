import { negativePreference } from './memory-text.js';
import { createHash, randomUUID } from 'node:crypto';
import { UserError } from './follow.js';
import { goalProgress } from './goal-progress.js';
import { feedback } from './feedback.js';
import { calibrationSamples, effectiveLensWeight, inferredLensFactors, lensAdjustment } from './calibration.js';
import { hasProfileText } from './profile-values.js';
import { clip, dayOf, daysBetween, nowIso, shiftDay } from './util.js';
import { directionId, directions } from './memory-directions.js';

export const intentStages = ['找切口', '做验证', '打磨中', '在等'];
export const intentStates = ['active', 'paused', 'retired'];
export const factKinds = ['background', 'card', 'resource', 'preference', 'bottom_line', 'stage_limit'];
export const conditionKinds = { have: 'card', wont: 'bottom_line', limits: 'stage_limit' };
const sourceTypes = "'said','picked','inferred','imported','legacy'";
export const MEMORY_SCHEMA = `
CREATE TABLE IF NOT EXISTS me_intents (
  user_id TEXT NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL,
  stage TEXT CHECK(stage IN ('找切口','做验证','打磨中','在等')),
  audience TEXT, blocker TEXT, waiting_for TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]', lenses_json TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL CHECK(state IN ('active','paused','retired')),
  source_type TEXT NOT NULL CHECK(source_type IN (${sourceTypes})), source_refs_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, revision INTEGER NOT NULL,
  PRIMARY KEY (user_id,id)
);
CREATE TABLE IF NOT EXISTS me_facts (
  user_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('background','card','resource','preference','bottom_line','stage_limit')),
  text TEXT NOT NULL, intent_id TEXT, strength TEXT NOT NULL CHECK(strength IN ('hard','soft','desc')),
  capability INTEGER NOT NULL DEFAULT 0,
  source_type TEXT NOT NULL CHECK(source_type IN (${sourceTypes})), source_refs_json TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL CHECK(state IN ('active','pending','superseded','expired','retired')),
  valid_until TEXT, review_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, revision INTEGER NOT NULL,
  PRIMARY KEY (user_id,id)
);
CREATE TABLE IF NOT EXISTS me_revisions (
  user_id TEXT NOT NULL, id TEXT NOT NULL, object_type TEXT NOT NULL CHECK(object_type IN ('intent','fact','invest')),
  object_id TEXT NOT NULL, op TEXT NOT NULL CHECK(op IN ('add','update','retire','forget','lens_remove','undo')),
  before_json TEXT, after_json TEXT, source_type TEXT NOT NULL CHECK(source_type IN ('user','dialog','inferred','migration','system')),
  evidence_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, undone_by TEXT,
  PRIMARY KEY (user_id,id)
);
CREATE INDEX IF NOT EXISTS me_revisions_object ON me_revisions(user_id,object_type,object_id);
`;

export const memoryKey = text => String(text ?? '').normalize('NFKC').trim().replace(/[\p{Terminal_Punctuation}\s]+$/u, '').replace(/\s+/gu, ' ').toLowerCase();
export const forgetEpoch = db => db.kvGet('memory_forget_epoch', 0);
export const memoryVersion = db => db.kvGet('memory_version', 0);
export const rejectedInferences = (db, limit = 30) => db.kvGet('memory_rejected', []).slice(0, limit);
export function rejectInference(db, text) {
  if (!hasProfileText(text)) return;
  db.kvSet('memory_rejected', [text, ...rejectedInferences(db).filter(t => memoryKey(t) !== memoryKey(text))].slice(0, 30));
}
const tables = { intent: 'me_intents', fact: 'me_facts' };
const parse = value => JSON.parse(value ?? 'null');
const json = value => value == null ? null : JSON.stringify(value);

export function memoryRows(db, type) {
  // 旧档案按倒序插入。创建时间相同时继续按插入倒序，不让后续编辑或镜头调权改变主次。
  const order = type === 'intent' ? 'priority DESC,mode ASC,created_at DESC,rowid DESC' : 'updated_at DESC,rowid DESC';
  return db.all(`SELECT * FROM ${tables[type]} WHERE user_id=$user ORDER BY ${order}`);
}

export function memoryRow(db, type, id) {
  return db.get(`SELECT * FROM ${tables[type]} WHERE user_id=$user AND id=?`, id);
}

export const activeLenses = row => parse(row.lenses_json).filter(l => !l.removed && l.weight >= 0.25)
  .sort((a, b) => b.weight - a.weight).slice(0, 6).map(({ text, weight, source }) => ({ text, weight, ...(source && { source }) }));

export function effectiveMemory(db, day, at = nowIso()) {
  const intents = memoryRows(db, 'intent').filter(row => row.state === 'active' && !row.completed);
  const active = new Set(intents.map(row => row.id));
  return {
    intents,
    facts: memoryRows(db, 'fact').filter(row => row.state === 'active' && (!row.intent_id || active.has(row.intent_id))
      && !expired(row, day, at) && !noBottomLineRow(row)),
    invest: db.kvGet('me_conditions')?.invest ?? {},
  };
}

function expired(row, day, at) {
  const until = row.valid_until;
  return Boolean(until && (until.length === 10 ? until < day : Date.parse(until) <= Date.parse(at)));
}

export function intentView(row) {
  return { id: row.id, text: row.text, stage: row.stage, audience: row.audience, blocker: row.blocker,
    mode: row.mode, priority: row.priority, success: row.success, completed: Boolean(row.completed),
    waitingFor: row.waiting_for, waitId: row.state === 'active' && !row.completed && row.stage === '在等' && hasProfileText(row.waiting_for) ? row.wait_id ?? null : null,
    tags: parse(row.tags_json), lenses: activeLenses(row),
    state: row.state, sourceType: row.source_type, updatedAt: row.updated_at };
}

export function factView(row, day, at = nowIso()) {
  // 兼容旧对话把正面兴趣存成软回避的记录，不改变手动切换的底线。
  const interest = row.kind === 'preference' && !negativePreference.test(row.text) &&
    parse(row.source_refs_json ?? '[]').some(ref => ref.field === '偏好');
  return { id: row.id, kind: interest ? 'background' : row.kind, text: row.text, intentId: row.intent_id, strength: interest ? 'desc' : row.strength,
    capability: Boolean(row.capability), sourceType: row.source_type,
    state: row.state === 'active' && expired(row, day, at) ? 'expired' : row.state,
    validUntil: row.valid_until, updatedAt: row.updated_at,
    ...(row.confirm_at && { confirmAt: row.confirm_at, confirmed: Date.parse(row.confirm_at) <= Date.parse(at) }),
    ...(row.confirmed_at && { confirmed: true, confirmedAt: row.confirmed_at }) };
}

export function memoryFingerprint(memory) {
  return createHash('sha256').update(JSON.stringify(memory)).digest('hex');
}

// 画像只依赖用户可见的内容，忽略镜头、权重、修订时间和排序等维护信息。
export function portraitFingerprint({ intents, facts }) {
  const byId = (a, b) => a.id.localeCompare(b.id);
  return memoryFingerprint({
    intents: intents.map(({ id, text, mode, stage, audience, blocker, success, waiting_for }) =>
      ({ id, text, mode, stage, audience, blocker, success, waiting_for })).sort(byId),
    facts: facts.map(({ id, text, kind, intent_id, strength, valid_until }) =>
      ({ id, text, kind, intent_id, strength, valid_until })).sort(byId),
  });
}

function nextId(db, type) {
  const { n } = db.get(`SELECT COALESCE(MAX(CAST(substr(object_id,2) AS INTEGER)),0) AS n
    FROM me_revisions WHERE user_id=$user AND object_type=?`, type);
  return type[0] + (n + 1);
}

function record(db, type, id, op, before, after, meta = {}) {
  const revision = randomUUID();
  db.run(`INSERT INTO me_revisions (user_id,id,object_type,object_id,op,before_json,after_json,source_type,evidence_json,created_at)
    VALUES ($user,?,?,?,?,?,?,?,?,?)`, revision, type, id, op, json(before), json(after), meta.by ?? 'user', json(meta.evidence ?? []), meta.recordedAt ?? nowIso());
  db.kvSet('memory_version', memoryVersion(db) + 1);
  return revision;
}

function saveRow(db, type, before, next, meta, op) {
  if (before && Object.keys(next).every(key => next[key] === before[key])) return before;
  const after = { ...before, ...next, updated_at: meta.updatedAt ?? nowIso(), revision: (before?.revision ?? 0) + 1 };
  delete after.user_id;
  const keys = Object.keys(after);
  db.run(`INSERT INTO ${tables[type]} (user_id,${keys.join(',')}) VALUES ($user,${keys.map(() => '?').join(',')})
    ON CONFLICT(user_id,id) DO UPDATE SET ${keys.filter(k => k !== 'id').map(k => `${k}=excluded.${k}`).join(',')}`, ...Object.values(after));
  record(db, type, after.id, op ?? (before ? 'update' : 'add'), before, after, meta);
  return after;
}

function sourceFields(before, meta) {
  return {
    source_type: meta.sourceType ?? before?.source_type ?? 'said',
    source_refs_json: meta.refs !== undefined ? json(meta.refs) : before?.source_refs_json ?? '[]',
  };
}

function requireRow(db, type, id) {
  const row = memoryRow(db, type, id);
  if (!row) throw new UserError('没有这条记忆', 404);
  return row;
}

// 写函数由调用者持有事务，同一事务中刷新投影。
export function saveIntent(db, id, patch, meta = {}) {
  const row = id ? requireRow(db, 'intent', id) : null;
  const next = row ? {} : { id: nextId(db, 'intent'), stage: null, audience: null, blocker: null,
    mode: 'pursue', priority: 0, completed: 0, success: null, waiting_for: null, tags_json: '[]', lenses_json: '[]', state: 'active', created_at: meta.updatedAt ?? nowIso() };
  for (const [key, column] of Object.entries({ text: 'text', stage: 'stage', audience: 'audience', blocker: 'blocker', waitingFor: 'waiting_for', state: 'state',
    mode: 'mode', success: 'success', priority: 'priority' })) {
    if (Object.hasOwn(patch, key)) next[column] = patch[key];
  }
  if (Object.hasOwn(patch, 'completed')) next.completed = Number(patch.completed);
  if (next.waiting_for && !hasProfileText(next.waiting_for)) next.waiting_for = null;
  const target = { ...row, ...next };
  if (target.mode !== 'pursue' || target.state !== 'active' || target.completed) next.priority = 0;
  if (patch.tags) next.tags_json = json([...new Set(patch.tags)]);
  if (patch.lenses) {
    const introducedDay = meta.day ?? dayOf(new Date(meta.updatedAt ?? nowIso()));
    const existing = new Set(parse(row?.lenses_json)?.map(lens => memoryKey(lens.text)));
    next.lenses_json = json(patch.lenses.map(lens => existing.has(memoryKey(lens.text)) ? lens : { introducedDay, ...lens }));
  }
  if ('text' in next && !hasProfileText(next.text)) throw new UserError('请写一句具体的念头');
  // 切换重点是一笔修订。撤销时只还原原目标的重点标记，不能覆盖它后来修改的正文。
  if (next.priority === 1 && !row?.priority) {
    const previous = db.get('SELECT id FROM me_intents WHERE user_id=$user AND priority=1');
    if (previous) {
      db.run('UPDATE me_intents SET priority=0 WHERE user_id=$user AND id=?', previous.id);
      meta = { ...meta, evidence: [...(meta.evidence ?? []), { previousPriority: previous.id }] };
    }
  }
  return saveRow(db, 'intent', row, { ...next, ...sourceFields(row, meta) }, meta,
    next.state === 'retired' && row?.state !== 'retired' ? 'retire' : undefined);
}

function classify(kind, text, before, patch) {
  const skill = text.trim().replace(/^(?:(?:我|本人|自己|目前|暂时|现在|还|以前|一直|完全|基本|也|都|不太)[\s，、]*)+/u, '');
  const validUntil = Object.hasOwn(patch, 'validUntil') ? patch.validUntil : before?.valid_until;
  const sameLimit = before?.kind === kind && before.text === text;
  const capability = Number(kind === 'stage_limit' && (patch.capability || (sameLimit && before.capability) || /^(?:不会|不懂|不擅长|没(?:有)?学过|没(?:有)?做过|未做过|做不来|没(?:有)?[^。！？]{0,20}经验|(?:从未|尚未|从来没)(?:做|学))/u.test(skill)));
  // 旧库中明确为硬的无期限限制，单改范围或来源仍保持原强度。
  const keepHard = sameLimit && !before.valid_until && before.strength === 'hard';
  const soft = kind === 'preference' || (kind === 'stage_limit' && (capability || (!validUntil && !keepHard)));
  const hard = kind === 'bottom_line' || (kind === 'stage_limit' && !soft);
  const strength = hard ? 'hard' : soft ? 'soft' : 'desc';
  return { capability, strength, review_at: capability && !validUntil
    ? (before?.text === text && before.review_at) || new Date(Date.now() + 90 * 86400000).toISOString() : null };
}

export function saveFact(db, id, patch, meta = {}) {
  const row = id ? requireRow(db, 'fact', id) : null;
  const next = row ? {} : { id: nextId(db, 'fact'), intent_id: null, valid_until: null, state: 'active',
    created_at: meta.updatedAt ?? nowIso() };
  for (const [key, column] of Object.entries({ kind: 'kind', text: 'text', intentId: 'intent_id', validUntil: 'valid_until', state: 'state', confirmAt: 'confirm_at' })) {
    if (Object.hasOwn(patch, key)) next[column] = patch[key];
  }
  if (row?.state === 'expired' && Object.hasOwn(next, 'valid_until')) {
    const at = meta.updatedAt ?? nowIso();
    if (!expired(next, meta.day ?? dayOf(new Date(at)), at)) next.state = 'active';
  }
  if (next.intent_id && next.intent_id !== row?.intent_id) requireRow(db, 'intent', next.intent_id);
  const text = next.text ?? row?.text;
  if (!hasProfileText(text)) throw new UserError('请写一句具体的事实');
  if (meta.sourceType === 'inferred' && row && row.source_type !== 'inferred') throw new UserError('推测不能覆盖已确认的事实', 409);
  if (meta.sourceType && meta.sourceType !== 'inferred') {
    // 本人纠正推测后，旧推测附带的镜头调权只留在修订历史中。
    if (row?.source_type === 'inferred' && meta.refs === undefined) meta = { ...meta, refs: [] };
    if (row?.confirm_at) next.confirm_at = null;
    if (row?.confirmed_at) next.confirmed_at = null;
  }
  const classified = classify(next.kind ?? row.kind, text, row, patch);
  if (row && (classified.review_at !== row.review_at || text !== row.text)) next.review_status = null;
  else if (row?.review_status === 'due' && meta.sourceType) next.review_status = 'closed';
  return saveRow(db, 'fact', row, { ...next, ...classified, ...sourceFields(row, meta) }, meta,
    next.state === 'retired' && row?.state !== 'retired' ? 'retire' : undefined);
}

export function retireMemory(db, type, id, meta = {}) {
  const row = requireRow(db, type, id);
  if (row.state !== 'retired') return saveRow(db, type, row, { state: 'retired', ...(type === 'intent' && { priority: 0 }) }, meta, 'retire');
}

function closeMemoryWait(db, id, day) {
  db.run(`UPDATE waits SET closed_at=?,status='已停止守候',status_day=?,hit=0
    WHERE user_id=$user AND id=? AND origin='memory' AND closed_at IS NULL`, nowIso(), day, id);
}

export function syncMemoryWaits(db, day) {
  for (const row of db.all(`SELECT id,text,stage,state,completed,waiting_for,wait_id FROM me_intents WHERE user_id=$user
    AND (wait_id IS NOT NULL OR (state='active' AND stage='在等' AND waiting_for<>''))`)) {
    if (row.state !== 'active' || row.completed || row.stage !== '在等' || !hasProfileText(row.waiting_for)) {
      if (row.wait_id) closeMemoryWait(db, row.wait_id, day);
      continue;
    }
    const wait = db.get("SELECT * FROM waits WHERE user_id=$user AND id=? AND intent_id=? AND origin='memory' AND closed_at IS NULL", row.wait_id, row.id);
    if (wait?.wait_for === row.waiting_for) {
      if (row.text !== wait.title) db.run('UPDATE waits SET title=? WHERE user_id=$user AND id=?', row.text, wait.id);
      continue;
    }
    if (wait) closeMemoryWait(db, wait.id, day);
    const id = randomUUID();
    db.run(`INSERT INTO waits (user_id,id,intent_id,title,wait_for,start_day,status,status_day,origin,missing_items_json)
      VALUES ($user,?,?,?,?,?,'今天开始盯',?,'memory',?)`, id, row.id, row.text, row.waiting_for, day, day, json([row.waiting_for]));
    db.run('UPDATE me_intents SET wait_id=? WHERE user_id=$user AND id=?', id, row.id);
  }
}

export function decideMemoryWait(db, wait, cardId, verdict, day) {
  const row = memoryRow(db, 'intent', wait.intent_id);
  if (wait.awakened_card_id !== cardId || row?.state !== 'active' || row.completed || row.wait_id !== wait.id || !row.waiting_for) return;
  const before = db.get(`SELECT evidence_json FROM me_revisions WHERE user_id=$user AND object_type='intent' AND object_id=?
    ORDER BY rowid DESC LIMIT 1`, row.id);
  const tookDecision = parse(before?.evidence_json)?.some(ref => ref.awakenedCardId === cardId);
  if (row.stage !== '在等' && !tookDecision) return;
  const stage = verdict === 'try' ? '做验证' : verdict === 'pass' ? null : '在等';
  const status = { try: '接住了，开始试', pass: '这次不做了', wait: '又等一阵', undo: '等的条件有动静了' }[verdict];
  saveIntent(db, row.id, { stage }, { by: 'user', evidence: [{ awakenedCardId: cardId }] });
  db.run('UPDATE waits SET closed_at=?,status=?,status_day=?,hit=? WHERE user_id=$user AND id=?',
    stage === '在等' ? null : nowIso(), status, day, Number(verdict === 'undo'), wait.id);
  projectMemory(db, day);
  invalidateMemory(db);
}

export function recordInvest(db, next, meta = {}) {
  const conditions = db.kvGet('me_conditions') ?? {};
  const before = conditions.invest ?? {};
  if (JSON.stringify(before) === JSON.stringify(next)) return;
  db.kvSet('me_conditions', { ...conditions, invest: next });
  record(db, 'invest', 'invest', 'update', before, next, meta);
}

export function removeLens(db, id, text) {
  const row = requireRow(db, 'intent', id);
  const lenses = parse(row.lenses_json);
  const lens = lenses.find(l => memoryKey(l.text) === memoryKey(text));
  if (!lens) throw new UserError('没有这个镜头', 404);
  if (lens.removed) return;
  lens.removed = true;
  return saveRow(db, 'intent', row, { lenses_json: json(lenses) }, {}, 'lens_remove');
}

export function lowerLensWeight(db, cardId, refs, day) {
  if (!refs?.intentId || !refs.lens) return;
  const evidence = [{ cardId }];
  const encoded = json(evidence);
  if (db.get("SELECT 1 FROM me_revisions WHERE user_id=$user AND object_type='intent' AND object_id=? AND undone_by IS NULL AND evidence_json IN (?,?)",
    refs.intentId, encoded, json(encoded))) return;
  const row = memoryRow(db, 'intent', refs.intentId);
  if (row?.state !== 'active' || row.completed) return;
  const lenses = parse(row.lenses_json);
  const lens = lenses.find(l => memoryKey(l.text) === memoryKey(refs.lens) && !l.removed);
  if (!lens) return;
  lens.weight *= 0.5;
  delete lens.recoveryCredit;
  delete lens.recoveryBasis;
  saveRow(db, 'intent', row, { lenses_json: json(lenses) }, { by: 'inferred', evidence }, 'update');
  projectMemory(db, day);
  invalidateMemory(db);
}

const priorityChange = revision => parse(revision.evidence_json)?.find(ref => ref.previousPriority || ref.restoredPriority);

function revisionCurrent(db, revision) {
  if (revision.object_type === 'intent') {
    const focus = db.get('SELECT id FROM me_intents WHERE user_id=$user AND priority=1')?.id;
    // 另一条目标已经换过重点时，旧修订不得抢回重点。
    if (Boolean(parse(revision.after_json)?.priority) !== (focus === revision.object_id)) return false;
    if (parse(revision.before_json)?.priority && focus && focus !== revision.object_id && focus !== priorityChange(revision)?.restoredPriority) return false;
  }
  return db.get(`SELECT id FROM me_revisions WHERE user_id=$user AND object_type=? AND object_id=? ORDER BY rowid DESC LIMIT 1`,
    revision.object_type, revision.object_id)?.id === revision.id;
}

export function undoRevision(db, id) {
  const revision = db.get('SELECT * FROM me_revisions WHERE user_id=$user AND id=?', id);
  if (!revision) throw new UserError('没有这条修订', 404);
  if (revision.undone_by || revision.op === 'forget' || revision.after_json === null || !revisionCurrent(db, revision)) {
    throw new UserError('这条记忆后来有改动，无法撤销这次修订', 409);
  }
  const { object_type: type, object_id: objectId } = revision;
  const before = parse(revision.before_json);
  const inference = parse(revision.evidence_json)?.find(ref => ref.lightInference);
  if (inference) {
    rejectInference(db, inference.preference);
    rejectInference(db, inference.lightInference);
  }
  const current = type === 'invest' ? db.kvGet('me_conditions')?.invest ?? {} : requireRow(db, type, objectId);
  const evidence = [{ revisionId: id }];
  if (type === 'invest') db.kvSet('me_conditions', { ...db.kvGet('me_conditions'), invest: before ?? {} });
  else {
    const restored = { ...(before ?? { state: 'retired' }), updated_at: nowIso(), revision: current.revision + 1 };
    if (type === 'intent') {
      restored.priority ??= 0;
      const change = priorityChange(revision);
      if (restored.priority && change?.restoredPriority) {
        const result = db.run('UPDATE me_intents SET priority=0 WHERE user_id=$user AND id=? AND priority=1', change.restoredPriority);
        if (result.changes) evidence.push({ previousPriority: change.restoredPriority });
      }
    }
    delete restored.user_id;
    delete restored.wait_id;
    db.run(`UPDATE ${tables[type]} SET ${Object.keys(restored).map(key => `${key}=?`).join(',')} WHERE user_id=$user AND id=?`, ...Object.values(restored), objectId);
  }
  const previous = type === 'intent' && priorityChange(revision)?.previousPriority;
  if (previous) {
    const result = db.run(`UPDATE me_intents SET priority=1 WHERE user_id=$user AND id=?
      AND state='active' AND completed=0 AND mode='pursue'`, previous);
    if (result.changes) evidence.push({ restoredPriority: previous });
  }
  const next = type === 'invest' ? before : memoryRow(db, type, objectId);
  const undo = record(db, type, objectId, 'undo', current, next, { evidence });
  db.run('UPDATE me_revisions SET undone_by=? WHERE user_id=$user AND id=?', undo, id);
}

export function invalidateMemory(db) {
  db.kvDelete('memory_decision_context');
  // 人设继续可见，读取时按当前指纹标为过时。
}

export function memoryConditions({ facts, invest }) {
  const conditions = { invest };
  for (const [key, kind] of Object.entries(conditionKinds)) {
    conditions[key] = facts.filter(f => !f.intent_id && f.kind === kind).toReversed().map(f => ({
      text: f.text, ...((f.source_type === 'inferred' || parse(f.source_refs_json).some(ref => ref.fromAuto)) && { fromAuto: true }),
    }));
  }
  return conditions;
}

export function projectMemory(db, day, { confirm = false, at } = {}) {
  syncMemoryWaits(db, day);
  const { intents, facts, invest } = effectiveMemory(db, day, at);
  const conditions = memoryConditions({ facts, invest });
  const previous = db.kvGet('profile') ?? {};
  const { fromSeed, ...profile } = previous;
  const confirmed = confirm || Boolean(previous.confirmed);
  const next = { ...profile, confirmed, goals: [...new Set(intents.map(i => i.text))],
    hours: invest.hoursPerWeek ?? 0, budget: invest.budgetPerMonth ?? 0,
    have: conditions.have.map(f => f.text), wont: conditions.wont.map(f => f.text),
    meHasContext: facts.some(f => f.kind === 'background') };
  if (fromSeed && !confirmed) next.fromSeed = true;
  if (confirm && !previous.confirmed) db.kvSet('needs_backfill', true);
  if (json(conditions) !== json(db.kvGet('me_conditions'))) db.kvSet('me_conditions', conditions);
  if (json(next) !== json(previous)) db.kvSet('profile', next);
  trackMemoryGap(db, day, { intents, facts, invest });
}

export const recordsNoBottomLine = text => /^(?:(?:没有|无|暂无|没|没有什么)(?:特别的|明确的)?(?:底线|不碰的|不做的)?|没什么不能碰|无限制)$/u.test(memoryKey(text));
const noBottomLineRow = row => row.kind === 'bottom_line' && parse(row.source_refs_json).some(ref => ref.noBottomLine);
export function recordNoBottomLine(db, meta = {}, { intentId = null, validUntil = null } = {}) {
  if (memoryRows(db, 'fact').some(row => row.state === 'active' && row.intent_id === intentId && row.valid_until === validUntil && noBottomLineRow(row))) return;
  saveFact(db, null, { kind: 'bottom_line', text: '没有底线', intentId, validUntil }, { ...meta, refs: [...(meta.refs ?? []), { noBottomLine: true }] });
}

export function migrateMemory(db, profile, day) {
  if (db.kvGet('memory_migrated')) return;
  const conditions = db.kvGet('me_conditions');
  const migration = { by: 'migration', sourceType: 'legacy' };
  const grouped = new Map();
  const abouts = new Map();
  const collect = (map, text, dim) => {
    if (!hasProfileText(text)) return;
    const key = memoryKey(text);
    const row = map.get(key) ?? { text: text.trim(), tags: new Set(), refs: [], updatedAt: null };
    row.tags.add(directionId(dim.id));
    row.refs.push({ dimension: dim.id });
    row.updatedAt ??= dim.updated_at;
    map.set(key, row);
  };
  const dims = db.all('SELECT * FROM me_dimensions WHERE user_id=$user AND lit=1 ORDER BY updated_at DESC,rowid DESC');
  for (const dim of dims) {
    for (const goal of parse(dim.goals_json)) collect(grouped, goal, dim);
    collect(abouts, dim.about, dim);
  }
  for (const text of profile.goals ?? []) {
    if (!hasProfileText(text)) continue;
    const existing = grouped.get(memoryKey(text));
    if (existing) existing.text = text.trim();
    else collect(grouped, text, { id: 'other' });
  }
  // 同文在一个方向是目标、另一个方向是背景时，合并标签。
  for (const [key, entry] of abouts) {
    const intent = grouped.get(key);
    if (intent) {
      for (const tag of entry.tags) intent.tags.add(tag);
      intent.refs.push(...entry.refs);
    } else saveFact(db, null, { kind: 'background', text: entry.text }, { ...migration, refs: entry.refs, updatedAt: entry.updatedAt });
  }
  // 相同时间按旧档案顺序读取。
  for (const { text, tags, refs, updatedAt } of [...grouped.values()].reverse()) {
    saveIntent(db, null, { text, tags: [...tags] }, { ...migration, refs, updatedAt });
  }
  for (const [key, kind] of Object.entries(conditionKinds)) {
    const values = conditions?.[key] ?? profile[key] ?? [];
    const seen = new Set();
    for (const value of values) {
      const text = typeof value === 'string' ? value : value?.text;
      if (key === 'wont' && recordsNoBottomLine(text)) {
        recordNoBottomLine(db, migration);
        continue;
      }
      if (!hasProfileText(text) || seen.has(memoryKey(text))) continue;
      seen.add(memoryKey(text));
      saveFact(db, null, { kind, text: text.trim() }, { ...migration, refs: [{ condition: key, fromAuto: Boolean(value?.fromAuto) }] });
    }
  }
  const learned = new Set();
  for (const value of profile.learned ?? []) {
    if (value.off || !hasProfileText(value.t) || learned.has(memoryKey(value.t))) continue;
    learned.add(memoryKey(value.t));
    saveFact(db, null, { kind: 'preference', text: value.t }, { ...migration, sourceType: 'inferred',
      refs: [{ legacyLearned: true }], evidence: value.e ? [{ quote: value.e }] : [] });
  }
  const invest = {
    ...(profile.hours > 0 && { hoursPerWeek: profile.hours }), ...(profile.budget > 0 && { budgetPerMonth: profile.budget }),
    ...conditions?.invest,
  };
  if (Object.keys(invest).length) {
    db.kvSet('me_conditions', { ...conditions, invest });
    record(db, 'invest', 'invest', 'add', {}, invest, migration);
  }
  if (!db.kvGet('profile') && (profile.fromSeed || Object.keys(profile).length)) db.kvSet('profile', profile);
  db.kvSet('memory_migrated', true);
  projectMemory(db, day);
}

const questions = {
  intent: '最近有什么你想往前推的事？',
  audience: '你做这个东西，最想先帮谁？',
  waitingFor: '还没开始跟踪。出现什么变化时，再来提醒你？',
  blocker: '这件事眼下最难往前走的是哪一步？',
  stage: '这个想法现在走到哪一步了？',
  invest: '平常一周，你大概愿意给这件事留几个小时？',
  bottom_line: '有没有什么你肯定不想碰？',
};

function hasBottomLineAnswer(db, facts, intentId, day) {
  const applies = f => !f.intent_id || f.intent_id === intentId;
  return facts.some(f => f.kind === 'bottom_line' && applies(f)) ||
    memoryRows(db, 'fact').some(row => row.state === 'active' && applies(row) && noBottomLineRow(row) && !expired(row, day, nowIso()));
}

function primaryGap(db, { intents, facts, invest }, day) {
  const main = intents[0];
  let key;
  if (!main) key = 'intent';
  else if (main.stage === '在等') key = !hasProfileText(main.waiting_for) ? 'waitingFor' : null;
  else if (main.mode === 'watch') return null;
  else if (!main.audience && !main.blocker && !main.success && !main.stage &&
    /产品|服务|做内容|创业|客户/u.test(main.text) && !/学|练习|给|面向|帮|自己/u.test(main.text)) key = 'audience';
  else if (!main.blocker && !main.success) key = 'blocker';
  else if (!main.stage && !main.success) key = 'stage';
  else if (invest.hoursPerWeek == null) key = 'invest';
  else if (!hasBottomLineAnswer(db, facts, main.id, day)) key = 'bottom_line';
  return key ? { key, intentId: main?.id ?? null, question: questions[key] } : null;
}

function trackMemoryGap(db, day, memory) {
  const key = 'memory_open_gaps';
  const previous = db.kvGet(key, []);
  const scopedFields = ['audience', 'blocker', 'stage', 'waitingFor', 'bottom_line'];
  const pending = previous.filter(gap => {
    const intent = gap.intentId && memory.intents.find(row => row.id === gap.intentId);
    const filled = gap.key === 'intent' ? memory.intents.length > 0
      : gap.key === 'invest' ? memory.invest.hoursPerWeek != null
      : gap.key === 'bottom_line' ? hasBottomLineAnswer(db, memory.facts, gap.intentId, day) : Boolean(intent?.[gap.key === 'waitingFor' ? 'waiting_for' : gap.key]);
    if (filled) feedback(db, 'memory_gap_filled', 'memory', gap.key, { day, days: Math.max(0, daysBetween(gap.day, day)) });
    return !filled && (!gap.intentId || intent);
  });
  const gap = primaryGap(db, memory, day);
  if (gap) {
    const intentId = scopedFields.includes(gap.key) ? gap.intentId : null;
    if (!pending.some(entry => entry.key === gap.key && entry.intentId === intentId)) pending.push({ key: gap.key, intentId, day });
  }
  if (json(previous) !== json(pending)) db.kvSet(key, pending);
}

function reviewGap(fact) {
  const text = clip(fact.text, 100).replace(/^我\s*/u, '').replace(/[。！？!?]+$/u, '');
  return { key: 'capability_review', intentId: null, factId: fact.id, question: `你之前说${text}，现在还是这样吗？` };
}

export function acknowledgeCapabilityReview(db, factId) {
  const row = requireRow(db, 'fact', factId);
  if (row.review_status === 'due') {
    // 这里只改变问题的展示状态；记忆原句和会话所用版本保持一致。
    db.run("UPDATE me_facts SET review_status='closed' WHERE user_id=$user AND id=?", factId);
  }
}

export function maintainMemoryDay(db, day, now, tz) {
  if (!db.kvGet('memory_migrated')) return;
  const at = now.toISOString();
  db.tx(() => {
    if (db.kvGet('memory_maintenance_day') === day) return;
    for (const row of memoryRows(db, 'fact')) {
      if (!['active', 'pending'].includes(row.state)) continue;
      const changes = {};
      if (expired(row, day, at)) changes.state = 'expired';
      else if (row.state === 'active') {
        if (row.confirm_at && Date.parse(row.confirm_at) <= +now) {
          changes.confirm_at = null;
          changes.confirmed_at = at;
        }
        if (row.capability && row.review_at && !row.review_status && Date.parse(row.review_at) <= +now) {
          changes.review_status = 'due';
        }
      }
      if (Object.keys(changes).length) saveRow(db, 'fact', row, changes, { by: 'system', updatedAt: at, recordedAt: at });
    }

    const earliestHit = shiftDay(day, -13);
    const hits = new Set(db.all(`SELECT json_extract(refs_json,'$.intentId') AS intentId, json_extract(refs_json,'$.lens') AS lens
      FROM cards WHERE user_id=$user AND day BETWEEN ? AND ? AND refs_json IS NOT NULL`, earliestHit, day)
      .filter(row => row.intentId && row.lens).map(row => json([row.intentId, memoryKey(row.lens)])));
    const samples = calibrationSamples(db);
    const inferred = inferredLensFactors(effectiveMemory(db, day, at).facts);
    for (const row of memoryRows(db, 'intent')) {
      if (row.state !== 'active' || row.completed) continue;
      const lenses = parse(row.lenses_json);
      let recovered = false;
      for (const lens of lenses) {
        const introduced = lens.introducedDay ?? dayOf(new Date(row.created_at), tz);
        if (lens.removed || introduced >= earliestHit || hits.has(json([row.id, memoryKey(lens.text)]))) continue;
        if (lens.weight < 1) {
          lens.weight = Math.min(1, +(lens.weight + 0.05).toFixed(4));
          recovered = true;
        } else if (samples.length || inferred.has(row.id)) {
          const adjustment = lensAdjustment(lens, inferred.get(row.id), samples);
          const weight = effectiveLensWeight(lens, adjustment);
          if (weight < 1) {
            // 已恢复的幅度只抵消当时的调权，后续反馈仍能重新调低镜头。
            lens.recoveryBasis = adjustment.basis;
            lens.recoveryCredit = Math.min(1, +(weight + 0.05).toFixed(4)) - lens.weight * adjustment.factor;
            recovered = true;
          }
        }
      }
      if (recovered) {
        // 调权不改变念头的排序和用户最近编辑时间。
        saveRow(db, 'intent', row, { lenses_json: json(lenses) }, { by: 'system', updatedAt: row.updated_at, recordedAt: at });
      }
    }
    projectMemory(db, day, { at });
    invalidateMemory(db);
    db.kvSet('memory_maintenance_day', day);
  });
}

export function memoryView(db, day) {
  const effective = effectiveMemory(db, day);
  const progress = goalProgress(db, day);
  const main = effective.intents[0];
  // 摘要只摘录全局背景，避免把某个目标的资源或约束展示成普遍事实。
  const personal = effective.facts.filter(f => !f.intent_id && ['card', 'background', 'resource'].includes(f.kind));
  const fact = personal.find(f => f.kind === 'card') ?? personal[0];
  const hours = effective.invest.hoursPerWeek;
  const known = [main && clip(main.text, 48), fact && clip(fact.text, 48),
    hours != null && `每周有 ${hours} 小时`].filter(Boolean);
  for (const row of [...personal, ...effective.intents]) {
    const text = clip(row.text, 48);
    if (known.length >= 3) break;
    if (!known.includes(text)) known.push(text);
  }
  const review = effective.facts.find(row => row.review_status === 'due');
  const labels = { add: '新增', update: '更新', retire: '撤回', forget: '清除', lens_remove: '删掉镜头', undo: '撤销' };
  const objects = { intent: '念头', fact: '事实', invest: '投入' };
  return {
    intents: memoryRows(db, 'intent').map(row => ({ ...intentView(row), progress: progress.get(row.id) ?? null })),
    facts: memoryRows(db, 'fact').filter(row => !noBottomLineRow(row)).map(row => factView(row, day)),
    directions: directions.map(d => ({ ...d, intentCount: effective.intents.filter(i => parse(i.tags_json).includes(d.id)).length })),
    know: { known, gap: primaryGap(db, effective, day) ?? (review ? reviewGap(review) : null) },
    revisions: db.all('SELECT * FROM me_revisions WHERE user_id=$user ORDER BY rowid DESC LIMIT 20').map(r => {
      const text = parse(r.after_json)?.text ?? parse(r.before_json)?.text;
      const label = `${labels[r.op]}${r.op === 'lens_remove' ? '' : objects[r.object_type]}`;
      return { id: r.id, objectType: r.object_type, objectId: r.object_id, op: r.op,
        summary: text ? `${label}「${clip(text, 44)}」` : label, sourceType: r.source_type, createdAt: r.created_at,
        undoable: r.op !== 'forget' && !r.undone_by && r.after_json !== null && revisionCurrent(db, r) };
    }),
  };
}

function snapshotTexts(type, snapshots) {
  const fields = type === 'intent' ? ['text', 'audience', 'blocker', 'waiting_for', 'success'] : ['text'];
  return [...new Set(snapshots.flatMap(row => [
    ...fields.map(key => row?.[key]),
    ...parse(row?.lenses_json || '[]').map(l => l.text),
  ]).filter(hasProfileText))].sort((a, b) => b.length - a.length);
}

export function forgetMemory(db, type, id, { field } = {}) {
  const row = memoryRow(db, type, id);
  if (!row) {
    if (db.get("SELECT 1 FROM me_revisions WHERE user_id=$user AND object_type=? AND object_id=? AND op='forget'", type, id)) return;
    throw new UserError('没有这条记忆', 404);
  }
  if (type === 'intent' && !field && row.wait_id) closeMemoryWait(db, row.wait_id, nowIso().slice(0, 10));
  const revisions = db.all('SELECT * FROM me_revisions WHERE user_id=$user AND object_type=? AND object_id=?', type, id);
  const snapshots = [row, ...revisions.flatMap(rev => [parse(rev.before_json), parse(rev.after_json)])].filter(Boolean);
  const column = field === 'waitingFor' ? 'waiting_for' : field === 'tags' ? 'tags_json' : field;
  const texts = field ? [...new Set(snapshots.map(snapshot => snapshot[column]).filter(Boolean))] : snapshotTexts(type, snapshots);
  const refs = snapshots.flatMap(s => parse(s.source_refs_json) ?? []);
  const normalize = text => text.normalize('NFKC').toLowerCase();
  const needles = ['stage', 'tags'].includes(field) ? [] : texts.map(normalize);
  const includes = value => {
    if (typeof value !== 'string') return false;
    const normalized = normalize(value);
    return needles.some(text => text.length < 3 ? normalized.trim() === text : normalized.includes(text));
  };
  // 结构化字段先解析，覆盖带换行或 JSON 转义的原话。
  const matches = value => typeof value === 'string' ? includes(value) :
    Boolean(value && typeof value === 'object' && Object.values(value).some(matches));
  function clean(value) {
    if (typeof value === 'string') return includes(value) ? '' : value;
    if (Array.isArray(value)) return value.filter(v => typeof v !== 'string' || !includes(v)).map(clean);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, clean(v)]));
  }

  if (field) {
    const value = field === 'tags' ? '[]' : null;
    const lenses = parse(row.lenses_json).filter(l => !includes(l.text));
    db.run(`UPDATE me_intents SET ${column}=?,lenses_json=?,source_refs_json='[]',updated_at=?,revision=revision+1 WHERE user_id=$user AND id=?`,
      value, json(lenses), nowIso(), id);
  } else db.run(`DELETE FROM ${tables[type]} WHERE user_id=$user AND id=?`, id);
  db.run('UPDATE me_revisions SET before_json=NULL,after_json=NULL,evidence_json=\'[]\' WHERE user_id=$user AND object_type=? AND object_id=?', type, id);
  if (type === 'intent' && !field) {
    for (const fact of db.all('SELECT * FROM me_facts WHERE user_id=$user AND intent_id=?', id)) {
      // 随目标一并清除局部记忆。解绑定会把它错误地变为全局规则。
      forgetMemory(db, 'fact', fact.id);
    }
  }
  for (const rev of db.all('SELECT * FROM me_revisions WHERE user_id=$user AND (before_json IS NOT NULL OR after_json IS NOT NULL)')) {
    const related = value => value && (matches(value.text) || matches(value.audience) || matches(value.blocker) ||
      matches(value.waiting_for) || matches(value.success) || matches(parse(value.lenses_json || '[]')) ||
      matches(parse(value.source_refs_json || '[]')) || (type === 'intent' && value.intent_id === id));
    if (related(parse(rev.before_json)) || related(parse(rev.after_json)) || matches(parse(rev.evidence_json))) {
      db.run("UPDATE me_revisions SET before_json=NULL,after_json=NULL,evidence_json='[]' WHERE user_id=$user AND id=?", rev.id);
    }
  }
  for (const session of db.all('SELECT * FROM me_dialog_sessions WHERE user_id=$user')) {
    if (refs.some(ref => ref.sessionId === session.id) || matches(parse(session.messages_json)) || matches(parse(session.draft_json)) ||
        matches(parse(session.result_json)) || matches(parse(session.focus_json))) {
      db.run('DELETE FROM me_dialog_sessions WHERE user_id=$user AND id=?', session.id);
    }
  }
  for (const proposal of db.all('SELECT * FROM learned_proposals WHERE user_id=$user')) {
    const fields = ['add_text', 'append_about', 'timeline_title', 'timeline_desc', 'text', 'evidence', 'change_json'];
    if (refs.some(ref => ref.proposalId === proposal.id) || fields.some(key => includes(proposal[key]))) {
      db.run('DELETE FROM learned_proposals WHERE user_id=$user AND id=?', proposal.id);
    }
  }
  for (const dim of db.all('SELECT * FROM me_dimensions WHERE user_id=$user')) {
    const goals = parse(dim.goals_json).filter(text => !includes(text));
    const about = clean(dim.about);
    const summary = clean(dim.summary);
    if (about !== dim.about || summary !== dim.summary || json(goals) !== dim.goals_json) {
      db.run('UPDATE me_dimensions SET about=?,summary=?,goals_json=? WHERE user_id=$user AND id=?', about, summary, json(goals), dim.id);
    }
  }
  for (const event of db.all('SELECT * FROM me_dimension_events WHERE user_id=$user')) {
    const columns = ['added_about', 'added_goal', 'added_summary', 'title', 'detail'];
    if (columns.some(key => includes(event[key]))) {
      db.run(`UPDATE me_dimension_events SET ${columns.map(key => `${key}=?`).join(',')} WHERE user_id=$user AND id=?`,
        ...columns.map(key => clean(event[key])), event.id);
    }
  }

  const portrait = db.kvGet('me_portrait');
  // 旧人设卡的引文只到方向级别，无法定位其余转述的来源。
  if (portrait && (portrait.inputRefs?.includes(id) || matches(portrait) || portrait.lines?.some(line => line.ref === id || !/^[if]\d+$/.test(line.ref)))) db.kvDelete('me_portrait');
  const profile = db.kvGet('profile');
  if (profile?.learned?.some(matches)) db.kvSet('profile', { ...profile, learned: profile.learned.filter(v => !matches(v)) });
  for (const direction of directions) {
    const key = `memory_dimension_summary:${direction.id}`;
    if (includes(db.kvGet(key))) db.kvSet(key, '');
  }
  // 只处理当前用户，旧单机入口使用系统 KV。
  const keys = db.all("SELECT k FROM user_kv WHERE user_id=$user AND (k LIKE 'wont_hits:%' OR k LIKE 'near:%' OR k LIKE 'empty:%')");
  const legacyKeys = db.userId === '__legacy_owner__'
    ? db.all("SELECT k FROM kv WHERE k LIKE 'wont_hits:%' OR k LIKE 'near:%' OR k LIKE 'empty:%'") : [];
  for (const { k } of [...keys, ...legacyKeys]) {
    const value = db.kvGet(k);
    if (k.startsWith('wont_hits:') && value) {
      const counts = Object.fromEntries(Object.entries(value).filter(([text]) => !includes(text)));
      if (json(counts) !== json(value)) db.kvSet(k, counts);
    } else if (matches(value)) db.kvSet(k, clean(value));
  }

  for (const card of db.all('SELECT id,body,refs_json FROM cards WHERE user_id=$user')) {
    const explanation = parse(card.refs_json);
    const body = parse(card.body);
    const linked = type === 'intent' ? explanation?.intentId === id : explanation?.facts?.some(f => f.id === id);
    if (linked) {
      if (type === 'intent') Object.assign(explanation, { intentId: '', intentText: '', lens: '' });
      else explanation.facts = explanation.facts.filter(f => f.id !== id);
      body.fit = [];
    }
    if (linked || matches(explanation) || matches(body)) {
      if (explanation?.intentText && includes(explanation.intentText)) Object.assign(explanation, { intentId: '', intentText: '', lens: '' });
      const scrubbed = clean(explanation);
      if (scrubbed) scrubbed.facts = (scrubbed.facts ?? []).filter(f => f.text);
      db.run('UPDATE cards SET body=?,refs_json=? WHERE user_id=$user AND id=?', json(clean(body)), json(scrubbed), card.id);
    }
  }
  for (const chat of db.all('SELECT * FROM card_chats WHERE user_id=$user')) {
    if ([chat.messages_json, chat.draft_patch_json, chat.presets_json].some(value => matches(parse(value)))) {
      db.run('DELETE FROM card_chats WHERE user_id=$user AND card_id=?', chat.card_id);
    }
  }
  for (const [table, idColumn, columns] of [
    ['decisions', 'card_id', ['reason']],
    ['trials', 'id', ['goal', 'title', 'steps', 'pass', 'stop', 'notes_json']],
    ['waits', 'id', ['title', 'wait_for', 'status', 'ready_items_json', 'missing_items_json']],
    ['ledger', 'id', ['title', 'outcome', 'impact']],
    ['user_shift_states', 'shift_id', ['fate_reason']],
  ]) {
    for (const copy of db.all(`SELECT ${idColumn},${columns.join(',')} FROM ${table} WHERE user_id=$user`)) {
      const original = columns.map(key => copy[key]);
      const sanitized = columns.map(key => ['steps', 'notes_json', 'ready_items_json', 'missing_items_json'].includes(key)
        ? json(clean(parse(copy[key]))) : clean(copy[key]));
      if (json(original) !== json(sanitized)) {
        db.run(`UPDATE ${table} SET ${columns.map(key => `${key}=?`).join(',')} WHERE user_id=$user AND ${idColumn}=?`,
          ...sanitized, copy[idColumn]);
      }
    }
  }
  for (const event of db.all('SELECT id,payload_json FROM feedback_events WHERE user_id=$user')) {
    if (matches(parse(event.payload_json))) db.run("UPDATE feedback_events SET payload_json='{}' WHERE user_id=$user AND id=?", event.id);
  }
  db.run('DELETE FROM llm_cache WHERE user_id=$user');
  if (type === 'intent' && !field) {
    const chosen = new Set(refs.map(ref => ref.shiftId).filter(Boolean));
    const samples = calibrationSamples(db);
    const keep = samples.filter(item => !chosen.has(item.shiftId) && !includes(item.title));
    if (keep.length !== samples.length) db.kvSet('memory_calibration', keep);
  }
  db.kvSet('memory_rejected', rejectedInferences(db).filter(text => !includes(text)));
  db.kvSet('memory_forget_epoch', forgetEpoch(db) + 1);
  invalidateMemory(db);
  record(db, type, id, 'forget', null, null);
}
