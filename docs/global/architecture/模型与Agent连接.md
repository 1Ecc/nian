# 模型与 Agent 连接架构

> 本文前半部分完整保留 2026-11-14 完成的模型连接迭代设计（已合入 `main` 并通过 22 项测试），后半部分补充 2026-11-26 对齐的 v2.0 交互迁移（迁入独立「设置」弹窗）与一期/二期外部 Agent 连接演进规划。

---

## 第一部分：模型连接迭代基线（2026-11-14）

本轮按 ecc 的要求，将模型连接拆出独立建模与配置。

### 页面行为（v0.1 实现，v2.0 迁入独立「设置 → 模型连接」）

- 原配置入口为 `#/me/config`，依次显示当前连接、订阅/BYOK 两种入口、编辑器、已保存连接。
- 可以给连接命名；同一家服务商可以保存多个连接。
- 归并与写卡各有模型引用。归并留空时跟随写卡；订阅模型留空时使用工具默认值。
- 测试草稿：临时调用每个不同的模型，不保存，不切换当前连接。
- 仅保存：保留这条连接，当前写卡连接不变。编辑当前连接保存后，后续调用采用新配置。
- 保存并使用 / 使用这条：明确切换当前连接。
- 暂停：保留所有连接及凭据，后续模型调用停在等待模型。
- 正在使用的连接不能删除；其他连接二次点击确认删除并清理对应模型、订阅及凭据。
- 密钥不返回页面；重新打开编辑器时留空。切换服务商或目标地址，不继承原密钥。

“已启用”仅表示选择了这条连接，不代表已实测连通；测试结果由用户主动发起后显示。没有虚构剩余订阅额度、价格、余额或“已认证”的标记。

### 模块边界

| 实体 | 文件 | 内容 | 不负责的内容 |
|---|---|---|---|
| Provider | `server/llm/providers.js` | 服务商 ID、显示名、协议、默认地址 | 用户密钥与付费权益 |
| Model | `server/llm/models.js` | 模型 ID、名称、服务商、用途 | 认证与传输 |
| Connection | `server/llm/connections.js` | 连接、模型引用、活动连接、凭据映射、迁移 | 推断订阅剩余额度 |
| Subscription | `server/llm/subscriptions.js` | 适配器 ID、权益归属、认证来源、费用归属 | 把 API Key 当作订阅 token |

数据文件：`.secrets/llm-connections.json`，不进 Git，0600，原子写入。当前仍为单用户本机服务；这里的独立存储是逻辑模块边界，并不代表已实现多租户密钥库。

```text
Provider ← Model ← Connection → Subscription
                       ↓
                  Credential reference
                       ↓
              受限权限的服务端存储
```

`createSwitchableLlm` 把活动连接解析成运行快照，再交给 Anthropic / OpenAI 兼容 / 订阅 CLI 适配器。流水线仍只依赖 `llm.json`。切换连接不改进行中的请求引用；不跨账户或连接自动回退。

### 接入能力与真实边界

| 路径 | 状态 | 凭据归属 |
|---|---|---|
| BYOK | 已实现：OpenAI 兼容协议、Anthropic 协议；有本地假接口测试 | 用户自己的 API Key |
| ChatGPT / Codex 本机订阅 | 已实现适配器；认证状态检查、禁用工具、Schema 输出；尚未用真实账户调用验证 | 本机 CLI 自己管理登录，不复制 token |
| Claude 本机订阅 | 已实现适配器；只接受订阅认证来源；尚未用真实账户调用验证 | 本机 CLI 自己管理登录，不复制 token |
| 网页官方订阅授权 | 未实现，不能把当前本机连接标成一键 OAuth | 用户授权给应用的订阅权限 |
| 平台内部小模型 | 后续架构方向，本期不部署、不注册默认模型 | 独立的平台服务账户或本地推理进程 |

