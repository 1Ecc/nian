# 后端任务清单（Codex 负责）

> **职责边界**：本清单所有条目**后期全部交由 Codex 负责实现**，涵盖 `server/` 路由与业务编排、SQLite 表结构迁移、日批与定时调度、Prompt 工程与 Zod 校验、蓝图编译与导包、安全鉴权与 `npm test` 自动化测试。
>
> **协作红线**：
> 1. 严格遵循 [前后端接口契约.md](前后端接口契约.md) 中的路径、请求参数、返回字段与枚举值；如需调整契约，先改契约文档再实现。
> 2. 守住 [系统架构.md](../architecture/系统架构.md) 安全红线：凭据不进库/不进日志/不返前端（0600 文件存储）、写接口仅接受同源 JSON、外部网页内容隔离防 Prompt 注入、代码层硬注入原文 URL 与 3 卡上限截断。
>
> **状态图例**：`[ ]` 待开始 · `[~]` 进行中 · `[x]` 已验收通过

---

## 阶段 1 · V2-M1（安全边界、Schema 迁移、认知层升级与真链路闭环）

### 总验收清单
- [ ] **BE-01** 访问控制口令与鉴权中间件（R40）
- [ ] **BE-02** SQLite Schema 平滑升级 v2.0（`server/db.js` 零丢数据迁移）
- [ ] **BE-03** 品牌推送同步与新用户首次建档 7 天信号回溯（R45）
- [ ] **BE-04** 「筛与拆」升级：造物配方客观拆解与正在成形（预告）（R42, R45）
- [ ] **BE-05** 「译与推演」升级：Felix 四种野心跨界推演、破圈野卡与避坑敢说不（R10–R17, R43, R44）
- [ ] **BE-06** 统一设置接口与模型用途引用扩展（R41, R53）
- [ ] **BE-07** 真实模型凭据 + 微信推送连续 7 天实测闭环（R1, R28, R29, R31, R41）

### 详细规格与验收标准
| 编号 | 任务名 | 对应需求 | 涉及模块 / 表 / 接口 | 验收标准与测试要求 | 状态 |
|---|---|---|---|---|---|
| **BE-01** | 访问控制口令与鉴权中间件 | R40 | `server/index.js`, `server/api.js`, `server/config.js`, `.secrets/`, `/api/auth/*` | 配置访问口令后，开放局域网/公网监听仍强制校验 `HttpOnly` 会话 Cookie/Token；未登录访问 `/api/*` 返回 `401`；未配置口令时严格限制仅监听 `127.0.0.1`；附自动化鉴权与跨站拦截测试 | `[ ]` |
| **BE-02** | SQLite Schema 平滑升级 v2.0 | R42–R56 | `server/db.js` | 兼容现有 `data/paiban.db`（零丢历史数据），幂等扩展 `shifts`（`stage`, `recipe_json`）、`cards`（`ambition_type`, `tier`, `blueprint_json`）、`trials`（`slot_index`, `tier`, `weekly_hours`, `notes_json`, `launch_id`）、`waits`（`origin`, `ready_items_json`, `missing_items_json`, `last_checked_at`, `awakened_card_id`）、`ledger`（`checked_at`, `evidence_urls_json`, `badge`）；新建 `card_chats`, `launches`, `goals`, `feedback_events`, `learned_proposals`, `agent_connectors`；补全迁移单元测试 | `[ ]` |
| **BE-03** | 品牌推送同步与首次建档 7 天回溯 | R28, R45 | `server/push.js`, `server/pipeline/sources.js`, `server/pipeline/run.js`, `server/profile.js` | 晨间推送默认标题/默认占位改为「小念」；新用户首次确认建档后触发日批自动回溯抓取/筛选近 7 天信号，防止首日无卡空白 | `[ ]` |
| **BE-04** | 「筛与拆」升级：造物配方与正在成形预告 | R6, R42, R45 | `server/pipeline/prompts/sift.md`, `server/pipeline/sift.js`, `server/pipeline/schemas.js` | 模型严格按 Zod Schema 输出 `stage`（`formed` \| `emerging`）、`missingEvidence` 与客观 `recipe`（`tools[]`, `effort`, `cost`, `references[]`）；仅抽取原文提及事实，严禁编造 URL 或成本数字；不破坏现有去重与分数过滤逻辑 | `[ ]` |
| **BE-05** | 「译与推演」升级：四种野心跨界推演 | R10–R17, R43, R44 | `server/pipeline/prompts/translate.md`, `server/pipeline/translate.js`, `server/pipeline/schemas.js` | **联合 ecc 参考 Prompt 与 Felix 原文重写 `translate.md`**；默认降权纯速度杂活，强化 `altitude`/`depth`/`breadth` 跨界推演，支持至多 1 张 `wildcard` 破圈野卡及 `avoid` 避坑卡；读取在试槽位余量（满槽时建议转「再等等」）、对照「在等」条目检测觉醒；代码层强校验并注入原文 URL 与 `<=3` 卡硬截断 | `[ ]` |
| **BE-06** | 统一设置接口与模型用途引用扩展 | R32, R41, R53 | `server/api.js`, `server/llm/connections.js`, `server/llm/settings.js`, `GET/PUT /api/settings` | 实现 `/api/settings` 读写通用外观、晨间推送时间、推送通道偏好与外部 Agent 默认导出槽位；`server/llm/` 支持在 `sift`/`translate` 基础上复用或独立指定 `refine`/`learn` 模型；现有 `/api/model-config/*` 与测试草稿隔离行为保持 100% 兼容 | `[ ]` |
| **BE-07** | 真实模型凭据 + 微信推送 7 天实测闭环 | R1, R28, R29, R31, R41 | LaunchAgent（4180）、`server/scheduler.js`, `.secrets/` | **待 ecc 填入真实模型与推送密钥后实测**：连续跑满 7 天整点日批与晨间推送，无够格且无到期/觉醒时不推并记原因；验证质量达标（`V2-M1` 核心指标：≥5 天 2 分钟内拍完、≥60% 认为该出） | `[ ]` |
| **BE-18** | **今日 v2.2 写卡分槽、叫醒卡、野卡与到期续期** | R10–R17, R22, R43, R44 | `server/pipeline/schemas.js`, `translate.js`, `translate.md`, `db.js`, `state.js`, `follow.js`, `api.js`, `push.js`, `signals.js`, `test/today-v2.test.js` | `CardDraft` 增 `slot`/`waitId`/`ambitionType`/`cheaper`；分槽截断（`main<=3`、`wild<=1`、`awaken<=2`）与 `recipe` 注入；`state.today`（兼容 v0.1 键）；叫醒卡 `decide`/`undo` 联动原 `wait`；`/api/trials/:id/result` 支持 `extend`；晨间推送按槽位计数；`GET /api/signals/cards` 含 `slot`；`npm test` 54 项全绿并已合入 `main` | `[x]` |
| **BE-19** | **跟进 v2.2 状态聚合、原卡快照、随手记、种念头与统一导出** | R22–R27, R48–R52 | `server/db.js`, `server/follow.js`, `server/follow-state.js`, `server/follow-views.js`, `server/state.js`, `server/api.js`, `test/follow-v2.test.js` | `db.js` 幂等补列（`trials`/`ledger`）；新增 `GET /api/follow/items/:kind/:id`、`POST /api/trials/:id/note`、`POST /api/waits/wish`、`PUT /api/waits/:id`、`GET /api/follow/export/:kind/:id`；`setTrialResult` 分配作品编号与省时记录；`state.follow`（含 14 枚动态成就勋章、预留 `svgIcon` 的作品卡册与统一历史记录）兼容全部 v0.1 键；`npm test` 62 项全绿并已合入 `main` | `[x]` |

