import { visibleShifts } from './visibility.js';
import fs from 'node:fs';
import { z } from 'zod';
import { UserError } from './follow.js';
import { cardSnapshot } from './follow-views.js';
import { feedback } from './feedback.js';
import { askModel } from './me-dialog-legacy.js';
import { ensureMe, input } from './me.js';
import { RefineOutput } from './pipeline/schemas.js';
import { getProfile } from './profile.js';
import { effectiveMemory, forgetEpoch, memoryConditions } from './memory.js';
import { cardWhy } from './memory-context.js';
import { nowIso } from './util.js';

const SYSTEM = fs.readFileSync(new URL('./pipeline/prompts/refine.md', import.meta.url), 'utf8');
const presets = {
  cut_4h: '把验证压到 4 小时以内。若当前就低于 4 小时，看看能否缩为 1 小时的最小验证。',
  shift_angle: '换一个更贴合我的目标与条件的切口，保留可验证的核心假设。',
  critique: '挑出最可能失败的假设，明确能当场判断成败的标准。',
  retool: '优先使用我已经有的工具，把需要额外学习或购买的步骤删掉。',
};
const refineInput = z.strictObject({
  message: z.string().trim().max(4000).optional(),
  preset: z.enum(Object.keys(presets)).nullable().optional(),
});
const forgeInput = z.strictObject({ applyPatch: z.boolean().default(true) });

function readCard(db, id) {
  const row = db.get(`SELECT c.*, d.verdict, d.reason, d.decided_at, s.recipe_json FROM cards c
    LEFT JOIN decisions d ON d.card_id = c.id AND d.user_id=c.user_id LEFT JOIN ${visibleShifts} s ON s.id = c.shift_id WHERE c.user_id = $user AND c.id = ?`, id);
  if (!row) throw new UserError('没有这张卡', 404);
  return { row, body: cardSnapshot(row.body) };
}

function ensureEditable(row, body) {
  if (row.verdict || body.tier === 'blueprint' || body.blueprint) throw new UserError('这张卡已拍板或已定稿', 409);
}

function mergePatch(previous, incoming) {
  const patch = { ...previous, ...incoming };
  if (incoming.test) patch.test = { ...previous.test, ...incoming.test };
  return patch;
}

function cardView(row, body) {
  return { id: row.id, shiftId: row.shift_id, ...body, why: cardWhy(row.refs_json, body.slot), decision: row.verdict ? { v: row.verdict, reason: row.reason, at: row.decided_at } : null };
}

const readChat = (db, cardId) => db.get('SELECT * FROM card_chats WHERE user_id = $user AND card_id = ?', cardId);

export async function refineCard({ db, config, llm, day }, id, request) {
  const { message, preset } = input(refineInput, request);
  if (!message && !preset) throw new UserError('请写下想改的地方，或选择一种改法');
  const { row, body } = readCard(db, id);
  ensureEditable(row, body);
  if (llm.live === false && llm.name !== 'manual') throw new UserError('还没接模型，暂时不能改一改', 503);

  ensureMe(db, config, day);
  const epoch = forgetEpoch(db);
  const chat = readChat(db, id);
  const round = (chat?.round ?? 0) + 1;
  const draft = JSON.parse(chat?.draft_patch_json ?? '{}');
  const messages = JSON.parse(chat?.messages_json ?? '[]');
  messages.push({ role: 'user', content: message || presets[preset], ...(preset && { preset }) });
  const out = await askModel(llm, {
    day, step: 'refine', model: config.llm.refineModel || config.llm.translateModel, effort: 'low', maxTokens: 2400, schema: RefineOutput,
    system: SYSTEM,
    user: JSON.stringify({
      cardId: id, card: body, recipe: JSON.parse(row.recipe_json ?? '{}'),
      profile: getProfile(db, config, day), conditions: memoryConditions(effectiveMemory(db, day)), draftPatch: draft, messages,
      presetInstruction: preset ? presets[preset] : null,
    }),
  });
  const parsed = RefineOutput.safeParse(out);
  if (!parsed.success) throw new UserError('模型暂时没有给出可用的结果，请重试', 502);
  const { reply } = parsed.data;
  const draftPatch = mergePatch(draft, parsed.data.draftPatch);
  messages.push({ role: 'assistant', content: reply });
  const usedPresets = new Set(JSON.parse(chat?.presets_json ?? '[]'));
  if (preset) usedPresets.add(preset);

  return db.tx(() => {
    const current = readCard(db, id);
    ensureEditable(current.row, current.body);
    if (forgetEpoch(db) !== epoch || (readChat(db, id)?.round ?? 0) !== round - 1 || current.row.body !== row.body || current.row.created_at !== row.created_at) {
      throw new UserError('卡片或对话已更新，请重新提交', 409);
    }
    db.run(`INSERT INTO card_chats (user_id, card_id, round, messages_json, draft_patch_json, presets_json, updated_at)
      VALUES ($user,?, ?, ?, ?, ?, ?) ON CONFLICT(card_id) DO UPDATE SET round = excluded.round,
      messages_json = excluded.messages_json, draft_patch_json = excluded.draft_patch_json,
      presets_json = excluded.presets_json, updated_at = excluded.updated_at WHERE card_chats.user_id=$user`,
    id, round, JSON.stringify(messages), JSON.stringify(draftPatch), JSON.stringify([...usedPresets]), nowIso());
    return { reply, draftPatch, messages, round, card: cardView(row, body) };
  });
}