ChatGPT 的官方接入资料（2026-11-14 查阅）：
- [Sign in with ChatGPT](https://developers.openai.com/siwc/quickstart)：账户登录和使用方案额度是不同权限。
- [本地 / 开源应用的订阅接入](https://developers.openai.com/siwc/token-sharing-open-source)：本地个人项目支持；付费或远程托管产品需要申请接入资格。
- [注册与登录](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)：本地项目可动态注册，无需预先取得 partner API Key；须保存 issued client ID、稳定 host ID，校验 state、nonce、PKCE、ID token 与订阅使用 scope。
- [模型与推理](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)：从授权账户获取模型列表，使用公开 Responses API，并处理 SSE 终态，不能改用 ChatGPT 私有 backend-api。

因此，下一步官方授权适配器应独立负责 `authorize / refresh / invoke / disconnect`，保存的是授权 token 与订阅权限，不改变 BYOK 的字段和适配器。付费或远程托管接入资格属于对外发布前的外部依赖，不在本机迭代里假设已获得。若后续接上该适配器，须补齐：完整 OAuth 回调验证与撤销、刷新 token 轮换、账户模型发现、额度错误恢复、用户主动选择重新授权、生产多用户凭据隔离。当前本机 CLI 路径仅作为个人实验功能，不能复用为多用户共享账户。

### 成本与未来的平台小功能

用户的归并、写卡、轻推演、蓝图编译、档案起草、测试和重试，都使用当前用户的连接。小念不提供模型、不出售额度、不承担用户调用费用，也不能消耗一个用户的订阅替其他人执行任务。

未来拆为两个路由作用域：
- `UserModelRouter`：只处理用户明确配置的模型任务，接用户连接，无平台付费兜底。
- `PlatformCapabilityRouter`：只处理平台内部小功能，可接本地小模型，单独部署、配额和预算；不暴露成用户可用的免费写卡模型。

### 现行接口

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/model-config` | 服务商、订阅适配器、脱敏连接、活动连接 |
| PUT | `/api/model-config/connections` | 新增或编辑；不自动启用其他连接 |
| POST | `/api/model-config/models` | 获取模型列表：草稿 `{providerId, baseUrl, apiKey}` 或 `{connectionId}`（复用已存密钥）；见下 |
| POST | `/api/model-config/test` | 测试草稿中所有不同模型；不落盘 |
| PUT | `/api/model-config/active` | 传连接 ID 启用，传 `null` 暂停 |
| DELETE | `/api/model-config/connections/:id` | 删除非活动连接及其引用 |

#### 模型目录快照与「获取模型列表」（2026-12-07）

- 目录来源：`scripts/sync-model-catalog.mjs`（`npm run catalog:sync`）把 [models.dev](https://models.dev) 的公开目录压缩成 `server/llm/catalog.json`（每家最多 40 个文本模型，新到旧，含上下文长度、每百万 token 单价、结构化输出/工具调用标记）。**运行时从不访问 models.dev**；快照缺失或损坏时 `providers.js` 回退到手写清单。
- `GET /api/model-config` 的每个服务商 `models` 仍是 id 字符串数组（取快照里最新的 8 个），新增 `modelInfo: { [id]: { name, contextWindow, inputCostPerM, outputCostPerM, structuredOutput, toolCall, releaseDate } }`；顶层新增 `catalogSyncedAt`。
- `POST /api/model-config/models` 由 `server/llm/model-list.js` 处理：OpenAI 兼容走 `GET {baseUrl}/models`（Bearer），Anthropic 走 `GET /v1/models`（`x-api-key` + `anthropic-version`）。沿用「公网 HTTPS」限制与 DNS 校验，密钥只用于该次请求，不出现在响应或错误里。成功返回 `{ ok: true, subscription: false, providerId, count, models: [{ id, name, inCatalog, ...modelInfo }], catalogSyncedAt }`（目录命中的在前、较新的在前）；失败返回 `{ ok: false, code, error }`，`code` 为 `invalid_key`（401/403）、`insufficient_balance`（402 或响应含余额不足）、`bad_endpoint`（404/5xx/响应不是模型列表）、`rate_limited`、`network`，`error` 是中文人话。订阅连接返回 `{ ok: true, subscription: true, models: [], message }`。他人的 `connectionId`、非公网地址、缺密钥（Anthropic）按 `UserError` 返回 404/400。

兼容旧 GET `/api/llm`。新版文件存在后，旧 PUT `/api/llm` 返回 409，避免两套可写配置。旧 `.secrets/llm.json` 保留，不在新写操作中覆盖。

### 历史合并与验证记录（2026-11-14）
- 由 `codex/model-connections` 分支快进合并至 `main`（`eed0050`），22 项自动测试通过，4180 常驻服务重启，档案、记录与连接保留。未为验证消耗真实模型额度。

---

## 第二部分：v2.0 演进 —— 独立「设置」迁移与外部 Agent 连接器

### 1. 入口迁移（一期）
- 参考 Meta Muse 设置弹窗结构，将原 `#/me/config` 完整迁入 **独立「设置」弹窗 → `模型连接`** 类目；
- 主导航「目标（我）」彻底回归目标追踪、筹码底线与活记忆本身，不再混杂低频连接配置。
- 扩展模型用途引用：在现有 `sift`（归并）、`translate`（写卡）基础上，支持复用或独立指定 `refine`（卡内过两招/对话建档，偏快响应）与 `learn`（每周轻归纳）。

### 2. 「外部 Agent 连接器」分期设计（一期导出 → 二期编排）

在「设置」弹窗新增 **`外部 Agent / 连接器`** 类目，统一承接一期「蓝图金卡装填发射」与二期「Agent-of-Agents 编排」：

| 阶段 | 能力定位 | 支持目标 | 交互与安全边界 |
|---|---|---|---|
| **一期（导出与同步适配器）** | 零执行权限风险，专注把蓝图金卡编译成目标工具最顺手的原生开工格式 | `Claude Code`（`CLAUDE.md` + `prompt.md` + CLI 指令）、`Codex`、`Cursor`、`Muse / 小豆 / 通用 Agent`（高密度开工简报）、`完整 ZIP/MD 规格包` | 用户在设置中勾选常用工具及默认发射槽位；不触碰外部工具凭据 |
| **二期（真实派单执行器）** | 蓝图金卡点「发射」直接触发外部 Agent 跑最小验证，完成后生成「验收卡」回到「今日」 | 本机 `Claude Code CLI` / `Codex CLI` / `OpenClaw` / 标准 `MCP Server` / 受控浏览器探针 | 严格遵循用户主权：显式授权工作目录、单次预算/超时上限、敏感操作必须回弹审批卡，绝不静默越权执行 |
