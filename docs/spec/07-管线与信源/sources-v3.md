---
id: SPEC-07-SOURCES-V3
title: 信源 v3（方案 A「设置里做透」）前后端契约：公共池申请审核、X 免费桥、公众号目录、丢给小念当场读
type: design
status: active
version: v3.1
updated: 2026-12-11
related_adrs:
  - ADR-0006
  - ADR-0010
  - ADR-0011
  - ADR-0013
---

# 信源 v3：设置里做透

> 效果图：[`prototype/sources/`](../../../prototype/sources/index.html)，ecc 于 2026-12-11 选定 **A 设置里做透**。
> 调研：[调研-信源审核与免费订阅.md](调研-信源审核与免费订阅.md)。决策：[ADR-0013](../ADR/0013-public-source-pool-and-free-bridges.md)。

## 一、页面（设置 → 信号源）

1. **顶部状态**：公共池信源数、我开着的数、「今早 HH:MM 这一轮：抓到 → 去重后 → 筛进变化 → 张卡」（`sourcesView.round`；为 `null` 时退回近 7 天各源 `scanned` → `used` → `cards` 之和）。设置导航的「信号源」对站长挂待审数角标；桌面上信号源弹窗放大到 1080×780。
2. **X 桥故障条**：`sourcesView.bridges.x.ok=false` 时显示原因与开始时间；站长可展开「自建 RSSHub」四步，并能「再试一次」。
3. **三个页签**：
   - **信源池**：添加框（输入即预览：识别、试抓、去重、目录命中）+ 按类分组的列表（聚合 / X 账号 / 公众号 / 订阅地址 / 关键词；旧的个人订阅标「仅自己」留在对应分组）。每行：健康点、名称、几人在看、7 天小柱（每天进来几条）、近 7 天看了 / 用上 / 进卡、开关、行尾 ⋯（测试一下、打开网站、站长的「移出公共池」/ 自己私有源的「删除」；内置源不能移出）；抓取出错时「重试」直接摆在行上。X 账号可展开看今早漏斗（读到 → 去掉转发/回复/旧帖 → 留下）。
   - **公众号目录**：Wechat2RSS 目录，筛选（和做东西相关 / 已上架 / 全部 / 各分类）+ 搜索。站长点格子上架/下架；成员点未上架的格子 = 提交申请。
   - **审核**（站长）/ **我的申请**（成员）：站长看待审卡片（申请人、原话、理由、识别与试抓快照、AI 预审占位），通过 / 拒绝（预设原因）/ 记下暂不支持，申请的源已在池里（`inPool`）时按钮为「通过（已在池里）」；成员看状态并可撤回。
4. **丢给小念弹窗**：站长贴链接 → 弹窗向右展开，逐步显示读取过程 → 预览（全文/部分/读不到、字数、配图数、读取器、可展开正文）→ 读到全文后自动「小念先看一眼」（用自己的模型，`refine` 工作，没接模型就如实说）→ 去向卡片（明早优先评估 / 放进在等 / 订阅这个源，各带一句说明；「放进在等」也走 `POST /api/drops`，读到的全文一并存下）。读不到时给粘正文的框。没贴链接时，弹窗底部列出「最近丢的」5 条（顶层 `drops`，标全文 / 部分 / 没读到 / 念头）。成员贴链接：显示「链接读取灰度中，暂只对站长开放」，不能提交链接，念头照常。

## 二、数据

### 公共池

- 公共源 = `sources.owner_user_id IS NULL AND builtin=1`（沿用旧判定，公共筛选与可见性不用改）；`builtin=1` 从此表示「在公共池里」，是否内置看 `origin`：`system` 为内置、不可移出。新增列 `origin TEXT`（`system` / `admin` / `request` / `catalog`）、`added_by TEXT`、`fetch_stats TEXT`（JSON，最近一次抓取漏斗，X 用 `{got, rt, reply, old, keep, at}`）。
- 公共源对每个用户默认开启，用户可通过 `user_source_prefs` 关掉（已有）。
- 成员原有的私有源保留照跑，可开关、删除；成员不能再新建私有源。

### 申请 `source_requests`（系统库）

`id, user_id, raw_text, why, kind, name, config(JSON), preview(JSON：提交时的识别与试抓结果), status(pending|approved|rejected|withdrawn), reason, reviewed_by, reviewed_at, source_id, ai_verdict, ai_reason, created_at`。`ai_*` 本期留空。同一用户对同一规范化地址只能有一条 pending。

### 公众号目录 `wechat_catalog`（系统库）

