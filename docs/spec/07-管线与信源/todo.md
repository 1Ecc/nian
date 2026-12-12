# 07 · 管线与信源 todo

方案见 [design.md](design.md)。

## B1 稳定与记账
- [x] OpenAI 兼容适配器：retryable 错误指数退避重试（最多 3 次，尊重 Retry-After）
- [x] 按步骤设超时（sift 3 分钟、translate 5 分钟、对话类 2 分钟）
- [x] 筛选宽容解析：kind 归一、编号容错、逐条丢弃不合格项并计数
- [x] 截断对半拆下限降到 4 条、最多 4 层
- [x] 批次隔离：失败批次留待次日，当天 done + partial
- [x] 提示词哈希进断点续跑指纹
- [x] `llm_calls` 调用记账表
- [x] 筛选提示词瘦身：只输出 shifts，ignored 可选；预告精简为 ≤20 条

## B2 两段式写卡
- [x] rank 步骤：挑 ≤6 个变化与槽位、在等检查、前 10 个落选理由
- [x] write 步骤：只写入选变化，失败按卡拆开重试
- [x] 预告 7 天未续接标记 expired

## B3 读取器与信源桥
- [x] `server/readers/`：X 单帖（fxtwitter → oEmbed）、公众号文章、通用正文（Readability + linkedom）
- [x] 丢给小念与无摘要 RSS 条目接入读取器
- [x] `x-account` 桥：`NIAN_X_BRIDGE=rsshub|twitterapi|off`
- [x] `wechat-mp` 桥：`NIAN_WECHAT_RSS_BASE`
- [x] 识别 X 主页 / 公众号文章链接，给出订阅入口

## B4 前端与文案
- [x] 信号源页：桥未配置时的开启说明
- [x] 信号页：partial 提示、预告过期显示

## v0.3 信源迭代（调研见 [调研-信源审核与免费订阅.md](调研-信源审核与免费订阅.md)，契约见 [sources-v3.md](sources-v3.md)，[ADR-0013](../ADR/0013-public-source-pool-and-free-bridges.md)）
- [x] S1 成员添加信源改为申请单，站长审核，通过后进公共池
- [x] S2 X 免费桥：fxtwitter 时间线（默认）、过滤转发与回复、只收前一天和当天、全站一次、挂了提示自建 RSSHub
- [x] S3 公众号：Wechat2RSS 公开目录，站长挑号上架，成员可看可申请；目录外走自建桥
- [x] S4 前端：信源池 / 公众号目录 / 审核（我的申请）三页签、X 桥中断横幅、丢给小念当场读（站长）与灰度提示（成员）
- [x] 追加 ADR-0013（默认桥改为 fxtwitter，删除付费桥）
- [x] S5 方案 A 收尾（v3.1）：今早这一轮漏斗、看了 / 用上 / 进卡、行尾菜单、已在池里的申请、待审角标、丢给小念去向卡与最近丢的；Codex 复核并修复 198dddc 后端（并发重复申请、RSS 去重、X 时区窗口与账号间隔、跨站跳转剥离授权头、读取器登录墙与内网拦截、投递去向落库、写卡用已存全文）
- [ ] AI 预审：试抓、更新频率、和「做东西」的相关度，给站长建议（`source_requests.ai_*` 已留列）
- [ ] 读链接覆盖率样本扩到 100 个，B 站视频补字幕

## 待办（未做）
- [ ] 离线回放评估 `npm run eval:pipeline`（用手动模式落盘的请求做样本集）
- [ ] 信号页展示 `llm_calls` 的用量与耗时
- [ ] 公共筛选结果跨账号复用（需 ecc 拍板，另立 ADR）
