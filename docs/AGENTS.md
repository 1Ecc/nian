# 文档治理与阅读规则（Single Source of Truth）

> 同步机制：`AGENTS.md` 为唯一源文档；同目录下的 `GEMINI.md` 必须是 Git 追踪的相对软链接（`ln -s AGENTS.md GEMINI.md`）。修改只在 `AGENTS.md` 进行，双端（Codex / Antigravity / Gemini）零漂移，且运行时按真实路径自动去重、不双倍占用上下文。

## 一、渐进式披露（3 层按需加载，严禁平铺全读）

1. **L0（路由层，始终精简）**：仅读根目录与本 `AGENTS.md`（各 `< 8 KB`），明确红线与目录入口。
2. **L1（索引层，按角色二选一）**：
   - **给模型看**：优先读 [spec/INDEX.md](spec/INDEX.md)（需求/模块状态与 ADR 索引表）；
   - **给人看**：优先读 [README.md](README.md) 与 [spec/README.md](spec/README.md)（地图 + 流程图）。
3. **L2（详情层，按任务精确打开）**：仅读取当前任务直接相关的 `spec/<需求名>/` 文档、`spec/ADR/NNNN-*.md` 或 [global/README.md](global/README.md) 所指全局文档。禁止扫描 `docs/` 全目录；除非明确追溯历史，否则忽略 [archive/](archive/README.md)。

## 二、分层目录结构（可按类扩展，不平铺根目录）

- [global/](global/README.md)：跨板块/全局不变或共用的资产（`product/` 产品定位、`architecture/` 技术与 Prompt 架构、`delivery/` 接口契约与总台账）。后续如有新全局大类（如 `ops/`、`evals/`），在 `docs/` 下建同类分层目录并更新本索引。
- [spec/](spec/README.md)：**当前生效的 Spec 驱动开发（SDD）中心**，收敛各需求/模块细化文档与 `ADR/` 全局决策。
- [archive/](archive/README.md)：只读历史归档与早期全量草稿，已被 `spec/` 替代，不作为现行开发依据。

## 三、SDD 单需求目录约定（`spec/<需求名>/`）

1. **单一落盘目录**：单个需求/板块的所有过程与定稿产物（按场景按需选择，不强求齐备、严禁建空占位文件）均收敛在 `spec/<需求名>/` 内：
   - `prd.md`：需求范围与验收口径（**须带 YAML frontmatter**）
   - `design.md`：交互、视觉或技术实现方案（**须带 YAML frontmatter**）
   - `todo.md`：滚动维护的任务清单（**禁止写 frontmatter**，直接用 Markdown checklist）
   - `prompt.md` / `README.md` / `issues/<主题>.md`：按需拆分的提示词、模块说明与问题记录
2. **Frontmatter 最小必填字段**（`prd.md` / `design.md` / `ADR/NNNN-*.md`）：
   - `id`、`title`、`type`（`prd | design | adr`）、`status`（`draft | review | active | accepted | superseded`）、`updated`（`YYYY-MM-DD`）；按需附 `version`、`related_adrs`。
3. **全局/横切决策（`spec/ADR/NNNN-<slug>.md`）**：
   - 影响全仓库的产品或架构定案只追加新 ADR，不覆写旧记录；替代旧决策时在头部加 `supersedes: ADR-XXXX`。

## 四、维护同步要求

- 新增、重构或变更 `spec/<需求名>/` 与 `ADR/` 状态时，**在同一提交内同步更新 [spec/INDEX.md](spec/INDEX.md)**。
- 提交文档修改前运行 `npm run check:docs`，确保软链接、体积上限、Frontmatter 与相对链接全部校验通过。
