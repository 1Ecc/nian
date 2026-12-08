import { computeEnergySummary } from '../../core/cards.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { RunEmptyState } from '../shared/RunEmptyState.js';
import { TrialCard } from './TrialCard.js';

export function TrialsTab() {
  const server = slices.server.value;
  const trials = (server.follow?.trials || []).filter((t) => !t.result);
  const energy = computeEnergySummary(server);
  return html`
    <div class="follow-hint-line">
      <span>这周在试 <strong class="tabular">${trials.length}</strong> 件 · 已排 <strong class="tabular">${energy.usedHours}h</strong>，还余 <strong class="tabular">${energy.remainingHours}h</strong></span>
      ${energy.isFull ? html`<span class="follow-hint-warn">这周排满了，先收口手头这几件</span>` : null}
    </div>
    ${trials.length
      ? html`<div class="trial-list">${trials.map((t) => html`<${TrialCard} key=${t.id} trial=${t} />`)}</div>`
      : html`<div class="panel"><${RunEmptyState} scope="follow" /></div>`}
  `;
}
