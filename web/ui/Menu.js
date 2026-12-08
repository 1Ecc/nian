import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../core/html.js';

/**
 * 行尾「更多」菜单（WAI-ARIA Menu Button）：点按钮展开，↑/↓ 在菜单项间移动，
 * Esc 或点外面收起并把焦点还给按钮。items: [{ id, label, onSelect, danger?, disabled?, hint? }]。
 */
export function Menu({ label, items, class: className }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const trigger = useRef(null);
  const list = useRef(null);
  const enabled = () => [...(list.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || [])];

  useEffect(() => {
    if (!open) return undefined;
    enabled()[0]?.focus();
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = enabled();
    const at = all.indexOf(document.activeElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  const pick = (item) => {
    close();
    item.onSelect?.();
  };

  return html`
    <div class=${cx('ui-menu', className)} ref=${wrap} onKeyDown=${onKeyDown}>
      <button ref=${trigger} type="button" class="ui-menu-btn" aria-label=${label} aria-haspopup="menu"
        aria-expanded=${open ? 'true' : 'false'} onClick=${() => setOpen(!open)}>
        <span aria-hidden="true">⋯</span>
      </button>
      ${open ? html`
        <div class="ui-menu-list" role="menu" aria-label=${label} ref=${list}>
          ${items.map((item) => html`
            <button key=${item.id} type="button" role="menuitem" tabindex="-1" disabled=${item.disabled}
              class=${cx('ui-menu-item', item.danger && 'is-danger')} title=${item.hint} onClick=${() => pick(item)}>
              ${item.label}
            </button>
          `)}
        </div>
      ` : null}
    </div>
  `;
}
