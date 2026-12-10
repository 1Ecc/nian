import { COPY } from '../../copy.js';
import { cardDecision } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { FilterBar } from '../../ui/FilterBar.js';
import { GuestInlineCard } from '../auth/index.js';
import { RunEmptyState } from '../shared/RunEmptyState.js';
import {
  openCardFromSignal, openEmergingDetail, openShiftDetail, setShiftFilter, setSignalTab,
} from './actions.js';

/** 整张卡可点：标题按钮用伪元素铺满卡片，卡内其它按钮浮在上面。 */
function OpenCard({ title, onOpen, children, className }) {
  return html`
    <article class=${cx('sig-card', className)}>
      ${children}
      <h2 class="sig-card-title"><button type="button" class="sig-card-open" onClick=${onOpen}>${title}</button></h2>
    </article>
  `;
}

function ShiftCard({ shift: s, authenticated }) {
  const toolsLine = (s.recipe?.tools || []).map((t) => t.name).join(' + ');
  const isCard = authenticated && s.fate === 'card';
  const status = !authenticated
    ? '查看配方 ›'
    : (isCard ? '已写进今日卡 ›' : (s.prioritized ? '已标明日优先 ›' : '未成卡 ›'));
  const desc = isCard ? (s.contrast || s.shift) : (s.reason || s.contrast || s.shift || '暂未排进本次推卡');
  return html`
    <article class="sig-card">
      <div class="sig-card-top">
        <div class="sig-card-k">
          ${isCard ? html`<span class="sig-live-dot" aria-hidden="true"></span>` : null}
          <span>${s.kind || '变化'}</span><span class="sig-sep">·</span><span>${s.count ?? s.evidence?.length ?? 0} 条依据</span>
        </div>
        <span class=${cx('sig-card-status', isCard && 'is-card', !isCard && s.prioritized && 'is-prio')}>${status}</span>
      </div>
      <h2 class="sig-card-title"><button type="button" class="sig-card-open" onClick=${() => openShiftDetail(s.id)}>${s.title}</button></h2>
      <p class="sig-card-desc">${desc}</p>
      ${toolsLine ? html`<div class="sig-card-recipe">用到的：${toolsLine}${s.recipe?.effort ? ` · ${s.recipe.effort}` : ''}${s.recipe?.cost ? ` · ${s.recipe.cost}` : ''}</div>` : null}
    </article>
  `;
}

export function ShiftsTab() {
  const { authenticated } = slices.session.value;
  const { shiftFilter, signalsData: sd } = slices.signals.value;
  const kinds = [{ id: 'all', label: '全部' }, ...COPY.signalKinds.map((k) => ({ id: k.id, label: k.label, title: k.tooltip }))];
  const active = COPY.signalKinds.find((k) => k.id === shiftFilter);
  let body;
  if (sd.shifts.length) body = sd.shifts.map((s) => html`<${ShiftCard} key=${s.id} shift=${s} authenticated=${authenticated} />`);
  else if (sd.loading) body = html`<${EmptyState} kind="loading" title="正在读取变化列表…" />`;
  else if (shiftFilter !== 'all') body = html`<${EmptyState} kind="filtered" title="该分类下暂时没有归并出的变化，换个分类看看。" />`;
  else if (!authenticated) body = html`<${EmptyState} kind="nothing" title="暂时还没有公开筛出的变化。" body="平台每天会统一抓取并归并公共信源，稍后再来看看。" />`;
  else body = html`<${RunEmptyState} scope="signals" onSignalTab=${setSignalTab} />`;
  return html`
    <div class="sig-filter-bar">
      <${FilterBar} label="按行动杠杆分类" items=${kinds} value=${shiftFilter} onChange=${setShiftFilter} />
      ${active ? html`<span class="sig-kind-note">${active.tooltip}</span>` : null}
    </div>
    <div class=${cx('sig-list', sd.loading && 'is-busy')}>${body}</div>
  `;
}

