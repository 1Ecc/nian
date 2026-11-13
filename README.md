# 拍板（暂定名）

它替你刷，你只管拍板。

一个 to C 产品：替用户刷信息，把值得做的事写成每天最多 3 张决策卡，由用户拍板（试一下、再等等、不做），之后替用户跟进和对账。

## 现状

- 版本 0.1（2026-11-13）：真实信号进来，筛成变化，对照档案写成卡，拍板后进入跟进，页面能查每一条的去向。
- 第一轮用真实数据跑通了，记录在 [docs/验证记录.md](docs/验证记录.md)。
- **它还不能每天自己跑**。差三样：模型的密钥、推送的密钥、一台一直开着的机器。下一步见 [docs/规划.md](docs/规划.md) 的 M1。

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

## 接上模型

没接模型时，它只能刷和去重，写不了卡。

在项目根目录建 `.secrets/anthropic.env`，写一行 `ANTHROPIC_API_KEY=你的密钥`，重启。`.secrets/` 不进 Git。

默认两步都用 Claude Opus 5.5，一个人用一个月约 15 美元。怎么换模型、怎么省钱，见 [docs/架构.md](docs/架构.md) 的“成本”一节和 [.env.example](.env.example)。

## 接上推送

在 `.secrets/push.env` 里写其中一行，重启，然后到“我”页点“发一条测试消息”：

- `PAIBAN_SERVERCHAN_KEY=你的 SendKey`：通过 Server酱推到个人微信。
- `PAIBAN_WECOM_WEBHOOK=机器人的完整地址`：推到企业微信的一个群里。

推送里的链接默认指向 `http://localhost:4180`。部署到服务器后，在 `.env` 里把 `PAIBAN_PUBLIC_URL` 改成对外的地址。

## 部署前必读

现在没有登录。服务默认只监听本机，**不要直接暴露到公网**。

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
- `test/`：自动化测试
- `data/`：运行数据（数据库、档案草稿、模型请求留档），不进 Git
- `docs/`、`reference/`：文档和前期资料
- `prototype/`：最初的纯前端原型，示例数据，只作形态对照。`a/` 是选定的形态，`b/` 是没选中的。运行：`python3 -m http.server 4173 --directory prototype`
