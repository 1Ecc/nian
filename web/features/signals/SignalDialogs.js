// 详情侧页：变化（以前 / 现在、别人怎么拼出来的、原始依据）、预告（还缺的那块拼图）、历史卡预览。
import { COPY } from '../../copy.js';
import { cardDecision } from '../../core/cards.js';
import { formatAt, safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { closeSignalDialogs, goFollow, openCardFromSignal, prioritizeShift, promoteEmerging } from './actions.js';
import { Kind, humanReason, itemOrigin, kindClass, kindMeta, splitShift } from './parts.js';

const OUT = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" /></svg>`;
const PIECE = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3h4v2.5a1.5 1.5 0 1 0 3 0V3h4v7h-2.5a1.5 1.5 0 1 0 0 3H21v8h-7v-2.5a1.5 1.5 0 1 0-3 0V21H3v-8h2.5a1.5 1.5 0 1 0 0-3H3V3h7Z" /></svg>`;

function Sec({ n, title, sub, children }) {
  return html`
    <section class="sig-dt-sec">
      <h3><em class="sig-en">${n}</em>${title}${sub ? html`<small>${sub}</small>` : null}</h3>
      ${children}
    </section>
  `;
}

function Evidence({ list, empty }) {
  if (!list.length) return html`<p class="dialog-empty">${empty}</p>`;
  return html`
    <ul class="sig-evi">
      ${list.map((ev, i) => {
        const o = itemOrigin(ev);
        return html`
          <li key=${`${i}-${ev.url}`}>
            <a href=${safeUrl(ev.url)} target="_blank" rel="noopener noreferrer">
              <span class="sig-evi-t">${ev.title}</span>
              <span class="sig-evi-m">${[o.src, o.by, formatAt(ev.at)].filter(Boolean).join(' · ')}</span>
              <span class="sig-evi-go">${OUT}</span>
            </a>
          </li>
        `;
      })}
    </ul>
  `;
}

function Recipe({ recipe }) {
  const tools = recipe?.tools || [];
  if (!tools.length) return html`<div class="sig-recipe is-empty">还没人公开拼法。这类变化通常是“能力”或“规则”先动了，配方要等第一批人跑通。</div>`;
  return html`
    <div class="sig-recipe">
      <div class="sig-recipe-sum"><span>投入 <b>${recipe.effort || '—'}</b></span><span>成本 <b>${recipe.cost || '—'}</b></span></div>
      <ul>${tools.map((t) => html`<li key=${t.name}><b>${t.name}</b><span>${t.role}</span></li>`)}</ul>
    </div>
  `;
}

function ShiftBody({ shift, loading }) {
  const { authenticated } = slices.session.value;
  const meta = kindMeta(shift.kind);
  const isCard = authenticated && shift.fate === 'card' && shift.cardId;
  const server = slices.server.value;
  const todayDay = server.today?.day || server.day;
  const isTodayCard = isCard && ((server.today?.cards || []).some((c) => c.id === shift.cardId) || shift.day === todayDay);
  const evidence = shift.evidence || [];
  const [before, after] = splitShift(shift.contrast || shift.shift);
  return html`
    <div class=${cx('ui-dialog-body', 'sig-dt', kindClass(shift.kind))}>
      <div class="sig-dt-kick">
        <${Kind} kind=${shift.kind} en=${true} />${meta ? html`<span>${meta.sub}</span>` : null}
        <span>· ${shift.count ?? evidence.length} 条依据${shift.day ? ` · ${String(shift.day).slice(5)}` : ''}</span>
      </div>
      ${shift.who ? html`<p class="sig-dt-who">受影响的人：${shift.who}</p>` : null}
      <${Sec} n="01" title="什么变得可能了">
        ${before
          ? html`<div class="sig-ba"><div><small>以前</small>${before}</div><div><small>现在</small>${after}</div></div>`
          : html`<p class="sig-dt-text">${after}</p>`}
      </${Sec}>
      <${Sec} n="02" title="别人怎么拼出来的" sub="客观配方"><${Recipe} recipe=${shift.recipe} /></${Sec}>
      <${Sec} n="03" title="原始依据" sub=${`${evidence.length} 条 · 点开核对原文`}>
        <${Evidence} list=${evidence} empty=${loading ? '正在读取依据…' : '暂无关联条目'} />
      </${Sec}>
    </div>
    <div class="ui-dialog-foot sig-dt-foot">
      ${!authenticated ? html`
        <p>登录后，小念会拿它碰一碰你的方向，写成你的卡。</p>
        <${Button} size="sm" variant="primary" onClick=${() => prioritizeShift(shift.id)}>登录并标记想看</${Button}>
      ` : isCard ? html`
        <p>写成了你的卡 <b>《${shift.cardTitle || '查看卡片'}》</b></p>
        <${Button} size="sm" variant="primary" onClick=${() => openCardFromSignal(shift.cardId, isTodayCard)}>${isTodayCard ? '去今日看这张卡 →' : '去看这张卡 →'}</${Button}>
      ` : html`
        <p>${shift.prioritized ? (slices.server.value.llm?.live ? '你标了想看：明天写卡时排在前面。' : '你标了想看：接上你自己的模型后，写卡时排在前面。') : `今天没写成卡：${humanReason(shift.reason) || '排在后面'}`}</p>
        <${Button} size="sm" variant=${shift.prioritized ? 'primary' : undefined} onClick=${() => prioritizeShift(shift.id)}>
          ${slices.server.value.llm?.live ? (shift.prioritized ? '✓ 明天先看它' : '这条我想看，明天优先') : (shift.prioritized ? '✓ 已标想看' : '这条我想看')}
        </${Button}>
      `}
    </div>
  `;
}

export function ShiftDialog() {
  const { shiftDialogId, shiftLoading, signalsData: sd } = slices.signals.value;
  const shift = shiftDialogId
    ? sd.shiftCache[shiftDialogId] || sd.shifts.find((x) => x.id === shiftDialogId) || sd.emerging.find((x) => x.id === shiftDialogId)
    : null;
  const open = Boolean(shiftDialogId) && (Boolean(shift) || shiftLoading);
  return html`
    <${Dialog} open=${open} onClose=${closeSignalDialogs} title=${shift?.title || '读取变化详情…'} titleId="sig-shift-title" class="sig-sheet">
      ${shift
        ? html`<${ShiftBody} shift=${shift} loading=${shiftLoading} />`
        : html`<div class="ui-dialog-body"><p class="dialog-empty">正在加载依据…</p></div>`}
    </${Dialog}>
  `;
}

export function EmergingDialog() {
  const { emergingDialogId, signalsData: sd } = slices.signals.value;
  const em = emergingDialogId ? sd.emerging.find((x) => x.id === emergingDialogId) : null;
  const evidence = em?.evidence || [];
  return html`
    <${Dialog} open=${Boolean(em)} onClose=${closeSignalDialogs} title=${em?.title || ''} titleId="sig-emerging-title" class="sig-sheet">
      ${em ? html`
        <div class=${cx('ui-dialog-body', 'sig-dt', kindClass(em.kind))}>
          <div class="sig-dt-kick"><em class="sig-en">预告</em><span>观察第 ${em.daysSeen || 1} 天 · 已攒 ${em.count ?? evidence.length} 条线索</span>${em.kind ? html`<${Kind} kind=${em.kind} />` : null}</div>
          ${em.contrast || em.shift ? html`<${Sec} n="01" title="它看到的苗头"><p class="sig-dt-text">${em.contrast || em.shift}</p></${Sec}>` : null}
          <${Sec} n="02" title="还缺的那块拼图">
            <div class="sig-missing">${PIECE}${em.expired ? (em.expiredNote || '7 天内没等到关键证据') : (em.missingEvidence || '还缺实测样本或关键能力解锁')}</div>
          </${Sec}>
          <${Sec} n="03" title="攒到的线索" sub=${`${evidence.length} 条`}><${Evidence} list=${evidence} empty="暂未关联原始条目" /></${Sec}>
        </div>
        <div class="ui-dialog-foot sig-dt-foot">
          <p>补齐这块证据，它会自己升成“变化”；一直没动静，就自然淡出。</p>
          ${em.sentToWaitId
            ? html`<${Button} size="sm" onClick=${() => goFollow('waits')}>✓ 已放进「跟进 · 在等」→</${Button}>`
            : html`<${Button} size="sm" variant="primary" onClick=${() => promoteEmerging(em.id)}>替我盯着 → 放进「在等」</${Button}>`}
        </div>
      ` : null}
    </${Dialog}>
  `;
}

export function CardPreviewDialog() {
  const { cardPreviewId, signalsData: sd } = slices.signals.value;
  const card = cardPreviewId ? sd.cards.find((x) => x.id === cardPreviewId) : null;
  const dec = card ? cardDecision(card) : null;
  return html`
    <${Dialog} open=${Boolean(card)} onClose=${closeSignalDialogs} title=${card?.title || ''} titleId="sig-card-title" class="is-narrow">
      ${card ? html`
        <div class="ui-dialog-body sig-dt">
          <div class="sig-dt-kick"><em class="sig-en">${card.day}</em><span>${card.goal || '推荐卡'}</span></div>
          <p class="sig-dt-text">小念当时建议：<b>${COPY.decisionLabel[card.suggest] || card.suggest}</b>${card.cost ? `（${card.cost}）` : ''}${card.suggestWhy ? ` — ${card.suggestWhy}` : ''}</p>
        </div>
        <div class="ui-dialog-foot sig-dt-foot">
          <p>你的拍板：<b>${dec ? (COPY.decisionLabel[dec] || dec) : '还没拍'}</b></p>
          <${Button} size="sm" onClick=${() => goFollow('ledger')}>去「跟进」看记录 →</${Button}>
        </div>
      ` : null}
    </${Dialog}>
  `;
}
