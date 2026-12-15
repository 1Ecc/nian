# 模型与 Agent 连接架构

## 个人模型连接

每个账号自带服务商 Key，每家服务商最多一条连接，包含自定义接口。同一家重新连接会替换地址和 Key，沿用连接 ID 并恢复启用。服务商目录给出控制台地址和推荐模型。[ADR-0012](../../spec/ADR/0012-byok-only-and-cross-provider-routing.md) · [模型连接 v3 契约](../../spec/05-设置与连接/model-connect-v3.md)

`server/llm/connections.js` 将 `connections`、`routing` 和按连接 ID 索引的 `credentials` 原子写入 `.secrets/users/<userId>/llm-connections.json`，文件权限为 `0600`。接口返回打码的 `keyHint`。读取 v2 时在内存中按服务商保留活动 BYOK 或最近更新的 BYOK，旧活动连接的写卡模型成为默认模型。首次修改时写入 v3。更早的 `llm.json` 也可读入，个人账号只读自己的凭据目录。

连接和重新检查通过 `model-list.js` 调用服务商的模型列表。多用户接口要求公网 HTTPS、校验 DNS 并禁止重定向。验证失败给出固定中文文案。服务商未提供列表且有本地目录可用时，检查记录说明已使用目录。远端模型 ID 最多缓存 500 个，展示时合并本地目录中的上下文、价格与结构化输出能力。

## 按工作路由

| 工作 | 步骤 |
|---|---|
| 写卡 | `translate`、`write`、`profile-draft`、`test` 及其他步骤 |
| 归并 | `sift`、`rank` |
| 先聊两句 | `refine`、`me-dialog` |
| 归纳 | `learn`、`portrait` |

`createSwitchableLlm` 优先使用工作指定的连接和模型。分工为空、连接缺失、已暂停或上次检查失败时回退默认模型。两者均不可用时，该工作进入 `LlmPending`。至少一项可用即为 `live`。每个账号按连接复用适配器，修改后重载，已发出的请求继续使用原凭据。平台公共筛选使用独立连接和预算。

近七天用量按实际调用时刻和配置时区归入自然日，从 `llm_calls` 读取当前用户的非公共调用。费用使用 `server/llm/catalog.json` 的美元单价。模型或所需缓存费率未知的调用只计次数，返回 `partial: true`。目录由 `npm run catalog:sync` 更新。

模型目录有两份：随代码发布的 `server/llm/catalog.json`，和运行时写在数据目录的 `model-catalog.json`，启动时取 `syncedAt` 较新的一份。没有定时刷新，用户接入或检查 Key 时按需刷新：服务商实时返回的模型 ID 有目录里没有的，或目录已超过 24 小时，就从 models.dev 拉一次，原子写入数据目录并立即生效，本次返回的模型名称、价格和日期已是新的。第二个条件用来发现 `deepseek-flash` 这类别名 ID 不变、背后版本变了的情况。刷新多个请求共用一次，10 分钟内最多尝试一次，等待最多 10 秒；失败时保留旧目录，不影响连接结果。`NIAN_CATALOG_REFRESH=off` 关闭。实现见 `server/llm/catalog-refresh.js`。

旧客户端仍可读取 `GET /api/llm`，首次使用旧 PUT 会写入用户的 v3 文件；连接文件已存在时返回 409。

## 外部 Agent 连接器规划

在「设置」弹窗新增 **`外部 Agent / 连接器`** 类目，统一承接一期「蓝图金卡装填发射」与二期「Agent-of-Agents 编排」：

| 阶段 | 能力定位 | 支持目标 | 交互与安全边界 |
|---|---|---|---|
| **一期（导出与同步适配器）** | 零执行权限风险，专注把蓝图金卡编译成目标工具最顺手的原生开工格式 | `Claude Code`（`CLAUDE.md` + `prompt.md` + CLI 指令）、`Codex`、`Cursor`、`Muse / 小豆 / 通用 Agent`（高密度开工简报）、`完整 ZIP/MD 规格包` | 用户在设置中勾选常用工具及默认发射槽位；不触碰外部工具凭据 |
| **二期（真实派单执行器）** | 蓝图金卡点「发射」直接触发外部 Agent 跑最小验证，完成后生成「验收卡」回到「今日」 | 本机 `Claude Code CLI` / `Codex CLI` / `OpenClaw` / 标准 `MCP Server` / 受控浏览器探针 | 严格遵循用户主权：显式授权工作目录、单次预算/超时上限、敏感操作必须回弹审批卡，绝不静默越权执行 |
