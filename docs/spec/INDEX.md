# Spec 与 ADR 索引（模型入口）

> L1 模型路由页：先定位目标模块状态与关联 ADR，再按需读取 L2 具体文档；`docs/archive/` 非明确追溯历史勿读。

## 板块 / 需求 Spec 状态总表

| 模块目录 | 主题 | 状态 | 版本 | 入口文档 | 关联 ADR |
|---|---|---|---|---|---|
| [00-全局与视觉/](00-全局与视觉/README.md) | 导航框架、视觉基线与全局渐进披露红线；前端评估与优化方案（执行中）；左下角账号菜单收拢设置 / 账号 / 反馈 / 交流群，管理员看反馈记录 | `active` | `v2.2` | [README.md](00-全局与视觉/README.md), [design.md](00-全局与视觉/design.md) | [ADR-0001](ADR/0001-decision-driven-personal-agent.md), [ADR-0004](ADR/0004-progressive-disclosure-and-plain-language.md), [ADR-0009](ADR/0009-frontend-stack-and-borrowed-infrastructure.md) |
| [01-今日/](01-今日/README.md) | 纸墨活页并排滑卡、三面卡、朱印拍板、扫描进度纸、叫醒卡/野卡、先聊两句 | `review` | `v2.2` | [prd.md](01-今日/prd.md), [design.md](01-今日/design.md), [prompt.md](01-今日/prompt.md) | [ADR-0002](ADR/0002-daily-card-cap-and-slots.md), [ADR-0004](ADR/0004-progressive-disclosure-and-plain-language.md), [ADR-0006](ADR/0006-shared-signal-processing.md) |
| [02-跟进/](02-跟进/README.md) | `在试/在等/战绩` 纸墨手帐：可翻周可筛选的周历、三面活页、在等便签、印谱 + 藏书票战绩、统一 `xxx.md` 导出 | `review` | `v3.0` | [prd.md](02-跟进/prd.md), [design.md](02-跟进/design.md) | [ADR-0002](ADR/0002-daily-card-cap-and-slots.md), [ADR-0004](ADR/0004-progressive-disclosure-and-plain-language.md), [ADR-0006](ADR/0006-shared-signal-processing.md) |
| [03-信号/](03-信号/README.md) | 晨报：版面目录即漏斗页签、悬停导语、头版与五类分栏、来稿登记簿与捞回、致你的信、下期预告、详情侧页 | `review` | `v3.0` | [prd.md](03-信号/prd.md), [design.md](03-信号/design.md), [prompt.md](03-信号/prompt.md) | [ADR-0004](ADR/0004-progressive-disclosure-and-plain-language.md), [ADR-0006](ADR/0006-shared-signal-processing.md) |
| [04-我/](04-我/README.md) | B2 三块式（小念眼里的你、目标·五个方向、你的牌面）显示结构化记忆；首次认识到今日挑卡和跟进回写，已完成本地验收 | `review` | `ADR-0018`, `ADR-0019` | [回到三块式](04-我/issues/记忆重设计/11-回到三块式.md), [现行行为与验收](04-我/issues/记忆重设计/10-记忆目标规则与验收.md), [记忆设计](04-我/issues/记忆重设计/05-最终设计.md), [实现复盘](04-我/issues/记忆重设计/09-从记住用户到帮用户选对事.md), [prd.md](04-我/prd.md), [design.md](04-我/design.md), [prompt.md](04-我/prompt.md) | [ADR-0001](ADR/0001-decision-driven-personal-agent.md), [ADR-0004](ADR/0004-progressive-disclosure-and-plain-language.md), [ADR-0018](ADR/0018-memory-and-platform-first-meet.md), [ADR-0019](ADR/0019-me-three-blocks-on-memory.md) |
| [05-设置与连接/](05-设置与连接/README.md) | 系统设置、信号源、推送与数据导出；模型连接 v3「一页说清」：粘贴即连、每家一条连接、按工作跨服务商选模型、用量与月费估算（已删本机订阅） | `review` | `v3.0` | [prd.md](05-设置与连接/prd.md), [design.md](05-设置与连接/design.md), [model-connect-v3.md](05-设置与连接/model-connect-v3.md) | [ADR-0012](ADR/0012-byok-only-and-cross-provider-routing.md), [ADR-0004](ADR/0004-progressive-disclosure-and-plain-language.md) |
| [06-账号与认证/](06-账号与认证/README.md) | 统一账号、直接注册、站点管理与个人设备授权 | `review` | `v2.5` | [prd.md](06-账号与认证/prd.md), [design.md](06-账号与认证/design.md), [todo.md](06-账号与认证/todo.md) | [ADR-0003](ADR/0003-byok-and-local-cli-models.md), [ADR-0004](ADR/0004-progressive-disclosure-and-plain-language.md), [ADR-0005](ADR/0005-multi-user-account-and-auth-isolation.md), [ADR-0006](ADR/0006-shared-signal-processing.md), [ADR-0007](ADR/0007-unified-accounts-and-device-grants.md), [ADR-0008](ADR/0008-explicit-site-admin-provisioning.md) |
| [07-管线与信源/](07-管线与信源/design.md) | 刷/筛/写卡/预告的稳定、成本与质量优化；信源 v3：站长审核的公共池、X 走 fxtwitter 免费桥、Wechat2RSS 公众号目录、丢给小念当场读全文（站长灰度） | `active` | `v0.3` | [design.md](07-管线与信源/design.md), [todo.md](07-管线与信源/todo.md), [sources-v3.md](07-管线与信源/sources-v3.md), [调研-信源审核与免费订阅.md](07-管线与信源/调研-信源审核与免费订阅.md) | [ADR-0006](ADR/0006-shared-signal-processing.md), [ADR-0010](ADR/0010-source-bridges-and-link-readers.md), [ADR-0013](ADR/0013-public-source-pool-and-free-bridges.md) |
| [08-性能与成本/](08-性能与成本/design.md) | 前端交付、模型调用层、管线并发、公共筛选全站一次与每日定时写卡 | `active` | `v0.1` | [design.md](08-性能与成本/design.md), [todo.md](08-性能与成本/todo.md) | [ADR-0006](ADR/0006-shared-signal-processing.md), [ADR-0009](ADR/0009-frontend-stack-and-borrowed-infrastructure.md), [ADR-0011](ADR/0011-platform-public-sift-and-daily-schedule.md) |
| [09-小程序/](09-小程序/design.md) | 微信小程序公开上线调研：主体与资质、ICP 备案与境内部署、载体评估、微信登录与双通道会话、内容安全与订阅推送（**暂缓**，先做 Web 优化与推广） | `draft` | `v0.1` | [design.md](09-小程序/design.md), [todo.md](09-小程序/todo.md) | [ADR-0003](ADR/0003-byok-and-local-cli-models.md), [ADR-0007](ADR/0007-unified-accounts-and-device-grants.md), [ADR-0008](ADR/0008-explicit-site-admin-provisioning.md) |

