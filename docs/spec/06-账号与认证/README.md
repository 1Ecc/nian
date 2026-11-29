# 06 · 「账号与认证」板块 Spec

> 状态：`review`（`v2.3` 方案、PRD、Schema 迁移与全链路交互设计已对齐，待 ecc 审定后先派 Codex 在独立 worktree 实现后端，再对接前端）

## 板块职责

为 **Nian（小念）** 补齐标准化、零外部依赖的账号体系、会话安全、多用户严格数据/凭据隔离及受控的远程访问开放前提，解决单机无登录态下无法开放手机/局域网或多人隔离使用的问题。

核心架构决策见 [ADR-0005](../ADR/0005-multi-user-account-and-auth-isolation.md)。

## 板块文档

- [prd.md](prd.md)：角色权限、生命周期流程、共享与私有数据边界、安全规范与验收标准（`v2.3`）
- [design.md](design.md)：登录/建档/账号设置 UI 设计、完整 SQLite 多用户 Schema 与无损迁移脚本规范、`scrypt`+`HttpOnly` 会话实现、两阶段派活路线（`v2.3`）
- [todo.md](todo.md)：Worktree 创建、Codex 后端派单与前端接入验收清单
