import { html } from '../../core/html.js';
import { Button } from '../../ui/Button.js';
import { openDetail, openDue, toggleStep } from './actions.js';
import { trialProgress } from './records.js';

/**
 * 在试卡（UX-08）：默认只露标题、进度、下一步和剩几天；
 * 清单、成立标准、日志、记一笔、结算按钮都在「详情」弹窗里。
 */
export function TrialCard({ trial }) {
  const p = trialProgress(trial);
  const open = () => openDetail('trial', trial.id);
  const tick = async (e) => {
    const box = e.currentTarget;
    if (!(await toggleStep(trial.id, p.nextIndex, box.checked))) box.checked = false;
  };
  return html`
    <article class="trial-card" aria-label=${trial.title}>
      <div class="trial-card-top">
        <span class="trial-goal">
          ${trial.goal || '试做中'}${trial.tier === 'blueprint' ? html`<span class="trial-tag">已定稿</span>` : null}
        </span>
        <span class=${`trial-days${p.due ? ' is-due' : ''}`}>${p.daysText}</span>
      </div>
      <h3 class="trial-title"><button type="button" class="trial-title-btn" onClick=${open}>${trial.title}</button></h3>
      <div class="trial-progress">
        <progress class="trial-bar" max=${p.total || 1} value=${p.done} aria-label="完成进度"></progress>
        <span class="trial-count">${p.done}/${p.total} 步</span>
      </div>
      ${p.next
        ? html`
          <label key=${p.nextIndex} class="trial-next">
            <input type="checkbox" onChange=${tick} />
            <span><span class="trial-next-k">下一步</span>${p.next.t}</span>
          </label>`
        : html`<p class="trial-next is-done">阶段节点都完成了，可以准备验收。</p>`}
      <div class="trial-card-foot">
        ${p.due ? html`<${Button} size="sm" variant="primary" onClick=${() => openDue(trial.id)}>验收结果</${Button}>` : null}
        <${Button} size="sm" variant="ghost" onClick=${open}>详情 ›</${Button}>
      </div>
    </article>
  `;
}
