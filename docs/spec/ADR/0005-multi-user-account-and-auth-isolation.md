---
id: ADR-0005
title: 多账号数据隔离、会话认证与网络开放边界
type: adr
status: accepted
updated: 2026-11-29
---

# ADR-0005：多账号数据隔离、会话认证与网络开放边界

## 背景

Nian（小念）此前仅服务单个本机用户，依赖强绑定 `127.0.0.1` 回环地址兜底安全（无 `users` / `sessions` 表，业务表无 `user_id`，凭据存放全局 `.secrets/`）。随着日常真用推进，需要补齐完整的账号登录体系，并一步到位支持安全可控的多账号隔离、邀请码注册，以及在认证前置满足后按开关放开局域网/反代供手机访问。

## 决策

1. **隔离模型（方案 B · 共享公共抓取池 + `user_id` 严格私有隔离）**
   - **公共池共享**：内建信源抓取的 `items`（`owner_user_id IS NULL`）与客观变化 `shifts` 主体内容在全站复用，节省外部抓取开销。
   - **私有层全隔离**：所有涉及个人身份、偏好、模型预算、隐私凭据与状态流转的数据严格按 `user_id` 隔离，包括：`user_kv`（档案/设置/条件/已读状态）、`cards`、`decisions`、`trials`、`waits`、`ledger`、`drops`、`pushes`、`card_chats`、`feedback_events`、`me_dimensions`、`me_dimension_events`、`learned_proposals`、`me_dialog_sessions`、`user_runs`、`user_shift_states`、`user_item_rescues`、`user_source_prefs` 及用户自建 `sources`/`items`。
2. **零依赖账号认证与邀请码准入**
   - 使用 Node.js 内置 `crypto.scrypt`（16 字节随机盐）存储口令哈希，校验使用 `crypto.timingSafeEqual`。
   - 首名初始化建立的账号为唯一或初始 **`owner`（管理员/宿主主人）**；已有单机数据库（`data/paiban.db`）和 `.secrets/` 在首次建号时**事务性自动认领迁移归属该 `owner`**，零数据丢失。
   - 后续新用户默认关闭公开注册，须持管理员签发的有效**邀请码**（限次数/有效期/可吊销）通过邮箱/用户名 + 密码注册为 **`member`**。
   - 浏览器持有随机高熵 `session_token` Cookie（`HttpOnly; SameSite=Lax; Path=/`，HTTPS / 受信任反代下启用 `Secure`），数据库 `sessions` 表仅存 `SHA-256(token)`，支持 30 天滑动续期、设备列表查看与主动踢出/登出。
3. **凭据与本机订阅安全红线（延续 `ADR-0003`）**
   - 凭据按用户目录隔离：`data` 根目录下 `.secrets/users/<user_id>/llm-connections.json` 与 `push.json`（目录 `0700`、文件 `0600`），绝不进库、不进日志、不返前端。
   - **宿主 CLI 订阅隔离铁律**：本机订阅适配器（`Claude Code CLI` / `Codex CLI`）会调用宿主机器上的本机登录态，因此**仅 `owner` 角色允许使用本机订阅连接**；所有 `member` 账号仅允许配置各自独立的 BYOK API Key，服务端对非 `owner` 的订阅调用/保存/测试一律返回 `403`。
4. **网络监听与反代安全开关**
   - 默认行为不变：仅监听本机回环地址（`127.0.0.1` / `::1` / `localhost`）。
   - 非回环绑定（如 `0.0.0.0` 或局域网 IP 供手机访问）**必须同时满足**：显式设置 `PAIBAN_ALLOW_REMOTE=1` **且** 数据库已存在有效启用的 `owner` 账号；未完成初始化时拒绝监听非回环地址。
   - 部署于 TLS 反向代理之后时支持 `PAIBAN_TRUST_PROXY=1`，按规范 `Origin` + `X-Forwarded-Proto` 校验同源写入与下发 `Secure` Cookie。

## 后果

- 第一阶段由 Codex 在独立 `git worktree` 中完成服务端用户/会话表设计、单机数据零丢迁移、`user_id` 查询上下文注入、认证/管理路由与定时任务拆批；期间严格保证现有 86 项测试等价覆盖或平滑升级扩展。
- 第二阶段对接正式 `web/`：新增极简居中 `#/login`（含首次认领 / 登录 / 邀请注册）与设置内 `账号与安全` Tab（含管理员邀请码与成员面板）。
- 详细需求、表结构、迁移流程与 API 契约见 [docs/spec/06-账号与认证/](../06-账号与认证/README.md) 与 [前后端接口契约.md](../../global/delivery/前后端接口契约.md)。
