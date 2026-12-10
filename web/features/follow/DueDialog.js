import { useState } from 'preact/hooks';
import { getDueTrials } from '../../core/cards.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Field } from '../../ui/Field.js';
import { closeDue, settleTrial } from './actions.js';

function DueForm({ due }) {
  const [impact, setImpact] = useState('');
  const [busy, setBusy] = useState('');
  const settle = async (r) => {
    setBusy(r);
    await settleTrial(due.id, r, impact);
    setBusy('');
  };
  return html`
    <div class="ui-dialog-body">
      <p class="due-title">《${due.title}》</p>
      <dl class="due-facts">
        <div><dt>成立标准</dt><dd>${due.pass}</dd></div>
        <div><dt>止损线</dt><dd>${due.stop}</dd></div>
      </dl>
      <${Field} label="顺手记一句产出或收获（成了时可选）">
        <input class="input" placeholder="例如：已交付 1 个可用演示 / 省了半天手动整理" value=${impact} onInput=${(e) => setImpact(e.currentTarget.value)} />
      </${Field}>
      <div class="dialog-actions">
        <${Button} size="sm" variant="primary" busy=${busy === 'go'} disabled=${Boolean(busy)} onClick=${() => settle('go')}>成了，继续做</${Button}>
        <${Button} size="sm" busy=${busy === 'extend'} disabled=${Boolean(busy)} onClick=${() => settle('extend')}>再试几天</${Button}>
        <${Button} size="sm" variant="ghost" busy=${busy === 'stop'} disabled=${Boolean(busy)} onClick=${() => settle('stop')}>没成，停掉</${Button}>
      </div>
    </div>
  `;
}

/** 试做到期的验收弹窗：今日页和跟进页都会唤起。 */
export function DueDialog() {
  const server = slices.server.value;
  const { dueId } = slices.follow.value;
  // 到期的从今日与在试里找；在试页上提前点「成了」的，也从在试里找
  const due = dueId
    ? getDueTrials(server).find((d) => d.id === dueId) || (server.follow?.trials || []).find((t) => t.id === dueId && !t.result) || null
    : null;
  return html`
    <${Dialog} open=${Boolean(due)} onClose=${closeDue} title=${due ? `试了 ${due.day} 天，结果怎样？` : ''} titleId="due-title" class="is-narrow">
      ${due ? html`<${DueForm} key=${due.id} due=${due} />` : null}
    </${Dialog}>
  `;
}
