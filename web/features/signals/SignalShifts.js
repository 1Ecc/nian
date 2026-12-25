// 「筛出的变化」版面：头版（写成你第 1 张卡的那个变化）+ 另外成卡的 + 按五类分版的三栏正文。
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { RunEmptyState } from '../shared/RunEmptyState.js';
import { openShiftDetail, setShiftFilter, setSignalTab } from './actions.js';
import {
  KINDS, Kind, itemOrigin, kindClass, kindMeta, recipeLine, humanReason, splitShift,
} from './parts.js';

const isCard = (s, authenticated) => authenticated && s.fate === 'card' && Boolean(s.cardId);

function Article({ s, authenticated, week }) {
  const card = isCard(s, authenticated);
  const why = s.prioritized
    ? (slices.server.value.llm?.live ? '你标了想看，明天写卡时排在前面' : '你标了想看，接上你自己的模型后写卡时排在前面')
    : humanReason(s.reason) || '今天没排上';
  return html`
    <article class=${cx('sig-art', kindClass(s.kind), card && 'is-card', s.prioritized && 'is-prio')}>
      <div class="sig-art-k"><${Kind} kind=${s.kind} /><span>${s.count ?? s.evidence?.length ?? 0} 条依据${week && s.day ? ` · ${String(s.day).slice(5)}` : ''}</span></div>
      <h4 class="sig-art-title"><button type="button" class="sig-open" onClick=${() => openShiftDetail(s.id)}>${s.title}</button></h4>
      ${card ? html`<span class="sig-seal is-sm" aria-label="写成了你的卡">卡</span>` : null}
      <p class="sig-art-desc">${s.contrast || s.shift}</p>
      <div class="sig-art-rcp">配方 · ${recipeLine(s.recipe)}</div>
      ${!card && authenticated ? html`<div class="sig-art-why"><span class="sig-why-tag">${s.prioritized ? (slices.server.value.llm?.live ? '明天先看' : '标了想看') : '未成卡'}</span>${why}</div>` : null}
    </article>
  `;
}

function Front({ lead, others, authenticated }) {
  const [before, after] = splitShift(lead.contrast || lead.shift);
  const leadCard = isCard(lead, authenticated);
  const names = [...new Set((lead.evidence || []).map((e) => itemOrigin(e).by || itemOrigin(e).src || e.source).filter(Boolean))].slice(0, 4);
  return html`
    <div class="sig-front">
      <article class=${cx('sig-lead-story', kindClass(lead.kind))}>
        <div class="sig-lead-k"><em class="sig-en">头版</em><${Kind} kind=${lead.kind} /><span>${lead.count ?? 0} 条依据${leadCard ? ' · 写成了你的第 1 张卡' : ''}</span></div>
        <h2 class="sig-lead-title"><button type="button" class="sig-open" onClick=${() => openShiftDetail(lead.id)}>${lead.title}</button></h2>
        <div class=${cx('sig-deck', !before && 'is-single')}>
          ${before ? html`<div><small>以前</small>${before}</div>` : null}
          <div><small>现在</small>${after}</div>
        </div>
        <div class="sig-lead-meta">
          ${names.length ? html`<span>${lead.evidence.length} 个来源 · ${names.join('、')}</span>` : null}
          <span class="sig-lead-rcp">配方 · ${recipeLine(lead.recipe)}</span>
        </div>
      </article>
      ${others.length ? html`
        <aside class="sig-also">
          <h3 class="sig-en">另外写成卡的</h3>
          <ul>
            ${others.map((s) => html`
              <li key=${s.id} class=${kindClass(s.kind)}>
                <div>
                  <h4><button type="button" class="sig-open" onClick=${() => openShiftDetail(s.id)}>${s.title}</button></h4>
                  <div class="sig-also-k"><${Kind} kind=${s.kind} tip=${false} /><span>${s.count ?? 0} 条依据</span></div>
                  ${s.cardTitle ? html`<p class="sig-also-to">→ 你的版本 <b>《${s.cardTitle}》</b></p>` : null}
                </div>
                <span class="sig-seal is-xs" aria-hidden="true">卡</span>
              </li>
            `)}
          </ul>
        </aside>
      ` : null}
    </div>
  `;
}

export function ShiftsTab() {
  const { authenticated } = slices.session.value;
  const { shiftFilter, funnelRange, signalsData: sd } = slices.signals.value;
  const all = sd.shifts;
  const filter = kindMeta(shiftFilter) ? shiftFilter : 'all';

  if (!all.length) {
    if (sd.loading) return html`<${EmptyState} kind="loading" title="正在读取变化…" />`;
    if (!authenticated) return html`<${EmptyState} kind="nothing" title="暂时还没有公开筛出的变化。" body="平台每天会统一抓取并归并公共信源，稍后再来看看。" />`;
    return html`<${RunEmptyState} scope="signals" onSignalTab=${setSignalTab} />`;
  }

  const cards = all.filter((s) => isCard(s, authenticated));
  const lead = filter === 'all' ? (cards[0] || [...all].sort((a, b) => (b.count || 0) - (a.count || 0))[0]) : null;
  const others = lead ? cards.filter((s) => s !== lead).slice(0, 3) : [];
  const shown = filter === 'all' ? all.filter((s) => s !== lead && !others.includes(s)) : all.filter((s) => s.kind === filter);
  const counts = Object.fromEntries(KINDS.map((k) => [k.id, all.filter((s) => s.kind === k.id).length]));
  const meta = kindMeta(filter);

  return html`
    <div class=${cx(sd.loading && 'is-busy')}>
      ${lead ? html`<${Front} lead=${lead} others=${others} authenticated=${authenticated} />` : null}
      <div class="sig-desk">
        <h3 class="sig-desk-title">${meta ? `${meta.label}版` : '其余变化'}<small>${meta ? `${shown.length} 件` : `${shown.length} 件${authenticated ? ' · 没写成卡的，也写清了为什么' : ''}`}</small></h3>
        <div class="sig-levs" role="group" aria-label="按行动杠杆分类">
          <button type="button" class=${cx(filter === 'all' && 'is-on')} aria-pressed=${filter === 'all' ? 'true' : 'false'} onClick=${() => setShiftFilter('all')}>全部 <b>${all.length}</b></button>
          ${KINDS.map((k) => html`
            <button key=${k.id} type="button" class=${cx(kindClass(k.id), filter === k.id && 'is-on')} aria-pressed=${filter === k.id ? 'true' : 'false'} onClick=${() => setShiftFilter(k.id)}>
              <${Kind} kind=${k.id} /><b>${counts[k.id]}</b>
            </button>
          `)}
        </div>
      </div>
      <p class=${cx('sig-lev-def', meta && kindClass(filter))}>
        ${meta ? html`<b>${meta.label}</b>：${meta.tooltip}` : '按“行动的杠杆从哪来”分五栏，不按行业分。悬停类别看它是什么意思。'}
      </p>
      ${shown.length
        ? html`<div class="sig-cols">${shown.map((s) => html`<${Article} key=${s.id} s=${s} authenticated=${authenticated} week=${funnelRange === 'week'} />`)}</div>`
        : html`<${EmptyState} kind="filtered" title="这一栏今天是空的。" body="换一类看看，或者切到近 7 天。" />`}
    </div>
  `;
}
