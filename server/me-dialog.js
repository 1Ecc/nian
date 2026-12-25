import { filler } from './memory-text.js';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { z } from 'zod';
import { UserError } from './follow.js';
import { feedback } from './feedback.js';
import { estimateRequest } from './llm/budget.js';
import { dialog as legacyDialog, commitDialog as commitLegacy } from './me-dialog-legacy.js';
import { applyDraft, canAutoCommit, cancelMessage, editableRow, factFields, focusFields, noMoreQuestions, validateTurn } from './me-dialog-draft.js';
import { input, ensureMe, updateMe } from './me.js';
import { acknowledgeCapabilityReview, effectiveMemory, forgetEpoch, intentView, memoryRow, memoryVersion, memoryView, rejectedInferences } from './memory.js';
import { goalProgress } from './goal-progress.js';
import { directions, directionIds } from './memory-directions.js';
import { FIRST_MEET_RESERVE, beginMeet, settleMeet, releaseWelcome, firstMeetStatus, hasDialogModel, meetModel, welcomeRemaining } from './platform-welcome.js';
import { MeDialogOutputV2 } from './pipeline/schemas.js';
import { notePortraitCorrection, writePortrait } from './me-portrait.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/me-dialog.md', import.meta.url), 'utf8');
const scenes = ['first', 'me', 'gap', 'empty', 'edit', 'import'];
const timeout = 30 * 60 * 1000;
const maxQuestions = { first: 2, me: 2, gap: 1, empty: 1, edit: 1, import: 0 };
const id = z.string().min(1).max(80);
const sessionIdBody = z.strictObject({ sessionId: id });
const request = z.strictObject({
  sessionId: id.optional(), scene: z.enum(scenes).optional(), direction: z.enum(directionIds).nullable().optional(),
  focus: z.strictObject({ key: id, intentId: id.nullable().optional(), factId: id.nullable().optional() }).nullable().optional(),
  portraitLine: z.strictObject({ portraitId: id, index: z.number().int().nonnegative() }).optional(),
  message: z.string().trim().min(1).max(4000).optional(),
});
const commitRequest = sessionIdBody.extend({
  accept: z.array(z.union([id, z.number().int().nonnegative()])).max(64),
  edits: z.record(z.string(), z.union([z.string().max(300), z.number().finite()])).optional(),
});
const facts = Object.fromEntries(Object.entries(factFields).map(([field, kind]) => [kind, field]));
const time = scope => (scope.now?.() ?? new Date()).toISOString();
const busy = () => new UserError('这段对话正在整理或已更新，请重新打开', 409);
const stale = () => new UserError('记忆已在别处更新，请重新打开对话', 409);
const noModel = () => Object.assign(new UserError('接上模型后就能和小念聊，也可以先手动填写', 409), { reason: 'no_model' });
const fallback = '我先整理到这里，你也可以手动补上。';
const firstOpening = '你好，我是小念。每天我会从 AI、开源和产品圈的变化里，挑几件跟你有关的事。\n最近在忙什么？有什么变化想让我帮你留意？说一件就好。';

function rowOf(db, sessionId) {
  const row = db.get('SELECT * FROM me_dialog_sessions WHERE user_id=$user AND id=?', sessionId);
  if (!row) throw new UserError('没有这个对话', 404);
  return row;
}

function sessionOf(row) {
  const result = JSON.parse(row.result_json);
  return { id: row.id, scene: row.scene, direction: row.dim_id, status: row.status, left: row.left,
    platform: Boolean(row.platform), round: row.round, messages: JSON.parse(row.messages_json), focus: JSON.parse(row.focus_json),
    ask: result.ask ?? null, options: result.options ?? [], lenses: result.lenses ?? [], guide: result.guide ?? null,
    autoCommitted: result.autoCommitted ?? [], asked: result.asked ?? [], draft: JSON.parse(row.draft_json) ?? [],
    memoryVersion: row.memory_version, lastActiveAt: row.last_active_at };
}

