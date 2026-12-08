import { useState } from 'preact/hooks';
import { html } from '../../../core/html.js';
import { Button } from '../../../ui/Button.js';
import { Field } from '../../../ui/Field.js';
import { saveDivision } from '../actions.js';
import { DIVISION, SUBSCRIPTION, divisionOf, modelChoices, modelFacts } from '../model-draft.js';

const MANUAL = '__manual__';
const optionLabel = (m) => (m.name && m.name !== m.id ? `${m.name}（${m.id}）` : m.id);

function DivisionRow({ row, value, base, choices, isSub, manual, onChange, onManual }) {
  const follows = row.key !== 'translateModel';
  const info = choices.find((m) => m.id === (value || (follows ? base : '')));
  const facts = modelFacts(info);
  const useInput = isSub || manual;
  const followLabel = `跟随写卡${base ? `（${base}）` : ''}`;
  return html`
    <div class="division-row">
      <${Field} label=${row.label} hint=${row.note}>
        ${useInput ? html`
          <input class="input" autocomplete="off" spellcheck="false" value=${value}
            placeholder=${follows ? followLabel : (isSub ? '订阅默认模型' : '模型名')}
            onInput=${(e) => onChange(e.currentTarget.value.trim())} />
        ` : html`
          <select class="input" value=${value} onChange=${(e) => (e.currentTarget.value === MANUAL ? onManual() : onChange(e.currentTarget.value))}>
            ${follows ? html`<option value="">${followLabel}</option>` : null}
            ${choices.map((m) => html`<option key=${m.id} value=${m.id}>${optionLabel(m)}</option>`)}
            <option value=${MANUAL}>手动填写…</option>
          </select>
        `}
      </${Field}>
      ${facts.length ? html`<p class="division-facts">${facts.join(' · ')}</p>` : null}
    </div>
  `;
}

function DivisionForm({ conn, cfg }) {
  const saved = divisionOf(conn);
  const [values, setValues] = useState(saved);
  const [manual, setManual] = useState({});
  const [busy, setBusy] = useState(false);
  const isSub = conn.mode === SUBSCRIPTION;
  const choices = modelChoices(cfg, conn.providerId, null, Object.values(values));
  const dirty = DIVISION.some(({ key }) => (values[key] || '') !== (saved[key] || ''));
  const missingBase = !isSub && !values.translateModel;
  const onSubmit = async (e) => {
    e.preventDefault();
    if (!dirty || missingBase) return;
    setBusy(true);
    await saveDivision(values);
    setBusy(false);
  };
  return html`
    <form class="division-form" onSubmit=${onSubmit}>
      <div class="division-grid">
        ${DIVISION.map((row) => html`
          <${DivisionRow} key=${row.key} row=${row} value=${values[row.key]} base=${values.translateModel} choices=${choices}
            isSub=${isSub} manual=${manual[row.key]}
            onChange=${(v) => setValues({ ...values, [row.key]: v })}
            onManual=${() => setManual({ ...manual, [row.key]: true })} />
        `)}
      </div>
      <div class="settings-form-actions">
        ${missingBase ? html`<span class="settings-note division-warn" role="alert">写卡必须选一个模型</span>` : null}
        ${dirty ? html`<${Button} size="sm" variant="ghost" onClick=${() => { setValues(saved); setManual({}); }}>还原</${Button}>` : null}
        <${Button} type="submit" size="sm" variant="primary" disabled=${!dirty || missingBase} busy=${busy} busyLabel="保存中…">保存分工</${Button}>
      </div>
    </form>
  `;
}

/** 模型分工：给正在使用的连接，按工作分别指定模型；留空跟随写卡。 */
export function DivisionSection({ settings }) {
  const cfg = settings.modelConfig;
  const active = (cfg?.connections || []).find((c) => c.id === cfg?.activeConnectionId);
  return html`
    <section class="settings-section" aria-labelledby="division-title">
      <div class="settings-section-head">
        <h3 class="settings-h" id="division-title">模型分工</h3>
        ${active ? html`<span class="settings-note">正在使用「${active.name}」</span>` : null}
      </div>
      ${active ? html`
        <p class="settings-note">不同工作可以用不同的模型：写卡用强一点的，归并这类杂活用便宜快的。</p>
        <${DivisionForm} key=${`${active.id}:${JSON.stringify(divisionOf(active))}`} conn=${active} cfg=${cfg} />
      ` : html`<p class="settings-empty">先在上面启用一条连接，再给各项工作分配模型。</p>`}
    </section>
  `;
}
