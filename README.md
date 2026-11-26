# 小念（Nian）

> 接住你心里一闪而过的念头，平时替你养着，时机到了叫醒你。
> *(原暂定名“拍板”；定位：决策驱动的个人智能体 / Decision-Driven Personal Agent)*

一个面向个人创造者的 to C 产品：替你盯着世界的能力边界变化、拆解别人怎么用 AI 拼出作品的「造物配方」，对照你的多身份活档案做跨界推演，每天最多递给你 3 张决策卡。日常 30 秒快拍即走；遇到真正心动的，卡内过两招锻造成「蓝图金卡」，一键装填发射给外部 Agent 开工；还没到火候的梦想替你养着，条件齐了自动叫醒你，并定期对账复盘。

---

## 现状

- **v0.1 现行运行底座**（2026-11-13~14）：真实信号抓取（AIHOT / HN / GitHub / PH）、去重归并、决策卡流转、信号透明漏斗、微信推送代码、定时器、多模型连接（订阅 CLI + BYOK，22 项测试通过）已落地，并作为常驻服务跑在 ecc 的 Mac 上（端口 4180）。**尚未接通真实模型凭据与推送密钥进行连续 7 天实测**。
- **v2.0 大刀阔斧改版已对齐**（2026-11-26）：正式更名为 **「小念（Nian）」**，确立“一期核心形态大改造 → 二期 Personal Agent 化”的演进路线，并完成 `docs/` 项目管理文档体系重构。
- **下一步**：执行 **任务 2（前端、视觉、拆解、交互、文案设计与浏览器高保真可交互原型）**，验收后推进 V2-M1/M2/M3 研发。详尽现状见 [handoff.md](handoff.md)。

---

## 运行

需要 Node.js 24 或更高。

```bash
npm install
npm start
```

打开 <http://localhost:4180>。第一次会进入建档页。

常用命令：

```bash
npm test                 # 运行自动化测试（不联网）
node server/cli.js daily # 手动跑一次当天日批
node server/cli.js status # 查看抓取、筛选与 token 统计
```

### 常驻服务（Mac）

```bash
scripts/service.sh status
scripts/service.sh restart
scripts/service.sh logs
```

另有 `install` 和 `uninstall`。改了代码或 `.env` 后需 `restart`。服务运行中不要同时执行 `npm start`（端口 4180 会冲突）。

---

## 接上模型与推送

- **接上模型**：没接模型时只做抓取与规则去重，不能归并和写卡。打开界面配置入口（v0.1 在 **我 → 配置**，v2.0 迁入独立 **设置 → 模型连接**），支持 **本机订阅连接**（Claude Code / Codex CLI，不复制 token）与 **自带密钥（BYOK）**（OpenAI / Anthropic / DeepSeek / 通义千问 / Kimi / 智谱 / OpenRouter / 自定义兼容接口）。平台不提供模型，也不承担用户模型调用费用。凭据保存在 `.secrets/llm-connections.json`（仅本人可读，不进 Git）。详见 [docs/04-架构与调研/模型与Agent连接.md](docs/04-架构与调研/模型与Agent连接.md)。
- **接上推送**：在 `.secrets/push.env` 中配置 `PAIBAN_SERVERCHAN_KEY`（Server酱 SendKey）或 `PAIBAN_WECOM_WEBHOOK`（企业微信群机器人地址），重启服务后发测试消息。外网部署时在 `.env` 配置 `PAIBAN_PUBLIC_URL`。
- **安全提醒**：当前没有登录或访问口令，服务默认只监听 `127.0.0.1`，**开放局域网或公网前必须先加访问控制（R40）**。

---

## 文档导航（`docs/`）

完整索引见 [docs/README.md](docs/README.md)：

- **01-产品与定位/**
  - [产品定义.md](docs/01-产品与定位/产品定义.md)：灵魂、愿景故事（含数字核对）、定位、框架与原则
  - [形态与定位决策.md](docs/01-产品与定位/形态与定位决策.md)：v0.1→v2.0 决策脉络、命名与未决事项
  - [产品认知手册.md](docs/01-产品与定位/产品认知手册.md)：对内/对外四层十项底座、2026 Personal Agent 竞品对比与 TODO
- **02-设计与交互/**
  - [信息架构与页面.md](docs/02-设计与交互/信息架构与页面.md)：4 大主空间 + 独立设置弹窗 + 数据模型
  - [玩法与交互设计.md](docs/02-设计与交互/玩法与交互设计.md)：双轨拍板、蓝图金卡锻造、装填发射、游戏化跟进与 Muse 式对话建档
  - [视觉与文案规范.md](docs/02-设计与交互/视觉与文案规范.md)：视觉反差原则与语调规范（任务 2 固化）
- **03-规划与需求/**
  - [迭代规划.md](docs/03-规划与需求/迭代规划.md)：一期（v2.0）→ 二期（Personal Agent）里程碑
  - [需求清单.md](docs/03-规划与需求/需求清单.md)：R1–R41 基线 + R42–R61 v2.0 与二期需求全量跟踪
  - [提示词与推演设计.md](docs/03-规划与需求/提示词与推演设计.md)：造物配方拆解、Felix 四种野心跨界推演与轻量化教学飞轮
- **04-架构与调研/**
  - [系统架构.md](docs/04-架构与调研/系统架构.md)：现行架构 + v2.0 表与接口规划 + 安全与测试
  - [模型与Agent连接.md](docs/04-架构与调研/模型与Agent连接.md)：模型连接架构 + 一期导出/二期外部 Agent 接入
  - [调研-信号源与推送.md](docs/04-架构与调研/调研-信号源与推送.md)：信号源、推送通道与 2026 Personal Agent 调研
- **05-记录与归档/**
  - [验证记录.md](docs/05-记录与归档/验证记录.md) · [v0.1-决策基线归档.md](docs/05-记录与归档/v0.1-决策基线归档.md)
- **原始资料**：[reference/沟通记录.md](reference/沟通记录.md)

---

## 代码目录

- `server/`：接口、日批（刷、筛、译）、跟进、推送、定时、多模型连接
- `web/`：Web 页面（零依赖，无构建；待按 v2.0 重构）
- `scripts/service.sh`：Mac 常驻服务脚本
- `test/`：自动化测试
- `data/`：本地运行数据（不进 Git）
- `prototype/`：早期 A/B 形态对照纯前端原型（`python3 -m http.server 4173 --directory prototype`）
