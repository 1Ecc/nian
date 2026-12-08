# 小念 Nian 交接

更新于 **2026-12-08**。`feat/frontend-v3` 已经通过 PR #1 合进 `main`。当前开发分支是 `feat/perf-cost`，在 worktree `../Nian-perf` 里，还没有合并，也没有部署。公网预发 [nian.eccxai.com](https://nian.eccxai.com) 仍运行 2026-11-30 的版本。

接手先看 [Spec 索引](docs/spec/INDEX.md)。运行与上线步骤以 [部署方案](docs/global/delivery/部署方案.md) 为准，产品边界以 [产品定义](docs/global/product/产品定义.md) 和 [形态与定位决策](docs/global/product/形态与定位决策.md) 为准。性能与成本方案见 [08 design](docs/spec/08-性能与成本/design.md) 和 [ADR-0011](docs/spec/ADR/0011-platform-public-sift-and-daily-schedule.md)。管线与信源见 [07 design](docs/spec/07-管线与信源/design.md)。

## 本分支做了什么（`feat/perf-cost`，相对 main）

| 提交 | 内容 |
| --- | --- |
| `docs(perf)` | 合并去重后的优化方案（含 Gemini 方案审核）、ADR-0011 |
| `perf(web)` | 静态资源内容哈希版本号 + immutable 缓存、modulepreload、预压缩 br/gzip、Caddy `encode`；设置页「每天定时写卡」开关与时刻 |
| `perf(llm)` | rank/sift 关 thinking、带错重问、usage 按重试累加、请求级结果缓存 `llm_cache`、熔断、SQLite pragma |
| `perf(pipeline)` | 筛选批次并发、写卡兜底并发、租约感知的重试计数、账号并发池、请求体 5 MB 上限、关停释放租约 |
| `feat(public-sift)` | 公共信号每天 06:00 全站只筛一次，使用平台密钥和 DeepSeek V4.1 Flash，每日 token 预算 40 万；失败 3 次后降级为只写私人信号，未筛完的条目次日续筛。账号按各自的「定时写卡」时刻跑日批 |

上线前要做三件事：
1. 把平台密钥写进服务器 `.secrets/public-llm.json`，内容为 `{"apiKey": "..."}`，权限 0600。没有这个文件时，系统退回旧行为，由各账号自己筛。
2. 打开 `NIAN_SCHEDULER`。如需调整公共处理时刻，设置 `NIAN_PUBLIC_AT`。
3. 在设置里为每个账号打开「每天定时写卡」，它默认关。

## 当前运行状态

| 项目 | 当前状态 |
| --- | --- |
| 本机 | launchd 服务 `com.nian.server` 跑的是 `main`。`feat/perf-cost` 上 `npm test` 240/240 通过，`npm run check:docs` 通过 |
| 本机模型 | `deepseek-flash`（OpenAI 兼容适配器）。12-08 全天约 4.2 万输入、2.2 万输出 token |
| VPS | RackNerd 洛杉矶，`<预发服务器 IP>`，Ubuntu 24.04。`/opt/nian-preview` 下 Docker Compose 项目 `nian-preview`，Caddy 反代 `127.0.0.1:4180`，预发定时器关闭 |
| 数据 | 服务器数据卷 `nian-preview_nian_data` 与凭据卷 `nian-preview_nian_secrets`，与本地 `data/nian.db`、`.secrets/` 独立 |
| 账号 | 公网预发开放自助注册，须通过 ALTCHA 校验；管理员授权按 [ADR-0008](docs/spec/ADR/0008-explicit-site-admin-provisioning.md) |

## 待验证

- [ ] **真实模型跑一遍新管线**。新的筛选、两段写卡还没用真实模型完整跑过，等明早定时日批，看 `user_runs.stats`（`partial`、`unsifted`、`siftRetry`）和 `llm_calls` 表。
- [ ] **真实公众号文章链接**。阅读器只用测试数据验证过；X 单帖和普通网页已用真实链接验证。
- [ ] **X / 公众号订阅桥**。默认关闭。在 `.env` 设 `NIAN_X_BRIDGE=twitterapi` + `NIAN_TWITTERAPI_KEY`（约 $0.15/千条），或 `rsshub`（需自建 RSSHub 并自备 X Cookie）；公众号设 `NIAN_WECHAT_RSS_BASE` 指向自建的 we-mp-rss / WeWe RSS。改完重启服务。说明见 `.env.example`。
- [ ] **本机 DNS 假 IP**。本机 DNS 返回 198.18.x，阅读器在 `allowRemote` 关闭时放行假 IP；公网部署不受影响。

## 下一步

- [ ] 审阅并合并 `feat/perf-cost`，然后按 [部署方案](docs/global/delivery/部署方案.md) 发版到预发（部署走 `npm ci`，要重新构建镜像），再按上面三件事配置。
- [ ] **第一次真实 06:00 公共处理**。看系统账号的 `llm_calls`（`scope='public'`，确认 token 在预算内、`attempts`、`cached`），以及 kv 里的 `public_sift:<day>`（`ready`、`degraded`）。
- [ ] **验收公网入口**。国内宽带和手机流量实测首页与「今日」接口，验证跨账号隔离、设备配对和真实订阅。
- [ ] **发版记录**。记录提交、镜像校验值与部署时间。
- [ ] 后续优化见 [08 todo](docs/spec/08-性能与成本/todo.md) P1/P2：离线回放评测、translate thinking 评测、标题先筛、自适应批大小、公共筛选改用自托管小模型。

## 注意

- `node_modules/` 早先被整体提交进了 Git。`npm install` 会让 `node_modules/.package-lock.json` 显示已修改，不要提交；依赖以 `package.json` / `package-lock.json` 为准。
- codex-worker 的 PowerShell 脚本在本机缺 `pwsh`，本次用 bash 包装调用；codex 沙箱不能监听 127.0.0.1，沙箱内有 4 个测试必然失败，以本机实跑为准。

## 本地开发

正式端位于 `web/` 和 `server/`，`npm start` 本机验证，`scripts/service.sh restart` 重启 launchd 服务。前端演示数据用 `?demo=1`。纯前端产品原型位于 `prototype/v2/`，运行 `node scripts/preview-v2.mjs` 查看。

私人模型使用用户的 BYOK 或自己授权的 Claude Code / Codex 设备。设备配对与回传已用模拟结果验证，真实订阅待实测。平台公共模型见 ADR-0011。持久任务队列和 PostgreSQL 仍属后续工作。详见 [账号与设备设计](docs/spec/06-账号与认证/design.md) 和 [公共信号与私人推理](docs/global/architecture/公共信号与私人推理.md)。
