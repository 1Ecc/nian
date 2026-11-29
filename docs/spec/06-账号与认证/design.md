---
id: SPEC-06-DESIGN
title: 「账号与认证」技术架构与 UI 设计
type: design
status: review
version: v2.3
updated: 2026-11-29
related_adrs:
  - ADR-0003
  - ADR-0004
  - ADR-0005
---

# 「账号与认证」技术架构与 UI 设计

> 版本：`v2.3` · 日期：**2026-11-29** · 状态：**待 ecc 审定后派 Codex 在独立 worktree 执行后端**

---

## 一、前端视觉与交互设计（沿用 `Nian` 纸墨克制风格）

### 1. 路由与状态机
在 `web/` 启动流加入前置鉴权判定（`boot()`）：
1. 首屏先请求 `GET /api/auth/status`（轻量公开接口，不含业务数据）。
2. 分支处理：
   - `authenticated === false`：挂载独立居中认证视图（不渲染左侧工作区导航栏与 `#chat-pane`），URL 置为 `#/login`。
     - 若 `setupRequired === true`：显示 **「认领并初始化主人账号」** 表单（含 `legacyDataPresent` 温和提示条）。
     - 若 `setupRequired === false`：默认显示 **「登录 Nian」** 表单；下方附轻量切换链接 **「有邀请码？注册账号」**，切换为邀请码注册表单。
   - `authenticated === true`：请求 `GET /api/state`，根据 `state.profileReady` 进入 **3 步首次建档** 或正常 `#/today`。
3. 全局 `api()` 响应拦截：任意非登录请求若返回 HTTP `401`，清空前端运行态并立即切回登录视图，提示「登录已失效，请重新登录」。

### 2. 登录 / 注册页视觉规范
- **版式**：与当前 `tokens.css` 保持同一纸墨暖白（`--bg: #F7F7F5` / 暗色 `#0F1012`）与单张圆角卡片（`max-width: 420px`，柔和阴影 `--shadow-modal`），绝不堆砌营销海报或复杂背景。
- **页头**：顶部显示圆形标记 + **`Nian`** + 一句轻副标「每天只为你留最值得拍板的决定」。
- **错误提示**：行内克制红色轻提示框，不弹出刺眼浏览器原生 `alert`。

### 3. 「设置」新增 Tab 1：`账号与安全`
- 在现有 5 个设置 Tab 前或末尾追加 **`账号与安全`**（`account`）：
  1. **个人资料卡片**：显示账号名、角色徽章（`主人` / `成员`）、显示名称编辑框与保存按钮。
  2. **修改密码折叠/轻量表单**：当前密码 + 新密码 + 确认新密码 + `更新密码`（提示「修改后将下线其余已登录设备」）。
  3. **已登录设备**：紧凑列表显示各会话的设备标识（解析 User-Agent 为 `Chrome · macOS` / `Safari · iPhone` 等人话摘要）、最近活跃时间、`当前设备` 标签与 `下线` 按钮；右上角提供 `退出其他全部设备`。
  4. **管理员专区（仅 `role === 'owner'` 渲染）**：
     - **邀请码**：新建表单（备注 + 可用次数 + 有效天数）+ 邀请码一键复制列表 + `吊销`；
     - **成员管理**：成员账号列表（账号名 / 状态 / 最近登录）+ `停用 / 启用` 切换按钮。
  5. **底部操作**：`退出当前账号` 按钮。
- 同时在 `模型连接` Tab 中：当 `currentUser.role !== 'owner'` 时，不展示本机 CLI 订阅选项（仅展示并允许新增/测试/使用 BYOK API Key 连接），文案写明「成员账号仅支持使用你自己的模型 API 密钥」。

---

## 二、后端架构、SQLite 多用户迁移与安全设计

### 1. 新增核心系统表（`server/db.js`）

```sql
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,                 -- uuid
  username TEXT NOT NULL UNIQUE,       -- 规范化小写（支持邮箱或字母数字下划线）
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK(role IN ('owner', 'member')),
  password_hash TEXT NOT NULL,         -- scrypt:<salt_hex>:<key_hex>
  disabled INTEGER NOT NULL DEFAULT 0,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,                 -- uuid（供设备列表展示与踢出，不泄露 token）
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,     -- SHA-256 hex of raw cookie token
  user_agent TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user_active ON sessions(user_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS invite_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,      -- SHA-256 hex（列表仅展示前缀 prefix 如 NIAN-9K...）
  code_prefix TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  username TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL,                 -- setup|login_ok|login_fail|register|logout|pwd_change|revoke_session|user_status|invite_create
  ip TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
```

### 2. 多用户业务表隔离方案与已有单机表升级策略

