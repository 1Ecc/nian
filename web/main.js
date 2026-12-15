// 唯一入口：演示模式换内存接口 → 挂上 App → 查登录态 → 读工作台数据 → 按地址栏定位页面。
import { render } from 'preact';
import { setUnauthorizedHandler } from './core/api.js';
import { isDemoMode } from './core/demo.js';
import { html } from './core/html.js';
import { onHashChange } from './core/router.js';
import { slices } from './core/store.js';
import { startThemeSync } from './core/theme.js';
import { lazy, preloadLazyWhenIdle } from './core/lazy.js';
import { AuthDialog, GuestPreviewDialog, bootSession, signOut } from './features/auth/index.js';
import { StarDialog } from './features/star/StarDialog.js';
import { countStarVisit } from './features/star/actions.js';
import { startRunPolling } from './features/shared/run.js';
import { Shell, syncRouteFromHash } from './features/shell/index.js';
import { startTodaySeenSync } from './features/today/index.js';
import { Toast } from './ui/Toast.js';

// 弹窗不在首屏：打开时才需要，首屏绘制后空闲预取。
const SettingsDialog = lazy(() => import('./features/settings/SettingsDialog.js'), (m) => m.SettingsDialog);
const FollowDialogs = lazy(() => import('./features/follow/FollowDialogs.js'), (m) => m.FollowDialogs);
const DropDialog = lazy(() => import('./features/drop/DropDialog.js'), (m) => m.DropDialog);
const FeedbackDialogs = lazy(() => import('./features/feedback/FeedbackDialogs.js'), (m) => m.FeedbackDialogs);

function Screen() {
  const { checked, error } = slices.session.value;
  if (!checked && error) return html`
    <main class="auth-screen" id="main">
      <div>
        <p role="alert">${error}</p>
        <button type="button" class="btn primary" onClick=${() => location.reload()}>重新打开</button>
      </div>
    </main>
  `;
  if (!checked) return html`<main class="auth-screen" id="main"><p class="muted">正在打开小念…</p></main>`;
  return html`
    <${Shell} />
    <${SettingsDialog} />
    <${FollowDialogs} />
    <${DropDialog} />
    <${FeedbackDialogs} />
    <${StarDialog} />
    <${GuestPreviewDialog} />
    <${AuthDialog} />
  `;
}

function App({ demo }) {
  return html`
    <${Screen} />
    <${Toast} />
    ${demo ? html`<p class="demo-badge" role="note">演示数据 · 不会提交到后端</p>` : null}
  `;
}

const demo = isDemoMode();
if (demo) {
  const { installDemo } = await import('./dev/demo-api.js');
  installDemo();
}
startThemeSync();
startRunPolling();
startTodaySeenSync();
countStarVisit();
setUnauthorizedHandler((message) => {
  if (slices.session.peek().authenticated) signOut(message || '登录已失效，请重新登录', true);
});
onHashChange(syncRouteFromHash);
render(html`<${App} demo=${demo} />`, document.getElementById('app'));
await bootSession();
preloadLazyWhenIdle();
// 本机开发不注册，免得改完代码还看到缓存的旧外壳；需要时加 ?sw=1 验证。
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !new URLSearchParams(location.search).has('sw');
if (!demo && !local && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
