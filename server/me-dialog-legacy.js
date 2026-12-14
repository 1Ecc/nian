import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { z } from 'zod';
import { UserError } from './follow.js';
import { feedback } from './feedback.js';
import { LlmPending } from './llm/index.js';
import { cleanDimensionDraft, dimension, ensureMe, input, storeConditions, storeDimension, updateMe } from './me.js';
import { ConditionsDraft, DimensionDraft, MeDialogOutput } from './pipeline/schemas.js';
import { effectiveMemory, factView, forgetEpoch, intentView, memoryConditions } from './memory.js';
import { directionId, directions } from './memory-directions.js';
import { lensInputs, refreshChangedLenses } from './memory-lenses.js';
import { nowIso } from './util.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/me-dialog-legacy.md', import.meta.url), 'utf8');
const conditionOptions = ['聊聊现在能投入的时间和预算', '我有了新的技能或资源', '聊聊我的底线和现实限制'];
const dialogRequest = z.strictObject({ sessionId: z.string().min(1).optional(), mode: z.enum(['dimension', 'conditions']),
  dimId: z.string().min(1).optional(), message: z.string().trim().min(1).max(4000).optional() });

function session(db, id) {
  const row = db.get('SELECT * FROM me_dialog_sessions WHERE user_id = $user AND id=?', id);
  if (!row) throw new UserError('没有这个对话', 404);
  const draft = JSON.parse(row.draft_json);
  return { id, mode: row.mode, dimId: row.dim_id, round: row.round, savedRound: row.saved_round,
    messages: JSON.parse(row.messages_json), draft: row.dim_id && draft ? cleanDimensionDraft(draft) : draft, updatedAt: row.updated_at };
}

export async function askModel(llm, req) {
  try {
    return (await llm.json(req)).data;
  } catch (err) {
    if (err.code === 'daily_token_budget') throw new UserError(err.message, 429);
    if (err instanceof LlmPending) throw new UserError('还在等模型，稍后可继续', 503);
    throw new UserError('模型暂时没有给出可用的结果，请重试', 502);
  }
}

export async function dialog({ db, config, llm, day }, body) {
  const { mode, dimId = null, sessionId, message } = input(dialogRequest, body);
  ensureMe(db, config, day);
  if ((mode === 'dimension') !== Boolean(dimId)) throw new UserError('请选择与对话模式匹配的维度');
  const memory = effectiveMemory(db, day);
  const context = dimId ? dimension(db, dimId, day) : memoryConditions(memory);
  const entry = directions.find(d => d.id === directionId(dimId));
  const epoch = forgetEpoch(db);
  const id = sessionId || randomUUID();
  const first = { role: 'assistant', content: entry?.opening ?? '最近哪方面的条件变了？',
    options: entry?.options ?? conditionOptions };
  const base = sessionId ? session(db, id) : { mode, dimId, round: 0, savedRound: -1, messages: [first], draft: null };
  if (base.mode !== mode || base.dimId !== dimId) throw new UserError('这个对话属于另一个话题', 409);
  let { round, messages, draft } = base;
  if (message) {
    messages = [...messages, { role: 'user', content: message }];
    const out = await askModel(llm, { day, step: 'me-dialog', model: config.llm.refineModel || config.llm.translateModel,
      system: prompt, effort: 'low', maxTokens: 2200, schema: MeDialogOutput,
      user: JSON.stringify({ mode, dimId, context, round: round + 1, draft, messages: messages.slice(-21),
        memory: { intents: memory.intents.map(intentView), facts: memory.facts.map(f => factView(f, day)) } }) });
    if (forgetEpoch(db) !== epoch) throw new UserError('记忆已更新，请重新打开对话', 409);
    const parsed = out.draft && (dimId ? DimensionDraft : ConditionsDraft).safeParse(out.draft);
    if (parsed && !parsed.success) throw new UserError('模型草稿与当前话题不匹配', 502);
    draft = parsed ? (dimId ? cleanDimensionDraft(parsed.data) : parsed.data) : null;
    messages.push({ role: 'assistant', content: out.reply, options: out.options });
    round++;
  }
  if (!sessionId) {
    db.run('INSERT INTO me_dialog_sessions (user_id, id,mode,dim_id,round,messages_json,draft_json,updated_at) VALUES ($user,?,?,?,?,?,?,?)',
      id, mode, dimId, round, JSON.stringify(messages), JSON.stringify(draft), nowIso());
  } else if (message) {
    const updated = db.run('UPDATE me_dialog_sessions SET round=?,messages_json=?,draft_json=?,updated_at=? WHERE user_id = $user AND id=? AND round=? AND saved_round=?',
      round, JSON.stringify(messages), JSON.stringify(draft), nowIso(), id, base.round, base.savedRound);
    if (!updated.changes) throw new UserError('对话已更新，请重新打开', 409);
  }
  return session(db, id);
}

function applyChanges(db, day, changes, refs) {
  const current = memoryConditions(effectiveMemory(db, day));
  const patch = {};
  for (const [field, key] of [['addHave', 'have'], ['addWont', 'wont'], ['addLimit', 'limits']]) {
    if (changes[field]?.length) {
      const newText = [...new Set(changes[field])].filter(t => !current[key].some(v => v.text === t));
      patch[key] = [...current[key], ...newText];
    }
  }
  const invest = {};
  for (const key of ['hoursPerWeek', 'budgetPerMonth']) if (changes[key] !== undefined) invest[key] = changes[key];
  if (Object.keys(invest).length) patch.invest = invest;
  if (Object.keys(patch).length) storeConditions(db, patch, { by: 'dialog', refs, evidence: refs });
}

export function commitDialog({ db, config, day, llm }, body) {
  const { sessionId, draft: override } = input(z.strictObject({ sessionId: z.string().min(1), draft: z.object({}).passthrough().optional() }), body);
  const s = session(db, sessionId);
  if (s.savedRound === s.round) return s;
  const draft = s.dimId ? cleanDimensionDraft(input(DimensionDraft, override || s.draft)) : input(ConditionsDraft, override || s.draft);
  const before = lensInputs(db);
  const refs = [{ sessionId: s.id, round: s.round }];
  updateMe(db, config, () => {
    if (s.dimId) storeDimension(db, s.dimId, draft, { day, kind: 'dialog', title: '聊了聊，记下了你的近况', refs });
    else applyChanges(db, day, draft.changes, refs);
    db.run('UPDATE me_dialog_sessions SET saved_round=round,draft_json=?,updated_at=? WHERE user_id = $user AND id=?', JSON.stringify(draft), nowIso(), s.id);
    feedback(db, 'dialog_commit', 'dialog', s.id, { round: s.round, dimId: s.dimId, summary: draft.summary });
  }, { day });
  refreshChangedLenses({ db, config, day, llm }, before);
  return session(db, s.id);
}
