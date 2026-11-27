# 今日写卡 Prompt 与输出规范（v2.2）

## 文件与位置

- 提示词：`server/pipeline/prompts/translate.md`
- 结构化输出 Schema：`server/pipeline/schemas.js`（`CardDraft` / `TranslateOutput`）
- 编排与入库校验：`server/pipeline/translate.js`

## 提示词调整要点

1. **品牌称呼统一**：首句将“拍板”改为“小念”。
2. **三类卡槽位规则**：
   - **主卡（`slot: "main"`）**：每天最多 3 张，按目标对齐度、验证成本与时效性筛选。
   - **破圈野卡（`slot: "wild"`）**：可选，最多 1 张，**不占这 3 张主卡名额**；用于打破视野边界的跨界启发，必须将 `ambitionType` 设为 `"wildcard"`。
   - **叫醒卡（`slot: "awaken"`）**：当 `waitChecks` 判定某条「在等」守候条件命中（`hit: true`）时，为该 `waitId` 写一张叫醒卡，**不占 3 张主卡名额**（每天最多 2 张），将 `waitId` 原样填入字段；非叫醒卡 `waitId` 填空字符串 `""`。
3. **卡面文案与新字段要求**：
   - `title`：仍写**用户的版本**（一句话、动词开头、不超过 24 字），让前端能直接作为大标题展示。
   - `ambitionType`：明确标注五选一：`altitude`（抬高抽象层级/破局）、`depth`（单人打穿专业壁垒）、`breadth`（跨界能力组合）、`wildcard`（破圈野卡）、`avoid`（避坑、明确建议不做）。
   - `cheaper`：时间或预算紧张时的更省降级做法（如先用 1 小时或零成本方式做最小验证）；没有合适的降级方式时填空字符串 `""`。
   - **配方不由模型编写**：客观配方 `recipe` 已在「筛与拆」落库，写卡入库时由代码从所属 `shift.recipe_json` 读取并注入原文链接，模型不要输出 `recipe` 字段。
   - **移除冗余标签**：取消 `flag` 中“你等的条件出现了”的用法（叫醒身份已由 `slot: "awaken"` 与 `waitId` 承载）。

## 代码层硬校验（`schemas.js` & `translate.js`）

- `CardDraft` 必填新增四字段：
  - `slot: z.enum(['main', 'awaken', 'wild'])`
  - `waitId: z.string()`
  - `ambitionType: z.enum(['altitude', 'depth', 'breadth', 'wildcard', 'avoid'])`
  - `cheaper: z.string()`
- 分槽计数上限：`main <= Math.min(3, config.maxCards)`，`wild <= 1`（强制 `ambitionType = 'wildcard'`），`awaken <= 2`。
- `awaken` 合法性校验：仅当 `waitId` 指向一条 `closed_at IS NULL` 的在等记录，且本次 `waitChecks` 中对应 `hit === true` 时才按叫醒卡入库（同步写入 `waits.awakened_card_id`）；否则若 `main` 尚有名额则降级为 `main`，名额已满则记 `invalid` 丢弃。
- 同一 `shift` 不重复出卡；卡片 ID 继续按 `${day}-c${rank}` 递增。
