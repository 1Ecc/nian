import { COPY } from '../../copy.js';
import { toEpochMs } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Svg } from '../../ui/Svg.js';
import { GuestPreviewGuard } from '../auth/index.js';
import { ConditionDialog } from './ConditionDialog.js';
import { DimensionDialog } from './DimensionDialog.js';
import {
  openCondEdit, openDimension, resolveDiscovery, startConditionsChat, summarizeDiscoveries,
} from './actions.js';

const EMPTY_COND = { invest: { hoursPerWeek: 6, budgetPerMonth: 300 }, have: [], wont: [], limits: [] };

/** 维度按「点亮过的在前、最近更新的在前」排，没聊过的按固定顺序排后面。 */
function sortDimensions(me) {
  const rows = COPY.dimensions.map((meta, idx) => ({
    meta,
    idx,
    data: (me.dimensions || []).find((d) => d.id === meta.id) || { id: meta.id, lit: false, updatedAt: null, summary: '' },
  }));
  return {
    lit: rows.filter((r) => r.data.lit).sort((a, b) => toEpochMs(b.data.updatedAt) - toEpochMs(a.data.updatedAt) || a.idx - b.idx),
    unlit: rows.filter((r) => !r.data.lit).sort((a, b) => a.idx - b.idx),
  };
}

function conditionRows(cond) {
  const hoursSet = Number(cond.invest?.hoursPerWeek) > 0;
  const budgetSet = Number(cond.invest?.budgetPerMonth) > 0;
  const list = (key, hint) => (cond[key]?.length ? cond[key].map((x) => x.text).join('、') : hint);
  return [
    {
      key: 'invest',
      label: '能投入的',
      empty: !hoursSet && !budgetSet,
      text: [
        hoursSet ? `每周约 ${cond.invest.hoursPerWeek} 小时` : '还没填每周能投入多少时间',
        budgetSet ? `每月 ¥${cond.invest.budgetPerMonth} 以内` : '还没填每月预算',
      ].join(' · '),
    },
    { key: 'have', label: '你有的', empty: !cond.have?.length, text: list('have', '未填写 · 点此补充你手里的牌') },
    { key: 'wont', label: '不做的', empty: !cond.wont?.length, text: list('wont', '未填写 · 点此写下不想碰的底线') },
    { key: 'limits', label: '限制的', empty: !cond.limits?.length, text: list('limits', '未填写 · 点此写下现实节奏约束') },
  ];
}

function DimensionRow({ meta, data, chat, justLit }) {
  const chatting = chat?.mode === 'dimension' && chat.dimId === meta.id;
  return html`
    <button type="button" class=${cx('me-dim-row', data.lit ? 'is-lit' : 'is-unlit', chatting && 'is-chatting', justLit && 'just-lit')} onClick=${() => openDimension(meta.id)}>
      <div class="me-dim-top">
        <span class="me-dim-left">
          ${data.lit ? html`<span class="me-lit-dot" aria-hidden="true"></span>` : null}
          <${Svg} class="me-dim-icon" paths=${meta.icon} stroke=${1.65} />
          <span class="me-dim-name">${meta.name}</span>
          ${chatting ? html`<span class="me-chatting-tag">正在聊</span>` : null}
        </span>
        <span class="me-chevron" aria-hidden="true">›</span>
      </div>
      ${data.lit && data.summary ? html`<div class="me-dim-summary">${data.summary}</div>` : null}
    </button>
  `;
}

function DiscoveryBar({ pending }) {
  const [first] = pending;
  if (!first) return null;
  return html`
    <div class="me-confirm-bar" role="region" aria-label="小念的新发现">
      <div class="me-confirm-body">
        <span class="me-confirm-dot" aria-hidden="true"></span>
        <div>
          <div class="me-confirm-text">
            ${first.text}
            ${pending.length > 1 ? html`<span class="me-confirm-count">1/${pending.length}</span>` : null}
          </div>
          <div class="me-confirm-ev">${first.evidence}</div>
        </div>
      </div>
      <div class="me-confirm-actions">
        <${Button} variant="primary" size="sm" onClick=${() => resolveDiscovery(first.id, 'confirm')}>记下</${Button}>
        <${Button} variant="ghost" size="sm" onClick=${() => resolveDiscovery(first.id, 'dismiss')}>不用</${Button}>
      </div>
    </div>
  `;
}

const ME_GUEST_MODAL = {
  eyebrow: '示例预览',
  title: '登录后建立你的 7 维度档案与边界',
  desc: '只聊你在意的方向、每周能投入的时间与不碰的底线；你的档案与反馈按账号独立保存。',
  ctaLabel: '登录并建立我的档案',
  prompt: '登录后告诉小念你在意什么、每周有多少时间，明天给你的卡就会按你来写',
};

export function MePage() {
  const { authenticated } = slices.session.value;
  const me = slices.server.value.me || {};
  const { meChat: chat, busySummarize, justLitDimId } = slices.me.value;
  const pending = authenticated ? (me.pendingDiscoveries || []).filter((p) => p.status === 'pending') : [];
  const { lit, unlit } = sortDimensions(me);
  const row = (r) => html`<${DimensionRow} key=${r.meta.id} meta=${r.meta} data=${r.data} chat=${authenticated ? chat : null} justLit=${justLitDimId === r.meta.id} />`;

  const content = html`
    <div class="me-page">
      <header class="me-head">
        <h1 class="me-lead">让它更懂你。</h1>
        <p class="me-sub">你聊过的话和定下的边界，都会直接改变明天给你的卡。</p>
      </header>

      <${DiscoveryBar} pending=${pending} />

      <section class="me-section" aria-label="认识你与方向维度">
        <div class="me-sec-head">
          <h2 class="me-sec-title">方向维度</h2>
          <button type="button" class="me-text-btn" disabled=${busySummarize} onClick=${summarizeDiscoveries}>
            ${busySummarize ? '归纳中…' : '从反馈找新认识'}
          </button>
        </div>
        <div class="me-dim-list">
          ${lit.map(row)}
          ${lit.length && unlit.length ? html`<div class="me-group-divider" aria-hidden="true"></div>` : null}
          ${unlit.map(row)}
        </div>
      </section>

      <section class="me-section" aria-label="我的条件">
        <div class="me-sec-head">
          <h2 class="me-sec-title">我的条件</h2>
          <button type="button" class=${cx('me-text-btn', authenticated && chat?.mode === 'conditions' && 'is-active')} onClick=${startConditionsChat}>聊聊更新</button>
        </div>
        <div class="me-cond-list">
          ${conditionRows(me.conditions || EMPTY_COND).map((r) => html`
            <button key=${r.key} type="button" class="me-cond-row" onClick=${() => openCondEdit(r.key)}>
              <span class="me-cond-label">${r.label}</span>
              <span class=${cx('me-cond-val', r.empty && 'is-empty')}>${r.text}</span>
              <span class="me-chevron" aria-hidden="true">›</span>
            </button>
          `)}
        </div>
      </section>

      ${authenticated ? html`<${DimensionDialog} /><${ConditionDialog} />` : null}
    </div>
  `;
  if (!authenticated) return html`<${GuestPreviewGuard} modal=${ME_GUEST_MODAL}>${content}</${GuestPreviewGuard}>`;
  return content;
}
