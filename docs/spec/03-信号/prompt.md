# 信号的筛与译

## 筛选

文件为 `server/pipeline/prompts/sift.md`。输入是经过规则筛选的编号、来源、标题、摘要和近七天可续接的预告。外部条目只当资料阅读。无需用户档案。

`server/pipeline/schemas.js` 中的 SiftOutput 接受以下结构。

```ts
{
  shifts: {
    title: string, shift: string, who: string,
    kind: '作品' | '能力' | '工具' | '渠道' | '规则', items: number[],
    stage?: 'formed' | 'emerging', missingEvidence?: string, continues?: string,
    recipe?: { tools: { name: string, role: string }[], effort: string, cost: string }
  }[],
  ignored: { reason: string, items: number[] }[]
}
```

有缺口的一至两条线索可作为 emerging，必须说明还要验证什么。continues 仅可引用提供的同一事件的旧预告。旧输出省略 stage 时入库按 formed 处理。引用使用输入编号；配方取原文片段，详情链接和卡片链接由代码按条目回填。每条输入都应有去向。

ecc 可调整成形判断、五类行动杠杆的边界、弱线索的例子，以及标题和略过理由的语气。改字段或枚举时需同步 Zod、写库逻辑与接口契约。

## 写卡

文件为 `server/pipeline/prompts/translate.md`。translateDay 只传入待译的 formed 变化、可核对配方及证据编号。优先纠偏的变化排在前面。个人区含目标、时间预算、点亮维度的关于你和目标、限制、最近拍板与守候。

TranslateOutput 沿用 v0.1 的 cards、skipped、waitChecks、emptyNote；CardDraft 的 shiftKey 和 signals 编号由程序解析。最多三张，已成卡、略过原因、给用户的建议和实际拍板分别记录。ecc 可调整优先标记与用户当前条件的权衡。
