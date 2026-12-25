import { COPY } from '../../copy.js';
import { cardDecision } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { decideBacklog, goToSlide } from './actions.js';
import { elapsedText, settledOf } from './model.js';
import { undoRevision } from '../memory/actions.js';

function BacklogRow({ item }) {
  const dec = cardDecision(item);
  const pending = slices.today.value.pendingDecision;
  return html`
    <div class="today-backlog-row">
      <div class="today-backlog-info">
        <div class="today-backlog-meta">${item.day} · ${item.goal}</div>
        <div class="today-backlog-title">${item.title}</div>
        <div class="today-backlog-hook">${item.hook}</div>
      </div>
      <div class="today-backlog-actions">
        ${dec ? html`<span class="today-backlog-done">已选：${COPY.decisionLabel[dec] || dec}</span>` : html`
          ${['try', 'wait', 'pass'].map(v => html`
            <${Button} key=${v} size="sm" variant=${v === 'pass' ? 'ghost' : undefined}
              disabled=${Boolean(pending)} onClick=${() => decideBacklog(item.id, v)}>
              ${pending?.id === item.id && pending.action === v ? '提交中…' : COPY.decisionLabel[v]}
            </${Button}>
          `)}
        `}
      </div>
    </div>
  `;
}

/** 卡组最后一页：今天拍完了，一行一件回顾今天怎么拍的（点一下回到那张），再附上前几天没拍的。 */
export function ClosingSlide({ deck }) {
  const server = slices.server.value;
  const backlog = server.today?.backlogCards || server.backlog || [];
  const pending = backlog.filter((b) => !cardDecision(b)).length;
  const rows = deck.slides.map((s, i) => ({ s, i })).filter(({ s }) => s.type === 'card');
  return html`
    <article class="today-card today-closing-card">
      <p class="today-closing-k"><em class="today-en" aria-hidden="true">THAT'S ALL</em>收尾</p>
      <h2 class="today-card-title">${COPY.closingBanner(deck.coreCards.length, elapsedText(server) || '片刻')}</h2>
      <p class="today-closing-sub">所有决定已同步进「跟进」。点一件回去看看，还没结算的还能改主意。</p>
      <ul class="today-summary">
        ${rows.map(({ s, i }) => {
          const dec = cardDecision(s.card);
          return html`
            <li key=${s.card.id}>
              <button type="button" onClick=${() => goToSlide(i)}>
                <span class=${cx('today-mini-seal', dec && `v-${dec}`)} aria-hidden="true">${dec ? COPY.decisionMark[dec] : String(i + 1).padStart(2, '0')}</span>
                <span class="today-summary-t">${s.card.title}</span>
                <span class="today-summary-v">${settledOf(s.card, server) === 'win' ? '试成了' : settledOf(s.card, server) === 'stop' ? '停掉了' : dec ? COPY.decisionLabel[dec] : '未拍'}</span>
              </button>
            </li>
          `;
        })}
      </ul>
      ${(server.today?.learned || []).map((l) => html`
        <div key=${l.revisionId} class="mem-learned">
          <span>小念刚记下：${l.text}</span>
          <button type="button" class="me-link is-danger" onClick=${() => undoRevision(l.revisionId)}>不对</button>
        </div>
      `)}
      <div class="today-closing-actions">
        <a class="today-ink-btn" href="#/follow">去看跟进 →</a>
      </div>
      ${backlog.length ? html`
        <div class="today-backlog">
          <div class="today-backlog-head">
            <strong>前几天没拍的（${pending} 件）</strong>
            <span class="faint">过了三天就不再拿出来</span>
          </div>
          <div class="today-backlog-list">
            ${backlog.map((b) => html`<${BacklogRow} key=${b.id} item=${b} />`)}
          </div>
        </div>
      ` : null}
    </article>
  `;
}
