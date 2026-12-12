# 小念 Nian 交接

更新于 **2026-12-12**。本轮完成上线前评估、P0 修复与开源：代码仓库已改为公开的 [1Ecc/nian](https://github.com/1Ecc/nian)（AGPL-3.0），`main` 包含反馈与账号菜单、上线前安全加固、首轮代付、推送下线、按版本缓存。**这些都还没发到公网预发**，预发仍是 12-11 的 `e3a408c`。

接手先看 [Spec 索引](docs/spec/INDEX.md)。本轮的来龙去脉看 [上线前评估](docs/global/delivery/上线前评估-2026-12-12.md) 和 [上线前任务清单](docs/global/delivery/上线前任务清单.md)；运行与发版以 [部署方案](docs/global/delivery/部署方案.md) 为准。

## 本轮合入（本地 `main`，已推到 1Ecc/nian）

- **反馈与账号菜单**：左下角账号菜单收拢设置、账号、反馈、加交流群；管理员可看反馈记录（带未读数）。见 [00-全局与视觉](docs/spec/00-全局与视觉/README.md)。
- **安全 P0**（Codex `gpt-6.2-sol`）：
  - 改模型连接的接口地址时，先改完地址再清空旧 Key（`needsKey`），同一次请求带新 Key 就存新的。
  - 先限流再验密码，scrypt 有全局并发闸，改密码单独限流，只锁「IP + 用户名」。
  - 试抓限次；只有正式采集能改公共源的健康状态。
  - 远程部署下普通成员不能手动扫描（`POST /api/run` 返回 403），本机与站长可以；公共筛选只按定时跑，预算按请求预留；去掉了「各账号自己筛公共材料」的回退。
  - 报错不再露出 sift 等内部词；定时抓取保留 X 与公众号桥配置。
- **产品**（Codex `gpt-6.3-astra`）：
  - 新账号平台代付一次今日写卡（`/api/first-round`，[ADR-0015](docs/spec/ADR/0015-one-time-platform-first-round.md)）。
  - 推送通知下线（`NIAN_PUSH` 默认 off，[ADR-0014](docs/spec/ADR/0014-retire-push-notifications.md)）。
  - 写卡时间不早于公共处理时刻，推送时间必须晚于写卡时间；远程成员每日写卡常开。
  - 按数据版本缓存，匿名公共接口带 ETag/304。
- **前端**：今日页按角色显示扫描、去配置模型或首轮卡；建档第 3 步与设置改为「写卡时间」；页面描述、分享卡片与游客示例条。
- **开源**（[ADR-0017](docs/spec/ADR/0017-open-source-and-rename.md)，审计见 [开源准备](docs/global/delivery/开源准备.md)）：历史已清理（凭据、数据库、留档、`node_modules`、第三方素材、服务器 IP），提交邮箱改为 noreply；中英文 README；密钥扫描、推送保护、私密漏洞报告已开。交流群二维码不进仓库，改为运行时从数据目录读取（`NIAN_GROUP_QR`）。
- 测试：本机全量 298 项通过；浏览器在远程模式临时实例里走过新成员建档 → 今日空态 → 设置。

## 当前运行状态

| 项目 | 状态 |
| --- | --- |
| 代码仓库 | 公开 [1Ecc/nian](https://github.com/1Ecc/nian)，本地 `origin` 指向它。旧私有仓库 `1Ecc/paiban` 在本地是远端 `paiban-old`，带未清理的历史，**不要把它的分支或 `refs/t3/*` 推到 `origin`**。旧仓库尚未归档或删除 |
| 本机 | launchd 服务 `com.nian.server`；改了后端要 `scripts/service.sh restart` 才生效 |
| 公网预发 | RackNerd 洛杉矶 VPS，Docker Compose 项目 `nian-preview`，容器 `nian-preview-nian-1`，Caddy 反代。镜像 `nian-preview-nian:e3a408c`（12-11），PR #5 之后的改动都未发布 |
| 平台公共模型 | 凭据卷里的 `public-llm.json`（DeepSeek）。每天 06:00 全站筛一次，也用于首轮代付 |

## SSH 登录服务器

- 站长 Mac 的 `~/.ssh/config` 里配了别名 **`racknerd-la`**，终端里直接 `ssh racknerd-la` 就能登录，本机 agent 也用这个别名。
- 别名按**服务器**起名，不按项目：这台 VPS 目前只放小念预发，以后可能放别的项目。
- 和小念的关系：别名里的登录账号 `nianops`（有 sudo）和密钥 `~/.ssh/nian_deploy_macmini` 是当初为部署小念建的；服务器本身不属于小念。以后放别的项目，可以继续用这个账号，也可以另建账号和密钥，再加一个别名。
- root 与口令登录已禁用。换电脑时，用服务商后台的网页控制台登录，把新电脑公钥追加到 `nianops` 的 `authorized_keys`。连续失败会被 UFW 限速一两分钟。
- 服务器台账在私有仓库 `servers/racknerd/README.md`，那边还写着「暂未承接业务」，待补。

## 待办（按顺序）

1. **ecc：写入新的平台 Key**。在站长 Mac 终端运行 [部署方案 · 更换平台公共模型 Key](docs/global/delivery/部署方案.md) 里那条命令：粘贴时不回显，先校验，再经 `racknerd-la` 写进容器，不用重启。这把 Key 在对话里出现过全文，写入后建议再轮换一次；在 DeepSeek 后台设硬额度或用量告警。
2. **发布到预发**（等 ecc 点头）：按部署方案从 `main` 打包发版，回滚镜像打好标签；同时把交流群二维码放进数据卷 `/app/data/public/wechat-qr.png`（目前不存在，线上卡片会只显示文字）；可选在服务器 `.env` 设 `NIAN_FIRST_ROUND_TOKENS`、`NIAN_FIRST_ROUND_DAILY`。
3. **发布后验收**：新成员注册 → 建档 → 今日出现「生成今天的卡」→ 首轮写卡成功且只能用一次；成员没有「立即扫描今天」；设置只剩写卡时间；分享链接到微信或 X 能出卡片。
4. **旧仓库**：确认新仓库无误后，建议先在 GitHub 归档 `1Ecc/paiban`，过一阵再由 ecc 决定是否删除（删除不可恢复）。
5. 之后：B2 解析器放 worker、B3 出站隔离、B13 投递跨日重试、F4 月费预估、演示模式补首轮与成员态，见任务清单「之后」一节。

## 注意

- 公开仓库：文档里不要写服务器 IP、个人信息和运维细节；服务器 IP 用占位，运维细节放私有 servers 仓库。本仓库的 `git user.email` 已设为 GitHub noreply。
- `node_modules/`、`reference/`、`data/`、`.secrets/`、`deploy/Caddyfile.public-preview` 都不进 Git，本地文件保留。
- 后端交给 Codex 在独立工作树里做：PATH 里的 `codex`（0.177）可以跑 `gpt-6.3-astra`。Codex 沙箱不能监听 127.0.0.1，相关测试以本机实跑为准。
- 「我」页的 HTML 不带内联样式（测试会断言）。

## 本地开发

正式端在 `web/` 和 `server/`。`npm start` 本机验证，`scripts/service.sh restart` 重启 launchd 服务，演示数据用 `?demo=1`。要模拟公网成员的体验，起一个 `NIAN_ALLOW_REMOTE=1`、独立 `NIAN_DATA_DIR` 的临时实例。
