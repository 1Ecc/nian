# 小念（Nian）文档中心

> **定位**：决策驱动的个人智能体（Decision-Driven Personal Agent）—— *接住你心里一闪而过的念头，平时替你养着，时机到了叫醒你。*
> **现状**：核心四板块 `v2.2` Spec、`prototype/v2/`（`4181`）及后端（`62` 项测试全绿）均已持续推进；文档按 **`global / spec / archive`** 分层渐进披露，禁止平铺全量扫描。

---

## 阅读入口（渐进式披露）

1. **规则入口（L0）**：[AGENTS.md](AGENTS.md)（`GEMINI.md` 软链接同步，定义结构、SDD 产物、Frontmatter 与 ADR 规则）。
2. **模型索引（L1）**：[spec/INDEX.md](spec/INDEX.md)（需求/模块状态表、`ADR-0001`~`0004` 与接口/任务直达）。
3. **人类导览（L1）**：[spec/README.md](spec/README.md)（业务闭环 ASCII 总图与 SDD 目录说明）。
4. **全局共享资产**：[global/README.md](global/README.md)（产品定位、技术架构与跨端交付契约）。
5. **当前代码状态**：仓库根目录 [handoff.md](../handoff.md)。

---

## 三大顶层分类

| 目录 | 定位 | 阅读策略 |
|---|---|---|
| [spec/](spec/README.md) | **当前生效 SDD 中心**（按模块收敛 `prd.md / design.md / prompt.md / todo.md / issues/` + 全局 `ADR/`） | 默认以此为准，按任务精准进入对应目录 |
| [global/](global/README.md) | **全局共识与共享契约**（`product/`、`architecture/`、`delivery/`） | 需要看全局定位、接口契约或双端任务清单时再读取 |
| [archive/](archive/README.md) | **只读历史归档**（`v0.1` 基线、`v2.0` 早期全量设计、首轮验证日志） | 已由 `spec/` 替代，非明确追溯历史勿读 |