function nextSerial(db) {
  let last = db.kvGet('blueprint_serial');
  if (last === null) {
    last = db.get(`WITH serials AS (
      SELECT COALESCE(json_extract(body, '$.serial'), json_extract(body, '$.blueprint.serial')) AS serial FROM cards WHERE user_id=$user
      UNION ALL SELECT serial FROM trials WHERE user_id=$user
      UNION ALL SELECT serial FROM ledger WHERE user_id=$user
    ) SELECT COALESCE(MAX(CAST(substr(serial, 7) AS INTEGER)), 0) AS n FROM serials
      WHERE serial GLOB '#NIAN-[0-9]*' AND substr(serial, 7) NOT GLOB '*[^0-9]*'`).n;
  }
  db.kvSet('blueprint_serial', last + 1);
  return `#NIAN-${String(last + 1).padStart(3, '0')}`;
}

export function forgeCard(db, id, request) {
  const { applyPatch } = input(forgeInput, request);
  return db.tx(() => {
    const { row, body } = readCard(db, id);
    if (body.tier === 'blueprint' && body.blueprint) return cardView(row, body);
    ensureEditable(row, body);
    const chat = readChat(db, id);
    // 保留原始卡片的存储格式，链接清洗由统一的视图做。
    const original = JSON.parse(row.body);
    const draft = applyPatch && chat?.draft_patch_json ? JSON.parse(chat.draft_patch_json) : {};
    const card = mergePatch(original, draft);
    const recipe = card.recipe?.tools ?? JSON.parse(row.recipe_json ?? '{}').tools ?? [];
    const steps = card.test?.steps?.length ? card.test.steps : ['用新方案跑通最小验证'];
    const serial = nextSerial(db);
    card.tier = 'blueprint';
    card.serial = serial;
    card.blueprint = {
      serial, coreBet: card.yours || card.hook || card.title,
      mvpScope: steps.slice(0, 2), nonGoals: ['验证结束前不扩大范围'],
      recipe, steps, passLine: card.test?.pass || '', stopLine: card.test?.stop || '',
    };
    db.run('UPDATE cards SET body = ? WHERE user_id = $user AND id = ?', JSON.stringify(card), id);
    feedback(db, 'forge', 'card', id, { title: card.title, serial });
    if (JSON.parse(chat?.presets_json ?? '[]').includes('cut_4h')
      && !db.get("SELECT 1 FROM feedback_events WHERE user_id = $user AND event_type = 'cut_4h' AND entity_type = 'card' AND entity_id = ?", id)) {
      feedback(db, 'cut_4h', 'card', id, { title: card.title });
    }
    return cardView(row, cardSnapshot(JSON.stringify(card)));
  });
}
