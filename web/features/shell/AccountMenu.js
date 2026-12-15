import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Svg } from '../../ui/Svg.js';
import { openAuthDialog } from '../auth/index.js';
import { loadFeedbackUnseen, openFeedback, openFeedbackRecords, openGroup } from '../feedback/actions.js';
import { logout, openSettings } from '../settings/actions.js';
import { GITHUB_ICON } from '../star/StarDialog.js';
import { REPO_URL } from '../star/actions.js';

const ICONS = {
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  feedback: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12Z"/>',
  group: '<circle cx="9" cy="9" r="3.2"/><path d="M3 19c1-3.5 11-3.5 12 0"/><circle cx="17" cy="8" r="2.5"/><path d="M16 13.5c2.5-.3 4.6.8 5 3"/>',
  records: '<path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5Z"/><path d="M4 13h4.5l1 2h5l1-2H20"/>',
  logout: '<path d="M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9"/>',
  login: '<path d="M14 5h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-4M10 8l4 4-4 4M14 12H4"/>',
  chev: '<path d="M7 14l5-5 5 5"/>',
  github: GITHUB_ICON,
};
const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');

/** 头像：取显示名第一个字（中文）或前两个字母。 */
function initials(user) {
  const name = String(user?.displayName || user?.username || '').trim();
  if (!name) return '?';
  return /^[\x00-\x7F]/.test(name) ? name.slice(0, 2).toUpperCase() : name.slice(0, 1);
}

function Avatar({ user, badge }) {
  if (!user) return html`<span class="acct-av is-guest" aria-hidden="true"><${Svg} paths=${ICONS.account} /></span>`;
  return html`<span class="acct-av" aria-hidden="true">${initials(user)}${badge ? html`<i class="acct-dot"></i>` : null}</span>`;
}

function menuItems({ authenticated, owner, unseen, variant }) {
  const items = [];
  if (!authenticated) items.push({ id: 'login', icon: 'login', label: '登录 / 注册', strong: true, run: () => openAuthDialog() }, 'sep');
  items.push({ id: 'settings', icon: 'settings', label: '设置', kbd: isMac ? '⌘ ,' : 'Ctrl ,', run: () => openSettings() });
  if (authenticated) items.push({ id: 'account', icon: 'account', label: '账号与安全', run: () => openSettings('account') });
  items.push('sep',
    { id: 'feedback', icon: 'feedback', label: '反馈', run: openFeedback },
    { id: 'group', icon: 'group', label: '加交流群', run: openGroup });
  // 桌面侧栏旁边已有常驻的 GitHub 按钮，手机没有侧栏，放进菜单。
  if (variant === 'mobile') items.push({ id: 'github', icon: 'github', label: 'GitHub 上点个 Star', run: () => globalThis.open?.(REPO_URL, '_blank', 'noopener') });
  if (owner) items.push({ id: 'records', icon: 'records', label: '反馈记录', count: unseen, run: openFeedbackRecords });
  if (authenticated) items.push('sep', { id: 'logout', icon: 'logout', label: '退出登录', run: logout });
  return items;
}

/**
 * 账号菜单：侧栏底部（variant="rail"，向上弹出）和手机顶栏头像（variant="mobile"，底部抽屉）。
 * 设置、账号、反馈、加交流群、退出登录都收在这里。↑/↓ 移动，Esc 或点外面收起。
 */
export function AccountMenu({ variant = 'rail' }) {
  const { authenticated, user } = slices.session.value;
  const { feedbackUnseen } = slices.shell.value;
  const owner = user?.role === 'owner';
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const trigger = useRef(null);
  const list = useRef(null);
  const unseen = owner ? feedbackUnseen : 0;

  useEffect(() => { if (owner) loadFeedbackUnseen(); }, [owner, user?.id]);

  useEffect(() => {
    if (!open) return undefined;
    list.current?.querySelector('[role="menuitem"]')?.focus();
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') { close(false); return; }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...list.current.querySelectorAll('[role="menuitem"]')];
    const at = all.indexOf(document.activeElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  const pick = (item) => {
    close(false);
    item.run();
  };

  const name = authenticated && user ? (user.displayName || user.username) : '未登录';
  const label = authenticated ? `${name} 的账号菜单` : '账号菜单：登录、设置与反馈';

  return html`
    <div class=${cx('acct', `is-${variant}`, open && 'is-open')} ref=${wrap} onKeyDown=${onKeyDown}>
      <button ref=${trigger} type="button" class="acct-btn" aria-haspopup="menu" aria-expanded=${open ? 'true' : 'false'} aria-label=${label}
        onClick=${() => setOpen(!open)}>
        <${Avatar} user=${authenticated ? user : null} badge=${unseen > 0} />
        ${variant === 'rail' ? html`
          <span class="acct-name">${name}${authenticated ? html`<small> · ${owner ? '管理员' : '用户'}</small>` : html`<small> · 去登录</small>`}</span>
          <${Svg} paths=${ICONS.chev} class="acct-chev" />
        ` : null}
      </button>
      ${open ? html`
        ${variant === 'mobile' ? html`<div class="acct-scrim" aria-hidden="true" onClick=${() => close(false)}></div>` : null}
        <div class="acct-menu" role="menu" aria-label=${label} ref=${list}>
          ${authenticated && user ? html`
            <div class="acct-head">
              <${Avatar} user=${user} />
              <div><b>${name}</b><span>${user.username} · ${owner ? '管理员' : '用户'}</span></div>
            </div>
            <hr />
          ` : null}
          ${menuItems({ authenticated, owner, unseen, variant }).map((item, i) => (item === 'sep'
            ? html`<hr key=${`sep-${i}`} />`
            : html`
              <button key=${item.id} type="button" role="menuitem" tabindex="-1" class=${cx('acct-item', item.strong && 'is-strong')} onClick=${() => pick(item)}>
                <${Svg} paths=${ICONS[item.icon]} />
                <span>${item.label}</span>
                ${item.kbd ? html`<kbd>${item.kbd}</kbd>` : null}
                ${item.count ? html`<span class="acct-count" aria-label=${`${item.count} 条新反馈`}>${item.count}</span>` : null}
              </button>
            `))}
        </div>
      ` : null}
    </div>
  `;
}
