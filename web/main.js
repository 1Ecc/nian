// 唯一入口：演示模式换内存接口 → 挂上 App → 查登录态 → 读工作台数据 → 按地址栏定位页面。
import { render } from 'preact';
import { setUnauthorizedHandler } from './core/api.js';
import { isDemoMode } from './core/demo.js';
import { html } from './core/html.js';
import { onHashChange } from './core/router.js';
import { slices } from './core/store.js';
import { startThemeSync } from './core/theme.js';
import { AuthDialog, GuestPreviewDialog, bootSession, signOut } from './features/auth/index.js';
import { DropDialog } from './features/drop/index.js';
import { FeedbackDialogs } from './features/feedback/index.js';
import { FollowDialogs } from './features/follow/index.js';
import { SettingsDialog } from './features/settings/index.js';
import { StarDialog, countStarVisit } from './features/star/index.js';
import { startRunPolling } from './features/shared/run.js';
import { Shell, syncRouteFromHash } from './features/shell/index.js';
import { startTodaySeenSync } from './features/today/index.js';
import { Toast } from './ui/Toast.js';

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
