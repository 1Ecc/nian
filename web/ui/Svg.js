import { cx, html } from '../core/html.js';

/**
 * 线性图标：paths 是 viewBox 24×24 里的 <path>/<circle> 片段（来自 copy.js 的维度、勋章图标）。
 * 片段是代码里写死的常量，不含用户输入。
 */
export function Svg({ paths, class: className, stroke = 1.7, filled = false }) {
  return html`
    <svg
      class=${cx('ui-svg', className)}
      viewBox="0 0 24 24"
      fill=${filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width=${stroke}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML=${{ __html: paths }}
    />
  `;
}
