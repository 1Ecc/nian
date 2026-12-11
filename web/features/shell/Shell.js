import { useLayoutEffect } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cx, html } from '../../core/html.js';
import { route } from '../../core/router.js';
import { slices } from '../../core/store.js';
import { Svg } from '../../ui/Svg.js';
import { openAuthDialog } from '../auth/index.js';
import { closeDrop, openDrop } from '../drop/index.js';
import { FollowPage, closeFollowOverlays } from '../follow/index.js';
import { MeChatPane, MePage, closeMeOverlays } from '../me/index.js';
import { openSettings } from '../settings/index.js';
import { SignalsPage, closeSignalDialogs } from '../signals/index.js';
import {
  RefinePane, TodayPage, closeTodayOverlays, pendingTodayCount, useRefineCard,
} from '../today/index.js';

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
const SETTINGS_ICON = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>';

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

function AccountChip() {
  const { authenticated, user } = slices.session.value;
  if (!authenticated || !user) {
    return html`
      <button type="button" class="rail-account-btn is-guest" title="登录或注册账号" onClick=${() => openAuthDialog()}>
        <span class="rail-account-name">未登录</span>
        <span class="pill accent">去登录</span>
      </button>
    `;
  }
  const owner = user.role === 'owner';
  return html`
    <button type="button" class="rail-account-btn" title="账号与安全设置" onClick=${() => openSettings('account')}>
      <span class="rail-account-name">${user.displayName || user.username}</span>
      <span class=${cx('pill', owner && 'accent')}>${owner ? '管理员' : '用户'}</span>
    </button>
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
        <button class="rail-btn" type="button" onClick=${() => openSettings()}>
          <${Svg} paths=${SETTINGS_ICON} /><span>设置</span>
        </button>
        <${AccountChip} />
      </div>
    </aside>
  `;
}

function MobileTop({ authenticated }) {
  return html`
    <header class="mobile-top">
      <${Brand} compact />
      <div class="mobile-top-actions">
        <button class="icon-pill accent" type="button" onClick=${handleDropClick}>+ 丢给小念</button>
        <button class="icon-pill" type="button" onClick=${() => openSettings()}>设置</button>
        ${!authenticated ? html`<button class="icon-pill" type="button" onClick=${() => openAuthDialog()}>登录</button>` : null}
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
  }, [current]);
}

/** 右侧对话栏开着吗：今日的「先聊两句」或「我」页的对话。 */
function useChatOpen(current) {
  const refineCard = useRefineCard();
  const { meChat } = slices.me.value;
  const { profileReady } = slices.server.value;
  if (current === 'today') return Boolean(refineCard);
  return current === 'me' && Boolean(meChat) && profileReady;
}

/** 工作台外壳：左侧导航（手机为顶栏 + 底部标签栏）、当前页面、右侧对话栏。 */
export function Shell() {
  const current = route.value;
  const server = slices.server.value;
  const { authenticated } = slices.session.value;
  const badges = navBadges(server, authenticated);
  const chatOpen = authenticated && useChatOpen(current);
  useCloseOverlaysOnRouteChange(current);
  const Page = PAGES[current] || TodayPage;

  return html`
    <div class=${cx('shell', chatOpen && 'chat-open', SHELL_CLASS[current])}>
      <${Rail} current=${current} badges=${badges} />
      <${MobileTop} authenticated=${authenticated} />
      <main class="main" id="main">
        ${server.bootstrapped
          ? html`<div class=${cx('stage', STAGE_CLASS[current])} id="view" tabindex="-1"><${Page} key=${current} /></div>`
          : html`<div class="stage"><p class="muted">正在读取你的工作台…</p></div>`}
      </main>
      <aside class="chat-pane" aria-label="和小念聊聊">
        ${chatOpen ? (current === 'today' ? html`<${RefinePane} />` : html`<${MeChatPane} />`) : null}
      </aside>
      <${MobileNav} current=${current} badges=${badges} />
    </div>
  `;
}
