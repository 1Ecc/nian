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
- [x] **BE-01** 多账号 `user_id` 隔离、邀请码认证、会话守卫与远程开关（见 `docs/spec/06-账号与认证/`，已由 Codex 在独立 worktree `feat/account-auth` 完成并通过全量回归）
- [x] **BE-02** SQLite Schema 平滑升级 v2.2（`server/db.js` 零丢数据迁移）
- [~] **BE-03** 品牌推送同步与设置/首次建档闭环（默认推送标题已改为「小念」；自动 7 天回溯待后续按需补齐）
- [x] **BE-04** 「筛与拆」升级：造物配方客观拆解与正在成形（预告）（R42, R45）
- [~] **BE-05** 「译与推演」升级：四种野心、破圈野卡与避坑（能力已上线，Prompt `translate.md` 持续调优）
- [x] **BE-06** 统一设置接口与模型用途引用扩展（`GET/PUT /api/settings`、`GET /api/settings/export`、0600 凭据隔离与全脱敏）
- [~] **BE-07** 真实模型凭据 + 微信推送连续 7 天实测闭环（待 ecc 填入推送密钥与长期真实使用）

### 详细规格与验收标准
| 编号 | 任务名 | 对应需求 | 涉及模块 / 表 / 接口 | 验收标准与测试要求 | 状态 |
|---|---|---|---|---|---|
| **BE-01** | 多账号隔离、会话认证与远程开关（`06-账号与认证`） | R40 | `server/auth.js`, `server/db.js`, `server/index.js`, `server/api.js`, `server/scheduler.js`, `server/llm/connections.js`, `server/secrets.js`, `server/visibility.js`, `server/user-context.js` | 详见 [06-账号与认证/design.md](../../spec/06-账号与认证/design.md) 与 [ADR-0005](../../spec/ADR/0005-multi-user-account-and-auth-isolation.md)：方案 B SQLite `user_id` 隔离、老库 `.secrets/` 无损认领、`scrypt`+`HttpOnly` 会话、邀请码与成员禁用、`member` 禁宿主 CLI、`PAIBAN_ALLOW_REMOTE=1` 绑定校验与完整回归测试（`npm test` 97/97 通过） | `[x]` |
| **BE-02** | SQLite Schema 平滑升级 v2.2 | R42–R56 | `server/db.js` | 兼容现有 `data/paiban.db`（零丢数据），幂等扩展 `shifts`/`cards`/`trials`/`waits`/`ledger` 并新建 `card_chats`/`feedback_events`/`me_dimensions`/`me_dimension_events`/`learned_proposals`/`me_dialog_sessions`，含完整迁移测试 | `[x]` |
| **BE-03** | 品牌推送同步与建档触发 | R28, R45 | `server/push.js`, `server/profile.js` | 推送标题改为「小念」，确认建档后可立即运行扫描；独立 7 天回溯多日流水线按后续需要优化 | `[~]` |
| **BE-04** | 「筛与拆」升级：造物配方与正在成形预告 | R6, R42, R45 | `server/pipeline/prompts/sift.md`, `server/pipeline/sift.js`, `server/pipeline/schemas.js` | 支持 `stage`（`formed`/`emerging`）、`missingEvidence` 与客观 `recipe` 校验、防编造 URL 清洗与 `test/signals-v2.test.js` 全覆盖 | `[x]` |
| **BE-05** | 「译与推演」升级：四种野心跨界推演 | R10–R17, R43, R44 | `server/pipeline/prompts/translate.md`, `server/pipeline/translate.js` | 分槽、野卡、在试余量感知、叫醒检测与 URL 注入已落地；Prompt 持续随 ecc 实测反馈迭代 | `[~]` |
| **BE-06** | 统一设置接口、脱敏导出与模型用途引用 | R32, R41, R53 | `server/settings.js`, `server/api.js`, `server/llm/connections.js` | 落地 `GET/PUT /api/settings`（主题/强调色/推送时间/0600 Server酱与企微密钥写入/事务回滚）、`GET /api/settings/export`（全脱敏导出）与独立四用途模型连接 | `[x]` |
| **BE-07** | 真实模型凭据 + 微信推送 7 天实测闭环 | R1, R28, R29, R31, R41 | LaunchAgent（4180）、`server/scheduler.js` | 本地常驻已用真实模型每日跑通；等待填入微信推送密钥并完成 7 天实测 | `[~]` |
| **BE-18** | **今日 v2.2 写卡分槽、叫醒卡、野卡与到期续期** | R10–R17, R22, R43, R44 | `server/pipeline/schemas.js`, `translate.js`, `translate.md`, `db.js`, `state.js`, `follow.js`, `api.js`, `push.js`, `signals.js`, `test/today-v2.test.js` | `CardDraft` 增 `slot`/`waitId`/`ambitionType`/`cheaper`；分槽截断（`main<=3`、`wild<=1`、`awaken<=2`）与 `recipe` 注入；`state.today`；叫醒卡联动；`/api/trials/:id/result` 支持 `extend`；全量测试通过 | `[x]` |
| **BE-19** | **跟进 v2.2 状态聚合、原卡快照、随手记、种念头与统一导出** | R22–R27, R48–R52 | `server/db.js`, `server/follow.js`, `server/follow-state.js`, `server/follow-views.js`, `server/state.js`, `server/api.js`, `test/follow-v2.test.js` | 落地 `follow/items`、随手记、主动种念头与编辑、`follow/export/:kind/:id`、14 枚动态勋章与统一历史记录，兼容 v0.1 顶层键 | `[x]` |

---

## 阶段 2 · V2-M2（卡内「改一改」、定稿、开工记录与活跟进）