function CardRow({ card: c, todayDay }) {
  const isToday = c.day === todayDay;
  const dec = cardDecision(c);
  return html`
    <article class="sig-card">
      <div class="sig-card-top">
        <div class="sig-card-k">
          <span>${c.goal || '个人方向'}</span>
          ${!isToday && c.day ? html`<span class="sig-sep">·</span><span>${String(c.day).slice(5)}</span>` : null}
        </div>
        <span class=${cx('sig-card-status', !dec && 'is-card')}>${dec ? `已拍：${COPY.decisionLabel[dec] || dec} →` : '待拍板 →'}</span>
      </div>
      <h2 class="sig-card-title"><button type="button" class="sig-card-open" onClick=${() => openCardFromSignal(c.id, isToday)}>${c.title}</button></h2>
      ${c.shiftId ? html`
        <div><button type="button" class="sig-why-link" onClick=${() => openShiftDetail(c.shiftId)}><span>↳ 译自变化：${c.shiftTitle || '查看变化'}</span></button></div>
      ` : null}
      <p class="sig-card-desc">小念建议：${COPY.decisionLabel[c.suggest] || c.suggest} · ${c.cost} — ${c.suggestWhy}</p>
    </article>
  `;
}

export function CardsTab() {
  const { authenticated } = slices.session.value;
  if (!authenticated) {
    return html`<${GuestInlineCard}
      title="登录后查看写成给你的卡"
      desc="小念会把公共变化碰撞你的 7 维度档案与精力边界，译成只属于你的行动卡。"
      ctaLabel="登录开启专属写卡"
    />`;
  }
  const server = slices.server.value;
  const { signalsData: sd } = slices.signals.value;
  const todayDay = server.today?.day || server.day || '';
  return html`
    <div class=${cx('sig-list', sd.loading && 'is-busy')}>
      ${sd.cards.length
        ? sd.cards.map((c) => html`<${CardRow} key=${c.id} card=${c} todayDay=${todayDay} />`)
        : html`<${EmptyState} kind=${sd.loading ? 'loading' : 'nothing'} title=${sd.loading ? '正在读取卡片记录…' : '这段时间没有写出新卡。'}
            body=${sd.loading ? '' : '宁缺毋滥：没有够格的变化，就不硬凑卡片。'} />`}
    </div>
  `;
}

export function EmergingTab() {
  const { authenticated } = slices.session.value;
  if (!authenticated) {
    return html`<${GuestInlineCard}
      title="登录后查看早期预告"
      desc="只有零星线索但还不够成形的方向会先出现在这里，登录后可让小念替你长期盯守。"
      ctaLabel="登录查看预告"
    />`;
  }
  const { signalsData: sd } = slices.signals.value;
  return html`
    <div class=${cx('sig-list', sd.loading && 'is-busy')}>
      ${sd.emerging.length
        ? sd.emerging.map((e) => {
          const sent = Boolean(e.sentToWaitId);
          const status = sent ? '已转入在等 ›' : e.expired ? '没等到 ›' : '还缺证据 ›';
          return html`
            <article key=${e.id} class=${cx('sig-card', e.expired && 'is-expired')}>
              <div class="sig-card-top">
                <div class="sig-card-k"><span>观察第 ${e.daysSeen || 1} 天</span><span class="sig-sep">·</span><span>已攒 ${e.count ?? e.evidence?.length ?? 0} 条线索</span></div>
                <span class=${cx('sig-card-status', sent ? 'is-prio' : !e.expired && 'is-warn')}>${status}</span>
              </div>
              <h2 class="sig-card-title"><button type="button" class="sig-card-open" onClick=${() => openEmergingDetail(e.id)}>${e.title}</button></h2>
              <p class="sig-em-missing">${e.expired ? e.expiredNote || '7 天内没等到关键证据' : `还差：${e.missingEvidence || '更多实测案例'}`}</p>
            </article>
          `;
        })
        : html`<${EmptyState} kind=${sd.loading ? 'loading' : 'nothing'} title=${sd.loading ? '正在读取早期预告…' : '暂时没有需要提前留意的弱苗头。'}
            body=${sd.loading ? '' : '有零星线索但还不够成形的事，会先出现在这里。'} />`}
    </div>
  `;
}
