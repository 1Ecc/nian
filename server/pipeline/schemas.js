// 模型输出的结构。既用来约束模型（结构化输出），也用来在入库前校验。
// 结构化输出不支持数值范围等约束，所以数量上限（例如最多 3 张卡）在代码里另行截断。
import { z } from 'zod';

export const SiftOutput = z.object({
  shifts: z.array(z.object({
    title: z.string(),
    shift: z.string(),
    who: z.string(),
    kind: z.enum(['作品', '能力', '工具', '渠道', '规则']),
    items: z.array(z.number().int()),
  })),
  ignored: z.array(z.object({
    reason: z.string(),
    items: z.array(z.number().int()),
  })),
});

export const CardDraft = z.object({
  shiftKey: z.string(),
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

export const ProfileDraft = z.object({
  goals: z.array(z.string()),
  hours: z.number(),
  budget: z.number(),
  have: z.array(z.string()),
  wont: z.array(z.string()),
  questions: z.array(z.string()),
});
