// 未登录引导组件：
// 1. GuestPreviewGuard：清晰展示真实示例页面；点击卡片或交互元素时拦截并弹出「示例预览」引导弹窗。
// 2. GuestPreviewDialog：点击示例内容后弹出的居中引导卡，点击主按钮进入登录 / 注册弹窗。
// 3. GuestInlineCard：用于「信号」中未登录不可见的「写成卡交给你」「预告」标签。
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { closeGuestPreviewModal, openAuthDialog, openGuestPreviewModal } from './actions.js';

const DEFAULT_ALLOW = 'a[href^="#/signals"], .deck-pi, .deck-nav, .follow-page .fl-tabs [role="tab"], .fl-week button, .fl-scope button, .fl-more, .fl-fold';

export function GuestPreviewGuard({
  modal,
  allowSelector = DEFAULT_ALLOW,
  className = '',
  children,
}) {
  const intercept = (e) => {
    const target = e.target?.closest ? e.target : null;
    if (allowSelector && target?.closest(allowSelector)) return;
    // 只拦截卡片或可交互元素上的点击，避免页面外缘空白误触
    if (!target?.closest('button, a, input, textarea, select, article, .today-card, .deck-card, .fl-leaf, .fl-slip, .fl-panel, .fl-ex, .fl-hist-row, .me-dim-row, .me-cond-row, .me-text-btn, .me-confirm-bar, .fl-toolbar, .due-line')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    openGuestPreviewModal(modal);
  };
  const onSubmitCapture = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openGuestPreviewModal(modal);
  };
  return html`
    <div class=${cx('guest-preview-guard', className)} onClickCapture=${intercept} onSubmitCapture=${onSubmitCapture}>
      ${children}
    </div>
  `;
}

/** 点击未登录示例内容后弹出的「示例预览」引导弹窗。 */
export function GuestPreviewDialog() {
  const { authenticated, guestPreviewModal: modal } = slices.session.value;
  const open = Boolean(modal) && !authenticated;
  const goLogin = () => {
    const prompt = modal?.prompt || modal?.desc || '';
    // 看示例的大多是新访客：先给注册，弹窗里能一键切到登录。
    openAuthDialog({ mode: 'register', prompt });
  };
  const goSecondary = () => {
    const href = modal?.secondaryHref;
    closeGuestPreviewModal();
    if (href) location.hash = href;
  };
  return html`
    <${Dialog} open=${open} onClose=${closeGuestPreviewModal} title=${modal?.eyebrow || '示例预览'} titleId="guest-preview-title" class="guest-preview-dialog is-narrow">
      ${modal ? html`
        <div class="ui-dialog-body guest-preview-dialog-body">
          <span class="guest-eyebrow">${modal.eyebrow || '示例预览'}</span>
          <h2 class="guest-title">${modal.title}</h2>
          ${modal.desc ? html`<p class="guest-desc">${modal.desc}</p>` : null}
          <div class="guest-actions">
            <${Button} variant="primary" onClick=${goLogin}>${modal.ctaLabel || '登录 / 注册'}</${Button}>
            ${modal.secondaryLabel && modal.secondaryHref ? html`
              <${Button} onClick=${goSecondary}>${modal.secondaryLabel}</${Button}>
            ` : null}
          </div>
        </div>
      ` : null}
    </${Dialog}>
  `;
}

/** 轻量级行内登录引导（用于「信号」中未登录不可见的「写成卡交给你」「预告」标签）。 */
export function GuestInlineCard({ title, desc, ctaLabel = '登录 / 注册', prompt = '' }) {
  return html`
    <section class="guest-inline-card" role="region" aria-label=${title}>
      <h2 class="guest-title">${title}</h2>
      ${desc ? html`<p class="guest-desc">${desc}</p>` : null}
      <div class="guest-actions">
        <${Button} variant="primary" size="sm" onClick=${() => openAuthDialog({ prompt: prompt || desc })}>${ctaLabel}</${Button}>
      </div>
    </section>
  `;
}
