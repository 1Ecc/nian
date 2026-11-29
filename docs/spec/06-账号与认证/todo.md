# 06 · 账号与认证滚动任务清单

> 当前状态：Spec 已出稿，待 ecc 审定并与后端工作区策略对齐后启动执行。

## 前置准备
- [ ] ecc 确认 `06-账号与认证` PRD、设计方案与接口契约
- [ ] 本地将当前 `v2.2` 改动整理成基线提交，从最新基线创建独立工作树（如 `git worktree add ../Nian-auth -b feat/account-auth`）

## 阶段 1 · 后端改造与多用户隔离（派 Codex 在工作树内完成）
- [ ] 新增认证模块（`scrypt` 口令哈希、`SHA-256` 会话 Token、`HttpOnly` Cookie、IP+账号限流、审计日志）
- [ ] 升级 `server/db.js`：建 `users` / `sessions` / `invite_codes` / `auth_audit_logs` 及 `user_kv` / `user_runs` / `user_shift_states` / `user_item_rescues` / `user_source_prefs`；重建 `me_dimensions` 复合主键并为全部私有表增 `user_id`
- [ ] 落地首名 `owner` 初始化与老单机数据库 + `.secrets/` 事务无损认领
- [ ] 实现 `.secrets/users/<user_id>/` 凭据隔离及「仅 `owner` 可用本机订阅 CLI」权限拦截
- [ ] 全量业务模块（`state` / `follow` / `signals` / `me` / `card-refine` / `settings` / `push` / `scheduler` / `pipeline`）注入 `userId` 上下文并防越权
- [ ] 更新服务器绑定与同源策略：`PAIBAN_ALLOW_REMOTE=1`（且已有活跃 `owner`）方可开放非回环监听，支持 `PAIBAN_TRUST_PROXY=1`
- [ ] 补齐自动化测试并运行 `npm test` 全部通过；合入主线并复测

## 阶段 2 · 前端接入与端到端验收
- [ ] 更新 `web/api.js`（`/api/auth/*`、`/api/admin/*` 与全局 `401` 重定向拦截）
- [ ] 实现纸墨风格居中 `#/login`（首次认领 / 登录 / 邀请码注册）
- [ ] 设置弹窗新增 `账号与安全` Tab（改密、设备会话列表与下线、登出、管理员邀请码与成员管理），并对 `member` 隐藏本机 CLI 订阅选项
- [ ] 完成隔离端到端浏览器验收（老库认领 + `owner`/`member` 数据全隔离 + 401 拦截 + 移动端窄屏）
