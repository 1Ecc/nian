---
id: SPEC-09-DESIGN
title: 微信小程序公开上线：调研结论与上线方案（暂缓）
type: design
status: draft
version: v0.1
updated: 2026-12-11
related_adrs:
  - ADR-0003
  - ADR-0006
  - ADR-0007
  - ADR-0008
  - ADR-0011
---

# 微信小程序公开上线：调研与方案

> **状态：暂缓。** 2026-12-11 ecc 决定先不扩展小程序和原生 App，优先做 Web（HTML）优化和产品推广。本文保存当天的调研与方案，重启时从这里接着做。任务清单见 [todo.md](todo.md)。
>
> 后端部分由 Codex（gpt-6.2-astra，high）规划，Claude 整合。法律与资质相关内容多来自第三方资料，**重启前要向微信、云厂商备案客服或属地网信办重新确认**。

## 0. 结论

1. **公开上线由审批决定，不由开发决定。** 开发约 4 周（后端约 18 个工作日、前端约 8–9 个工作日，可并行）；主体、ICP 备案、小程序备案、AI 登记串起来**预计 2–4 个月**，基本无法加急。半天只够做出跑在测试后端上的体验版。
2. **个人主体走不通。** 小念的卡片、对话、人设都是模型生成，属于「深度合成 / AI 问答」类目，只对企业或组织开放；AI 相关登记也要求企业或组织主体。推荐**直接注册一人有限公司**（个体工商户更快，但网信办登记能否通过不确定）。当前没有小程序账号，所以不存在"个人变企业"，直接用企业主体注册即可。
3. **服务器要在境内。** 小程序正式版的请求域名必须 HTTPS 且有 ICP 备案；洛杉矶 VPS 不能备案。
4. **会改动已定决策。** 境内正式站只能开放已备案的国产模型；用户自带 Anthropic / OpenAI 密钥、本机 Claude Code / Codex 派单在境内站基本要关（影响 `ADR-0003` 的适用范围）。信号页在境内展示 X、HN 等境外内容再配上 AI 摘要，可能被归为「新闻资讯」而需要额外许可，要专业人士判断。
5. **验收口径（公开上线）**：正式版发布后，不是开发者的普通微信用户能从公开入口进入，走通「看公共信号 → 微信建号或绑定 → 配置允许的个人模型 → 出一张卡 → 拍板进入跟进 → 导出」，并收到一次订阅提醒。

## 1. 合规与资质

| 事项 | 要求 | 耗时 |
|---|---|---|
| 主体 | 一人有限公司（推荐）：1–2 周、需代账和对公账户、商用注册地址；个体工商户：线上 1–3 个工作日，微信里算企业类，但 AI 登记不确定 | 1–2 周 |
| 微信认证 | 企业类主体 300 元/年 | 1–3 天 |
| 类目 | 按五个页面的真实功能让微信预核；深度合成类目需 AI 相关材料 | 随审核 |
| 小程序备案 | 微信后台提交，管理员须大陆身份证、人脸核验；未备案无法被搜索和分享 | 1–20 个工作日 |
| ICP 备案 | 见下节 | 1–20 个工作日 |
| AI 登记 | 只调用已备案模型的接口、不改模型 → 一般走省级网信办「大模型登记」；材料：主体资质、登记表、模型调用协议（注明对方备案号）、内容安全制度、关键词库、测试题集 | 15 个工作日到 3–4 个月，说法不一 |
| 生成内容标识 | 2025-09-01 起，AI 生成内容需显式和隐式标识 | 开发内完成 |
| 隐私 | 微信后台「隐私保护指引」必须填好，否则调不了登录等接口；另需隐私协议、用户协议、投诉举报渠道 | 1–2 天 |

### ICP 备案对服务器的要求

