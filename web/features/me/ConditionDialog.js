import { useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Field } from '../../ui/Field.js';
import { addCondition, closeMeDialogs, removeCondition, saveInvest } from './actions.js';

const HOURS_PRESETS = [4, 8, 14];
const BUDGET_PRESETS = [200, 500, 1200];
const PLACEHOLDERS = {
  have: '例如：熟悉 Python、有 500 个行业群友…',
  wont: '例如：不露脸拍口播、不做纯套壳…',
  limits: '例如：工作日晚上没整块时间…',
};

function Presets({ values, format, onPick }) {
  return values.map((v) => html`<button key=${v} type="button" class="capsule" onClick=${() => onPick(v)}>${format(v)}</button>`);
}

function InvestForm({ invest }) {
  const [hours, setHours] = useState(String(Number(invest?.hoursPerWeek ?? 6)));
  const [budget, setBudget] = useState(String(Number(invest?.budgetPerMonth ?? 300)));
  const onSubmit = (e) => {
    e.preventDefault();
    saveInvest(Number(hours), Number(budget));
  };
  return html`
    <form class="me-manual-form" onSubmit=${onSubmit}>
      <${Field} label="每周能腾出的时间（小时）">
        <div class="me-invest-row">
          <input class="input" type="number" min="1" max="80" step="0.5" required value=${hours} onInput=${(e) => setHours(e.currentTarget.value)} data-autofocus />
          <${Presets} values=${HOURS_PRESETS} format=${(v) => `${v}h`} onPick=${(v) => setHours(String(v))} />
        </div>
      </${Field}>
      <${Field} label="每月愿意投入的预算（¥）">
        <div class="me-invest-row">
          <input class="input" type="number" min="0" step="50" required value=${budget} onInput=${(e) => setBudget(e.currentTarget.value)} />
          <${Presets} values=${BUDGET_PRESETS} format=${(v) => `¥${v}`} onPick=${(v) => setBudget(String(v))} />
        </div>
      </${Field}>
      <div class="dialog-actions me-form-actions">
        <${Button} variant="ghost" size="sm" onClick=${closeMeDialogs}>取消</${Button}>
        <${Button} type="submit" variant="primary" size="sm">保存</${Button}>
      </div>
    </form>
  `;
}

function ListEditor({ condKey, items }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    if (await addCondition(condKey, text)) setText('');
    setBusy(false);
  };
  return html`
    <div class="me-cond-items">
      ${items.length ? items.map((item, idx) => html`
        <div key=${`${idx}-${item.text}`} class="me-cond-item-row">
          <div>
            <span>${item.text}</span>
            ${item.fromAuto ? html`<span class="me-auto-tag">小念归纳</span>` : null}
          </div>
          <button type="button" class="me-rm-btn" aria-label=${`移除「${item.text}」`} onClick=${() => removeCondition(condKey, idx)}>×</button>
        </div>
      `) : html`<p class="dialog-empty">还没有写条目，在下面加一条就行。</p>`}
    </div>
    <form class="me-cond-add" onSubmit=${onSubmit}>
      <input class="input" aria-label="新增一条" placeholder=${PLACEHOLDERS[condKey]} required value=${text} onInput=${(e) => setText(e.currentTarget.value)} data-autofocus />
      <${Button} type="submit" variant="primary" size="sm" busy=${busy}>加上</${Button}>
    </form>
  `;
}

export function ConditionDialog() {
  const { condDialog: key } = slices.me.value;
  const cond = slices.server.value.me?.conditions || {};
  const meta = key ? COPY.conditionMeta.find((c) => c.key === key) || COPY.conditionMeta[0] : null;
  return html`
    <${Dialog} open=${Boolean(meta)} onClose=${closeMeDialogs} titleId="me-cond-title" class="is-narrow" title=${meta?.label || ''}>
      ${meta ? html`
        <div class="ui-dialog-body">
          <p class="dialog-sub">${meta.hint}</p>
          ${key === 'invest' ? html`<${InvestForm} key=${key} invest=${cond.invest} />` : html`<${ListEditor} key=${key} condKey=${key} items=${cond[key] || []} />`}
        </div>
      ` : null}
    </${Dialog}>
  `;
}