### 总验收清单
- [x] **BE-08** 卡内「改一改」受控轻共创接口（`POST /api/cards/:id/refine`）
- [x] **BE-09** 「定稿」序列化编号与卡片锁定（`POST /api/cards/:id/forge`）
- [x] **BE-10** 统一开工指令导出与开工记录（`GET /api/follow/export/:kind/:id` + `POST .../launch`，替代旧版草稿路径）
- [x] **BE-11** 「在试」有限精力主力槽位、笔记与事务结算接口
- [x] **BE-12** 「在等」蓄能拼图、主动种念头与自动觉醒
- [x] **BE-13** 「战绩」判断力对账、复活重开与成就统计

### 详细规格与验收标准
| 编号 | 任务名 | 对应需求 | 涉及模块 / 表 / 接口 | 验收标准与测试要求 | 状态 |
|---|---|---|---|---|---|
| **BE-08** | 卡内「改一改」受控轻共创接口 | R46 | `server/card-refine.js`, `server/pipeline/prompts/refine.md`, `card_chats` | 传入卡片与档案通过 Zod 返回凝练回复与受控 `draftPatch`（不修改标题），逐轮持久化在 `card_chats` | `[x]` |
| **BE-09** | 定稿锁定与唯一编号分配 | R47 | `server/card-refine.js`, `POST /api/cards/:id/forge`, `cards` | 事务性合并合法补丁至原卡并标记 `tier = 'blueprint'`、递增分配 `#NIAN-xxx` 编号并记录反馈事件 | `[x]` |
| **BE-10** | 统一开工指令导出与开工记录 | R23, R48 | `server/follow.js`, `GET /api/follow/export/:kind/:id`, `POST .../launch` | 原卡与在试共用标准 `.md` 模板导出；`/launch` 事务记入 `feedback_events` 点亮「借力开工」；旧草稿 `launches` 路由已按契约下线 | `[x]` |
| **BE-11** | 「在试」主力精力槽位、笔记与结算接口 | R22, R49 | `server/follow.js`, `server/state.js` | 动态计算本周占用工时与槽位数；支持进展/卡点随手记及 `go/stop/extend` 原子结算与事务防并发冲突 | `[x]` |
| **BE-12** | 「在等」蓄能拼图、主动种念头与自动觉醒 | R24, R50, R51 | `POST /api/waits/wish`, `PUT /api/waits/:id`, `server/pipeline/translate.js` | 支持主动种念头、已就绪/还在等条件增删与日批条件检测叫醒 | `[x]` |
| **BE-13** | 「战绩」复盘、复活与统计成就 | R25, R26, R52 | `server/follow.js`, `server/follow-state.js` | 支持放过记录 `reopen` 捡回（带事务冲突保护）、统计作品/拍板/噪音/省时与 14 枚勋章解锁 | `[x]` |

---

## 阶段 3 · V2-M3（对话建档、全行为教学与测试覆盖）

### 总验收清单
- [x] **BE-14** 「我」维度对话建档与多身份兼容（`/api/me/*`）
- [x] **BE-15** 全行为反馈事件表与教学归纳（`/api/me/discoveries/*`）
- [~] **BE-16** 信源 7 天产出比统计、捞回纠偏与 3 天未拍流转（Web Push 延后）
- [~] **BE-17** 自动化重构安全回归测试（`npm test` 86 项全部通过；百条标注评测集后续补齐）

### 详细规格与验收标准
| 编号 | 任务名 | 对应需求 | 涉及模块 / 表 / 接口 | 验收标准与测试要求 | 状态 |
|---|---|---|---|---|---|
| **BE-14** | 「我」维度对话建档与条件双向同步 | R33–R35, R54, R55 | `server/me.js`, `server/me-dialog.js`, `server/profile.js` | 7 维度详情与多轮会话、旧 `profile` 种子无缝导入与双向同步；包含 `me-v2.test.js` 全套覆盖 | `[x]` |
| **BE-15** | 全行为反馈事件与认知归纳 | R27, R56 | `feedback_events`, `learned_proposals`, `server/me-learn.js` | `forge/decide/wait/rescue/settle/launch` 写入反馈事件，支持归纳生成轻确认提议与按条确认/撤回 | `[x]` |
| **BE-16** | 信源 7 天产出比、捞回与待拍窗口 | R21, R30, R57 | `server/state.js`, `server/push.js`, `server/follow.js` | 按最近 7 天精确计算源产出比，捞回写纠偏事件；Web Push（VAPID）留待二期按需接入 | `[~]` |
| **BE-17** | 自动化全量回归测试（86/86） | 全部 v2.2 与安全边界 | `test/*.test.js` | 覆盖局部重构、事务并发防错、回环绑定、SSRF 防护、0600 凭据脱敏与所有模块主链路；100 条真实信号离线评测集后续补充 | `[~]` |

---

## 阶段 4 · V2-M4 & 二期 P2 后端预留

| 编号 | 任务名 | 对应需求 | 核心交付范围 | 状态 |
|---|---|---|---|---|
| **BE-M4** | PostgreSQL 扩展、分布式队列与数据源合规 | V2-M4 全部 | 在 `BE-01`（SQLite `user_id` 隔离）基础上，后续按云端规模迁 PostgreSQL、升级分布式按时区分批调度队列，并补齐 AIHOT 书面授权或基于 MIT 自建数据源 | `[ ]` |
| **BE-P2** | 自主预研、外部 Agent 真派单与多端接入 | R58–R61 | 写卡前轻 Agent 自主查痛点/竞品成本（Recon）；「设置 → 外部 Agent 连接器」接通本机 `Claude Code CLI / Codex CLI / OpenClaw / MCP` 沙箱执行器并设预算超时/审批卡拦截；跑完自动汇总「验收卡」推回「今日」；对接原生 App / 微信 ClawBot 双向拍板 | `[ ]` |
