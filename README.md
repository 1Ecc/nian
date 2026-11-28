# 小念（Nian）

> 接住你心里一闪而过的念头，平时替你养着，时机到了叫醒你。
> *(原暂定名“拍板”；定位：决策驱动的个人智能体 / Decision-Driven Personal Agent)*

一个面向个人创造者的 to C 产品：替你盯着世界的能力边界变化、拆解别人怎么用 AI 拼出作品的「造物配方」，对照你的多身份活档案做跨界推演，每天最多递给你 3 张决策卡。日常 30 秒快拍即走；遇到真正心动的，卡内过两招锻造成「蓝图金卡」，一键装填发射给外部 Agent 开工；还没到火候的梦想替你养着，条件齐了自动叫醒你，并定期对账复盘。

---

## 现状

- **v0.1 现行运行底座（优化前）**（2026-11-13~14）：真实信号抓取（AIHOT / HN / GitHub / PH）、去重归并、决策卡流转、信号透明漏斗、微信推送代码、定时器、多模型连接（订阅 CLI + BYOK，22 项测试通过）已落地，默认运行在端口 `4180`。**尚未接通真实模型凭据与推送密钥进行连续 7 天实测**。
- **v2.0 大刀阔斧改版已对齐**（2026-11-26）：正式更名为 **「小念（Nian）」**，确立“一期核心形态大改造 → 二期 Personal Agent 化”的演进路线，并启用 [docs/spec/](docs/spec/README.md) 分板块 SDD 管理。
- **v2.2 原型与后端持续交付中**：`prototype/v2/`（端口 `4181`）已落地「我」「信号」「今日」「跟进」四主空间并合入对应后端；详尽进展见 [handoff.md](handoff.md) 与 [docs/spec/INDEX.md](docs/spec/INDEX.md)。

---

## 运行与对比预览

需要 Node.js 24 或更高。两套前端默认使用不同端口，**可以同时启动并排对比**：

### 1. 打开优化后的 v2.0 前端原型（纯前端，零依赖）

```bash
node scripts/preview-v2.mjs
```

浏览器打开 <http://127.0.0.1:4181>（内置完整演示数据，支持体验四主空间、快拍、卡内「过两招」锻造蓝图金卡、装填发射与分享图导出、游戏化跟进、Muse 式对话建档及独立设置弹窗）。

### 2. 打开优化前的 v0.1 现行前端（正式底座）

```bash
npm install
npm start
```

浏览器打开 <http://localhost:4180>（第一次会进入旧版五步建档页；若本地已有运行数据则直接进入旧版界面）。
*(如需查看更早期的 A/B 形态静态对照原型，可运行 `python3 -m http.server 4173 --directory prototype` 后访问 <http://localhost:4173/a/> 与 <http://localhost:4173/b/>。)*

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

- **接上模型**：没接模型时只做抓取与规则去重，不能归并和写卡。打开界面配置入口（v0.1 在 **我 → 配置**，v2.0 迁入独立 **设置 → 模型连接**），支持 **本机订阅连接**（Claude Code / Codex CLI，不复制 token）与 **自带密钥（BYOK）**（OpenAI / Anthropic / DeepSeek / 通义千问 / Kimi / 智谱 / OpenRouter / 自定义兼容接口）。平台不提供模型，也不承担用户模型调用费用。凭据保存在 `.secrets/llm-connections.json`（仅本人可读，不进 Git）。详见 [docs/global/architecture/模型与Agent连接.md](docs/global/architecture/模型与Agent连接.md)。
- **接上推送**：在 `.secrets/push.env` 中配置 `PAIBAN_SERVERCHAN_KEY`（Server酱 SendKey）或 `PAIBAN_WECOM_WEBHOOK`（企业微信群机器人地址），重启服务后发测试消息。外网部署时在 `.env` 配置 `PAIBAN_PUBLIC_URL`。
- **安全提醒**：当前没有登录或访问口令，服务默认只监听 `127.0.0.1`，**开放局域网或公网前必须先加访问控制（R40）**。

---

## 文档导航（`docs/`）

遵循渐进式披露，完整入口见 [docs/README.md](docs/README.md) 与规则 [docs/AGENTS.md](docs/AGENTS.md)：

- **spec/**（**当前生效 SDD 中心**）：
  - [README.md](docs/spec/README.md)（人读地图 + 流程图） · [INDEX.md](docs/spec/INDEX.md)（模型索引 + 状态表） · `ADR/`（全局永久决策）
  - 分板块：`00-全局与视觉` / `01-今日` / `02-跟进` / `03-信号` / `04-我` / `05-设置与连接`
- **global/**（**全局共识与跨板块资产**，完整索引见 [docs/global/README.md](docs/global/README.md)）：
  - `product/`：[产品定义.md](docs/global/product/产品定义.md) · [形态与定位决策.md](docs/global/product/形态与定位决策.md) · [产品认知手册.md](docs/global/product/产品认知手册.md)
  - `architecture/`：[系统架构.md](docs/global/architecture/系统架构.md) · [后端架构-信号与我.md](docs/global/architecture/后端架构-信号与我.md) · [模型与Agent连接.md](docs/global/architecture/模型与Agent连接.md) · [提示词与推演设计.md](docs/global/architecture/提示词与推演设计.md) · [调研-信号源与推送.md](docs/global/architecture/调研-信号源与推送.md)
  - `delivery/`：[README.md](docs/global/delivery/README.md) · [前后端接口契约.md](docs/global/delivery/前后端接口契约.md) · [前端与体验任务清单.md](docs/global/delivery/前端与体验任务清单.md) · [后端任务清单-Codex.md](docs/global/delivery/后端任务清单-Codex.md) · [迭代规划.md](docs/global/delivery/迭代规划.md) · [需求清单.md](docs/global/delivery/需求清单.md)
- **archive/**（**只读历史归档**）：[README.md](docs/archive/README.md)
- **原始资料**：[reference/沟通记录.md](reference/沟通记录.md) · [reference/muse/](reference/muse/)

---

## 代码目录

- `server/`：接口、日批（刷、筛、译）、跟进、推送、定时、多模型连接（当前为 v0.1）
- `web/`：正式 Web 页面（零依赖无构建，当前为 v0.1，待原型验收后按 v2.0 重构）
- `scripts/preview-v2.mjs`：v2.0 原型纯前端预览服务（`http://127.0.0.1:4181`）
- `scripts/service.sh`：Mac 常驻服务脚本
- `test/`：自动化测试
- `data/`：本地运行数据（不进 Git）
- `prototype/`：`v2/` 为小念 v2.0 高保真可交互原型（`FE-03`）；`a/`、`b/` 为早期 A/B 形态对照原型