- **对 CPU、内存等配置没有要求**；要求的是：中国内地节点、**包年包月且累计 3 个月以上**（按量付费、免费试用不行）、有公网带宽、向云厂商取得备案服务码（以阿里云官方说明为准，腾讯云规则类似）。
- **域名实名持有人要和备案主体一致**：换成公司主体后，`eccxai.com` 要过户到公司名下，或换新域名。
- 建议规格（Codex 按现有负载估算）：**2 vCPU / 4 GB / 60 GB SSD / 5 Mbps 起步**。依据：单 Node 进程、SQLite WAL、模型推理在远端；默认同时调度 2 个账号、筛选并发 3、每轮最多 220 条、写卡并发 2。用「20 并发读 + 2 个日批 + 1 次导出」压测（目标：接口读取 p95 ≤ 300 ms），再决定是否升到 4 核 8 GB。

## 2. 第二阶段载体评估

现行顺序见 [形态与定位决策](../../global/product/形态与定位决策.md)（Web → 原生 App → 小程序）。调研时 ecc 倾向改为 Web → 小程序 → 原生 App，**尚未定案，未写 ADR**。

| | 小程序 | 原生 App |
|---|---|---|
| 合规 | 主体 + ICP + 小程序备案 + AI 登记 | 同样要 App 备案和 AI 登记；苹果中国区会下架没有相关编号的 AI 应用，安卓商店也要企业资质。**选 App 绕不开资质** |
| 代码 | Preact + htm 的 Web 界面无法搬入，五页要用原生写法重写 | 用 Capacitor 套壳可以复用大部分 Web 代码，不必写安卓、苹果两套 |
| 登录与获客 | 微信身份免注册，在微信里分享传播方便；目标用户都在微信里 | 有下载安装门槛 |
| 推送 | 只有一次性订阅消息，要设计成「拍板时顺手续订」 | 系统通知最强；安卓国内要接各厂商通道 |
| 审批期内能否先用 | 体验版要逐个加成员，并打开调试模式绕过域名校验 | 安卓安装包、苹果 TestFlight 可先小范围内测 |

**建议**：第二阶段用小程序；原生 App 放到之后，用 Capacitor 套壳。

## 3. 小程序前端方案

- 原生 WXML/WXSS/JS，仓库内放 `miniprogram/`，不引框架；从 `web/core` 复用不依赖 DOM 的纯逻辑，把 `tokens.css` 搬成 WXSS 变量。
- 五个页面全做，顺序：今日 → 跟进 → 信号 → 我 → 设置；页面要和已定稿的效果图逐项对齐。
- 要换成小程序做法的功能：`.md` 导出改成复制或分享文件到聊天；OPML 导入不在小程序里做；分享卡改用 canvas 生成图片。
- 游客继续用 `/api/public/signals/*` 浏览公共信号，第一次用私人功能时再触发微信登录。

## 4. 后端方案（Codex 规划）

### 4.1 账号与会话

| 场景 | 行为 |
|---|---|
| 微信直接登录 | 小程序把 `wx.login()` 得到的 code 交给后端，后端用 AppID + AppSecret 调 `code2Session`；以 `(appid, openid)` 查身份，首次登录在同一事务里建账号、初始化七个方向、绑定身份、签发会话。遵守注册开关。`session_key` 不保存；code、AppSecret 不进日志 |
| Web 账号绑微信 | Web 端近期验过密码后，生成 5 分钟有效的短码；小程序输入短码，看到脱敏的目标账号并确认，再用新的 code 证明身份，绑定到原账号 |
| 微信用户登录 Web | 浏览器显示短码，用户在小程序里批准；只有发起的那个浏览器能兑换 HttpOnly Cookie |
| 重复账号 | 另一边是空账号：双方验身后自动并入；两边都有数据：返回 `409 account_conflict`，首发走人工合并（先只读预演、冻结写入、留恢复点，迁移后核对；不能对全库直接 `UPDATE user_id`） |
| 换主体或 AppID | 新旧身份分开存；UnionID 只作辅助线索，不自动合并 |

