# web/：前端结构

依据 ADR-0009：Preact + `htm` + `@preact/signals`，零构建。`index.html` 的 import map 把 `preact`、`htm`、`@preact/signals` 映射到 `web/lib/`（固定版本的 ESM），不依赖 CDN。旧版 `app.js` / `views.js` 已全部迁完并删除，没有兼容层。

## 分层

| 目录 | 放什么 |
|---|---|
| `core/` | 与板块无关的基础：状态、路由、请求、主题、轻提示、纯函数。 |
| `ui/` | 无业务的组件：`Dialog`（原生 `<dialog>`）、`Tabs`、`Field`、`Button`、`EmptyState`、`FilterBar`、`Menu`（行尾「⋯」菜单）、`SearchInput`、`Svg`、`Toast`、`useMediaQuery`。 |
| `features/<板块>/` | 一个板块一个目录：`actions.js`（读写自己的分片、调后端）、组件、`<板块>.css`、`index.js`（对外只出这里）。 |
| `styles/` | 全局样式：`base.css`（重置、排版、按钮、输入框、提示条、空状态、焦点环、减少动效）、`ui.css`（`ui/` 组件）、`chat.css`（今日与「我」共用的右侧对话栏）。 |
| `dev/` | 演示模式：`fixtures.js` 种子数据、`demo-api.js` 内存版接口。 |
| `copy.js` | 跨板块共用的文案与图标路径。`share-card.js`：开工指令 Markdown 与分享长图。 |

板块：`shell`（导航栏、手机顶栏与标签栏、页面舞台、对话栏、hash 路由同步）、`auth`（登录屏、登录态、登录失效）、`today`（卡组、拍板、「先聊两句」）、`onboarding`（首次建档）、`drop`（丢给小念）、`star`（GitHub 入口与只弹一次的 Star 请求）、`follow`、`signals`、`me`、`settings`、`shared`（空状态与「现在扫描」、扫描进度轮询）。

## core/

| 文件 | 作用 |
|---|---|
| `store.js` | 全部状态。按板块分片（session / server / shell / today / onboarding / follow / signals / me / settings），每片一个 signal；`createInitialState()` 是唯一初始值。`patch(name, partial)` 浅合并；`applyServerState(res)` 吃下后端返回的整份 state（认得 `{ state }` 包装，非整份返回值忽略）；`resetSession()` 重置除登录态外的所有分片。 |
| `api.js` | `api()`、`client`、错误类型（`ApiError` / `UnauthorizedError` / `NetworkError`）、`streamSSE()`（流式输出预留）、`setTransport()`（演示模式换成内存实现）、`setUnauthorizedHandler()`（401 时回登录页）。 |
| `router.js` | hash 路由：`route` signal、`setRoute()`（换页才回到顶部）、`hashName()`、`replaceHash()`。 |
| `theme.js` | 主题与强调色写到 `<html>`，随 `server.settings` 自动更新。 |
| `toast.js` | `toast('…')`，由 `ui/Toast` 显示（popover 顶层，弹窗之上也可见）。 |
| `cards.js` / `format.js` / `empty-state.js` | 卡片、格式化、空状态文案的纯函数。 |
| `demo.js` | `?demo=1` 判断。 |

## 启动与渲染

`main.js` 是唯一入口：

1. `?demo=1` 时装上 `dev/demo-api.js` 的内存接口；
2. 启动主题同步、扫描进度轮询（`shared/run.js`）、今日已读上报（`today/actions.js`），注册 401 处理和 `hashchange`；
3. 把 `App` 渲染进 `#app`：没查完登录态显示「正在打开小念…」，没登录显示 `AuthScreen`，登录后是 `Shell` + 常驻弹窗（设置、跟进、丢给小念）+ 轻提示；
4. `bootSession()`：查 `/api/auth/status` → 读 `/api/state` → 按地址栏定位页面。

