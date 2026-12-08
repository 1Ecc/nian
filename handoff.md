# 小念 Nian 交接

更新于 **2026-12-08**。当前开发分支为 `feat/frontend-v3`，尚未合并进 `main`，也尚未部署到公网预发。公网预发 [nian.eccxai.com](https://nian.eccxai.com) 仍运行 2026-11-30 的版本。

接手先看 [Spec 索引](docs/spec/INDEX.md)。运行与上线步骤以 [部署方案](docs/global/delivery/部署方案.md) 为准，产品边界以 [产品定义](docs/global/product/产品定义.md) 和 [形态与定位决策](docs/global/product/形态与定位决策.md) 为准。管线与信源的评估和改动见 [07 管线与信源 design](docs/spec/07-管线与信源/design.md) 和 [ADR-0010](docs/spec/ADR/0010-source-bridges-and-link-readers.md)。

## 本分支做了什么（相对 main）

| 提交 | 内容 |
| --- | --- |
| `feat(server)` | 模型目录、RFC 8628 设备授权、通知链接、OPML / RSSHub 信源 |
| `feat(web)` | 前端迁到 Preact + htm，零构建组件化 |
| `docs(pipeline)` | 后端管线评估、X / 公众号信源方案、ADR-0010；新增依赖 `@mozilla/readability`、`linkedom` |
| `fix(pipeline)` | 稳定性：可重试错误退避重试（最多 3 次，遵守 Retry-After）、分步超时、筛选结果宽松解析、批次失败隔离（单批失败不再让当天作废，标为「部分完成」并自动补筛）、`llm_calls` 调用记录表 |
| `feat(sources)` | 链接阅读器（X 单帖经 fxtwitter / oEmbed、公众号文章、通用网页经 Readability）；X 账号与公众号订阅桥 |
| `feat(pipeline)` | 两段式写卡（变化 >8 个时先用便宜模型挑最多 6 个再写）、超 7 天的预告标「没等到」、信号源页文案 |

「shift 报错」实为 sift（筛）步骤的输出截断与整批校验失败，详见 design.md §1。

## 当前运行状态

| 项目 | 当前状态 |
| --- | --- |
| 本机 | launchd 服务 `com.nian.server` 已用本分支代码重启，`npm test` 208/208 通过，`npm run check:docs` 通过 |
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

- [ ] 合并 `feat/frontend-v3` 到 `main` 后，按 [部署方案](docs/global/delivery/部署方案.md) 发版到预发（部署走 `npm ci`，需重新构建镜像）。
- [ ] **验收公网入口**。国内宽带和手机流量实测首页与「今日」接口，验证跨账号隔离、设备配对和真实订阅。
- [ ] **发版记录**。记录提交、镜像校验值与部署时间。
- [ ] 管线后续（见 [todo.md](docs/spec/07-管线与信源/todo.md)）：离线回放评测 `npm run eval:pipeline`、信号页展示 `llm_calls` 用量、公共筛选结果跨账号复用（牵涉 ADR-0006 边界，需 ecc 拍板并追加 ADR）。

## 注意

- `node_modules/` 早先被整体提交进了 Git。`npm install` 会让 `node_modules/.package-lock.json` 显示已修改，不要提交；依赖以 `package.json` / `package-lock.json` 为准。
- codex-worker 的 PowerShell 脚本在本机缺 `pwsh`，本次用 bash 包装调用；codex 沙箱不能监听 127.0.0.1，沙箱内有 4 个测试必然失败，以本机实跑为准。

## 本地开发

正式端位于 `web/` 和 `server/`，`npm start` 本机验证，`scripts/service.sh restart` 重启 launchd 服务。前端演示数据用 `?demo=1`。纯前端产品原型位于 `prototype/v2/`，运行 `node scripts/preview-v2.mjs` 查看。

私人模型使用用户的 BYOK 或自己授权的 Claude Code / Codex 设备。设备配对与回传已用模拟结果验证，真实订阅待实测。平台独立公共模型、持久任务队列和 PostgreSQL 仍属后续工作。详见 [账号与设备设计](docs/spec/06-账号与认证/design.md) 和 [公共信号与私人推理](docs/global/architecture/公共信号与私人推理.md)。
