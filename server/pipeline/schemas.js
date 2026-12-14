import { directionIds, legacyDirectionIds } from '../memory-directions.js';
// 模型输出的结构。既用来约束模型（结构化输出），也用来在入库前校验。
// 结构化输出不支持数值范围等约束，所以数量上限（例如最多 3 张卡）在代码里另行截断。
import { z } from 'zod';
import { LlmError } from '../llm/index.js';

export const ShiftKind = z.enum(['作品', '能力', '工具', '渠道', '规则']);
export const DimensionId = z.enum([...new Set([...legacyDirectionIds, ...directionIds])]);
const Recipe = z.object({
  tools: z.array(z.object({ name: z.string(), role: z.string() })),
  effort: z.string(), cost: z.string(),
});
const IgnoredGroup = z.object({ reason: z.string(), items: z.array(z.number().int()) });

export const SiftShiftWire = z.object({
  title: z.string(),
  shift: z.string(),
  who: z.string(),
  kind: ShiftKind,
  stage: z.enum(['formed', 'emerging']).optional(),
  continues: z.string().optional(),
  missingEvidence: z.string().optional(),
  recipe: Recipe.optional(),
  items: z.array(z.number().int()),
});

export const SiftWireOutput = z.object({
  shifts: z.array(SiftShiftWire),
  ignored: z.array(IgnoredGroup).optional(),
});

const kindPattern = new RegExp(ShiftKind.options.join('|'));
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = value => typeof value === 'string' ? value.trim() : '';

function siftIndexes(raw) {
  if (!Array.isArray(raw)) return [];
  const numbers = raw.map(value => {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim()) return Number(value);
    return NaN;
  });
  return [...new Set(numbers.filter(Number.isInteger))];
}

export function parseSiftLenient(raw) {
  if (!isObject(raw) || !Array.isArray(raw.shifts)) {
    throw new LlmError('模型没给出可用的信号归并结果，请稍后再试', { code: 'invalid' });
  }
  const shifts = [];
  for (const entry of raw.shifts) {
    if (!isObject(entry)) continue;
    const title = string(entry.title);
    const shift = string(entry.shift);
    const items = siftIndexes(entry.items);
    if (!title || !shift || !items.length) continue;
    const recipe = Recipe.safeParse(entry.recipe);
    shifts.push({
      title, shift, items, who: string(entry.who),
      kind: string(entry.kind).match(kindPattern)?.[0] || '工具',
      stage: entry.stage === 'emerging' ? 'emerging' : 'formed',
      continues: string(entry.continues),
      missingEvidence: string(entry.missingEvidence),
      ...(recipe.success ? { recipe: recipe.data } : {}),
    });
  }
  const ignored = [];
  for (const group of Array.isArray(raw.ignored) ? raw.ignored : []) {
    if (!isObject(group)) continue;
    const reason = string(group.reason);
    const items = siftIndexes(group.items);
    if (reason && items.length) ignored.push({ reason, items });
  }
  return { data: { shifts, ignored }, dropped: raw.shifts.length - shifts.length };
}

export const SiftOutput = z.object({
  shifts: z.array(SiftShiftWire.refine(
    s => s.stage !== 'emerging' || (s.missingEvidence?.trim() && s.items.length >= 1 && s.items.length <= 2),
    '预告需要一至两条线索与缺失证据说明',
  )),
  ignored: z.array(IgnoredGroup),
});

export const Relation = z.enum(['direct','unblock','leverage','lens','awaken','cross']);
const cardRefs = {
  intentId: z.string().optional(), factIds: z.array(z.string()).optional(),
  relation: Relation.optional(), lens: z.string().optional(),
};
export const CardDraft = z.object({
  ...cardRefs,
  verification: z.object({ hours: z.number().nullable(), yuan: z.number().nullable(), prerequisites: z.array(z.string()) }).optional(),
  waitEvidence: z.array(z.object({ signal: z.number().int(), quote: z.string() })).optional(),
  shiftKey: z.string(),
  slot: z.enum(['main', 'awaken', 'wild']),
  waitId: z.string(),
  ambitionType: z.enum(['altitude', 'depth', 'breadth', 'wildcard', 'avoid']),
  cheaper: z.string(),
  goal: z.string(),
  flag: z.string(),
  title: z.string(),
  hook: z.string(),
  cost: z.string(),
  suggest: z.enum(['try', 'wait', 'pass']),
  suggestWhy: z.string(),
  shift: z.string(),
  yoursTitle: z.string(),
  yours: z.string(),
  fitTitle: z.string(),
  fit: z.array(z.string()),
  test: z.object({
    title: z.string(),
    days: z.number().int(),
    steps: z.array(z.string()),
    pass: z.string(),
    stop: z.string(),
  }),
  against: z.array(z.string()),
  waitFor: z.string(),
  signals: z.array(z.number().int()),
});

const wontHit = z.object({ shiftKey: z.string(), wont: z.string().optional(), factId: z.string().optional(), intentId: z.string().optional() });
export const TranslateOutput = z.object({
  cards: z.array(CardDraft),
  skipped: z.array(z.object({ shiftKey: z.string(), reason: z.string(), reasonCode: z.enum(['over_budget_time', 'no_match']).optional() })),
  waitChecks: z.array(z.object({ waitId: z.string(), hit: z.boolean(), note: z.string(), shiftKey: z.string().optional() })),
  emptyNote: z.string(),
  wontHits: z.array(wontHit).optional(),
});

