# 我 · 对话与发现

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
