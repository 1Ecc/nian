import { cx, html } from '../core/html.js';

/**
 * 空状态：标题说明为什么空，正文给原因，actions 放下一步按钮。
 * 业务文案用 core/empty-state.js 的 describeEmptyState() 生成。
 */
export function EmptyState({ kind, title, body, actions, class: className }) {
  return html`
    <div class=${cx('empty-state', className)} data-empty-kind=${kind}>
      <p class="empty-state-title">${title}</p>
      ${body ? html`<p class="empty-state-body">${body}</p>` : null}
      ${actions ? html`<div class="empty-card-actions">${actions}</div>` : null}
    </div>
  `;
}