---

## 阶段 2 · V2-M2（卡内轻推演、蓝图锻造编译、装填发射与活跟进后端）

### 总验收清单
- [ ] **BE-08** 卡内「过两招」受控轻共创接口（R46）
- [ ] **BE-09** 「蓝图金卡」锻造与工程规格编译（R47）
- [ ] **BE-10** 「装填发射」规格文件包生成引擎与入槽联动（R48）
- [ ] **BE-11** 「在试」有限精力主力槽位、进展笔记与结算接口（R22, R49）
- [ ] **BE-12** 「在等」蓄能拼图、主动种念头与日批自动觉醒（R24, R50, R51）
- [ ] **BE-13** 「对账」月度自动回看、复活重开与战绩/成就引擎（R25, R26, R52）

### 详细规格与验收标准
| 编号 | 任务名 | 对应需求 | 涉及模块 / 表 / 接口 | 验收标准与测试要求 | 状态 |
|---|---|---|---|---|---|
| **BE-08** | 卡内「过两招」受控轻共创接口 | R46 | `POST /api/cards/:id/refine`, `server/pipeline/prompts/refine.md`, `card_chats` | 传入卡片上下文 + 关联配方 + 用户档案 + 最近对话轮次，通过 Zod Schema 返回凝练回复与结构化 `draft_patch`（如更新 `yours`/`test`/`recipe`）；支持多轮持续修补并在 `card_chats` 落库 | `[ ]` |
| **BE-09** | 「蓝图金卡」锻造与工程规格编译 | R47 | `POST /api/cards/:id/forge`, `server/pipeline/prompts/blueprint.md`, `cards` | 将选定卡片及最新 `draft_patch` 编译为锁定规格 `blueprint_json`（含核心赌注、MVP 边界、多工具配方、分步 Spec、成立标准、止损线、明确不做边界），分配全局递增唯一编号 `#NIAN-xxx`，更新 `cards.tier = 'blueprint'` | `[ ]` |
| **BE-10** | 「装填发射」导包引擎与入槽联动 | R23, R48 | `POST /api/cards/:id/launch`, `GET /api/launches/:id/bundle`, `launches`, `trials` | 根据目标执行器（`claude-code` / `codex` / `cursor` / `muse` / `bundle`）编译生成完整 `prompt.md`、`CLAUDE.md` 片段、`blueprint.json` 与对应 CLI 启动指令/简报；写入 `launches` 并事务性推入「在试」占槽；支持安全文件名防路径穿越下载 | `[ ]` |
| **BE-11** | 「在试」主力精力槽位、笔记与结算接口 | R22, R49 | `server/follow.js`, `server/state.js`, `POST /api/trials/:id/note`, `/api/trials/:id/result` | 根据档案每周总时长动态计算最大主力槽位数与本周已占/剩余小时；支持新增试做笔记（进展/卡点）；到期或主动结算「通关」/「止损」后释放槽位并写入战绩簿及反馈事件 | `[ ]` |
| **BE-12** | 「在等」蓄能拼图、主动种念头与自动觉醒 | R24, R50, R51 | `POST /api/waits/wish`, `server/follow.js`, `server/pipeline/translate.js`, `waits` | 支持用户主动种念头（`origin = 'wish'`）存入 `ready_items` 与 `missing_items`；每次日批更新 `last_checked_at`，当今日变化补齐全部缺失积木时生成觉醒卡 `awakened_card_id` 并通过晨间推送通知 | `[ ]` |
| **BE-13** | 「对账」月度自动回看、复活与战绩统计 | R25, R26, R52 | `server/follow.js`, `server/scheduler.js`, `server/state.js`, `ledger` | 定时检查满 30 天「不做」且未回看条目，对照近 30 天变化池或搜索结果判定 `放对了` / `可能放早了` 并附依据链接；保留/强化一键 `reopen`；聚合月度/赛季四项指标与成就徽章解锁逻辑 | `[ ]` |

