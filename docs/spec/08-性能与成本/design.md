---
id: SPEC-08-DESIGN
title: 全系统性能、成本与稳定性优化（合并 Claude 与 Gemini 方案）
type: design
status: active
version: v0.1
updated: 2026-12-08
related_adrs:
  - ADR-0006
  - ADR-0009
  - ADR-0011
---

# 全系统性能、成本与稳定性优化

> 前提：不升级、不更换服务器，不替换用户模型。公共筛选按 [ADR-0011](../ADR/0011-platform-public-sift-and-daily-schedule.md) 改由平台连接全站跑一次。任务清单见 [todo.md](todo.md)。

## 0. 基线（2026-12-08 实测）

| 项 | 数值 |
|---|---|
| 日批漏斗 | 抓 748 条（AIHOT 600）→ 220 候选 → 5 批筛选（串行）→ 25 个变化 → 4 张卡，约 6 分钟 |
| 模型用量 | 筛选 24,064 入 / 10,118 出；写卡 18,319 入 / 11,462 出；缓存命中记为 0 |
| 送筛去向 | 无关 327，归入变化 113 |
| 服务端查询 | buildState 2.3ms、listShifts 12.8ms、listItems 2ms |
| 前端 | 101 个模块 + 13 个 CSS，原始 498KB / gzip 142KB，最长 import 链 22 层；`no-cache` 无 ETag；Caddy 无压缩 |

## 1. 「100 倍」能到哪

| 维度 | 结论 |
|---|---|
| 前端回访流量与静态耗时 | 能。版本化强缓存后回访只剩 index.html 与接口 |
| 公共筛选成本 | 能，倍数等于账号数。筛选提示词不含档案，结果与账号无关 |
| 调度吞吐（每小时可跑的账号数） | 接近。账号并发 + 单账号提速 |
| 单账号 token、首访冷启动、单账号日批墙钟 | 不能，分别约 2–4×、5–8×、3–10× |
| 服务端查询 | 已是毫秒级，不作为目标 |

## 2. Gemini 方案审核

| Gemini 主张 | 结论 | 处理 |
|---|---|---|
| rank 关 thinking、筛选批次并发、Caddy 压缩、ETag、modulepreload、SQLite pragma、调度并发、公共筛选全站一次 | 成立 | 采纳 |
| 校验重发时首轮 usage 漏记 | 成立（`openai.js` 校验失败丢弃 usage） | 采纳 |
| 崩溃后租约吞光 3 次重试、全天断更 | 部分成立：重试间隔 >10 分钟，第三次通常已过期。实际是浪费 2 次重试、延迟约 20 分钟 | 采纳修法：拿到租约才计数，停机释放租约 |
| 没有捕获 SIGTERM | 不成立，`server/index.js` 已处理；问题是不释放租约、`server.close` 会等长连接 | 改为补齐 |
| 给 `items(shared_shift_id)` 建索引 | 不可能：`shared_shift_id` 是 `visibleItems` 视图里的计算列 | 不做；改查执行计划补索引 |
| 补 `user_item_states(user_id,item_id)` 等索引 | 已是主键 | 不做 |
| 启动迁移每次全量跑 | 不成立，已有 kv 标记门控 | 不做 |
| 删除筛选的 `recipe` | 不合理：信号页「配方详情」依赖它 | 不做 |
| translate 直接关 thinking | 影响卡片质量，先评测 | 进 P1 评测 |
| rank→translate 调换顺序吃前缀缓存 | 不成立：两步系统提示不同，前缀从第一字节就不同 | 不做 |
| Keep-Alive 每次省 400ms、连接超时分离 | Node fetch 默认已复用连接，undici 默认连接超时 10s | 不做 |
| listShifts 一年后 4.5s | 线性外推，未实测 | 用 180 天造数基准验证后再定 |
| 输出 token 降 3–5× | 现有 usage 没拆出 reasoning token，未证实 | 先记录 reasoning token 再评估 |
| 跨语种实体锚点去重、预告按批词面过滤、写卡分组并发 | 合理但有质量风险 | P1，需评测守住 |
| `/api/state` ETag、`/api/run` 改异步 202 | 合理，收益小 | P2 |
| BBR、HTTP/3、日志轮转、内存上限 | 运维项，合理 | P2，部署时做 |

## 3. 方案

### 3.1 前端交付（Claude）

