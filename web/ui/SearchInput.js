import { cx, html } from '../core/html.js';

/** 搜索框：受控输入，由父组件持有文字；重绘不会丢焦点。 */
export function SearchInput({ value, onInput, label, placeholder, class: className, ...rest }) {
  return html`
    <input
      type="search"
      class=${cx('ui-search', className)}
      aria-label=${label}
      placeholder=${placeholder}
      value=${value}
      onInput=${(e) => onInput(e.currentTarget.value)}
      ...${rest}
    />
  `;
}
