// 模型输出的结构。既用来约束模型（结构化输出），也用来在入库前校验。
// 结构化输出不支持数值范围等约束，所以数量上限（例如最多 3 张卡）在代码里另行截断。
import { z } from 'zod';
import { LlmError } from '../llm/index.js';

export const ShiftKind = z.enum(['作品', '能力', '工具', '渠道', '规则']);
export const DimensionId = z.enum(['career', 'interest', 'efficiency', 'finance', 'health', 'growth', 'other']);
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
    throw new LlmError('模型输出不合结构（sift）：缺少 shifts 数组', { code: 'invalid' });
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

export const CardDraft = z.object({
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

export const TranslateOutput = z.object({
  cards: z.array(CardDraft),
  skipped: z.array(z.object({ shiftKey: z.string(), reason: z.string() })),
  waitChecks: z.array(z.object({ waitId: z.string(), hit: z.boolean(), note: z.string() })),
  emptyNote: z.string(),
});

export const RankedTranslateOutput = TranslateOutput.pick({ cards: true, emptyNote: true });

export const RankOutput = TranslateOutput.omit({ cards: true }).extend({
  picks: z.array(z.object({
    shiftKey: z.string(), slot: CardDraft.shape.slot, waitId: z.string(), why: z.string(),
  })),
  wontHits: z.array(z.object({ shiftKey: z.string(), wont: z.string() })),
});

export function parseRankLenient(raw) {
  if (!isObject(raw) || !Array.isArray(raw.picks)) {
    throw new LlmError('模型输出不合结构（rank）：缺少 picks 数组', { code: 'invalid' });
  }
  const entries = (key) => (Array.isArray(raw[key]) ? raw[key] : []).flatMap(entry => {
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
  hours: z.number(),
  budget: z.number(),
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

export const PortraitRef = z.enum([...DimensionId.options, 'have', 'wont', 'limits', 'invest']);
export const PortraitOutput = z.object({
  headline: z.string().trim().min(4).max(60), tags: z.array(z.string().trim().min(1).max(12)).max(4),
  lines: z.array(z.object({ text: fact, ref: PortraitRef })).min(1).max(8),
});

const citation = { text: fact, evidenceIds: z.array(z.string()).min(1).max(5) };
export const LearnOutput = z.object({
  discoveries: z.array(z.discriminatedUnion('targetType', [
    z.object({ ...citation, targetType: z.literal('dimension'), dimId: DimensionId,
      appendAbout: fact.optional(), addGoal: fact.optional(), timelineTitle: fact.optional() }),
    z.object({ ...citation, targetType: z.literal('condition'), condKey: z.enum(['have', 'wont', 'limits']), addText: fact }),
  ])).max(3),
});
