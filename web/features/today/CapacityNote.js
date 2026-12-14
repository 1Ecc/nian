// 在试满了（槽位占满或这周时间排满）时的三条路：每周加时间、去跟进换掉一个、照样开（不按上限拦）。
// 卡上是一行小字带三个按钮；今天一张卡都没有时是一块完整说明。
import { cx, html } from '../../core/html.js';
import { nudgeHours, setAllowOverCap } from '../me/actions.js';

export function CapacityNote({ energy, block = false, canScan = true }) {
  if (!energy?.needsRoom) return null;
  const why = energy.isFull
    ? `这周在试的 ${energy.usedSlots}/${energy.maxSlots} 个都占着`
    : `每周 ${energy.budget} 小时已经排满`;
  return html`
    <div class=${cx('capacity-note', block && 'is-block')} role="note">
      <p><span class="capacity-dot" aria-hidden="true">●</span>${why}${block ? '。想开新的，三条路任选：' : '，想试这件可以：'}</p>
      <div class="capacity-acts">
        ${energy.budget == null ? html`<a href="#/me">补充每周时间</a>`
          : html`<button type="button" onClick=${() => nudgeHours(2)}>每周加 2 小时<small>现在 ${energy.budget} 小时</small></button>`}
        <a href="#/follow">换掉一个在试<small>去跟进收口</small></a>
        <button type="button" onClick=${() => setAllowOverCap(true)}>照样开<small>以后不按上限拦</small></button>
      </div>
      ${block ? html`<p class="capacity-hint">${canScan ? '选好后点「立即扫描今天」，小念会重新挑一遍。' : '选好后，下次写卡会按新的余量挑。'}</p>` : null}
    </div>
  `;
}
