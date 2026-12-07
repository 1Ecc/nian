import { html } from '../../core/html.js';
import { Svg } from '../../ui/Svg.js';

const ROCKET = '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2Z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>';

export const DEFAULT_BADGE_ICON = '<circle cx="12" cy="12" r="8"/>';
export const DEFAULT_WORK_ICON = '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 12l2 2 4-4"/>';

export function RocketIcon() {
  return html`<${Svg} paths=${ROCKET} class="rocket-ico" stroke=${1.8} />`;
}
