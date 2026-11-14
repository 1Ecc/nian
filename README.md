# 拍板（暂定名）

它替你刷，你只管拍板。

一个 to C 产品：替用户刷信息，把值得做的事写成每天最多 3 张决策卡，由用户拍板（试一下、再等等、不做），之后替用户跟进和对账。

## 现状

- 版本 0.1（2026-11-13）：真实信号进来，筛成变化，对照档案写成卡，拍板后进入跟进，页面能查每一条的去向。
- 第一轮用真实数据跑通了，记录在 [docs/验证记录.md](docs/验证记录.md)。
- 2026-11-13 起作为常驻服务跑在 ecc 的 Mac 上。
- **它还不能每天自己写卡和推送**。差两样：一个接上的模型，和推送的密钥。下一步见 [docs/规划.md](docs/规划.md) 的 M1。

## 运行

需要 Node.js 24 或更高。

```bash
npm install
```

```bash
npm start
```

然后打开 <http://localhost:4180>。第一次会进入建档页。

在 Claude Code 桌面版里，也可以用 `preview_start` 启动名为 `app` 的配置。

常用命令：

```bash
npm test
```

```bash
node server/cli.js daily
```

```bash
node server/cli.js status
```

`daily` 手动跑一次当天的日批，`status` 看当天刷了多少、筛成什么样、用了多少 token。

## 常驻服务

```bash
scripts/service.sh status
```

```bash
scripts/service.sh restart
```

```bash
scripts/service.sh logs
```

还有 `install` 和 `uninstall`。改了代码或 `.env` 之后要 `restart`。服务在跑的时候不要再 `npm start`，端口会冲突。

## 接上模型

没接模型时，它只能刷和去重，写不了卡。

打开 **我 → 配置**，选择两种接入方式之一：

- **订阅连接**：ChatGPT / Codex 或 Claude。当前个人部署通过本机已登录的 Codex CLI / Claude Code 调用；先安装工具并以订阅账户登录。工具不在 PATH 时，在“高级设置”填写完整路径。不会读写或复制 CLI 的登录凭据；API 计费登录不被接受。
- **自带密钥（BYOK）**：选 OpenAI、Anthropic、DeepSeek、通义千问、Kimi、智谱、OpenRouter，或自定义 OpenAI 兼容接口，填自己的 API Key、接口地址和写卡模型。归并模型留空时与写卡相同。

先点“测试连接”，再“仅保存”或“保存并使用”。可以保存多条连接，明确指定当前使用哪一条，也可以暂停。测试草稿不保存、不切换活动连接；不同模型会分别测试。测试、重试和起草档案也消耗用户自己的额度。

拍板不提供模型、不售卖模型额度，也不承担用户模型调用费用。暂停、额度不足或订阅认证失败时，不会自动切换到 API 付费账户。

新配置保存在 `.secrets/llm-connections.json`（仅本人可读、不进 Git），模型、连接、订阅分别存储，密钥只写不读。旧 `.secrets/llm.json` 或显式指定的原环境配置在第一次使用新版配置时迁移，原文件保留。

网页内的官方账户授权尚未实现。[Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) 的本地个人项目路径支持动态注册；付费或远程托管产品须申请相应接入资格。不能把本机 CLI 登录当成线上多用户授权。架构与后续接口见 [docs/模型连接迭代.md](docs/模型连接迭代.md)。

## 接上推送

“推送的密钥”是推送服务发给你的一串字符，谁拿着它谁就能往你的微信发消息，所以要当密码保管。两种任选一种：

- **Server酱的 SendKey**：到 <https://sct.ftqq.com> 用微信扫码登录，在“Key & API”页面复制。免费版每天 5 条。
- **企业微信群机器人的地址**：在企业微信里建一个群，群设置里添加机器人，复制它给的 Webhook 地址。

在 `.secrets/push.env` 里写其中一行，运行 `scripts/service.sh restart`，然后到“我”页点“发一条测试消息”：

- `PAIBAN_SERVERCHAN_KEY=你的 SendKey`：通过 Server酱推到个人微信。
- `PAIBAN_WECOM_WEBHOOK=机器人的完整地址`：推到企业微信的一个群里。

推送里的链接默认指向 `http://localhost:4180`。部署到服务器后，在 `.env` 里把 `PAIBAN_PUBLIC_URL` 改成对外的地址。

## 部署前必读

现在没有登录。服务默认只监听本机，**不要直接暴露到局域网或公网**。这也意味着推送里的链接现在只能在这台 Mac 上点开。

## 文档

- [docs/产品定义.md](docs/产品定义.md)：愿景故事、定位、框架、核心概念、设计原则
- [docs/形态决策.md](docs/形态决策.md)：为什么是现在这个形态，哪些事定了，哪些还没定
- [docs/页面与数据.md](docs/页面与数据.md)：每个页面做什么，数据结构
- [docs/需求清单.md](docs/需求清单.md)：逐条需求和各自的状态
- [docs/规划.md](docs/规划.md)：里程碑，档案和信号页往哪走
- [docs/架构.md](docs/架构.md)：系统怎么搭的，成本，安全
- [docs/调研-信号源与推送.md](docs/调研-信号源与推送.md)：信号源和推送通道的对比
- [docs/验证记录.md](docs/验证记录.md)：每一轮验证做了什么、发现了什么
- [reference/沟通记录.md](reference/沟通记录.md)：立项前的沟通记录

## 目录

- `server/`：接口、日批（刷、筛、译）、跟进、推送、定时
- `web/`：Web 页面，零依赖，无构建
- `scripts/service.sh`：把它装成这台 Mac 上的常驻服务
- `test/`：自动化测试
- `data/`：运行数据（数据库、档案草稿、模型请求留档），不进 Git
- `docs/`、`reference/`：文档和前期资料
- `prototype/`：最初的纯前端原型，示例数据，只作形态对照。`a/` 是选定的形态，`b/` 是没选中的。运行：`python3 -m http.server 4173 --directory prototype`