- **会话**：随机不透明 Bearer 令牌，有效 2 小时，用新的微信 code 续期并轮换。复用 `sessions` 表，新增 `kind`（历史行回填 `web_cookie`，新行 `wx_bearer`）和 `auth_time`。退出、下线其他设备、改密、停用、管理员授权，对两种会话一起生效。本机设备继续用 `model_devices` 自己的令牌。
- **微信账号没有密码**：`users.password_hash` 现为必填 → 新增 `users.password_login_enabled`（微信建号为 0，存不可登录的占位值；老用户迁移为 1），密码登录时检查它，错误信息和耗时与普通失败一致。
- **跨站校验分流**：Web cookie 写操作保留现有 Origin/Referer 校验和 ALTCHA。只有 `wx_bearer` 验证成功、账号启用、且请求不带 Nian cookie 时，才放行来自 `servicewechat.com` 的 Referer。微信登录与绑定这几条 POST 路由单独列出：用 code 作证明，加限流和重复 code 防护，只有这条通道免 ALTCHA。同时带两种凭据的请求一律拒绝；Bearer 无效返回 401，不回退到 cookie。**不把 `servicewechat.com` 加进 `publicUrls`**，CORS 保持关闭。
- 重启时要追加的 ADR：`ADR-0012`（第二阶段载体、微信身份、两种会话，承接 0007/0008）、`ADR-0013`（境内正式站的能力边界）。

### 4.2 境内部署与迁移

| 部分 | 方案 |
|---|---|
| 主站 | 境内备案实例；Caddy 提供 HTTPS，Node 只监听本机回环；微信后台配置 `request` 和 `downloadFile` 合法域名 |
| 数据 | 境内一份可写 SQLite、一个凭据卷、一个调度器，Web 和小程序共用；加密备份放境内独立存储；正式环境不再把备份自动复制到个人电脑 |
| 公共信源 | AIHOT、HN、GitHub、Product Hunt 逐个实测境内连通性与授权（AIHOT 商用需授权）；X / 公众号桥默认关。确需境外采集时，洛杉矶只跑公共采集，境内按游标拉取签名批次，境外节点不接触任何用户数据 |
| 模型 | 公共筛选继续用平台的 DeepSeek 连接和预算；私人推理只开放材料已核实的境内厂商、由用户自带密钥。Anthropic、OpenAI、自定义境外端点和 Claude Code / Codex 派单在境内站默认关闭（配置、测试、调用、日批、派单都要拦）；洛杉矶不转发私人模型请求 |

迁移顺序：先在隔离环境用脱敏库演练 → 降低 DNS TTL、冻结旧站写入、停调度和推送、用 SQLite 一致性备份（不能只拷活跃 WAL 的主文件）→ 境内恢复并跑 `integrity_check`、`foreign_key_check`、核对各账号行数 → 旧会话和设备配对作废、要求重新登录 → 先切读、验收后开写、最后开调度器。**境内收到第一笔真实写入后就是回滚分界**，之后不能用洛杉矶快照直接覆盖。

### 4.3 内容安全、隐私与推送

- **审核**：用户输入（投递、昵称、笔记、档案、对话、改卡）在进入模型前查，模型输出和公共摘要在展示、导出、推送前查；结果 `pass / review / reject`，超时进入待审。**微信 `msgSecCheck` 要求用户近两小时访问过小程序**，凌晨日批、纯 Web 用户、公共抓取用不了，需另接境内文本审核服务。
- **生成标识**：卡片、人设、模型回复、公共摘要都带来源、内容编号、生成时间、服务方和模型版本；复制和导出保留标识。
- **导出与注销**：全量导出改为后台任务加短期下载；注销要近期验身，立即停止登录、推送、日批、模型调用，再逐项清理用户数据、凭据目录、微信身份和订阅授权。
- **日志**：安全日志按适用要求留存（至少六个月），不套用到对话和业务正文；Caddy、应用日志和现有 `pushes.body` 都要脱敏。
- **隐私清单**：按「字段、目的、必要性、来源、接收方、地域、期限、删除方式」列账；默认不索取手机号、头像、通讯录、位置。
- **订阅消息**：沿用 `buildMorning()` 的触发条件和推送时刻；在 `push.js` 增加微信通道，沿用 `push-channels.js` 的发送接口；发送前在事务里预占授权，`43101` 结束该次，超时标记「结果未知」不重发；`/api/push/test` 不消耗用户的订阅次数。设置页只承诺「按你的授权次数提醒」。

