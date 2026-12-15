import { useEffect, useLayoutEffect } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cx, html } from '../../core/html.js';
import { route } from '../../core/router.js';
import { slices } from '../../core/store.js';
import { Svg } from '../../ui/Svg.js';
import { openAuthDialog } from '../auth/index.js';
import { lazy } from '../../core/lazy.js';
import { closeDrop, openDrop } from '../drop/actions.js';
import { closeFeedback } from '../feedback/actions.js';
import { closeFollowOverlays } from '../follow/actions.js';
import { closeMeOverlays } from '../me/actions.js';
import { openSettings } from '../settings/actions.js';
import { closeSignalDialogs } from '../signals/actions.js';
import { GITHUB_ICON } from '../star/StarDialog.js';
import { REPO_URL } from '../star/actions.js';
import { AccountMenu } from './AccountMenu.js';
import {
  RefinePane, TodayPage, closeTodayOverlays, pendingTodayCount, useRefineCard,
} from '../today/index.js';

// 只有今日随首屏下载，其余页面首次进入或空闲时再取。
const pageLoading = () => html`<p class="muted">正在打开…</p>`;
const FollowPage = lazy(() => import('../follow/FollowPage.js'), (m) => m.FollowPage, pageLoading);
const SignalsPage = lazy(() => import('../signals/SignalsPage.js'), (m) => m.SignalsPage, pageLoading);
const MePage = lazy(() => import('../me/MePage.js'), (m) => m.MePage, pageLoading);
const PAGES = { today: TodayPage, follow: FollowPage, signals: SignalsPage, me: MePage };
/** 个别页面舞台要收窄或换底色。 */
const STAGE_CLASS = { signals: 'sig-stage', me: 'me-stage' };
const SHELL_CLASS = { signals: 'is-sig-route', me: 'is-me-route', follow: 'is-follow-route' };

const NAV_ICONS = {
  today: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  follow: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  signals: '<path d="M4 19h16M4 15l4-4 4 3 6-7"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
};
const DROP_ICON = '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/>';

/** 导航角标：未登录不显示个人待办数；已登录显示今日没拍的卡数、跟进在试的件数。 */
function navBadges(server, authenticated) {
  if (!authenticated) return { today: '', follow: '', signals: '', me: '' };
  const activeTrials = (server.follow?.trials || []).filter((t) => !t.result).length;
  return { today: pendingTodayCount(server) || '', follow: activeTrials || '', signals: '', me: '' };
}

function handleDropClick() {
  if (!slices.session.peek().authenticated) {
    openAuthDialog({ prompt: '登录后可把链接或念头丢给小念，帮你评估值不值得做', afterLogin: 'drop' });
    return;
  }
  openDrop();
}

function Brand({ compact = false }) {
  const size = compact ? { width: 93, height: 24 } : { width: 116, height: 30 };
  return html`
    <a class=${cx('brand', compact && 'compact')} href="#/today" aria-label="Nian，回到今日">
      <img class="brand-lockup brand-img-light" src="brand/nian-horizontal-lockup-light.svg" alt="" ...${size} />
      <img class="brand-lockup brand-img-dark" src="brand/nian-horizontal-lockup-dark.svg" alt="" ...${size} />
    </a>
  `;
}

function RailNav({ current, badges }) {
  return html`
    <nav class="nav" aria-label="主导航">
      ${COPY.nav.map((n) => html`
        <a key=${n.id} class=${cx('nav-item', current === n.id && 'active')} href=${n.hash} aria-current=${current === n.id ? 'page' : undefined}>
          <span class="nav-left"><${Svg} paths=${NAV_ICONS[n.id]} stroke=${1.8} /><span>${n.label}</span></span>
          ${badges[n.id] ? html`<span class="nav-badge" aria-label=${`${badges[n.id]} 项待处理`}>${badges[n.id]}</span>` : null}
        </a>
      `)}
    </nav>
  `;
}

