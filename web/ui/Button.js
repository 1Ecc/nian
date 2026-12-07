import { cx, html } from '../core/html.js';

/**
 * 按钮。variant: primary | ghost | danger；size: sm。
 * busy 时禁用并显示 busyLabel（默认保持原文案）。
 */
export function Button({ variant, size, busy = false, busyLabel, type = 'button', class: className, disabled, children, ...rest }) {
  return html`
    <button
      type=${type}
      class=${cx('btn', variant, size, className)}
      disabled=${disabled || busy}
      aria-busy=${busy ? 'true' : undefined}
      ...${rest}
    >${busy && busyLabel ? busyLabel : children}</button>
  `;
}
