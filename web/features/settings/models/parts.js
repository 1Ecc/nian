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
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  chevR: '<path d="m9 6 6 6-6 6"/>',
};
export const Icon = ({ name, class: className }) => html`<${Svg} paths=${PATHS[name]} class=${cx('mc-ic', className)} />`;

export const Spinner = () => html`<span class="mc-spin" aria-hidden="true"></span>`;

/** 模型标签：适合写卡 / 便宜快 / 写卡可能不稳。 */
export function Tags({ tags }) {
  return tags.map((t) => html`<span key=${t.kind} class=${cx('mc-tag', `is-${t.kind}`)}>${t.label}</span>`);
}
