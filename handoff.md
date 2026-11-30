# 小念 Nian 交接

更新于 **2026-11-30**。公网预发已切换到 [nian.eccxai.com](https://nian.eccxai.com)。国内手机网络和家庭宽带实测待推进。

接手先看 [Spec 索引](docs/spec/INDEX.md)。运行与上线步骤以 [部署方案](docs/global/delivery/部署方案.md) 为准，产品边界以 [产品定义](docs/global/product/产品定义.md) 和 [形态与定位决策](docs/global/product/形态与定位决策.md) 为准。

## 当前运行状态

| 项目 | 当前状态 |
| --- | --- |
| VPS | RackNerd 洛杉矶，`<预发服务器 IP>`，Ubuntu 24.04，4 vCPU、约 4 GB 内存 |
| 预发 | `/opt/nian-preview` 下的 Docker Compose 项目 `nian-preview`，容器健康 |
| 访问 | 公网入口为 [https://nian.eccxai.com](https://nian.eccxai.com)，[IP 入口](https://<预发服务器 IP>) 用于兼容旧设备。Caddy 在 80/443 提供 HTTPS，应用监听 `127.0.0.1:4180`。SSH 用 `nianops` 和部署密钥，支持将本机 `4188` 转发到服务器回环 `4180` |
| 数据 | 服务器数据卷 `nian-preview_nian_data` 与凭据卷 `nian-preview_nian_secrets`，与本地 `data/nian.db`、`.secrets/` 独立 |
| 账号 | 公网预发开放自助注册，注册和登录须通过自托管的 ALTCHA 自动校验。运维可从实例终端创建普通账号或按 [ADR-0008](docs/spec/ADR/0008-explicit-site-admin-provisioning.md) 授权管理员 |
| 信源 | VPS 实测 Hacker News、Product Hunt 返回 200。GitHub Search 首次 403、重试 200，响应头显示搜索配额有限。预发定时器关闭 |
| 版本 | 2026-11-30 核对本地工作区、VPS 源码与运行容器的应用文件 SHA-256 一致。运行镜像 ID 为 `sha256:9f15b31203d51adab35f00e9934be3a8e8a0c051f81a36dcb735c9207ef81e8c`，见本次 Git 提交。 |
| 验证 | 域名的权威 DNS、HTTP 跳转、证书、首页、匿名接口返回 401、同源登录挑战和旧 IP 入口已验证。完整登录、国内手机直连与宽带、设备配对和真实订阅待用新域名复验 |

## 下一步

- [x] **开放受保护的自助注册**。ALTCHA 与服务器限流共同约束自动化注册和登录。正式域名启用后评估邮件所有权验证与国内访问表现。

- [x] **公网安全加固**。主机防火墙与密钥 SSH、ALTCHA、登录限流、安全响应头、加密异地备份及健康监测见 [部署方案](docs/global/delivery/部署方案.md)。

- [x] **发布临时公网入口**。IP 证书已签发，应用继续使用原数据卷。上线前已恢复验证 SQLite 快照和凭据归档。
- [x] **确定并注册主域名**。ecc 在阿里云注册 `eccxai.com`，已完成持有者实名认证和联系人邮箱验证。
- [x] **配置 DNS 和 HTTPS**。`nian.eccxai.com` 的 A 记录指向 `<预发服务器 IP>`，Caddy 签发域名证书并反代 VPS 的 `127.0.0.1:4180`。切换复用原 Compose 项目、应用镜像和数据卷。
- [ ] **验收公网入口**。用国内宽带和手机流量实测首页与「今日」接口，记录 DNS、TLS、耗时及成功率。验证跨账号隔离与设备配对，核对信源授权和对外品牌。正式域名切换后复验。
- [ ] **发版记录**。从明确的 Git 提交构建，记录提交、镜像或包校验值与部署时间。服务器数据通过备份和迁移单独管理。

## 本地开发与后续工作

正式端位于 `web/` 和 `server/`，通过 `npm start` 在本机验证。纯前端产品原型位于 `prototype/v2/`，运行 `node scripts/preview-v2.mjs` 后在浏览器查看。产品名和决策驱动型 Personal Agent 定位沿用已有决策，板块验收状态以 [Spec 索引](docs/spec/INDEX.md) 为准。

私人模型使用用户的 BYOK 或自己授权的 Claude Code / Codex 设备。设备配对与回传已用模拟结果验证，真实订阅待实测。平台独立公共模型、持久任务队列和 PostgreSQL 仍属后续工作。详见 [账号与设备设计](docs/spec/06-账号与认证/design.md) 和 [公共信号与私人推理](docs/global/architecture/公共信号与私人推理.md)。
