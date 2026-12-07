import { cx, html } from '../core/html.js';

/**
 * 筛选条：一排文字按钮，选中项带下划线，可选的数量跟在后面。
 * items: [{ id, label, count?, title? }]；title 是悬停提示；label 给读屏用的分组名。
 */
export function FilterBar({ label, items, value, onChange, class: className }) {
  return html`
    <div class=${cx('ui-filter', className)} role="group" aria-label=${label}>
      ${items.map((item) => html`
        <button
          key=${item.id}
          type="button"
          class=${cx('ui-filter-btn', item.id === value && 'is-active')}
          aria-pressed=${item.id === value ? 'true' : 'false'}
          title=${item.title}
          onClick=${() => onChange(item.id)}
        >
          <span>${item.label}</span>
          ${item.count != null ? html`<span class="ui-filter-count">${item.count}</span>` : null}
        </button>
      `)}
    </div>
  `;
}
