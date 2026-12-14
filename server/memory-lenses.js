import fs from 'node:fs';
import { z } from 'zod';
import { effectiveMemory, forgetEpoch, invalidateMemory, memoryKey, memoryRow, projectMemory, saveIntent } from './memory.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/lenses.md', import.meta.url), 'utf8');
const schema = z.object({ lenses: z.array(z.string().trim().min(4).max(12)).min(3).max(6) });
const generic = /^(?:最新)?(?:ai|人工智能|科技|技术|行业)(?:的)?(?:新进展|进展|动态|趋势|新技术|新工具|新应用)$/iu;
const signature = row => JSON.stringify([row.text, row.stage, row.audience, row.blocker, row.mode].map(memoryKey));
const inFlight = new WeakMap();

export function lensInputs(db) {
  return new Map(db.all("SELECT * FROM me_intents WHERE user_id=$user").map(row => [row.id, signature(row)]));
}

export function refreshChangedLenses(ctx, before) {
  if (!ctx.llm?.live || ctx.llm.supports?.('lenses') === false) return;
  for (const [id, key] of lensInputs(ctx.db)) {
    if (before.get(id) !== key) void generateLenses(ctx, id).catch(() => {});
  }
}

export async function generateLenses({ db, config, llm, day }, intentId) {
  if (!llm?.live || llm.supports?.('lenses') === false) return;
  const row = memoryRow(db, 'intent', intentId);
  if (row?.state !== 'active' || row.completed || row.mode === 'watch') return;
  const key = signature(row);
  const epoch = forgetEpoch(db);
  const running = inFlight.get(db.raw) ?? new Set();
  inFlight.set(db.raw, running);
  const call = JSON.stringify([db.userId, intentId, epoch, key]);
  if (running.has(call)) return;
  running.add(call);
  try {
    const { facts } = effectiveMemory(db, day);
    const { data } = await llm.json({
      day, step: 'lenses', model: config.llm.learnModel || config.llm.translateModel, effort: 'low', maxTokens: 900,
      system: prompt, schema,
      user: JSON.stringify({ intent: { text: row.text, stage: row.stage, audience: row.audience, blocker: row.blocker },
        cards: facts.filter(f => f.kind === 'card' && (!f.intent_id || f.intent_id === intentId)).map(f => f.text).slice(0, 20),
        hardLimits: facts.filter(f => f.strength === 'hard' && (!f.intent_id || f.intent_id === intentId)).map(f => f.text) }),
    });
    return db.tx(() => {
      const current = memoryRow(db, 'intent', intentId);
      if (current?.state !== 'active' || current.completed || current.mode === 'watch' || signature(current) !== key || forgetEpoch(db) !== epoch) return;
      const old = JSON.parse(current.lenses_json);
      const retired = old.filter(l => l.removed || l.weight < 1);
      const byText = new Map(old.map(l => [memoryKey(l.text), l]));
      const lenses = new Map();
      for (const text of data.lenses) {
        const name = memoryKey(text);
        if (generic.test(name.replace(/\s+/gu, ''))) continue;
        lenses.set(name, byText.get(name) ?? { text, weight: 1, removed: false });
      }
      if (!lenses.size) return;
      for (const lens of retired) lenses.set(memoryKey(lens.text), lens);
      saveIntent(db, intentId, { lenses: [...lenses.values()] }, { by: 'system', day });
      projectMemory(db, day);
      invalidateMemory(db);
    });
  } finally {
    running.delete(call);
  }
}