function view(session, { llm }) {
  const { focus, round, memoryVersion, lastActiveAt, asked, ...publicSession } = session;
  publicSession.draft = session.draft.map(({ row, id, field, label, value, kind, strength, target, scope, scopeName }) =>
    ({ row, id, field, label, value, kind, strength, ...(scope && { scope, scopeName }), ...(target && { target }) }));
  if (hasDialogModel(llm)) publicSession.guide = null;
  return publicSession;
}

export function openDialog(db, at = new Date()) {
  const row = db.get(`SELECT id,scene,last_active_at FROM me_dialog_sessions WHERE user_id=$user
    AND scene IS NOT NULL AND status IN ('open','drafted') ORDER BY last_active_at DESC,rowid DESC LIMIT 1`);
  if (!row) return null;
  return { sessionId: row.id, scene: row.scene, idleMinutes: Math.max(0, Math.floor((+at - Date.parse(row.last_active_at)) / 60000)) };
}

function resolveFocus({ db, day }, scene, focus) {
  if (!['gap', 'empty', 'edit'].includes(scene)) {
    if (focus) throw new UserError('这个入口不用指定记忆');
    return null;
  }
  if (scene !== 'edit') {
    const gap = memoryView(db, day).know.gap;
    focus ??= gap ?? { key: 'intent' };
    if (focus.key === 'capability_review') {
      if (gap?.key !== focus.key || (focus.factId && focus.factId !== gap.factId) || focus.intentId) throw new UserError('这条能力限制已更新', 409);
      return { ...gap, field: '阶段性限制' };
    }
    if (!focusFields[focus.key] || focus.key === 'fact' || focus.factId) throw new UserError('请选择有效的缺口');
    const intentId = focus.intentId ?? (focus.key === gap?.key ? gap.intentId : null);
    const row = intentId && memoryRow(db, 'intent', intentId);
    if ((intentId && (row?.state !== 'active' || row.completed)) || (!intentId && ['audience', 'blocker', 'stage', 'waitingFor'].includes(focus.key))) {
      throw new UserError('没有这个念头', 404);
    }
    const questions = {
      intent: '最近有什么你想往前推的事？',
      audience: row ? `「${row.text}」最想先帮谁？` : '你做这个东西，最想先帮谁？',
      blocker: row ? `「${row.text}」眼下最难往前走的是哪一步？` : '这件事眼下最难往前走的是哪一步？',
      stage: '这个想法现在走到哪一步了？',
      resource: '你现在最方便找谁了解一下真实情况？',
      invest: '平常一周，你大概愿意给这件事留几个小时？',
      hoursPerWeek: '平常一周，你大概愿意给这件事留几个小时？',
      budgetPerMonth: '平常一个月，你大概愿意花多少预算？',
      waitingFor: '什么条件变了，你会愿意再试一次？',
      bottom_line: '有没有什么你肯定不想碰？',
    };
    return { key: focus.key, intentId, field: focusFields[focus.key], question: questions[focus.key] };
  }
  const intentId = focus?.intentId ?? null;
  const factId = focus?.factId ?? null;
  if ((intentId && factId) || (intentId && !memoryRow(db, 'intent', intentId)) || (factId && !memoryRow(db, 'fact', factId))) {
    throw new UserError('没有这条记忆', 404);
  }
  return { key: focus?.key ?? 'intent', intentId, factId, field: '指代', question: '这条哪里说得不对？你可以直接改，也可以让我忘掉。' };
}

function opening(scene, direction, focus) {
  const entry = directions.find(d => d.id === direction);
  const content = scene === 'first' ? firstOpening : scene === 'empty' ?
    `今天没挑到特别合适的。还有一件事我没弄清楚。${focus.question}` :
    focus?.question ?? entry?.opening ?? '最近有什么新念头，或者哪件事跟以前不一样了？';
  return { id: 'a1', role: 'assistant', content, ...(scene === 'me' && entry && { options: entry.options }) };
}

