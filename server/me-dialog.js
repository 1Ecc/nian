import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { z } from 'zod';
import { UserError } from './follow.js';
import { feedback } from './feedback.js';
import { LlmPending } from './llm/index.js';
import { dimension, ensureMe, input, storeConditions, storeDimension, updateMe } from './me.js';
import { ConditionsDraft, DimensionDraft, MeDialogOutput } from './pipeline/schemas.js';
import { nowIso } from './util.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/me-dialog.md', import.meta.url), 'utf8');
const opening = {
  career: ["本职工作里想做出能服众的 AI 突破 / 创新项目", "想往更高岗位、转岗或拓宽职业天花板", "还没想具体，先聊聊我现在的工作状态"],
  interest: ["心里有个一直眼馋想做出来的作品 / 小产品", "想把某个兴趣往副业或内容影响力上试探", "还没想具体，先聊聊我平时真正着迷的事"],
  efficiency: ["想用 AI 重构我每天最烦的重复工作流", "想搭一套趁手的个人知识 / 创作 / 协作工具链", "还没想具体，先聊聊我现在最耗精力的事"],
  finance: ["想找一个靠个人杠杆、低成本试错的新收入来源", "想盯住 AI 带来的新商业红利或资产机会", "还没想具体，先聊聊我目前的财务期待和风险偏好"],
  health: ["想改善作息、睡眠或日常精力续航", "想建立能长期坚持的运动或饮食习惯", "还没想具体，先聊聊我现在身体和精力的状态"],
  growth: ["想借 AI 跨过一项以前觉得门槛很高的硬技能", "想系统拓宽认知视野，打破信息茧房", "还没想具体，先聊聊我最近最想补齐的地方"],
  other: ["心里刚冒出一个说不清归类的新念头", "有一件拖了很久、但总惦记着的事", "还没想具体，先随便聊聊我最近的想法"],
  conditions: ['聊聊现在能投入的时间和预算', '我有了新的技能或资源', '聊聊我的底线和现实限制'],
};
const dialogRequest = z.strictObject({ sessionId: z.string().min(1).optional(), mode: z.enum(['dimension', 'conditions']),
  dimId: z.string().min(1).optional(), message: z.string().trim().min(1).max(4000).optional() });

function session(db, id) {
  const row = db.get('SELECT * FROM me_dialog_sessions WHERE user_id = $user AND id=?', id);
  if (!row) throw new UserError('没有这个对话', 404);
  return { id, mode: row.mode, dimId: row.dim_id, round: row.round, savedRound: row.saved_round,
    messages: JSON.parse(row.messages_json), draft: JSON.parse(row.draft_json), updatedAt: row.updated_at };
}

export async function askModel(llm, req) {
  try {
    return (await llm.json(req)).data;
  } catch (err) {
    if (err instanceof LlmPending) throw new UserError('还在等模型，稍后可继续', 503);
    throw new UserError('模型暂时没有给出可用的结果，请重试', 502);
  }
}

export async function dialog({ db, config, llm, day }, body) {
  const { mode, dimId = null, sessionId, message } = input(dialogRequest, body);
  ensureMe(db, config);
  if ((mode === 'dimension') !== Boolean(dimId)) throw new UserError('请选择与对话模式匹配的维度');
  const context = dimId ? dimension(db, dimId) : db.kvGet('me_conditions');
  const id = sessionId || randomUUID();
  const first = { role: 'assistant', content: dimId ? `关于「${context.name}」，你现在更像哪种状态？` : '最近哪方面的条件变了？',
    options: opening[dimId || 'conditions'] };
  const base = sessionId ? session(db, id) : { mode, dimId, round: 0, savedRound: -1, messages: [first], draft: null };
  if (base.mode !== mode || base.dimId !== dimId) throw new UserError('这个对话属于另一个话题', 409);
  let { round, messages, draft } = base;
  if (message) {
    messages = [...messages, { role: 'user', content: message }];
    const out = await askModel(llm, { day, step: 'me-dialog', model: config.llm.refineModel || config.llm.translateModel,
      system: prompt, effort: 'low', schema: MeDialogOutput,
      user: JSON.stringify({ mode, dimId, context, round: round + 1, draft, messages: messages.slice(-21) }) });
    if (out.draft && !(dimId ? DimensionDraft : ConditionsDraft).safeParse(out.draft).success) throw new UserError('模型草稿与当前话题不匹配', 502);
    draft = out.draft || null;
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

function applyChanges(db, changes) {
  const current = db.kvGet('me_conditions');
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
  storeConditions(db, patch);
}

export function commitDialog({ db, config, day }, body) {
  const { sessionId, draft: override } = input(z.strictObject({ sessionId: z.string().min(1), draft: z.object({}).passthrough().optional() }), body);
  const s = session(db, sessionId);
  if (s.savedRound === s.round) return s;
  const draft = input(s.dimId ? DimensionDraft : ConditionsDraft, override || s.draft);
  updateMe(db, config, () => {
    if (s.dimId) storeDimension(db, s.dimId, draft, { day, kind: 'dialog', title: '聊了聊，记下了你的近况' });
    else applyChanges(db, draft.changes);
    db.run('UPDATE me_dialog_sessions SET saved_round=round,draft_json=?,updated_at=? WHERE user_id = $user AND id=?', JSON.stringify(draft), nowIso(), s.id);
    feedback(db, 'dialog_commit', 'dialog', s.id, { round: s.round, dimId: s.dimId, summary: draft.summary });
  });
  return session(db, s.id);
}