页面全部由 signal 驱动局部更新，没有整页重绘：动作改分片，订阅了的组件自己重画。换页时 `Shell` 收起各板块的弹窗、对话栏和计时器。弹窗一律用 `ui/Dialog`；对话栏在手机上全屏时用 `html:has(.shell.chat-open)` 锁背景滚动，不再手写滚动锁。

## 设置 · 模型连接

`features/settings/models/`：`ConnectionList`（已连接列表，使用中的那条用强调色竖条 + 实心圆点，操作收进行尾 `Menu`）、`ConnectionWizard`（三步弹窗：`ProviderStep` 选服务商或本机订阅 → `SetupStep` 填 Key / 选电脑 → `ModelStep` 选默认模型，状态在 `settings.wizard`）、`DivisionSection`（模型分工，改的是使用中的连接）、`DevicesSection` 与 `DeviceAuthDialog`（电脑授权，`#/devices?code=…` 由 `shell/routing.js` 打开，只查看，允许必须点按钮）。纯函数在 `model-draft.js`。

删除连接、解除电脑、移除通知地址统一「先从界面拿掉，5 秒后才调接口」（UX-10）：`settings.pendingRemovals` 记着待删条目，原位显示 `UndoRow`（「已移除… 撤销」）；关页面时立即执行。

## 今日卡组

`features/today/model.js` 是纯函数（卡组排序、页头文案、拍板后的说明、自动翻页找下一张），组件和测试共用。卡组是横向 `scroll-snap` 轨道（UX-09）：

- 手指、触控板的跟手滑动、惯性、回弹交给浏览器；停下后（`scrollend`，不支持的浏览器用滚动静止 120ms 兜底）把看到的那张写回 `today.todayIndex`。
- 圆点、左右按钮、←/→ 键和拍板后的自动翻页改下标，`Deck` 再把轨道滚过去（`prefers-reduced-motion` 时不做平滑滚动，印章动画也只在允许动效时播放）。
- 只有当前这张占高度、可聚焦，其余高度为 0 且 `inert`；每张是 `role="group"` + `aria-roledescription="卡片"` + 「第 n / N 张」标签。
- 1023px 以下拍板条移出轨道，放进紧贴当前卡的 `.deck-dock`（`position: sticky`，让出底部标签栏和安全区）：轨道本身是横向滚动容器，卡内的 sticky 只会相对轨道生效，所以吸底条必须在轨道外。

## 新增或修改一个板块

1. 在 `features/<板块>/` 建 `actions.js`（读写 `slices.<板块>`、调 `client`、`toast`；后端返回整份 state 时调 `applyServerState`）和组件；组件只读 signal，表单草稿放组件 `useState`。新状态字段先写进 `createInitialState()`，才会被 `resetSession` 一并重置。
2. 弹窗用 `ui/Dialog`，标签用 `ui/Tabs`，字段用 `ui/Field`，按钮用 `ui/Button`；样式写 `features/<板块>/<板块>.css` 并在 `index.html` 引入，只用 `tokens.css` 变量，不写内联样式（`style="` 应为 0）。
3. 新路由：加进 `router.js` 的 `ROUTES` 和 `copy.js` 的 `nav`，在 `shell/Shell.js` 的 `PAGES`（需要窄舞台的再加 `STAGE_CLASS`）挂上页面；换页要收起的浮层在 `Shell` 的换页钩子里关掉。
4. 在 `dev/demo-api.js` 补上新接口的内存实现，在 `test/frontend-views.test.js` 加渲染断言，`npm test` 全绿，再用 `?demo=1` 在浏览器里看桌面 / 375px、亮 / 暗。演示参数：`&onboarding=1`（三步建档）、`&onboarding=hours`（只差投入时间）、`&auth=1` / `&auth=register`（登录屏，任意账号密码可登录）、`#/devices?code=WDJB-MJHT`（电脑授权确认；`BBBB-BBBB` 无效、`ZZZZ-ZZZZ` 试错过多）；添加连接时 Key 含 `bad` / `money` / `down` 演示获取模型失败。
5. 「输入即请求」的控件（搜索框等），文字放组件本地 `useState`，停顿后再写进分片：输入框始终是同一个节点，焦点不会丢。
