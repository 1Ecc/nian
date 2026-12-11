import { cx, html } from '../../../core/html.js';
import { Svg } from '../../../ui/Svg.js';

/** 服务商标识：彩色方块 + 字标（不用品牌 logo）。 */
const COLORS = {
  deepseek: '#4D6BFE', anthropic: '#C96442', openai: '#10A37F', openrouter: '#6467F2',
  qwen: '#615CED', moonshot: '#2B2F36', zhipu: '#3859FF', custom: '#8A8D94',
};
export function ProviderMark({ provider, size }) {
  const id = provider?.id || 'custom';
  return html`<span class=${cx('pm', size && `is-${size}`)} style=${`--pm:${COLORS[id] || COLORS.custom}`} aria-hidden="true">${provider?.mark || (provider?.name || '?').slice(0, 1)}</span>`;
}

const PATHS = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.7-8.7M17 6l3 3M14.5 8.5l2 2"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
};
export const Icon = ({ name, class: className }) => html`<${Svg} paths=${PATHS[name]} class=${cx('mc-ic', className)} />`;

export const Spinner = () => html`<span class="mc-spin" aria-hidden="true"></span>`;

/** 模型标签：适合写卡 / 便宜快 / 写卡可能不稳。 */
export function Tags({ tags }) {
  return tags.map((t) => html`<span key=${t.kind} class=${cx('mc-tag', `is-${t.kind}`)}>${t.label}</span>`);
}
