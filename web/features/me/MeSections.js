// 「我」页下半：七个方向（格子，圈越满越清楚）和你的牌面（能投入的 / 手里的牌 / 不碰的 / 现实限制）。
import { COPY } from '../../copy.js';
import { toEpochMs } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Svg } from '../../ui/Svg.js';
import { nudgeInvest, openCondEdit, openDimension, startConditionsChat } from './actions.js';
import { ago, clarity } from './portrait.js';

const RING = 2 * Math.PI * 10;

function MiniRing({ value }) {
  return html`
    <svg class="me-mini-ring" viewBox="0 0 26 26" aria-hidden="true">
      <circle class="bg" cx="13" cy="13" r="10" />
      <circle class="fg" cx="13" cy="13" r="10" stroke-dasharray=${RING} stroke-dashoffset=${RING * (1 - value / 4)} />
    </svg>
  `;
}

/** 点亮过的在前（最近更新的在前），没聊过的按固定顺序排后面。 */
function sortedDims(me) {
  const rows = COPY.dimensions.map((meta, idx) => ({
    meta, idx,
    data: (me.dimensions || []).find((d) => d.id === meta.id) || { id: meta.id, lit: false, updatedAt: null, summary: '', goals: [], timeline: [] },
  }));
  const lit = rows.filter((r) => r.data.lit).sort((a, b) => toEpochMs(b.data.updatedAt) - toEpochMs(a.data.updatedAt) || a.idx - b.idx);
  return [...lit, ...rows.filter((r) => !r.data.lit)];
}

export function DirectionGrid({ me, authenticated }) {
  const { meChat, justLitDimId } = slices.me.value;
  const rows = sortedDims(me);
  const unlit = rows.filter((r) => !r.data.lit).length;
  return html`
    <section class="me-section" aria-label="七个方向">
      <div class="me-sec-head">
        <h2 class="me-sec-title">七个方向 <small>圈越满，小念越有把握</small></h2>
        ${unlit ? html`<span class="me-sec-note">还有 ${unlit} 个没聊过</span>` : null}
      </div>
      <div class="me-grid">
        ${rows.map(({ meta, data }) => {
          const chatting = authenticated && meChat?.mode === 'dimension' && meChat.dimId === meta.id;
          return html`
            <button key=${meta.id} type="button" class=${cx('me-tile', data.lit ? 'is-lit' : 'is-empty', justLitDimId === meta.id && 'just-lit', chatting && 'is-chatting')}
              onClick=${() => openDimension(meta.id)} aria-label=${`${meta.name}${data.lit ? '' : '，还没聊过'}`}>
              <span class="me-tile-top">
                <span class="me-tile-ic"><${Svg} paths=${meta.icon} stroke=${1.65} /></span>
                ${data.lit ? html`<${MiniRing} value=${clarity(data)} />` : html`<span class="me-tile-plus" aria-hidden="true">+</span>`}
              </span>
              <span class="me-tile-name">${meta.name}${chatting ? html`<em>正在聊</em>` : null}</span>
              <span class="me-tile-sum">${data.lit ? data.summary || '聊过了，点开看看小念记下了什么。' : '还没聊过。点一下，30 秒聊三句。'}</span>
              ${data.lit ? html`<span class="me-tile-foot">
                ${data.goals?.length ? html`<span>目标 ${data.goals.length}</span>` : null}
                ${data.updatedAt ? html`<span>${ago(data.updatedAt)}更新</span>` : null}
              </span>` : null}
            </button>
          `;
        })}
      </div>
    </section>
  `;
}

function Stepper({ label, onMinus, onPlus }) {
  return html`
    <span class="me-step" role="group" aria-label=${label}>
      <button type="button" onClick=${onMinus} aria-label=${`${label}减少`}>−</button>
      <button type="button" onClick=${onPlus} aria-label=${`${label}增加`}>+</button>
    </span>
  `;
}

export function HandSection({ me, authenticated }) {
  const c = me.conditions || { invest: {}, have: [], wont: [], limits: [] };
  const hours = Number(c.invest?.hoursPerWeek) || 0;
  const budget = Number(c.invest?.budgetPerMonth) || 0;
  const chatting = authenticated && slices.me.value.meChat?.mode === 'conditions';
  const pips = Math.min(hours, 40);
  return html`
    <section class="me-section" aria-label="你的牌面">
      <div class="me-sec-head">
        <h2 class="me-sec-title">你的牌面 <small>写卡时一张张对着看</small></h2>
        <button type="button" class=${cx('me-link', chatting && 'is-active')} onClick=${startConditionsChat}>聊聊更新</button>
      </div>
      <div class="me-hand">
        <div class="me-cc me-cc-time">
          <div class="me-cc-h"><h3>能投入的</h3><button type="button" class="me-link" onClick=${() => openCondEdit('invest')}>改</button></div>
          <div class="me-big">
            <b>${hours || '—'}<small>小时 / 周</small></b>
            <${Stepper} label="每周小时" onMinus=${() => nudgeInvest('hoursPerWeek', -1)} onPlus=${() => nudgeInvest('hoursPerWeek', 1)} />
          </div>
          ${pips ? html`<div class="me-pips" aria-hidden="true">${Array.from({ length: pips }, (_, i) => html`<i key=${i}></i>`)}</div>` : null}
          <p class="me-consq">${hours ? html`写卡时按每周 <b>${hours} 小时</b> 估每一步要花的时间` : '还没填。填了之后，小念会按它估每一步要花的时间。'}</p>
          <div class="me-budget">
            <span>每月愿意为尝试花</span>
            <span><b>${budget ? `¥${budget}` : '—'}</b><${Stepper} label="每月预算" onMinus=${() => nudgeInvest('budgetPerMonth', -100)} onPlus=${() => nudgeInvest('budgetPerMonth', 100)} /></span>
          </div>
        </div>

        <div class="me-cc">
          <div class="me-cc-h"><h3>手里的牌</h3><span>${c.have?.length || 0} 张</span></div>
          <div class="me-cards">
            ${(c.have || []).map((x, i) => html`<button key=${i} type="button" class="me-pc" onClick=${() => openCondEdit('have')}>${x.text}${x.fromAuto ? html`<em>小念归纳</em>` : null}</button>`)}
            <button type="button" class="me-pc is-add" onClick=${() => openCondEdit('have')}>+ 一张</button>
          </div>
        </div>

        <div class="me-cc me-cc-wall">
          <div>
            <div class="me-cc-h"><h3>不碰的</h3><button type="button" class="me-link" onClick=${() => openCondEdit('wont')}>改</button></div>
            ${c.wont?.length
              ? html`<ul class="me-wont">${c.wont.map((x, i) => html`<li key=${i}><span>${x.text}</span>${x.fromAuto ? html`<em>小念归纳</em>` : null}</li>`)}</ul>`
              : html`<p class="me-cc-empty">还没写。写下不想碰的，小念筛信号时直接挡掉。</p>`}
          </div>
          <div>
            <div class="me-cc-h"><h3>现实限制</h3><button type="button" class="me-link" onClick=${() => openCondEdit('limits')}>改</button></div>
            ${c.limits?.length
              ? html`<ul class="me-limits">${c.limits.map((x, i) => html`<li key=${i}>${x.text}</li>`)}</ul>`
              : html`<p class="me-cc-empty">还没写。比如「工作日晚上精力有限」。</p>`}
          </div>
        </div>
      </div>
    </section>
  `;
}