**核心原则**：消除旧表以单实体 ID 作为全局唯一主键导致的多用户碰撞隐患（特别是 `kv`、`me_dimensions`、`runs`、`sources`、`items`、`shifts` 状态）。

| 分类 | 表名 | 改造方式（兼容旧库无损迁移） |
|---|---|---|
| **新增用户隔离状态表** | `user_kv` | `(user_id, k, v, PRIMARY KEY (user_id, k))` 替代全库 `kv` 存 `profile` / `settings` / `me_conditions` / `seen:<day>` / `finished:<day>` / `retro_7d_done` |
| | `user_runs` | `(user_id, day, stage, started_at, finished_at, stats, note, error, PRIMARY KEY (user_id, day))` 记录每个人的每日推卡/重试态 |
| | `user_shift_states` | `(user_id, shift_id, fate, fate_reason, card_id, prioritized, sent_to_wait_id, updated_at, PRIMARY KEY (user_id, shift_id))` 把“是否进卡/跳过理由/明日优先/转在等”从公共 `shifts` 剥离 |
| | `user_item_rescues` | `(user_id, item_id, rescued, updated_at, PRIMARY KEY (user_id, item_id))` 替代 `items.rescued` 全局列 |
| | `user_source_prefs` | `(user_id, source_id, enabled, updated_at, PRIMARY KEY (user_id, source_id))` 管理每个人对内建信源的开关覆盖 |
| **共享主池 + 归属过滤** | `sources` | 增加 `owner_user_id TEXT`（内建源为 `NULL`，用户自定义源写创建者 `user_id`；查询时只返回 `owner_user_id IS NULL OR owner_user_id = ?`） |
| | `items` | 增加 `owner_user_id TEXT`（公共源抓回为 `NULL`，用户 `drops`/自建源抓回写 `owner_user_id`；信号检索严格限制 `owner_user_id IS NULL OR owner_user_id = ?`） |
| | `shifts`, `shift_history` | 保留客观变化标题、事实描述、阶段、配方与依据链接；是否入卡与跳过原因按 `user_shift_states` 联查 |
| **强制加 `user_id` 列或重建复合主键的私有表** | `me_dimensions` | **必须重建为复合主键 `PRIMARY KEY (user_id, id)`**（否则两用户不能都有 `career` 行！） |
| | `cards`, `decisions`, `trials`, `waits`, `ledger`, `drops`, `pushes`, `card_chats`, `feedback_events`, `me_dimension_events`, `learned_proposals`, `me_dialog_sessions` | `ALTER TABLE ADD COLUMN user_id TEXT`（建索引 `(user_id, ...)`）；新写主键保持 UUID 或 `${userId}:${cardId}` 避免 `t-<cardId>` 等后缀冲突 |

#### 旧库与凭据零丢认领（Owner Setup 事务）
1. 系统启动 `openDb()` 时执行幂等结构升级（表迁移 + `ALTER TABLE` + 仅一次重建 `me_dimensions` 保留旧行，暂置 `'__legacy_owner__'` 占位）。
2. 当用户提交 `POST /api/auth/setup` 创建首个 `owner` 时，在一个原子 SQLite 事务 + 文件系统操作中：
   - 创建 `owner` 用户记录；
   - 将所有 `'__legacy_owner__'`（或 `user_id = ''`）的私有表记录与老 `kv` 中的业务键迁移至 `user_id = owner.id`；
   - 将原根目录 `.secrets/llm.json`、`.secrets/llm-connections.json`、`.secrets/push.json` 安全移动至 `.secrets/users/<owner.id>/`（仅当目标目录尚不存在且存在旧文件时执行）；
   - 自动记录一条 `setup` 审计日志并生成首个登录会话 Cookie。

### 3. 凭据与运行时配置隔离（`server/llm/` & `server/push.js`）
- 新增 `userSecretsRoot(config, userId)` 解析到 `path.join(config.root, '.secrets', 'users', userId)`（严格校验 `userId` 为安全 UUID，防路径穿越）。
- 新增或改造 `getUserLlmRuntime(config, user)` 与 `createUserLlm(config, user, ctx)`：
  - 若读出或传入的 `mode === 'subscription'` 且 `user.role !== 'owner'`，**直接抛出 `UserError('仅系统主人账号可使用本机订阅连接，请添加自有 API 密钥', 403)`**；
  - `switchable` LLM 按 `(config, user)` 分别持有缓存实例并支持按用户独立 `reload()`。
- **禁止环境变量开发 Key 误混入成员**：`PAIBAN_LLM` 等宿主机环境变量仅作兼容或测试注入（`fixture`），绝不为普通注册成员自动激活任何默认模型。

