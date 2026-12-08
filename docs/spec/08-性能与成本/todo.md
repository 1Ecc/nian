# 08 · 性能与成本 todo

方案见 [design.md](design.md)，决策见 [ADR-0011](../ADR/0011-platform-public-sift-and-daily-schedule.md)。

## P0
- [x] 前端：Caddy 压缩、内容哈希版本号、modulepreload、immutable 缓存、内存静态响应（Claude）
- [x] 设置：每天定时写卡开关与时刻、公共处理时刻展示（Claude）
- [x] C1 模型调用层：rank 关 thinking、带错重问、usage 累加与 reasoning/attempts、缓存命中口径、结果缓存、熔断、SQLite pragma（Codex）
- [x] C2 管线与调度：筛选并发、写卡兜底并发、租约计数与释放、进程兜底、账号并发池、抓取体积上限（Codex）
- [x] C3 公共筛选全站一次：平台连接、06:00 公共处理、账号日批改读共享变化、停用源过滤、预算上限、定时写卡调度、失败降级（Codex + Claude）

## P1
- [ ] 离线回放评测 `npm run eval:pipeline`
- [ ] translate thinking 开关评测
- [ ] 标题先筛（triage）、跨语种锚点去重、预告按批过滤
- [ ] 自适应批大小（按 `llm_calls` 输出/条估算）
- [ ] AIHOT 失败时回退上次结果
- [ ] 180 天造数 SQL 基准，按执行计划补索引

## P2
- [ ] `/api/state` ETag；`/api/run` 异步 202
- [ ] 信号页展示 `llm_calls` 用量
- [ ] 部署：BBR、HTTP/3、日志轮转、Node 内存上限
- [ ] 公共筛选改用自托管小模型（平台连接改地址）
