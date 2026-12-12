# 小念 Nian 交接

更新于 **2026-12-11**。PR #4 `feat/me-v3-polish`（「我」v3.1 + 在试满了不出卡修复）已合进 `main`（`e3a408c`），同日 14:16（北京时间）部署到公网预发 [nian.eccxai.com](https://nian.eccxai.com)。远端和本地只剩 `main` 一个分支。

接手先看 [Spec 索引](docs/spec/INDEX.md)。运行与上线步骤以 [部署方案](docs/global/delivery/部署方案.md) 为准，产品边界以 [产品定义](docs/global/product/产品定义.md) 和 [形态与定位决策](docs/global/product/形态与定位决策.md) 为准。

## 最近合入（PR #4，ecc 首轮验收「我」的反馈）

- **新认识**默认收起、没有待确认的新发现就整块不显示（新用户的「快速认识」除外）。
- **方向抽屉**：点方向从右侧滑出抽屉（详情 / 直接改文字 / 对话），对话样式对齐 B2 效果图；删除了 `DimensionDialog` / `ConditionDialog` / `MeChatPane`，「我」不再占用外壳的右侧分栏。
- **牌面就地改**：能投入的按一周七天拆、数字可直接敲、可勾「在试满了也让我开新的」（`invest.allowOverCap`）；手里的牌暖纸色；不碰的逐条「挡 N」（挑卡新输出 `wontHits`，按天记在 `wont_hits:<day>`）；四块都点字改、× 删、+ 加。
- 人设卡去掉 logo，圆环字样「把握」→「懂你」。
- **Bug**：在试槽位满 / 本周余量 0 时挑卡模型一张都不出。Prompt 改为不以此排除；「今日」卡上和空状态给三条路：每周加 2 小时 / 去跟进换掉一个 / 照样开。
- 后端改动由 Codex 在独立工作树实现，已复核并合入。Spec 04-我 升 v3.1，01-今日补 6.1 节，接口契约已同步。

## 更早合入（PR #3）

四个主页面改版完成，状态都是 `review`（待 ecc 在预发验收）：

| 页面 | 内容 | Spec |
| --- | --- | --- |
| 今日 | 纸墨活页并排滑卡、三面卡、朱印拍板、扫描进度纸 | [01-今日](docs/spec/01-今日/design.md) |
| 跟进 | 可翻周可筛选的周历、三面活页、在等便签、印谱 + 藏书票战绩 | [02-跟进](docs/spec/02-跟进/design.md) |
| 信号 | 晨报：目录即漏斗页签、头版与分栏、来稿登记簿、致你的信、下期预告 | [03-信号](docs/spec/03-信号/design.md) |
| 我 | B2「关于你」：把握度、「小念眼里的你」人设卡（画线句可点开看来源 / 去改）、可收起 / 隐藏 / 处理完自动消失的「这周的新认识」卡组、七个方向格子、你的牌面 | [04-我](docs/spec/04-我/design.md) |

「我」的要点：
- 新接口 `POST /api/me/portrait` 请模型按档案写人设卡（Prompt `server/pipeline/prompts/portrait.md`，用「归纳」模型）。结果存 `kv('me_portrait')` 并记档案指纹，档案变了 `stale=true`。没写过时前端按档案拼一张垫底。`GET /api/me` 新增 `portrait`、`stats`。
- 「不想看新认识」记在浏览器本机 `localStorage['nian-me-deck']`，不跨设备。
- 效果图在 `prototype/me-v3/`（A / B / C / B2 / B2-1 / B2-2），ecc 选定 B2；今日、跟进、信号的效果图分别在 `prototype/today-card`、`prototype/follow`、`prototype/signals`。
- 合并前修了 PR 上两条评审意见：超期未收尾的在试留在本周；今日卡组设 `touch-action: pan-y`，手机横滑不被浏览器抢走。

## 当前运行状态