function Rail({ current, badges }) {
  return html`
    <aside class="rail" aria-label="主工作区导航">
      <div class="rail-top"><${Brand} /></div>
      <${RailNav} current=${current} badges=${badges} />
      <div class="rail-foot">
        <button class="rail-btn primary-soft" type="button" onClick=${handleDropClick}>
          <${Svg} paths=${DROP_ICON} stroke=${1.8} /><span>丢给小念</span>
        </button>
        <div class="rail-acct-row">
          <${AccountMenu} variant="rail" />
          <a class="rail-gh" href=${REPO_URL} target="_blank" rel="noopener" aria-label="小念的 GitHub 仓库（新标签页打开）" title="GitHub · 给小念点个 Star">
            <${Svg} paths=${GITHUB_ICON} stroke=${1.8} />
          </a>
        </div>
      </div>
    </aside>
  `;
}

function MobileTop() {
  return html`
    <header class="mobile-top">
      <${Brand} compact />
      <div class="mobile-top-actions">
        <button class="icon-pill accent" type="button" onClick=${handleDropClick}>+ 丢给小念</button>
        <${AccountMenu} variant="mobile" />
      </div>
    </header>
  `;
}

function MobileNav({ current, badges }) {
  return html`
    <nav class="mobile-nav" aria-label="移动端主导航">
      ${COPY.nav.map((n) => html`
        <a key=${n.id} class=${cx('mobile-tab', current === n.id && 'active')} href=${n.hash} aria-current=${current === n.id ? 'page' : undefined}>
          <span class="mobile-tab-ico-wrap">
            <${Svg} paths=${NAV_ICONS[n.id]} stroke=${1.8} />
            ${badges[n.id] ? html`<span class="mobile-tab-badge" aria-label=${`${badges[n.id]} 项待处理`}>${badges[n.id]}</span>` : null}
          </span>
          <span>${n.label}</span>
        </a>
      `)}
    </nav>
  `;
}

/** 换页时收起上一页的弹窗、对话栏和计时器。 */
function useCloseOverlaysOnRouteChange(current) {
  useLayoutEffect(() => {
    closeTodayOverlays();
    closeFollowOverlays();
    closeSignalDialogs();
    closeMeOverlays();
    closeDrop();
    closeFeedback();
  }, [current]);
}

/** ⌘, / Ctrl+, 打开设置（账号菜单里标着这个快捷键）。 */
function useSettingsShortcut() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== ',' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      openSettings();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

/** 右侧对话栏开着吗：今日的「先聊两句」。「我」页的对话在页面自己的抽屉里。 */
function useChatOpen(current) {
  const refineCard = useRefineCard();
  return current === 'today' && Boolean(refineCard);
}

/** 工作台外壳：左侧导航（手机为顶栏 + 底部标签栏）、当前页面、右侧对话栏。 */
export function Shell() {
  const current = route.value;
  const server = slices.server.value;
  const { authenticated } = slices.session.value;
  const badges = navBadges(server, authenticated);
  const chatOpen = authenticated && useChatOpen(current);
  useCloseOverlaysOnRouteChange(current);
  useSettingsShortcut();
  const Page = PAGES[current] || TodayPage;

  return html`
    <div class=${cx('shell', chatOpen && 'chat-open', SHELL_CLASS[current])}>
      <${Rail} current=${current} badges=${badges} />
      <${MobileTop} />
      <main class="main" id="main">
        ${server.bootstrapped
          ? html`<div class=${cx('stage', STAGE_CLASS[current])} id="view" tabindex="-1"><${Page} key=${current} /></div>`
          : html`<div class="stage"><p class="muted">正在读取你的工作台…</p></div>`}
      </main>
      <aside class="chat-pane" aria-label="和小念聊聊">
        ${chatOpen ? html`<${RefinePane} />` : null}
      </aside>
      <${MobileNav} current=${current} badges=${badges} />
    </div>
  `;
}
