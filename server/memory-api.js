import { safeText } from './memory-text.js';
import { z } from 'zod';
import { input, updateMe } from './me.js';
import { factKinds, forgetMemory, intentStages, intentStates, recordsNoBottomLine, recordNoBottomLine, removeLens, retireMemory, saveFact, saveIntent, undoRevision } from './memory.js';
import { directionIds } from './memory-directions.js';
import { lensInputs, refreshChangedLenses } from './memory-lenses.js';
import { UserError, undoLearned } from './follow.js';

const text = max => z.string().trim().min(1).max(max).refine(safeText);
const nullableText = z.string().trim().max(300).refine(safeText).transform(v => v || null).nullable().optional();
const intent = z.strictObject({
  text: text(300), stage: z.enum(intentStages).nullable().optional(), audience: nullableText,
  mode: z.enum(['pursue', 'watch']).optional(), priority: z.union([z.literal(0), z.literal(1)]).optional(),
  success: nullableText, completed: z.boolean().optional(),
  blocker: nullableText, waitingFor: nullableText, tags: z.array(z.enum(directionIds)).max(5).optional(),
});
const intentPatch = intent.partial().extend({ state: z.enum(intentStates).optional() });
const validUntil = z.union([z.iso.date(), z.iso.datetime({ offset: true })]).nullable().optional();
const fact = z.strictObject({ kind: z.enum(factKinds), text: text(300), intentId: text(40).nullable().optional(), validUntil });

function checked(schema, body) {
  const patch = input(schema, body);
  if (!Object.keys(patch).length) throw new UserError('请选择要更新的字段');
  return patch;
}

export function mutateMemory(ctx, fn, { confirm = true } = {}) {
  const { db, config, day } = ctx;
  let before;
  updateMe(db, config, () => {
    before = lensInputs(db);
    return fn();
  }, { day, confirm });
  refreshChangedLenses(ctx, before);
}

export function editIntent(ctx, id, body) {
  const patch = checked(id ? intentPatch : intent, body);
  mutateMemory(ctx, () => saveIntent(ctx.db, id, patch, { sourceType: 'said' }));
}

export function editFact(ctx, id, body) {
  const patch = checked(id ? fact.partial() : fact, body);
  mutateMemory(ctx, () => {
    if (!id && patch.kind === 'bottom_line' && recordsNoBottomLine(patch.text)) {
      recordNoBottomLine(ctx.db, {}, patch);
    } else saveFact(ctx.db, id, patch, { sourceType: 'said', day: ctx.day });
  });
}

export function editLens(ctx, id, body) {
  const { text: lens } = input(z.strictObject({ text: text(40) }), body);
  mutateMemory(ctx, () => removeLens(ctx.db, id, lens), { confirm: false });
}

export function removeMemory(ctx, type, id, operation) {
  mutateMemory(ctx, () => (operation === 'forget' ? forgetMemory : retireMemory)(ctx.db, type, id), { confirm: false });
}

export function reverseMemory(ctx, id) {
  mutateMemory(ctx, () => id.startsWith('learn-') ? undoLearned(ctx.db, id) : undoRevision(ctx.db, id), { confirm: false });
}
