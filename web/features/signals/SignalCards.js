// 「写成卡交给你」= 致你的信（左剪报、中「译」、右你的版本）；「预告」= 下期预告（虚线框 + 还差的那块）。
import { COPY } from '../../copy.js';
import { cardDecision } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { GuestInlineCard } from '../auth/index.js';
import { openCardFromSignal, openEmergingDetail, openShiftDetail, promoteEmerging } from './actions.js';
import { Kind, kindClass } from './parts.js';

const ARROW = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>`;
const PIECE = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3h4v2.5a1.5 1.5 0 1 0 3 0V3h4v7h-2.5a1.5 1.5 0 1 0 0 3H21v8h-7v-2.5a1.5 1.5 0 1 0-3 0V21H3v-8h2.5a1.5 1.5 0 1 0 0-3H3V3h7Z" /></svg>`;
const SEAL = { try: '试', wait: '等', pass: '放' };

function SecHead({ title, sub }) {
  return html`<div class="sig-sec-h"><h3>${title}</h3><p>${sub}</p></div>`;
}

function Letter({ card: c, shift, todayDay }) {
  const isToday = c.day === todayDay;
  const dec = cardDecision(c);
  return html`
    <article class="sig-letter">
      <div class=${cx('sig-clip', kindClass(shift?.kind))}>
        <small>${shift ? html`<${Kind} kind=${shift.kind} tip=${false} /><span>${shift.count ?? 0} 条依据 · 变化</span>` : html`<span>译自的变化</span>`}</small>
        ${c.shiftId
          ? html`<h5><button type="button" class="sig-open" onClick=${() => openShiftDetail(c.shiftId)}>${c.shiftTitle || shift?.title || '查看变化'}</button></h5>`
          : html`<h5>${c.shiftTitle || '小念自己发现的方向'}</h5>`}
        ${shift?.contrast ? html`<p>${shift.contrast}</p>` : null}
      </div>
      <div class="sig-yi" aria-hidden="true"><span>译</span></div>
      <div class="sig-yours">
        <div class="sig-yours-g">
          <span>${c.goal || '你的方向'}</span>
          ${c.slot === 'wild' ? html`<span class="sig-wild">· 野卡</span>` : null}
          ${!isToday && c.day ? html`<span>· ${String(c.day).slice(5)}</span>` : null}
        </div>
        <h4><button type="button" class="sig-open" onClick=${() => openCardFromSignal(c.id, isToday)}>${c.title}</button></h4>
        ${c.suggestWhy ? html`<p>${c.suggestWhy}</p>` : null}
        <div class="sig-yours-ft">
          <span>小念建议 <b>${COPY.decisionLabel[c.suggest] || c.suggest || '试一下'}</b>${c.cost ? ` · ${c.cost}` : ''}</span>
          <span class="sig-go">${isToday ? '去今日' : '看记录'} ${ARROW}</span>
        </div>
        ${dec
          ? html`<span class=${cx('sig-seal', 'is-md', dec !== 'try' && 'is-pass')} aria-label=${`你拍了：${COPY.decisionLabel[dec] || dec}`}>${SEAL[dec] || '拍'}</span>`
          : html`<span class="sig-todo">待你拍板</span>`}
      </div>
    </article>
  `;
}

export function CardsTab() {
  const { authenticated } = slices.session.value;
  if (!authenticated) {
    return html`<${GuestInlineCard}
      title="登录后查看写成给你的卡"
      desc="小念会把公共变化碰一碰你的目标、时间和预算，译成只属于你的行动卡。"
      ctaLabel="登录开启专属写卡"
    />`;
  }
  const server = slices.server.value;
  const { funnelRange, signalsData: sd } = slices.signals.value;
  const todayDay = server.today?.day || server.day || '';
  const byId = Object.fromEntries(sd.shifts.map((s) => [s.id, s]));
  if (!sd.cards.length) {
    return html`<${EmptyState} kind=${sd.loading ? 'loading' : 'nothing'} title=${sd.loading ? '正在读取卡片记录…' : '这段时间没有写出新卡。'}
      body=${sd.loading ? '' : '宁缺毋滥：没有够格的变化，就不硬凑卡片。'} />`;
  }
  return html`
    <${SecHead} title=${`致你的 ${sd.cards.length} 封信`} sub=${`左边是${funnelRange === 'today' ? '今天' : '这几天'}世界上发生的事，右边是小念碰过你的目标、时间和预算后，写给你的版本。`} />
    <div class=${cx('sig-letters', sd.loading && 'is-busy')}>
      ${sd.cards.map((c) => html`<${Letter} key=${c.id} card=${c} shift=${byId[c.shiftId] || sd.shiftCache[c.shiftId]} todayDay=${todayDay} />`)}
    </div>
  `;
}

function Days({ n }) {
  const count = Math.max(1, Math.min(7, Number(n) || 1));
  return html`<span class="sig-days" aria-label=${`观察第 ${count} 天`}>${Array.from({ length: 7 }, (_, i) => html`<i key=${i} class=${cx(i < count && 'is-on')}></i>`)}</span>`;
}

export function EmergingTab() {
  const { authenticated } = slices.session.value;
  if (!authenticated) {
    return html`<${GuestInlineCard}
      title="登录后查看下期预告"
      desc="只有一两条线索、还不够格叫变化的方向，会先出现在这里。登录后可以让小念替你盯着。"
      ctaLabel="登录查看预告"
    />`;
  }
  const { signalsData: sd } = slices.signals.value;
  if (!sd.emerging.length) {
    return html`<${EmptyState} kind=${sd.loading ? 'loading' : 'nothing'} title=${sd.loading ? '正在读取预告…' : '暂时没有需要提前留意的弱苗头。'}
      body=${sd.loading ? '' : '有零星线索但还不够成形的事，会先出现在这里。'} />`;
  }
  return html`
    <${SecHead} title="下期预告" sub="只有一两条线索，还不够格叫“变化”。补齐了会自己升上来，没动静就淡出。" />
    <div class=${cx('sig-next', sd.loading && 'is-busy')}>
      ${sd.emerging.map((e) => {
        const sent = Boolean(e.sentToWaitId);
        return html`
          <article key=${e.id} class=${cx('sig-nx', kindClass(e.kind), sent && 'is-watched', e.expired && 'is-expired')}>
            <div class="sig-nx-k"><${Days} n=${e.daysSeen} /><span>观察第 ${e.daysSeen || 1} 天 · 攒了 ${e.count ?? e.evidence?.length ?? 0} 条</span>${e.kind ? html`<${Kind} kind=${e.kind} />` : null}</div>
            <h4><button type="button" class="sig-open" onClick=${() => openEmergingDetail(e.id)}>${e.title}</button></h4>
            <div class="sig-miss">${PIECE}<span>${e.expired
              ? (e.expiredNote || '7 天内没等到关键证据')
              : html`<b>还差：</b>${e.missingEvidence || '更多实测案例'}`}</span></div>
            <div class="sig-nx-ft">
              <span>${sent ? '在「跟进 · 在等」里盯着' : e.expired ? '没等到，会自然淡出' : '点开看线索'}</span>
              ${sent || e.expired ? null : html`<button type="button" class="sig-btn is-sm" onClick=${() => promoteEmerging(e.id)}>替我盯着</button>`}
            </div>
          </article>
        `;
      })}
    </div>
  `;
}
