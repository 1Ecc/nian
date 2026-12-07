import { COPY } from '../../copy.js';
import { cardDecision } from '../../core/cards.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { decideBacklog } from './actions.js';
import { elapsedText } from './model.js';

function BacklogRow({ item }) {
  const dec = cardDecision(item);
  return html`
    <div class="today-backlog-row">
      <div class="today-backlog-info">
        <div class="today-backlog-meta">${item.day} · ${item.goal}</div>
        <div class="today-backlog-title">${item.title}</div>
        <div class="today-backlog-hook">${item.hook}</div>
      </div>
      <div class="today-backlog-actions">
        ${dec ? html`<span class="today-backlog-done">已选：${COPY.decisionLabel[dec] || dec}</span>` : html`
          <${Button} size="sm" onClick=${() => decideBacklog(item.id, 'try')}>试一下</${Button}>
          <${Button} size="sm" onClick=${() => decideBacklog(item.id, 'wait')}>再等等</${Button}>
          <${Button} size="sm" variant="ghost" onClick=${() => decideBacklog(item.id, 'pass')}>不做</${Button}>
        `}
      </div>
    </div>
  `;
}

/** 卡组最后一页：今天拍完了，附上前几天没拍的。 */
export function ClosingSlide({ coreCount }) {
  const server = slices.server.value;
  const backlog = server.today?.backlogCards || server.backlog || [];
  const pending = backlog.filter((b) => !cardDecision(b)).length;
  return html`
    <article class="today-card today-closing-card">
      <div class="today-card-meta">今日拍板完成</div>
      <h2 class="today-card-title">${COPY.closingBanner(coreCount, elapsedText(server) || '片刻')}</h2>
      <p class="today-card-hook">所有决定已同步进「跟进」，点上方圆点可以随时回去改主意。</p>
      <div class="today-closing-actions">
        <a class="btn primary" href="#/follow">去看跟进 →</a>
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
