# 小念 Nian

**Nian** is a decision-driven personal agent. It watches the AI and maker world for you (RSS feeds, Hacker News, GitHub, Product Hunt, X and WeChat official-account bridges), distills the signals against a living profile of who you are and what you are working on, and hands you at most three decision cards per day. It is a self-hostable Node.js app with a zero-build web front end and a SQLite database; users bring their own model API key (OpenAI-compatible or Anthropic); the platform pays only for the shared daily public sift and one first-round card run per new account. Hosted instance: <https://nian.eccxai.com>. Documentation is mostly in Chinese.

> 接住你心里一闪而过的念头，平时替你养着，时机到了叫醒你。

产品地址：<https://nian.eccxai.com>

## 它是什么

小念是一个面向个人创造者的「决策驱动型个人智能体」。它替你盯着信息源，把每天的信号对照你的档案做归并与推演，**每天最多递给你 3 张决策卡**。遇到心动的，在卡内继续推进；还没到火候的，替你养着，条件齐了再叫醒你，并定期对账。

> 截图占位：`docs/screenshots/today.png`（今日）、`docs/screenshots/follow.png`（跟进）、`docs/screenshots/signals.png`（信号）、`docs/screenshots/me.png`（我）。上线前补图。

## 核心能力

- **四个主空间**：今日（决策卡）、跟进（周历与在等）、信号（晨报式的当日信号漏斗）、我（档案与「小念眼里的你」）。
- **公共信号与私人推理分层**：平台每天统一抓取、去重、归并公共信号；私人推理只用你自己的档案和你自己接入的模型。
- **多种信源**：RSS / OPML 导入、RSSHub 路由、X 账号订阅桥、公众号目录、「丢给小念」直接贴链接让它读。
- **自带模型**：在「设置 → 模型连接」粘贴自己的 API Key，自动认出服务商；写卡、归并等工作可以分别指定不同服务商的模型。平台只为全站共用的公共筛选付费，另外给每个新账号代付一次今日写卡。
- **每日定时**：公共信号每天统一整理一次，全站复用；每个人在自己设定的写卡时间收到当天的卡。
- **多用户与隔离**：账号认证、公开与私人数据拆分、可选的自托管反自动化校验。
- **零构建前端**：`web/` 是原生模块加少量内置库，没有打包步骤。

## 自托管快速开始

需要 Node.js 24 或更高。

```sh
git clone https://github.com/1Ecc/nian.git
cd nian
npm ci
npm start
```

浏览器打开 <http://127.0.0.1:4180>。空实例可以直接注册账号。需要管理员权限时，在运行小念的机器上执行：

```sh
node server/cli.js admin:create <账号名>
```

常用命令（都来自 `package.json`）：

```sh
npm test                  # 自动化测试（不联网）
npm run daily             # 手动跑一次当天日批
npm run status            # 看抓取、筛选与 token 统计
npm run check:docs        # 校验文档链接、体积与索引
npm run catalog:sync      # 同步模型目录
npm run eval:readers      # 评估链接读取器
```

独立验证（不碰日常数据，端口换成 4181，关掉定时器与模型）：

```sh
NIAN_DATA_DIR="$(mktemp -d)" NIAN_PORT=4181 \
NIAN_PUBLIC_URL=http://localhost:4181 \
NIAN_LLM=none NIAN_SCHEDULER=off npm start
```

### Docker Compose

仓库在 `deploy/` 下提供 `Dockerfile` 与 `compose.yml`（非 root、只读文件系统、数据卷与凭据卷分开，默认只在宿主机回环地址发布端口）：

```sh
docker compose -f deploy/compose.yml build
docker compose -f deploy/compose.yml run --rm nian node server/cli.js admin:create <账号名>
docker compose -f deploy/compose.yml up -d
```

对外提供 HTTPS 时，参考 `deploy/Caddyfile.example`，用 Caddy 反代到本机 `4180` 端口，并在环境里设置 `NIAN_PUBLIC_URL`。更多部署说明见 [docs/global/delivery/部署方案.md](docs/global/delivery/部署方案.md)。

### Mac 常驻服务

```sh
scripts/service.sh install    # 安装为当前用户的 LaunchAgent
scripts/service.sh status
scripts/service.sh restart    # 改了代码或 .env 之后
scripts/service.sh logs
scripts/service.sh uninstall
```

## 配置

配置读取顺序：进程环境变量优先，其次是 `.secrets/*.env`，再是根目录的 `.env`。复制 `.env.example` 为 `.env` 后按需修改。**密钥不要写进 `.env`，放在 `.secrets/` 下，两者都不会进 Git。**