---

## 阶段 3 · V2-M3（对话建档、全行为教学飞轮与质量评测）

### 总验收清单
- [ ] **BE-14** Muse 式维度对话建档与多身份目标轨道 CRUD（R33–R35, R54, R55）
- [ ] **BE-15** 全行为反馈事件表与每周轻量教学归纳（R27, R56）
- [ ] **BE-16** 信源产出比统计、捞回纠偏、Web Push 与 3 天未拍过期策略（R21, R30, R57）
- [ ] **BE-17** 100 条标注评测集建设与全量 `npm test` 覆盖

### 详细规格与验收标准
| 编号 | 任务名 | 对应需求 | 涉及模块 / 表 / 接口 | 验收标准与测试要求 | 状态 |
|---|---|---|---|---|---|
| **BE-14** | Muse 式对话建档与多身份目标轨道 CRUD | R33–R35, R54, R55 | `POST /api/goals/dialog`, `PUT /api/goals`, `server/profile.js`, `goals` | 支持按维度开展 3~4 轮轻对话并返回结构化目标草案（时间预算、筹码、阶梯关联 `parent_dream_id`）；兼容保留 `POST /api/profile/draft`；支持将试成通关作品同步写入 `have[]` | `[ ]` |
| **BE-15** | 全行为反馈事件表与每周轻量教学归纳 | R27, R56 | `feedback_events`, `learned_proposals`, `server/pipeline/prompts/learn.md`, `POST /api/learn/*` | 在 `forge/try/wait/add_wish/pass/rescue/ledger_*` 全流程自动写入权重事件；累计满 10 条或周日定时触发 `learn` 生成 1~3 条带证据人话提议（含连续 3 次同类放弃提议写入底线）；支持前端确认入 `learned[]` 或撤回 | `[ ]` |
| **BE-16** | 信源产出比、捞回纠偏、Web Push 与过期归档 | R21, R30, R57 | `server/state.js`, `server/push.js`, `server/follow.js` | 计算各信号源 7 天抓取数/进卡数/产出比，连续捞回同类条目时输出放宽门槛提议；接入 Web Push（VAPID）推送通道；按 ecc 最终定案落地超过 3 天未拍卡片的自动归档逻辑 | `[ ]` |
| **BE-17** | 100 条标注评测集与全量 `npm test` 回归 | 全部 v2.0 需求 | `test/` | 建立 100 条真实信号标注集验证 `sift`/`translate` 升级效果；补齐所有新增表迁移、接口契约、Prompt 护栏、文件导包安全、鉴权越权等不联网测试，`npm test` 全绿通过 | `[ ]` |

---

## 阶段 4 · V2-M4 & 二期 P2 后端预留

| 编号 | 任务名 | 对应需求 | 核心交付范围 | 状态 |
|---|---|---|---|---|
| **BE-M4** | 多用户隔离、PostgreSQL 与数据源合规 | V2-M4 全部 | 账号认证与 `user_id` 全表隔离（公共抓取与客观配方共用，用户推演/模型额度严格隔离）、SQLite 迁 PostgreSQL、按时区分批调度队列、AIHOT 书面授权或基于 MIT 自建数据源 | `[ ]` |
| **BE-P2** | 自主预研、外部 Agent 真派单与多端接入 | R58–R61 | 写卡前轻 Agent 自主查痛点/竞品成本（Recon）；「设置 → 外部 Agent 连接器」接通本机 `Claude Code CLI / Codex CLI / OpenClaw / MCP` 沙箱执行器并设预算超时/审批卡拦截；跑完自动汇总「验收卡」推回「今日」；对接原生 App / 微信 ClawBot 双向拍板 | `[ ]` |