- Caddy `encode zstd gzip`。
- 启动时读入 web 目录，按内容哈希生成版本号；importmap 为本地模块补 `?v=`，`<head>` 注入全部 `modulepreload`；带版本号的资源 `immutable` 一年，index.html `no-cache` + ETag。不引入打包器（ADR-0009）。
- 静态响应从内存返回，去掉每请求同步 `stat`。

### 3.2 模型调用层（Codex · C1）

- rank 与 sift 一样关闭 DeepSeek thinking。
- 结构不合时把校验错误带进重问；本次调用内所有轮次的 usage 累加记账；`llm_calls` 增加 `reasoning`、`attempts` 列。
- 缓存命中取 `prompt_cache_hit_tokens` 与 `cached_tokens` 的较大值。
- 请求级结果缓存 `llm_cache`（管线步骤，24 小时）：重试、续跑、重启不重复付费，命中记 `outcome='cached'`。
- 熔断：同一连接连续失败后暂停 5 分钟，快速失败。
- SQLite：`synchronous=NORMAL`、`temp_store=MEMORY`、`cache_size`、启动与每日 `PRAGMA optimize`。

### 3.3 管线与调度（Codex · C2）

- 筛选批次并发（默认 3，`NIAN_SIFT_CONCURRENCY`），截断拆分的两半并行；写卡逐张兜底并发 2。
- 租约：拿到租约才计重试次数；停机时释放本进程持有的租约；补 `unhandledRejection` / `uncaughtException`。
- 调度：账号并发池（默认 2），推送不被慢日批阻塞。
- 抓取响应体上限 5MB。

### 3.4 公共筛选全站一次与每日时刻（Codex · C3，ADR-0011）

- 每天 `NIAN_PUBLIC_AT`（默认 06:00）：抓公共源 → 平台连接筛一次 → 产出全站共享的变化（`owner_user_id IS NULL`）。
- 平台连接独立于任何用户：默认 `https://api.deepseek.com` + `deepseek-flash`（DeepSeek V4.1 Flash 1017），密钥放 `.secrets/`；可改地址指向自托管模型。每日 token 上限，超限时只做规则筛选并留待续跑。
- 账号日批不再筛公共条目，只筛私人条目、挑卡、写卡；读时过滤掉证据全部来自该账号已停用源的公共变化。
- 未配置平台连接时保持旧行为（各账号自己筛），本机开发不受影响。
- 每日定时写卡：设置「每天定时写卡」开关（默认关）与时刻（默认 06:30，不早于公共处理时刻）。关着时由用户手动触发。推送时刻不变。
- 稳定性：公共处理持租约 `public:<day>`，进度存系统账号 `public_sift:<day>`，中断后按批次续跑；定时最多 3 次、间隔 10 分钟。3 次仍失败（或手动写卡时公共处理报错）就降级：账号照常筛私人信号并写卡，`stats.sift.degraded=true`，没筛完的公共条目（`public_fate` 为空）次日续筛。只有别的进程正持有租约时，账号才停在 `awaiting-public` 等结果。

## 4. 验收

- `npm test` 全绿，新增：校验重问与 usage 累加、结果缓存、熔断、并发筛选、租约计数、公共筛选共享与停用源过滤、定时写卡开关。
- 从 `llm_calls` 统计：每账号每日 token、缓存命中率、每步 p95、失败率；公共筛选每日调用次数与账号数无关。
- 前端：回访静态请求全部命中缓存；首页 modulepreload 覆盖全部本地模块。

## 5. 实施记录（2026-12-08，分支 `feat/perf-cost`）

| 提交 | 内容 |
| --- | --- |
| `d130e08` | 前端交付 §3.1，设置页「写卡与推送」 |
| `d3347c3` | C1 模型调用层 §3.2 |
| `7c0cfd7` `45f8531` | C2 管线与调度 §3.3，关停时释放租约 |
| `68a13a2` | C3 公共筛选与定时写卡 §3.4，含失败降级 |

实测：本机 `npm test` 240/240。前端回访静态资源 0 字节，HTML 返回 304。上线要做三件事：一是把平台密钥写进服务器 `.secrets/public-llm.json`（`{"apiKey": "..."}`，权限 0600）；二是打开 `NIAN_SCHEDULER`；三是在设置里打开每个账号的「每天定时写卡」，它默认关。
