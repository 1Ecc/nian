import { COPY } from '../../copy.js';
import { cardDecision } from '../../core/cards.js';
import { formatAt, safeUrl } from '../../core/format.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { closeSignalDialogs, goFollow, openCardFromSignal, prioritizeShift, promoteEmerging } from './actions.js';

function Evidence({ list, empty }) {
  if (!list.length) return html`<p class="dialog-empty">${empty}</p>`;
  return html`
    <div class="sig-ev-list">
      ${list.map((ev, i) => html`
        <a key=${`${i}-${ev.url}`} class="sig-ev-row" href=${safeUrl(ev.url)} target="_blank" rel="noopener noreferrer">
          <span class="sig-ev-src">${ev.source || ev.from || '来源'}</span>
          <span class="sig-ev-title">${ev.title}</span>
          <span class="sig-ev-when">${formatAt(ev.at)} ↗</span>
        </a>
      `)}
    </div>
  `;
}

function ShiftBody({ shift, loading }) {
  const { authenticated } = slices.session.value;
  const kindMeta = COPY.signalKinds.find((k) => k.id === shift.kind);
  const isCard = authenticated && shift.fate === 'card' && shift.cardId;
  const server = slices.server.value;
  const todayDay = server.today?.day || server.day;
  const isTodayCard = isCard && ((server.today?.cards || []).some((c) => c.id === shift.cardId) || shift.day === todayDay);
  const evidence = shift.evidence || [];
  return html`
    <div class="ui-dialog-body">
      <p class="sig-modal-k"><span class="sig-modal-kind">${shift.kind || '变化'}</span>${kindMeta?.sub ? html`<span class="faint">· ${kindMeta.sub}</span>` : null}</p>
      <section class="dialog-sec">
        <h3 class="dialog-k">什么变得可能了</h3>
        <p class="dialog-text">${shift.contrast || shift.shift || ''}</p>
      </section>
      ${shift.recipe?.tools?.length ? html`
        <section class="dialog-sec">
          <div class="sig-modal-sec-head">
            <h3 class="dialog-k">用到的东西</h3>
            <span class="dialog-sub">${shift.recipe.effort || '—'} · ${shift.recipe.cost || '—'}</span>
          </div>
          <div class="sig-recipe-list">
            ${shift.recipe.tools.map((t) => html`
              <div key=${t.name} class="sig-recipe-row"><span class="sig-recipe-name">${t.name}</span><span class="sig-recipe-role">${t.role}</span></div>
            `)}
          </div>
        </section>
      ` : null}
      <section class="dialog-sec">
        <h3 class="dialog-k">原始依据（${evidence.length} 条）</h3>
        <${Evidence} list=${evidence} empty=${loading ? '正在读取依据…' : '暂无关联条目'} />
      </section>
    </div>
    <div class="ui-dialog-foot">
      ${!authenticated ? html`
        <p class="sig-modal-fate faint">登录后可结合你的方向，将这条变化写成今日卡</p>
        <${Button} size="sm" variant="primary" onClick=${() => prioritizeShift(shift.id)}>登录并标记优先</${Button}>
      ` : isCard ? html`
        <p class="sig-modal-fate">已写成推荐卡：<strong>${shift.cardTitle || '已推卡'}</strong></p>
        <${Button} size="sm" variant="primary" onClick=${() => openCardFromSignal(shift.cardId, isTodayCard)}>去看这张卡 →</${Button}>
      ` : html`
        <p class="sig-modal-fate faint">${shift.reason || '未写入本次推荐卡'}</p>
        <${Button} size="sm" variant=${shift.prioritized ? 'primary' : undefined} onClick=${() => prioritizeShift(shift.id)}>
          ${shift.prioritized ? '已标记为明日优先 ✓' : '这条我想看，明天优先'}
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
    <${Dialog} open=${open} onClose=${closeSignalDialogs} title=${shift?.title || '读取变化详情…'} titleId="sig-shift-title" class="sig-detail-dialog">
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
    <${Dialog} open=${Boolean(em)} onClose=${closeSignalDialogs} title=${em?.title || ''} titleId="sig-emerging-title" class="sig-detail-dialog">
      ${em ? html`
        <div class="ui-dialog-body">
          <p class="sig-modal-k"><span class="sig-modal-kind">预告</span><span class="faint">· 观察第 ${em.daysSeen || 1} 天</span></p>
          ${em.contrast || em.shift ? html`<p class="dialog-text">${em.contrast || em.shift}</p>` : null}
          <div class="sig-em-gap-box">
            <div class="dialog-k">还缺的关键拼图</div>
            <p>${em.missingEvidence || '还缺实测样本或关键能力解锁'}</p>
          </div>
          <section class="dialog-sec">
            <h3 class="dialog-k">已攒到的零星线索（${evidence.length} 条）</h3>
            <${Evidence} list=${evidence} empty="暂未关联原始条目" />
          </section>
        </div>
        <div class="ui-dialog-foot">
          <p class="sig-modal-fate faint">信号页只负责发现，长期盯守交给「跟进 · 在等」</p>
          ${em.sentToWaitId
            ? html`<${Button} size="sm" onClick=${() => goFollow('waits')}>已放入「跟进 · 在等」→</${Button}>`
            : html`<${Button} size="sm" variant="primary" onClick=${() => promoteEmerging(em.id)}>替我盯着这个 → 放进「在等」</${Button}>`}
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
        <div class="ui-dialog-body">
          <p class="sig-modal-k"><span class="sig-modal-kind">${card.day}</span><span class="faint">· ${card.goal || '推荐卡'}</span></p>
          <p class="dialog-text">小念当时建议：<strong>${COPY.decisionLabel[card.suggest] || card.suggest}</strong>（${card.cost}）— ${card.suggestWhy}</p>
        </div>
        <div class="ui-dialog-foot">
          <p class="sig-modal-fate">你的拍板：<strong>${dec ? (COPY.decisionLabel[dec] || dec) : '尚未拍板'}</strong></p>
          <${Button} size="sm" onClick=${() => goFollow('ledger')}>去「跟进」看记录 →</${Button}>
        </div>
      ` : null}
    </${Dialog}>
  `;
}
