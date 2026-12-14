# 我 · 对话与发现

> 本页保留旧版说明。当前结构化记忆使用 [目标、记忆、规则与验收](issues/记忆重设计/10-记忆目标规则与验收.md)，首次认识及模型额度见 [ADR-0018](../ADR/0018-memory-and-platform-first-meet.md)。
>
> 2026-12-14（[ADR-0019](../ADR/0019-me-three-blocks-on-memory.md)）：「目标」按五个方向的格子显示，因此主 Prompt `me-dialog.md` 要求每个新念头给一个最贴近的方向标签。从某个方向聊起、说的也是这件事时，用开场方向；聊到别处时按内容另选；实在归不进就不给，由用户在页面上点一个方向。模型没给标签时，后端用开场方向补上。

## 引导式对话

`server/pipeline/prompts/me-dialog.md` 配合 `server/pipeline/schemas.js` 的 MeDialogOutput。首轮采用 PRD 的本地预置选项。之后输入 mode、dimId、当前维度或条件、round、上一份 draft 和近期 messages。用户可选一项或自由输入，每轮回应一个问题，始终给三个选项。

```ts
{
  reply: string, options: [string, string, string],
  draft?: { about: string, goals: string[], summary: string }
        | { summary: string, changes: { hoursPerWeek?: number, budgetPerMonth?: number,
            addHave?: string[], addWont?: string[], addLimit?: string[] } }
}
```

dimension 草稿是完整维度内容，尚无目标时 goals 可为空。conditions 草稿是增量。后端按请求模式再次核对类型，只有用户点击保存后才改档案。ecc 可调整措辞、提问顺序、选项切口和何时给阶段草稿。保存后仍可继续聊。

## 从行动中学习

`server/pipeline/prompts/learn.md` 配合 LearnOutput。输入 me 和 evidence 字典。字典把近期反馈、拍板、对账与捞回的真实记录键映射为可读事实。模型输出 discoveries 数组，每条含 text 和一至五个 evidenceIds，并选择一种目标。

| targetType | 字段与含义 |
|---|---|
| dimension | dimId，appendAbout 或 addGoal，可选 timelineTitle |
| condition | condKey 取 have、wont 或 limits，addText 为新增条目 |

最多三条；无足够依据时可返回空数组。无行为资料时直接返回空结果。后端以原始记录回填 evidence，引用不存在的记录时舍弃该提议；同一目标的同一改动只提一次。确认后产生带来源的条件项或可撤回动态。ecc 可调整采纳证据的门槛、面对矛盾证据的处理和发现的表达方式。

## 小念眼里的你

`server/pipeline/prompts/portrait.md` 配合 PortraitOutput，由 `POST /api/me/portrait` 触发（人设卡菜单「让小念重写这一段」或提示条）。输入只含已点亮维度的 id、名称、摘要、关于你、目标，以及非空的条件项。

```ts
{ headline: string, tags: string[] /* ≤4 */, lines: { text: string, ref: DimensionId | 'have' | 'wont' | 'limits' | 'invest' }[] /* 1–8 */ }
```

后端丢掉引用了未点亮维度或空条件的句子，一句不剩时报 502；没有任何点亮维度时报 409。结果存进 `kv('me_portrait')`，连同依据指纹（点亮维度的三块内容 + 条件）。档案变化后 `me.portrait.stale` 为 true，前端提示重写；从没写过时前端按档案拼一张垫底。模型选用「归纳」用途（`learnModel`）。ecc 可调整定性句的口吻、标签的粒度和句子数量。
