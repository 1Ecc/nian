import { useRef } from 'preact/hooks';
import { cx, html } from '../core/html.js';

export const tabId = (idBase, id) => `${idBase}-tab-${id}`;
export const panelId = (idBase, id) => `${idBase}-panel-${id}`;

/**
 * 标签栏（WAI-ARIA Tabs，自动激活）：方向键 / Home / End 切换并聚焦，
 * 只有选中的标签可 Tab 进入。横竖两个方向的方向键都响应，布局交给 CSS。
 * items: [{ id, label, class? }]；label 可以是文字，也可以是一小段节点。
 */
export function Tabs({ idBase, label, items, value, onChange, orientation = 'horizontal', class: className, autofocus = false }) {
  const listRef = useRef(null);
  const select = (index) => {
    const item = items[(index + items.length) % items.length];
    onChange(item.id);
    listRef.current?.querySelector(`#${CSS.escape(tabId(idBase, item.id))}`)?.focus();
  };
  const onKeyDown = (e) => {
    const current = items.findIndex((t) => t.id === value);
    const moves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (e.key in moves) select(current + moves[e.key]);
    else if (e.key === 'Home') select(0);
    else if (e.key === 'End') select(items.length - 1);
    else return;
    e.preventDefault();
  };
  return html`
    <div ref=${listRef} role="tablist" aria-label=${label} aria-orientation=${orientation} class=${cx('ui-tabs', className)} onKeyDown=${onKeyDown}>
      ${items.map((t) => html`
        <button
          key=${t.id}
          type="button"
          role="tab"
          id=${tabId(idBase, t.id)}
          class=${cx('ui-tab', t.class, t.id === value && 'is-active')}
          aria-selected=${t.id === value ? 'true' : 'false'}
          aria-controls=${panelId(idBase, t.id)}
          tabindex=${t.id === value ? 0 : -1}
          data-autofocus=${autofocus && t.id === value ? '' : undefined}
          onClick=${() => onChange(t.id)}
        >${t.label}</button>
      `)}
    </div>
  `;
}

export function TabPanel({ idBase, id, class: className, children }) {
  return html`
    <div role="tabpanel" id=${panelId(idBase, id)} aria-labelledby=${tabId(idBase, id)} tabindex="0" class=${cx('ui-tabpanel', className)}>
      ${children}
    </div>
  `;
}