> 状态说明：`draft` 草案梳理中 · `review` Spec/原型/后端已落盘待 ecc 验收 · `accepted` 已验收定案 · `active` 持续生效约束。

## 全局与横切决策（`ADR/`）

| 编号 | 决策标题 | 状态 | 更新日期 | 文档 |
|---|---|---|---|---|
| `ADR-0001` | 产品定位为决策驱动型 Personal Agent（「小念 Nian」） | `accepted` | 2026-11-28 | [0001-decision-driven-personal-agent.md](ADR/0001-decision-driven-personal-agent.md) |
| `ADR-0002` | 每日克制出卡纪律与独立槽位配额 | `accepted` | 2026-11-28 | [0002-daily-card-cap-and-slots.md](ADR/0002-daily-card-cap-and-slots.md) |
| `ADR-0003` | 模型接入采用 BYOK 与本机订阅 CLI 隔离模式（被 ADR-0012 取代） | `superseded` | 2026-12-11 | [0003-byok-and-local-cli-models.md](ADR/0003-byok-and-local-cli-models.md) |
| `ADR-0004` | 纯前端原型展示、纸墨渐进披露与人话规范 | `accepted` | 2026-11-28 | [0004-progressive-disclosure-and-plain-language.md](ADR/0004-progressive-disclosure-and-plain-language.md) |
| `ADR-0005` | 多账号数据隔离、会话认证与网络开放边界 | `superseded` | 2026-11-29 | [0005-multi-user-account-and-auth-isolation.md](ADR/0005-multi-user-account-and-auth-isolation.md) |
| `ADR-0006` | 公共信号共享加工与私人推理自费 | `accepted` | 2026-11-29 | [0006-shared-signal-processing.md](ADR/0006-shared-signal-processing.md) |
| `ADR-0007` | 统一账号、直接注册与个人设备授权 | `accepted` | 2026-11-30 | [0007-unified-accounts-and-device-grants.md](ADR/0007-unified-accounts-and-device-grants.md) |
| `ADR-0008` | 站点管理员由服务器运维显式授权 | `accepted` | 2026-11-30 | [0008-explicit-site-admin-provisioning.md](ADR/0008-explicit-site-admin-provisioning.md) |
| `ADR-0009` | 前端采用 Preact + htm 零构建组件化，并借力成熟基础设施 | `accepted` | 2026-12-07 | [0009-frontend-stack-and-borrowed-infrastructure.md](ADR/0009-frontend-stack-and-borrowed-infrastructure.md) |
| `ADR-0010` | X 与公众号信源走可替换的桥，单条链接走读取器；管线按批隔离失败 | `accepted` | 2026-12-08 | [0010-source-bridges-and-link-readers.md](ADR/0010-source-bridges-and-link-readers.md) |
| `ADR-0011` | 公共筛选由平台连接全站跑一次，每日固定时刻处理 | `accepted` | 2026-12-08 | [0011-platform-public-sift-and-daily-schedule.md](ADR/0011-platform-public-sift-and-daily-schedule.md) |
| `ADR-0012` | 模型接入只留自带 Key，模型按工作跨服务商选择 | `accepted` | 2026-12-11 | [0012-byok-only-and-cross-provider-routing.md](ADR/0012-byok-only-and-cross-provider-routing.md) |
| `ADR-0013` | 信源改为站长审核的公共池，X 与公众号默认走免费桥，丢给小念当场读全文 | `accepted` | 2026-12-11 | [0013-public-source-pool-and-free-bridges.md](ADR/0013-public-source-pool-and-free-bridges.md) |
| `ADR-0014` | 下线微信与推送通知，晨间触达留给小程序 | `accepted` | 2026-12-12 | [0014-retire-push-notifications.md](ADR/0014-retire-push-notifications.md) |
| `ADR-0015` | 每个新账号由平台代付一次今日写卡（ADR-0012 的唯一例外） | `accepted` | 2026-12-12 | [0015-one-time-platform-first-round.md](ADR/0015-one-time-platform-first-round.md) |
| `ADR-0016` | 普通成员不手动扫描，公共筛选只由定时任务触发、全站复用一份 | `accepted` | 2026-12-12 | [0016-scheduled-only-scans.md](ADR/0016-scheduled-only-scans.md) |
| `ADR-0017` | 仓库开源为 1Ecc/nian：AGPL-3.0，清理历史与邮箱后新建公开仓库 | `accepted` | 2026-12-12 | [0017-open-source-and-rename.md](ADR/0017-open-source-and-rename.md) |
| `ADR-0018` | 「我」改为结构化记忆；新账号的首次认识由平台付费（扩展 ADR-0015） | `accepted` | 2026-12-13 | [0018-memory-and-platform-first-meet.md](ADR/0018-memory-and-platform-first-meet.md) |
| `ADR-0019` | 「我」沿用 B2 三块式显示结构化记忆：小念眼里的你、目标（五个方向）、你的牌面 | `accepted` | 2026-12-14 | [0019-me-three-blocks-on-memory.md](ADR/0019-me-three-blocks-on-memory.md) |
| `ADR-0020` | 广州与洛杉矶双入口，洛杉矶单写入端和唯一调度 | `accepted` | 2026-12-29 | [0020-dual-ingress-single-writer.md](ADR/0020-dual-ingress-single-writer.md) |

## 常用跨板块直达（`../global/`）

- 接口契约：[前后端接口契约.md](../global/delivery/前后端接口契约.md)
- 交付与台账：[delivery/README.md](../global/delivery/README.md) · [前端与体验任务清单.md](../global/delivery/前端与体验任务清单.md) · [后端任务清单-Codex.md](../global/delivery/后端任务清单-Codex.md)
- 技术架构：[系统架构.md](../global/architecture/系统架构.md) · [后端架构-信号与我.md](../global/architecture/后端架构-信号与我.md)
- 多人部署：[公共信号与私人推理](../global/architecture/公共信号与私人推理.md) · [部署方案](../global/delivery/部署方案.md)