### 4.4 接口与数据表草案

| 接口 | 用途 |
|---|---|
| `POST /api/auth/wechat/login`、`/renew` | code 换 `{user, accessToken, expiresAt}`；续期需有效 Bearer 加新 code |
| `POST /api/auth/challenges/{start,approve,redeem}` | `purpose` 为 `link_wechat` 或 `web_login`；短码一次性、5 分钟过期、限制猜码次数 |
| `GET /api/capabilities` | 当前环境可用的模型、信源、订阅模板、隐私版本、备案公示信息 |
| `GET /api/state?view=today\|follow` | 按页面裁剪的查询；写操作支持 `Prefer: return=minimal` |
| `Prefer: respond-async` + `GET /api/jobs/:id` | 扫描、对话、改卡、人设等慢操作返回 `202 {jobId}`，切后台后仍能查结果，按操作键去重 |
| `POST /api/account/exports`、`/deletion`，`POST /api/content/reports`，`POST /api/wechat/subscriptions/{prepare,result}` | 导出任务、注销、举报、订阅授权 |

新增或改动的表：`users`（`password_login_enabled`、`account_state`）、`sessions`（`kind`、`auth_time`）、`wechat_identities`（openid 用带密钥的摘要查找、加密存储，`UNIQUE(appid, openid_lookup)`）、`auth_challenges`、`jobs`、`account_deletions`、`content_reviews`、`content_origins`、`consents`、`wx_subscription_grants`、`push_deliveries`。

## 5. 重启时要 ecc 拍板

1. 主体：一人有限公司（推荐）还是个体工商户。
2. 第二阶段载体：小程序先做、原生 App 之后用 Capacitor 套壳（写入 `ADR-0012`）。
3. 境内版模型：首发只开一家能出材料的境内厂商、用户自带密钥，境外模型和本机 CLI 在境内站关闭（写入 `ADR-0013`，收窄 `ADR-0003`）。
4. 境内云：腾讯云还是阿里云。
5. 洛杉矶预发数据：只迁移需要保留的真实账号并要求重新登录（推荐），还是重新开始。
6. 重复账号：空账号自动并入、有数据的人工合并（推荐）。
7. 推送承诺：只承诺「按授权次数提醒」（推荐）。

## 6. 参考资料

- [阿里云：ICP 备案前准备](https://help.aliyun.com/document_detail/36890.html) · [可备案服务器要求](https://help.aliyun.com/document_detail/36891.html)
- [微信：小程序登录](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/login.html) · [code2Session](https://developers.weixin.qq.com/miniprogram/dev/server/API/user-login/api_code2session.html) · [网络与合法域名](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network.html) · [msgSecCheck](https://developers.weixin.qq.com/miniprogram/dev/server/API/sec-center/sec-check/api_msgseccheck.html) · [订阅消息](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/subscribe-message.html)
- [腾讯云开发：AI 小程序主体与资质说明](https://docs.cloudbase.net/ai/release/algorithm-filing)
- [网信办：生成合成内容标识办法](https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm) · [网络数据安全管理条例](https://www.cac.gov.cn/2024-09/30/c_1729384452307680.htm)
- 第三方资料（需核实）：[小程序观察网：个人主体能否用 AI](https://www.mpgcw.com/12551.html) · [AI 小程序上架合规指南（2026）](https://blog.wentuo.ai/wechat-mini-program-ai-app-requirements-2026.html) · [仅调用 API 的大模型登记](https://zhuanlan.zhihu.com/p/1995509116588815593)