export const RankedTranslateOutput = TranslateOutput.pick({ cards: true, emptyNote: true, wontHits: true });

export const RankOutput = TranslateOutput.omit({ cards: true }).extend({
  picks: z.array(z.object({
    shiftKey: z.string(), slot: CardDraft.shape.slot, waitId: z.string(), why: z.string(), ...cardRefs,
  })),
  wontHits: z.array(wontHit),
});

export function parseRankLenient(raw) {
  if (!isObject(raw) || !Array.isArray(raw.picks)) {
    throw new LlmError('模型没给出可用的写卡候选，请稍后再试', { code: 'invalid' });
  }
  const entries = (key) => (Array.isArray(raw[key]) ? raw[key] : []).flatMap(entry => {
    if (key === 'picks' && isObject(entry)) {
      // 只清理辅助引用。不能把填坏的念头 ID 改成缺省值。
      entry = { ...entry, lens: string(entry.lens),
        factIds: Array.isArray(entry.factIds) ? entry.factIds.filter(id => typeof id === 'string') : [],
        relation: Relation.safeParse(entry.relation).data };
    }
    const parsed = RankOutput.shape[key].element.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
  return {
    picks: entries('picks'), waitChecks: entries('waitChecks'), skipped: entries('skipped'),
    wontHits: entries('wontHits'), emptyNote: string(raw.emptyNote),
  };
}

const patchText = (max) => z.string().trim().min(1).max(max);
export const RefineOutput = z.object({
  reply: patchText(2000),
  draftPatch: z.object({
    yours: patchText(500).optional(),
    cost: patchText(60).optional(),
    cheaper: z.string().trim().max(200).optional(),
    test: z.object({
      steps: z.array(patchText(120)).min(1).max(5).optional(),
      pass: patchText(160).optional(),
      stop: patchText(160).optional(),
      days: z.number().int().min(1).max(60).optional(),
    }).optional(),
  }),
});

export const ProfileDraft = z.object({
  goals: z.array(z.string()),
  hours: z.number().nullable().optional(),
  budget: z.number().nullable().optional(),
  have: z.array(z.string()),
  wont: z.array(z.string()),
  questions: z.array(z.string()),
});

const fact = z.string().trim().min(1).max(200);
export const DimensionDraft = z.object({
  about: z.string().trim().max(3000), goals: z.array(fact).max(20), summary: z.string().trim().max(240),
});
export const investment = {
  hoursPerWeek: z.number().min(0).max(80).optional(),
  budgetPerMonth: z.number().min(0).max(100000).optional(),
};
const additions = z.array(fact).max(40).optional();
export const ConditionsDraft = z.object({
  summary: fact, changes: z.strictObject({ ...investment, addHave: additions, addWont: additions, addLimit: additions }),
});
export const MeDialogOutput = z.object({
  reply: z.string().trim().min(1).max(2000), options: z.array(fact).length(3),
  draft: z.union([DimensionDraft, ConditionsDraft]).optional(),
});

export const MeDialogOutputV2 = z.strictObject({
  reply: z.string(),
  ask: z.string(),
  options: z.array(z.string()),
  draft: z.array(z.strictObject({
    id: z.string(), field: z.string(), value: z.string(), source: z.string(), quote: z.string(), scope: z.string().optional(),
  })),
  lenses: z.array(z.strictObject({ id: z.string(), items: z.array(z.string()) })),
});

export const PortraitRef = z.string().trim().min(1).max(40);
export const PortraitOutput = z.object({
  headline: z.string().trim().min(4).max(60), tags: z.array(z.string().trim().min(1).max(12)).max(4),
  lines: z.array(z.object({ text: fact, ref: PortraitRef })).min(1).max(8),
});

const citation = { text: fact, evidenceIds: z.array(z.string()).min(1).max(5) };
export const LearnOutput = z.object({
  discoveries: z.array(z.discriminatedUnion('tier', [
    z.strictObject({ ...citation, tier: z.literal('light'), preference: fact.optional(),
      lens: z.strictObject({ intentId: z.string(), text: fact, factor: z.union([z.literal(0.8), z.literal(1.2)]) }).optional() }),
    z.strictObject({ ...citation, tier: z.literal('heavy'), change: z.discriminatedUnion('op', [
      z.strictObject({ op: z.literal('add_intent'), text: fact, direction: z.enum(['works', 'career', 'tools', 'learn', 'far']).optional() }),
      z.strictObject({ op: z.literal('retire_intent'), id: z.string() }),
      z.strictObject({ op: z.literal('update_blocker'), id: z.string(), text: fact }),
      z.strictObject({ op: z.literal('bottom_line'), text: fact }),
      z.strictObject({ op: z.literal('investment'), key: z.enum(['hoursPerWeek', 'budgetPerMonth']), value: z.number() }),
    ]) }),
  ])).max(3),
});

export const LegacyLearnOutput = z.object({
  discoveries: z.array(z.discriminatedUnion('targetType', [
    z.object({ ...citation, targetType: z.literal('dimension'), dimId: DimensionId,
      appendAbout: fact.optional(), addGoal: fact.optional(), timelineTitle: fact.optional() }),
    z.object({ ...citation, targetType: z.literal('condition'), condKey: z.enum(['have', 'wont', 'limits']), addText: fact }),
  ])).max(3),
});