### 4. 日批流水线与调度器拆层（`server/pipeline/run.js` & `server/scheduler.js`）
1. **公共阶段（`runSharedDaily`）**：由调度器在触发前执行一次，按启用过至少 1 次的内建公共源抓取 -> 规范去重 -> 若全局配置或 `owner` 有可用归并模型（`sharedSifter`）生成客观 `shifts`（或按用户各自用自己模型对公共未处理 `items` 做个人版筛选，保障零跨用户额度挪用——**严格规则**：未配置共享抓筛模型或不想由管理员代付 `sift` 费用时，`items` 抓取全站共用，而 `sift` 与 `translate` 均由各活跃用户的个人连接在隔离任务中独立执行！待实施阶段由 Codex 按如下无争议策略落地：
   - **公共抓包（0 LLM 成本）**：所有内建开源信源定时并行抓一次存 `items(owner_user_id IS NULL)`；
   - **个人 AI 筛选 + 写卡（100% 走个人连接）**：遍历所有未停用且有有效个人模型连接的 `users`，逐个隔离执行个人 `sift`（仅针对未产生过 `user_shift_states` 的公共新条 + 本人 `drops` / 自建源）与 `translate`，写入各自 `user_shift_states` 与 `cards` / `user_runs`；
   - **个人到期提醒与晨间推送**：对照各自 `user_kv.settings.pushTime`（默认 `08:00`）独立发送至各自 `.secrets/users/<uid>/push.json` 配置的渠道）。
   > 注：以上「公共抓包免费共用、个人模型完全自费隔离执行」**100% 满足 `ADR-0003`“绝不消耗一个用户的模型额度服务他人”**，且逻辑最干净无歧义。

### 5. 路由、中间件与认证接口设计
- 在 `server/index.js` / `server/api.js` 顶层中间件：
  - 白名单放行：`GET /`、静态网页资源（`web/*`）、`GET /api/auth/status`、`POST /api/auth/setup`、`POST /api/auth/login`、`POST /api/auth/register`、`POST /api/auth/logout`。
  - 其余全部 `/api/*` 请求必须经 `requireAuth(req)` 校验：解析 Cookie `nian_session`（`SHA-256` 查 `sessions` 且 `revoked_at IS NULL AND expires_at > now` 且关联用户 `disabled === 0`），命中后续期 `last_seen_at` 并注入 `ctx.user = { id, username, displayName, role }`；失败统一返回 HTTP `401 { error: '请先登录' }`。
  - `/api/admin/*` 额外校验 `ctx.user.role === 'owner'`，否则返回 HTTP `403 { error: '仅管理员可执行此操作' }`。
- 启动安全校验（`server/index.js`）：
  - 若 `config.host` 非回环地址（`127.0.0.1` / `::1` / `localhost`）：
    - 未设 `PAIBAN_ALLOW_REMOTE=1` → 拒绝启动；
    - 已设 `PAIBAN_ALLOW_REMOTE=1` 但数据库中 `SELECT count(*) FROM users WHERE role='owner' AND disabled=0` 为 `0` → 拒绝启动并明确提示「请先在本机回环地址完成管理员初始化后再开放远程访问」。
- `Origin` / `Referer` 校验增强：支持从 `PAIBAN_PUBLIC_URL`（逗号分隔可信来源列表，或同 `Host` 同源检查）匹配安全写请求。

---

## 三、分两阶段执行路线

1. **阶段 1（独立 Worktree · Codex 负责后端，由 Antigravity 复测整合）**：
   - 前置：基于已定稿且实测通过的 `v2.2` 代码创建一个干净基线（须先与 ecc 确认是否本地 commit `v2.2` 改动后新建 worktree `../Nian-auth`，分支 `feat/account-auth`）。
   - 派 `codex-worker` (`gpt-6.2-sol`, `high`, `-Mode write`) 落地：`server/auth.js`、`server/db.js` 多用户迁移与认领、全模块 `userId` 上下文注入、用户级 `.secrets/users/<uid>/`、`scheduler` 按用户独立筛选写卡推送、安全边界校验及完整自动化测试（跨用户越权/401/邀请码/member 禁 CLI/旧库无损认领/限流）。
   - Antigravity 复审 diff 并运行全量 `npm test`。
2. **阶段 2（Antigravity 负责前端接入与全流程浏览器 E2E 验收）**：
   - 更新 `web/api.js`（401 监听与认证/管理方法）、新增居中 `#/login`（初始化 / 登录 / 邀请注册）与 `设置 → 账号与安全` Tab，更新模型连接按角色隐藏 CLI。
   - 使用隔离端口与临时目录分别验通：老库认领迁移、`owner` 登录 + 生成邀请码、`member` 注册隔离 + 禁止 CLI 订阅 + 改密踢会话、移动端 `390px` 登录与排版。
