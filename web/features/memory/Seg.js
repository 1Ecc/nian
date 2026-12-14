// 两三个选项的分段选择（radiogroup），如「先看看 / 想推进」。← → 键在选项间切换。
import { cx, html } from '../../core/html.js';

export function Seg({ label, value, options, onChange, size, disabled = false }) {
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = Math.max(0, options.findIndex((o) => o.id === value));
    const next = options[(at + step + options.length) % options.length];
    onChange(next.id);
    e.currentTarget.querySelector(`[data-id="${next.id}"]`)?.focus();
  };
  return html`
    <span class=${cx('mem-seg', size === 'sm' && 'is-sm')} role="radiogroup" aria-label=${label} onKeyDown=${onKeyDown}>
      ${options.map((o) => {
        const on = value === o.id;
        return html`
          <button key=${o.id} type="button" role="radio" data-id=${o.id} aria-checked=${on ? 'true' : 'false'} tabindex=${on || (value == null && o === options[0]) ? '0' : '-1'}
            title=${o.hint || ''} class=${cx(on && 'is-on')} disabled=${disabled} onClick=${() => onChange(o.id)}>${o.label}</button>`;
      })}
    </span>
  `;
}