function makeSession(scope, { scene, direction = null, focus, message }) {
  const { db, llm } = scope;
  const platform = scene === 'first' && !hasDialogModel(llm);
  if (platform) {
    const meet = db.kvGet('first_meet');
    const existing = meet ? db.get(`SELECT * FROM me_dialog_sessions WHERE user_id=$user AND id=? AND status IN ('open','drafted')`, meet.sessionId) :
      db.get(`SELECT * FROM me_dialog_sessions WHERE user_id=$user AND scene='first' AND platform=1 AND status='open' ORDER BY rowid DESC LIMIT 1`);
    if (existing && (meet || firstMeetStatus(scope).eligible)) return existing;
    if (!firstMeetStatus(scope).eligible) throw noModel();
  } else if (!hasDialogModel(llm)) throw noModel();
  const resolved = resolveFocus(scope, scene, focus);
  const first = opening(scene, direction, resolved);
  const messages = scene === 'import' || (scene === 'empty' && message) ? [] : [first];
  const sessionId = randomUUID();
  const at = time(scope);
  db.run(`INSERT INTO me_dialog_sessions (user_id,id,mode,dim_id,scene,focus_json,left,platform,status,memory_version,
    last_active_at,messages_json,draft_json,result_json,updated_at) VALUES ($user,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  sessionId, 'v2', direction, scene, JSON.stringify(resolved), maxQuestions[scene], Number(platform), 'open', memoryVersion(db),
  at, JSON.stringify(messages), '[]', JSON.stringify({ options: first.options }), at);
  if (resolved?.key === 'capability_review') acknowledgeCapabilityReview(db, resolved.factId);
  if (scene === 'first' && !db.get("SELECT 1 FROM feedback_events WHERE user_id=$user AND event_type='memory_first_started'")) {
    feedback(db, 'memory_first_started', 'memory', sessionId, { day: scope.day });
  }
  return rowOf(db, sessionId);
}

function modelPayload({ db, day }, s, left, importText) {
  const memory = effectiveMemory(db, day);
  const progress = goalProgress(db, day);
  return {
    scene: s.scene, draft: s.draft.map(({ id, field, value }) => ({ id, field, value })), direction: directions.find(d => d.id === s.direction)?.name ?? null, day, left,
    focus: s.focus ? { id: s.focus.intentId ?? s.focus.factId, field: s.focus.field, question: s.focus.question } : null,
    memory: {
      intents: memory.intents.map(row => {
        const i = intentView(row);
        return { id: i.id, 念头: i.text, 阶段: i.stage, 给谁: i.audience, 卡点: i.blocker, 在等: i.waitingFor,
          意愿: i.mode === 'watch' ? '先看看' : '想推进', ...(i.priority && { 优先: '这件优先' }),
          ...(i.success && { 成功标准: i.success }), ...(progress.has(i.id) && { 进展: progress.get(i.id).text }),
          标签: directions.filter(d => i.tags.includes(d.id)).map(d => d.name), 镜头: i.lenses.map(l => l.text) };
      }),
      facts: memory.facts.map(f => ({ id: f.id, field: facts[f.kind], value: f.text, strength: f.strength, ...(f.intent_id && { scope: f.intent_id }) })),
      invest: memory.invest,
    },
    rejected: rejectedInferences(db, 10),
    messages: importText ? [{ id: 'u1', role: 'user', content: importText }] : s.messages,
  };
}

function parseTurn(raw) {
  if (!Array.isArray(raw?.draft) || !Array.isArray(raw?.lenses)) return MeDialogOutputV2.parse(raw);
  const clean = key => raw[key].filter(row => {
    const parsed = MeDialogOutputV2.shape[key].element.safeParse(row);
    if (!parsed.success) console.warn('对话略过格式错误的行', key, parsed.error.issues.map(i => i.path));
    return parsed.success;
  });
  return MeDialogOutputV2.parse({ ...raw, draft: clean('draft'), lenses: clean('lenses') });
}

function modelRequest({ config, day }, payload, maxTokens, validation) {
  return { day, step: 'me-dialog', model: config.llm.refineModel || config.llm.translateModel,
    system: prompt, effort: 'low', maxTokens, schema: MeDialogOutputV2, parse: parseTurn, retryFormat: false, skipCache: true,
    user: JSON.stringify(validation ? { ...payload, validation } : payload) };
}

async function modelTurn(scope, s, force, importText) {
  const { db, config } = scope;
  const latest = s.messages.findLast(m => m.role === 'user');
  if (latest && cancelMessage.test(latest.content)) return { cancelled: true, reply: '好，这次不用记。', ask: '', options: [], draft: [], lenses: [] };
  const platform = s.platform && !hasDialogModel(scope.llm);
  if (s.scene === 'first' && !force && latest && filler(latest.content) && s.left) {
    const ask = s.asked.includes('念头') ? '背景' : '念头';
    return { left: s.left, ask, draft: s.draft, lenses: s.lenses, options: [],
      reply: ask === '念头' ? '最近有什么事想省点时间？' : '那从日常聊起吧，你平时主要忙什么？' };
  }
  if (s.scene === 'first' && !s.draft.length && s.messages.filter(m => m.role === 'user').every(m => filler(m.content))) {
    return { reply: '这次先不记，想好了可以再聊。', ask: '', options: [], draft: [], lenses: [], left: 0 };
  }
  let left = force || (latest && noMoreQuestions(latest.content)) ? 0 : s.left;
  let maxTokens = platform ? 900 : 2200;
  if (platform) {
    const estimate = estimateRequest(modelRequest(scope, modelPayload(scope, s, 0, importText), maxTokens));
    const used = db.kvGet('first_meet')?.tokens ?? 0;
    // Leave room for a final pass and the first portrait. Actual usage is charged to the shared hard cap.
    if (used + 3400 >= FIRST_MEET_RESERVE || welcomeRemaining(db, config) < estimate + 4800) left = 0;
    if (left) maxTokens = 760;
  }
  const payload = modelPayload(scope, s, left, importText);
  const llm = platform ? meetModel(scope, s.id) : scope.llm;
  const checked = { ...scope, ...s, left, importText, rejected: payload.rejected, messages: payload.messages };
  let validation;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const req = modelRequest(scope, payload, maxTokens, validation);
      const out = parseTurn((await llm.json(req)).data);
      const result = validateTurn(out, checked);
      if (!result.issue) return { ...result, left };
      if (attempt && !result.ask && !result.draft.length && !result.options.length && !/[？?]\s*$/u.test(result.reply)) {
        return { ...result, left };
      }
      checked.draft = result.draft;
      checked.lenses = result.lenses;
      validation = result.issue + '。只返回修正后的完整 JSON。';
    } catch (err) {
      if (err.code === 'token_budget' || err.code === 'daily_token_budget' || err.status === 409) break;
      validation = err instanceof UserError && err.status === 400
        ? `上次输出未通过校验：${err.message}。只返回修正后的完整 JSON。`
        : '请按结构返回完整 JSON，reply 为非空短句，ask 为字段名或空字符串，options、draft、lenses 都是数组。';
    }
  }
  return { reply: fallback, ask: '', options: [], draft: checked.draft, lenses: checked.lenses, left: 0, failed: true };
}

function resultOf(s) {
  const { ask, options, lenses, guide, autoCommitted, asked } = s;
  return JSON.stringify({ ask, options, lenses, guide, autoCommitted, asked });
}

function saveSession(scope, s, { saved = false, scrub = false } = {}) {
  const { db } = scope;
  const at = time(scope);
  const data = [s.status, s.left, s.round, saved ? s.round : -1, JSON.stringify(s.messages), JSON.stringify(s.draft),
    resultOf(s), s.memoryVersion, at, at];
  const result = db.run(`UPDATE me_dialog_sessions SET status=?,left=?,round=?,saved_round=?,messages_json=?,draft_json=?,result_json=?,
    memory_version=?,last_active_at=?,updated_at=?,turn_token=NULL WHERE user_id=$user AND id=?`, ...data, s.id);
  if (scrub && !result.changes) {
    db.run(`INSERT INTO me_dialog_sessions (user_id,id,mode,scene,dim_id,focus_json,platform,status,left,round,saved_round,messages_json,
      draft_json,result_json,memory_version,last_active_at,updated_at) VALUES ($user,?,'v2',?,?,'null',?,?,?,?,?,?,?,?,?,?,?)`,
    s.id, s.scene, s.direction, Number(s.platform), ...data);
  }
}

function claimTurn(scope, row, { message, force = false, importText } = {}) {
  const { db } = scope;
  const s = sessionOf(row);
  if (s.status !== 'open') {
    if (force || !message) return { s };
    throw busy();
  }
  const inactive = Date.parse(time(scope)) - Date.parse(s.lastActiveAt) >= timeout;
  if (!message && !force && !importText) return { s };
  if (row.turn_token && !inactive && (!force || row.turn_token.startsWith('finish:'))) throw busy();
  if (message && inactive) throw new UserError('这段对话已超过 30 分钟，请先收尾', 409);
  const previous = s.messages.at(-1);
  if (message) {
    const userId = 'u' + (s.messages.filter(m => m.role === 'user').length + 1);
    s.messages.push({ id: userId, role: 'user', content: message });
  }
  const needsFinish = force && s.messages.some(m => m.role === 'user') && (previous?.role === 'user' || s.ask);
  const turn = Boolean(message || importText || needsFinish);
  if (!turn) {
    if (force) {
      s.status = 'finished';
      s.left = 0;
      s.ask = null;
      s.options = [];
      saveSession(scope, s);
    }
    return { s };
  }
  const platform = s.platform && !hasDialogModel(scope.llm);
  if (!platform && !hasDialogModel(scope.llm) && !force) throw noModel();
  if (platform && !db.kvGet('first_meet') && !cancelMessage.test(message ?? '')) {
    if (!firstMeetStatus(scope).eligible) throw noModel();
    beginMeet(db, s.id, scope.day);
  }
  const token = (force ? 'finish:' : '') + randomUUID();
  const at = time(scope);
  db.run('UPDATE me_dialog_sessions SET messages_json=?,round=round+1,turn_token=?,last_active_at=?,updated_at=? WHERE user_id=$user AND id=?',
    JSON.stringify(s.messages), token, at, at, s.id);
  return { s: { ...s, round: s.round + 1 }, token, epoch: forgetEpoch(db) };
}

function releaseEmptyMeet(db, sessionId) {
  const meet = db.kvGet('first_meet');
  if (meet?.sessionId !== sessionId) return;
  db.kvDelete('first_meet');
  releaseWelcome(db, meet.day, db.kvGet('first_round')?.day !== meet.day);
}

async function finishTurn(scope, claim, { force, importText } = {}) {
  const { db, config, day } = scope;
  const { s, token, epoch } = claim;
  if (!token) return view(s, scope);
  let out;
  try { out = await modelTurn(scope, s, force, importText); }
  catch { out = { reply: fallback, ask: '', options: [], draft: s.draft, lenses: s.lenses, left: 0, failed: true }; }
  return updateMe(db, config, () => {
    const current = rowOf(db, s.id);
    if (current.status !== 'open' || current.round !== s.round || current.turn_token !== token) throw busy();
    settleMeet(db, s.id, epoch === forgetEpoch(db) && !out.failed && Boolean(out.ask || out.draft.length));
    if (!out.ask && !out.draft.length && !s.draft.length) releaseEmptyMeet(db, s.id);
    if (epoch !== forgetEpoch(db)) {
      s.messages = []; s.status = 'cancelled'; s.left = 0; s.ask = null; s.options = []; s.draft = []; s.lenses = [];
      saveSession(scope, s);
      return view(s, scope);
    }
    s.options = out.options;
    s.ask = out.ask || null;
    s.left = out.ask ? out.left - 1 : 0;
    if (out.ask) s.asked.push(out.ask);
    s.messages.push({ id: 'a' + (s.messages.filter(m => m.role === 'assistant').length + 1), role: 'assistant',
      content: out.reply, ...(out.options.length && { options: out.options }) });
    s.draft = out.draft.map((r, i) => ({ ...r, row: `${s.round}:${i + 1}` }));
    s.lenses = out.lenses;
    s.status = out.cancelled ? 'cancelled' : out.ask ? 'open' : s.draft.length ? 'drafted' : 'finished';
    if (db.kvGet('first_meet')?.sessionId === s.id && !out.failed && !out.ask && !out.cancelled && s.platform && (out.left === 0 || force) && !hasDialogModel(scope.llm)) s.guide = 'connect_model';
    if (!out.failed && s.memoryVersion === memoryVersion(db) && canAutoCommit(db, s, out, day)) {
      const [r] = s.draft;
      applyDraft(db, s, s.draft, [], day);
      const revision = db.get('SELECT id FROM me_revisions WHERE user_id=$user ORDER BY rowid DESC LIMIT 1');
      s.autoCommitted = [{ revisionId: revision.id, summary: `${r.label} ${r.value}` }];
      s.draft = [];
      s.status = 'finished';
      s.memoryVersion = memoryVersion(db);
      s.messages.at(-1).content = `先记下了，${r.label}是${r.value}。`;
    }
    saveSession(scope, s);
    return view(s, scope);
  }, { day, confirm: false });
}

export async function dialog(scope, body) {
  if (body?.mode) return legacyDialog(scope, body);
  const req = input(request, body);
  if (req.scene === 'import') throw new UserError('请使用粘贴导入入口');
  if (req.portraitLine && (req.scene !== 'edit' || req.sessionId)) throw new UserError('请选择人设卡的纠正入口');
  ensureMe(scope.db, scope.config, scope.day);
  if (req.portraitLine) {
    const focus = resolveFocus(scope, 'edit', req.focus);
    notePortraitCorrection(scope.db, req.portraitLine, focus.intentId ?? focus.factId);
  }
  const claim = scope.db.tx(() => {
    if (!req.sessionId && !req.scene) throw new UserError('请选择对话入口');
    const row = req.sessionId ? rowOf(scope.db, req.sessionId) : makeSession(scope, req);
    if (!row.scene || (req.scene && row.scene !== req.scene) || (req.direction && row.dim_id !== req.direction) ||
        (req.sessionId && req.focus && ['intentId', 'factId', 'key'].some(key => req.focus[key] != null && req.focus[key] !== JSON.parse(row.focus_json)?.[key]))) {
      throw new UserError('这个对话属于另一个话题', 409);
    }
    return claimTurn(scope, row, req);
  });
  return finishTurn(scope, claim);
}

export async function finishDialog(scope, body) {
  const { db } = scope;
  const { sessionId } = input(sessionIdBody, body);
  const claim = db.tx(() => {
    const row = rowOf(db, sessionId);
    if (!row.scene) throw new UserError('旧对话请按原方式提交', 409);
    return claimTurn(scope, row, { force: true });
  });
  return finishTurn(scope, claim, { force: true });
}

export function cancelDialog(scope, body) {
  const { db } = scope;
  const { sessionId } = input(sessionIdBody, body);
  return db.tx(() => {
    const row = rowOf(db, sessionId);
    if (!row.scene) throw new UserError('旧对话请按原方式提交', 409);
    const s = sessionOf(row);
    if (s.status !== 'committed' && !s.autoCommitted.length) {
      settleMeet(db, s.id, false);
      if (s.status === 'open' && !s.draft.length) releaseEmptyMeet(db, s.id);
      Object.assign(s, { status: 'cancelled', left: 0, ask: null, options: [], draft: [], lenses: [], guide: null });
      saveSession(scope, s);
    }
    return view(s, scope);
  });
}

function selectedRows(s, accept, edits) {
  const lookup = new Map(s.draft.flatMap((r, i) => [[r.row, r], [String(i), r]]));
  for (const [id, rows] of Map.groupBy(s.draft, r => r.id)) {
    if (rows.length === 1) lookup.set(id, rows[0]);
  }
  if ([...accept, ...Object.keys(edits)].some(key => !lookup.has(String(key)))) throw new UserError('草稿条目已更新，请重新打开', 409);
  const wanted = new Set(accept.map(key => lookup.get(String(key)).row));
  const byRow = new Map(Object.entries(edits).map(([key, value]) => [lookup.get(key).row, String(value)]));
  return s.draft.filter(r => wanted.has(r.row)).map(r => byRow.has(r.row) && byRow.get(r.row) !== r.value
    ? editableRow(r, byRow.get(r.row), s.day, s.direction) : r);
}

export async function commitDialog(scope, body) {
  const { db, config, day } = scope;
  if (typeof body?.sessionId === 'string' && !rowOf(db, body.sessionId).scene) return commitLegacy(scope, body);
  const { sessionId, accept, edits = {} } = input(commitRequest, body);
  let portrait = false;
  const session = updateMe(db, config, () => {
    const row = rowOf(db, sessionId);
    const s = sessionOf(row);
    if (s.status === 'committed') return s;
    if (s.status !== 'drafted' || row.turn_token || row.saved_round === row.round) throw busy();
    if (s.memoryVersion !== memoryVersion(db)) throw stale();
    const selected = selectedRows({ ...s, day }, accept, edits);
    const forgotten = selected.some(r => r.kind === 'forget');
    if (forgotten && selected.length !== 1) throw new UserError('请单独勾选一条要彻底忘掉的记忆', 409);
    if (selected.length && s.platform && !db.kvGet('first_meet')) {
      if (!firstMeetStatus(scope).eligible) throw noModel();
      beginMeet(db, s.id, day);
      settleMeet(db, s.id, true);
    }
    applyDraft(db, s, selected, s.lenses, day);
    s.status = 'committed';
    s.memoryVersion = memoryVersion(db);
    s.draft = [];
    if (forgotten) {
      s.messages = [];
      s.lenses = [];
    }
    saveSession(scope, s, { saved: true, scrub: forgotten });
    if (s.scene === 'first' && selected.length &&
      !db.get("SELECT 1 FROM feedback_events WHERE user_id=$user AND event_type='memory_first_completed'")) {
      feedback(db, 'memory_first_completed', 'memory', s.id, { day, questions: s.asked.length });
    }
    portrait = s.scene === 'first' && selected.length > 0 && !db.kvGet('me_portrait');
    return s;
  }, { day, confirm: accept.length > 0 });
  if (portrait) {
    try {
      const llm = session.platform && !hasDialogModel(scope.llm) ? meetModel(scope, session.id) : scope.llm;
      await writePortrait({ ...scope, llm });
    } catch { /* A portrait failure must not affect the committed memory. */ }
  }
  return view(session, scope);
}

export async function importDialog(scope, body) {
  const { text } = input(z.strictObject({ text: z.string().trim().min(1).max(8000) }), body);
  if (!hasDialogModel(scope.llm)) throw noModel();
  ensureMe(scope.db, scope.config, scope.day);
  const claim = scope.db.tx(() => claimTurn(scope, makeSession(scope, { scene: 'import' }), { importText: text }));
  return finishTurn(scope, claim, { force: true, importText: text });
}