| 项目 | 当前状态 |
| --- | --- |
| 本机 | launchd 服务 `com.nian.server`，已重启到 PR #4 代码。`npm test` 259/259 通过，`npm run check:docs` 通过 |
| VPS | RackNerd 洛杉矶 `<预发服务器 IP>`，`/opt/nian-preview`，Compose 项目 `nian-preview`，Caddy 反代 `127.0.0.1:4180`。镜像 `nian-preview-nian:e3a408c`；回滚镜像 `:before-me-v31`，旧发行目录 `/opt/nian-preview-prev-20261211-0616`。发行目录归 root，解包要在 `sudo bash -c` 里 `cd`。定时器开着。运维账号 `nianops`，本 Mac 部署密钥 `~/.ssh/nian_deploy_macmini` |
| 平台公共模型 | 凭据卷 `.secrets/public-llm.json`（DeepSeek），每天 06:00 全站筛一次，见 [ADR-0011](docs/spec/ADR/0011-platform-public-sift-and-daily-schedule.md) |
| 数据 | 服务器数据卷 `nian-preview_nian_data`、凭据卷 `nian-preview_nian_secrets`，与本地 `data/`、`.secrets/` 独立 |
| 账号 | 公网预发开放自助注册（ALTCHA 校验）；管理员授权按 [ADR-0008](docs/spec/ADR/0008-explicit-site-admin-provisioning.md) |

## 待验证

- [ ] **ecc 在预发验收四个页面**，手机与桌面、亮暗主题各走一遍；「我」重点看 v3.1 的抽屉对话和牌面就地编辑。
- [ ] **在试满了的修复**：下一次扫描后看「今日」是否照常出卡、卡上三条路是否可用；`wont_hits:<day>` 是否有数、「不碰的」是否显示「挡 N」（今天之前没有数据，首日可能都是 0）。
- [ ] **「我」用真实账号走一遍**：只用演示数据和测试里的假模型验证过。重点看「让小念写成一段话」的真实输出质量、记下新认识后人设卡提示重写、卡组答一个方向后右侧对话是否顺畅。
- [ ] **06:00 公共处理与定时写卡**：看 `llm_calls`（`scope='public'`）和 kv `public_sift:<day>` 的 `degraded`；打开「每天定时写卡」的账号次日确认按时出卡。
- [ ] **真实公众号链接与 X / 公众号订阅桥**（默认关，配置见 `.env.example`）。
- [ ] **国内宽带与手机流量实测**首页与「今日」接口、跨账号隔离、设备配对与真实订阅。

## 下一步

- **当前重点：Web（HTML）优化与产品推广。** 小程序与原生 App 暂缓；2026-12-11 的小程序公开上线调研与任务拆解已落盘到 [09-小程序](docs/spec/09-小程序/design.md)（结论：要企业主体、境内服务器 + ICP 备案、小程序备案和 AI 登记，预计 2–4 个月），重启时从那里接着做。
- 按验收反馈直接在 `main` 上开新分支迭代。
- 「我」可迭代：人设卡 Prompt 的口吻与句数；新发现记下后是否自动重写人设卡（目前手动触发，避免每次都花模型调用）；「本周替你筛掉」目前用漏斗里不相关 + 太弱的数量，如需按「不碰的」逐条统计要在筛选阶段记录命中项。
- 性能与成本的后续项见 [08 todo](docs/spec/08-性能与成本/todo.md)。

## 注意

- `node_modules/` 早先被整体提交进了 Git。`npm install` 会让 `node_modules/.package-lock.json` 显示已修改，不要提交；依赖以 `package.json` / `package-lock.json` 为准。
- 「我」页的 HTML 不带内联样式（测试会断言），随数据变的值写在 SVG 属性上或挂载后写进 style。
- codex-worker 的 PowerShell 脚本在本机缺 `pwsh`，用 bash 包装调用；codex 沙箱不能监听 127.0.0.1，沙箱内有 4 个测试必然失败，以本机实跑为准。

## 本地开发

正式端位于 `web/` 和 `server/`，`npm start` 本机验证，`scripts/service.sh restart` 重启 launchd 服务。前端演示数据用 `?demo=1`。

私人模型使用用户的 BYOK 或自己授权的 Claude Code / Codex 设备。设备配对与回传已用模拟结果验证，真实订阅待实测。持久任务队列和 PostgreSQL 仍属后续工作。详见 [账号与设备设计](docs/spec/06-账号与认证/design.md) 和 [公共信号与私人推理](docs/global/architecture/公共信号与私人推理.md)。