`name PK, category, feed_url, related(0/1), synced_at`。仓库内置快照（`server/pipeline/wechat-catalog.json`，2026-12-11 的 395 个号），每天日批前从 `https://raw.githubusercontent.com/ttttmr/Wechat2RSS/master/list/all.md` 同步一次（失败沿用旧数据）。`related` 由内置名单标出（机器之心、量子位、新智元、极客公园、PaperWeekly 等约 20 个）。上架 = 建一个公共 `wechat-mp` 源，`config = { name, feedUrl, catalog: true }`，无需 `NIAN_WECHAT_RSS_BASE`。

### 丢给小念

`drops` 增加 `dest TEXT`、`article TEXT`（JSON：`{url, title, author, publishedAt, text(≤20000), quality, chars, images, reader}`）。日批的 `ingestDrops` 优先用 `article`，没有才读（只给站长的投递读链接）；条目摘要用正文前 1,500 字，写卡时同一条依据最多给 4,000 字。

## 三、接口（同源写校验；返回不含任何密钥）

### state 增量（`GET /api/state`）

```jsonc
"sourcesView": {
  "canManage": true,                       // 当前用户是站长
  "bridges": { "x": { "via": "fxtwitter|rsshub|off", "ok": true, "since": null, "error": "" } },
  "requests": { "pending": 3, "mine": [Request], "review": [Request] },  // review 只给站长：pending 全部 + 最近处理 10 条
  "catalog": { "total": 395, "enabled": 4, "syncedAt": "ISO" },
  "round": { "day": "YYYY-MM-DD", "at": "ISO", "fetched": 1872, "deduped": 1204, "shifts": 86, "cards": 4 }
}
// sources[] 每项包含 public、origin、watch（公共源开着的人数）、funnel（fetch_stats 或 null）、removable
```

- `sources[].scanned` 是当前用户近 7 天看到的该源条目数，`spark` 是同口径的每日条数，从最早一天起依次排列。 `used` 是这些条目中筛进变化的条数。 `cards` 按当前用户近 7 天的卡计数，卡的变化包含该源条目即计一次。 `picked` 与 `cards` 相等，`ratio` 沿用 `picked / scanned × 100`。
- `sourcesView.round` 优先取当天当前用户的运行记录，其次取最近一次已完成的日批。没有符合条件的记录时返回 `null`。 `at` 优先取完成时刻，其次取开始时刻。 `fetched` 汇总当轮各源抓回条数，排除当前用户关掉的源，缺少抓取计数时用 `deduped`。 `deduped` 按日批 `stats.scanned` 的可见条目口径计数。 `shifts` 沿用信号页「筛出的变化」，`cards` 包括该日所有卡槽。
- `Request = { id, who, at, raw, why, kind, name, preview: Preview, status, reason, sourceId, reviewedAt, inPool }`。 `inPool` 依据当前公共池计算，反映规范化地址或账号是否已经在池中。
- 顶层 `drops` 按时间倒序返回当前用户最近 20 条，每项为 `{ id, text, status, at, dest, quality, title, chars }`。 `at` 为投递创建时刻，`dest` 为投递去向，可能为空。 `quality` 为 `full|partial|wall`，没有读取记录时 `quality`、`title`、`chars` 为 `null`。这组字段只带投递原话和读取元数据。

### 信源

| 方法 | 路径 | 请求 | 返回 / 说明 |
|---|---|---|---|
| POST | `/api/sources/preview` | `{ text }` | `Preview = { kind, name, title?, lines: [{ tone: 'ok'\|'bad'\|'muted', text }], dup: { id, name, watch }\|null, catalog: bool, canSubmit: bool }`。真实试抓（≤8 秒）；X 桥挂了时 `lines` 如实说明，`canSubmit` 仍为 true；不在目录的公众号 `canSubmit` 对站长为 false、对成员为 true（记下需求） |
| POST | `/api/sources` | `{ text, why? }` | 站长：直接建公共源；成员：建申请。返回整份 state。已在池里 → 409「已在公共池，打开就行」 |
| DELETE | `/api/sources/:id` | — | 站长可移出非内置公共源；成员可删自己的私有源 |
| POST | `/api/sources/import-opml` | 同前 | 站长导入为公共源；成员导入为一批申请（最多 50） |
| POST | `/api/source-requests/:id/withdraw` | — | 成员撤回自己的 pending |
| POST | `/api/admin/source-requests/:id/approve` | — | 建公共源（已在池里则只关联），通知申请人（站内状态即可） |
| POST | `/api/admin/source-requests/:id/reject` | `{ reason }` | `reason` 必填，申请人可见 |
| GET | `/api/wechat-catalog` | — | `{ syncedAt, items: [{ name, category, related, enabled, sourceId }] }` |
| POST | `/api/admin/wechat-catalog/toggle` | `{ name }` | 上架/下架（下架 = 删除该公共源），返回 `{ catalog, state }` |
| POST | `/api/admin/bridges/x/test` | — | 用一个公共 X 源立即试抓，更新 `bridges.x`，返回 state |