| 变量 | 作用 |
| --- | --- |
| `NIAN_HOST`、`NIAN_PORT` | 监听地址与端口，默认 `127.0.0.1:4180` |
| `NIAN_ALLOW_REMOTE` | 设为 `1` 才允许绑定非回环地址 |
| `NIAN_TRUST_PROXY` | 部署在 TLS 反向代理之后时设为 `1` |
| `NIAN_PUBLIC_URL` | 对外访问地址，多个地址用逗号分隔 |
| `NIAN_DATA_DIR` | 数据目录，默认 `data/` |
| `NIAN_TZ` | 站点时区，默认 `Asia/Shanghai` |
| `NIAN_REGISTRATION_OPEN` | 设为 `0` 关闭自助注册 |
| `NIAN_AUTH_PROOF` | 设为 `1` 启用注册与登录的反自动化校验 |
| `NIAN_SCHEDULER`、`NIAN_SCHEDULER_CONCURRENCY` | 进程内定时器开关与并发；用外部定时任务时设 `off` |
| `NIAN_PUBLIC_AT` | 平台每天处理公共信号的时刻，`HH:MM` |
| `NIAN_PUBLIC_LLM_BASE`、`NIAN_PUBLIC_LLM_MODEL`、`NIAN_PUBLIC_LLM_DAILY_TOKENS` | 公共筛选用的 OpenAI 兼容接口、模型与每日 token 预算 |
| `NIAN_PUBLIC_LLM_KEY` | 公共筛选的 API Key。优先读 `.secrets/public-llm.json`（权限 0600），也可由部署环境注入 |
| `NIAN_FIRST_ROUND_TOKENS`、`NIAN_FIRST_ROUND_DAILY` | 新账号一次性代付今日写卡的单次 token 上限与全站每日次数上限（ADR-0015） |
| `NIAN_PUSH` | 推送通知开关，默认 `off`（已下线，见 ADR-0014） |
| `NIAN_LLM`、`NIAN_MODEL_SIFT`、`NIAN_MODEL_TRANSLATE`、`NIAN_LLM_FALLBACKS` | 旧的环境级模型入口。默认 `none`，推荐在网页里接自己的模型 |
| `NIAN_SIFT_LIMIT`、`NIAN_SIFT_BATCH_SIZE`、`NIAN_SIFT_BATCH_CHARS`、`NIAN_SIFT_CONCURRENCY`、`NIAN_WEAK_SCORE` | 归并批量与评分阈值 |
| `NIAN_RSSHUB_BASE` | RSSHub 实例地址，默认公共实例，建议自建 |
| `NIAN_X_BRIDGE`、`NIAN_FXTWITTER_BASE` | X 订阅桥：`fxtwitter`（默认）、`rsshub` 或 `off` |
| `NIAN_JINA_READER`、`NIAN_JINA_KEY` | 「丢给小念」读不到正文时的兜底读取器及其 Key |
| `NIAN_WECHAT_CATALOG_SYNC`、`NIAN_WECHAT_RSS_BASE` | 公众号目录同步，及自建 we-mp-rss / WeWe RSS 的地址 |
| `NIAN_AIHOT_SOCKS_PROXY` | 仅在需要代理访问 AIHOT 时配置 |

凭据只放这几处：`.secrets/*.env`（环境变量形式）、`.secrets/public-llm.json`（公共筛选 Key）、网页「设置 → 模型连接」里每个用户自己的连接。不要把任何真值提交到仓库，也不要贴进 issue。

## 架构简图

```text
浏览器（web/，原生 ES 模块，无构建）
        │  同源 HTTP / JSON
        ▼
Node.js 服务（server/index.js）
  ├─ api.js / auth.js        接口、账号与会话
  ├─ pipeline/ + readers/    信源抓取 → 去重 → 归并 → 翻译；链接读取器
  ├─ scheduler.js            每日定时：公共信号处理与每人写卡
  ├─ llm/                    模型连接：用户自带 Key、跨服务商路由、公共筛选
  ├─ me*.js / follow*.js     档案、推演、决策卡与跟进
  └─ db.js                   SQLite（data/）
外部：RSS / HN / GitHub / Product Hunt / RSSHub / fxtwitter / Jina Reader / 各模型服务
```

目录对照：`server/` 服务端，`web/` 正式前端，`prototype/` 交互原型，`deploy/` 部署文件，`scripts/` 运维脚本，`test/` 自动化测试，`docs/` 文档。

## 文档入口

- 文档中心：[docs/README.md](docs/README.md)
- 当前生效的规格与决策索引：[docs/spec/INDEX.md](docs/spec/INDEX.md)
- 产品定义：[docs/global/product/产品定义.md](docs/global/product/产品定义.md)
- 系统架构：[docs/global/architecture/系统架构.md](docs/global/architecture/系统架构.md)
- 部署方案：[docs/global/delivery/部署方案.md](docs/global/delivery/部署方案.md)

## 参与

欢迎 issue 与 PR。提交前请运行 `npm test` 与 `npm run check:docs`。漏洞请不要公开提 issue，请用仓库 Security 页的「Report a vulnerability」私下提交。

## 许可证

[AGPL-3.0](LICENSE)。可以自由使用、修改和自托管；如果把修改后的版本作为网络服务提供给别人，需要同样以 AGPL-3.0 公开修改后的源码。

## 链接

- 产品：<https://nian.eccxai.com>