### X 桥

- `NIAN_X_BRIDGE=fxtwitter|rsshub|off`，**默认 fxtwitter**；去掉 `twitterapi`（旧配置值按 off 处理并在日志提示）。可选 `NIAN_FXTWITTER_BASE`（默认 `https://api.fxtwitter.com`）。
- 抓取 `/2/profile/{handle}/statuses`，按 `cursor.bottom` 翻页（最多 3 页，越过窗口即停）。过滤：作者不是本人或带 `reposted_by` 的转发；带 `replying_to` 的回复；`created_at` 早于窗口的旧帖。窗口 = 前一天 00:00（`config.tz`）起；若上次成功早于此，从上次成功时刻起（最多回溯 3 天，用于恢复后补抓）。
- X 账号只能是公共源，全站每天每个账号只请求一次（公共源本来就是共享抓取）。账号间隔 ≥1.5 秒。
- 桥健康：同一轮里所有 X 源都失败，记 `bridges.x = { ok:false, since, error }`（系统 kv）；任一成功即恢复。

### 读取器与丢给小念

- 读取器统一返回 `{ title, text(≤20000), author, publishedAt, url, kind, quality: 'full'|'partial'|'wall', chars, images, reader, steps: [{ tone, text }], why?, fix? }`。
- 顺序：专用读取器（X 单帖 fxtwitter → oEmbed；公众号；B 站公开接口取标题/简介/标签；GitHub 仓库 README 走 API）→ 通用 Readability → **Jina Reader 兜底**（`https://r.jina.ai/<url>`，`NIAN_JINA_READER=on|off` 默认 on，可选 `NIAN_JINA_KEY`；正文 <200 字或失败时才用）。登录墙域名（zhihu、xiaohongshu、douyin、weibo）直接 `quality:'wall'`，不走 Jina。
- `POST /api/drops/read { url }`：仅站长，成员 403「链接读取灰度中，暂只对站长开放」。返回读取结果 + `sub: { kind, name, inPool, inCatalog, sourceId }|null`（这个链接对应的账号能不能订阅）。服务端按 url 缓存 30 分钟。
- `POST /api/drops/glance { url }`：仅站长，用当前用户的 `refine` 路由模型，对已读正文给 `{ gist, rel }`（一句话讲清 + 和用户方向的关系），失败返回 `{ ok:false, message }`。
- `POST /api/drops { text, dest, sub? }`：`dest = daily|wish`；站长带链接时把缓存的读取结果存进 `drops.article`；`sub=true` 时顺手订阅（站长直接入池 / 已在池里则对自己打开）。成员文本里带链接 → 400「链接读取灰度中…」。
- `npm run eval:readers`：读 `test/fixtures/reader-urls.txt`（真实链接样本），输出各站点覆盖率与失败原因；需联网，不进 `npm test`。

## 七、实现备注（2026-12-11）

- 后端：`server/source-pool.js`（识别预览、申请审核、目录上架、信源页视图、丢给小念读取与投递）、`server/pipeline/wechat-catalog.js`（目录快照 + 每日同步）、`server/readers/full.js`（全文读取器）。X 桥在 `server/pipeline/sources.js`，桥健康记在系统 kv `bridge:x`。
- 目录同步：随共享抓取每天一次、不挡抓取；`NIAN_WECHAT_CATALOG_SYNC=off` 只用快照；跑测试时不联网。
- 目录上架接口可传 `{ name, enabled: true|false }` 设置目标状态，重复提交得到相同结果。只传 `name` 时兼容原来的切换操作。
- 读取器和预览逐跳校验目标并使用校验后的 DNS 地址。直读遇到公网限制时结束读取，跨站跳转剥离授权与 Cookie 请求头。
- `POST /api/drops` 省略 `dest` 时进入次日评估队列。`dest: 'wish'` 同时保存投递和「在等」念头，日批只处理待评估投递。
- 目录外的公众号：站点配了 `NIAN_WECHAT_RSS_BASE`（自建 WeWe RSS / we-mp-rss）时仍可订，否则只能记成申请。
- 读链接覆盖率：`npm run eval:readers`，首轮 20 个非登录墙样本读到全文 19 个（95%），唯一缺口是 B 站视频（只有简介）。
- 前端：`web/features/settings/SourcesPane.js`、`web/features/drop/DropDialog.js`；演示后端 `web/dev/demo-api.js` 同步支持预览、目录、审核与读链接。
