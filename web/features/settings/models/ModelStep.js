import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../../core/html.js';
import { Button } from '../../../ui/Button.js';
import { Field } from '../../../ui/Field.js';
import { SearchInput } from '../../../ui/SearchInput.js';
import { saveWizard, setWizardQuery, testWizard, updateWizardDraft, wizardBack } from '../actions.js';
import {
  SUBSCRIPTION, defaultConnName, filterModels, modelChoices, modelFacts, providerOf,
} from '../model-draft.js';
import { TestResult } from './TestResult.js';

const SHOW_MAX = 60;

function ModelOption({ m, checked }) {
  const facts = modelFacts(m);
  const weak = m.structuredOutput === false;
  return html`
    <li>
      <label class=${cx('model-option', checked && 'is-selected')}>
        <input type="radio" name="wizard-model" value=${m.id} checked=${checked}
          onChange=${() => updateWizardDraft('translateModel', m.id)} />
        <span class="model-option-text">
          <span class="model-option-name">${m.name || m.id}${m.name && m.name !== m.id ? html` <code class="model-option-id">${m.id}</code>` : null}</span>
          ${facts.length ? html`<span class=${cx('model-option-facts', weak && 'is-weak')}>${facts.join(' · ')}</span>` : null}
        </span>
      </label>
    </li>
  `;
}

function ModelPicker({ wizard, cfg, tried }) {
  const { draft, fetch, query } = wizard;
  const fetched = fetch.status === 'ok' ? fetch.models : null;
  const all = modelChoices(cfg, draft.providerId, fetched);
  const inList = all.some((m) => m.id === draft.translateModel);
  const [manual, setManual] = useState(inList ? '' : draft.translateModel);
  const shown = filterModels(all, query);
  const provider = providerOf(cfg, draft.providerId);
  const onManual = (e) => {
    setManual(e.currentTarget.value);
    updateWizardDraft('translateModel', e.currentTarget.value.trim());
  };
  const missing = tried && !draft.translateModel;
  return html`
    <div class="dialog-sec">
      <div class="model-picker-head">
        <span class="dialog-k" id="wizard-model-label">默认模型（写卡用，其他工作可以在「模型分工」里另选）</span>
        <p class="settings-note">
          ${fetched ? `从 ${provider?.name || '服务商'} 拿到 ${fetched.length} 个可用模型，标了说明的来自模型目录。`
            : '下面是模型目录里的常用模型，还没核对你的 Key 能不能用。'}
        </p>
      </div>
      ${all.length > 6 ? html`<${SearchInput} label="搜索模型" placeholder="搜索模型名" value=${query} onInput=${setWizardQuery} class="model-search" />` : null}
      ${all.length ? html`
        <ul class="model-options" role="radiogroup" aria-labelledby="wizard-model-label">
          ${shown.slice(0, SHOW_MAX).map((m) => html`<${ModelOption} key=${m.id} m=${m} checked=${draft.translateModel === m.id} />`)}
        </ul>
        ${!shown.length ? html`<p class="settings-empty">没有找到「${query}」，可以在下面手动填写。</p>` : null}
        ${shown.length > SHOW_MAX ? html`<p class="settings-note">还有 ${shown.length - SHOW_MAX} 个，输入关键词缩小范围。</p>` : null}
      ` : null}
      <${Field} label=${all.length ? '列表里没有？手动填写模型名' : '模型名'} error=${missing ? '选一个模型，或者手动填写模型名' : ''}>
        <input class="input" autocomplete="off" spellcheck="false" placeholder="例如 deepseek-v4-pro" value=${manual} onInput=${onManual} />
      </${Field}>
    </div>
  `;
}

/** 第三步：选默认模型、起名、可先试一下，然后保存（或保存并使用）。 */
export function ModelStep({ wizard, settings }) {
  const cfg = settings.modelConfig;
  const { draft } = wizard;
  const isSub = draft.mode === SUBSCRIPTION;
  const isActive = Boolean(draft.id) && draft.id === cfg?.activeConnectionId;
  const [tried, setTried] = useState(false);
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('input[type="search"], input:checked, input')?.focus(); }, []);
  const submit = (activate) => {
    setTried(true);
    if (!isSub && !draft.translateModel) return;
    saveWizard({ activate });
  };
  const onSubmit = (e) => {
    e.preventDefault();
    submit(false);
  };
  return html`
    <form class="ui-dialog-form" onSubmit=${onSubmit}>
      <div class="ui-dialog-body" ref=${ref}>
        ${isSub ? html`
          <${Field} label="默认模型（可选）" hint="留空就用订阅工具自己的默认模型。">
            <input class="input" autocomplete="off" spellcheck="false" placeholder="订阅默认模型" value=${draft.translateModel}
              onInput=${(e) => updateWizardDraft('translateModel', e.currentTarget.value)} />
          </${Field}>
        ` : html`<${ModelPicker} wizard=${wizard} cfg=${cfg} tried=${tried} />`}
        <${Field} label="连接名称">
          <input class="input" placeholder=${defaultConnName(cfg, draft.mode, draft.providerId)} value=${draft.name}
            onInput=${(e) => updateWizardDraft('name', e.currentTarget.value)} />
        </${Field}>
        <${TestResult} result=${wizard.test} />
      </div>
      <footer class="ui-dialog-foot wizard-foot">
        <${Button} variant="ghost" class="wizard-back" onClick=${wizardBack}>上一步</${Button}>
        <${Button} busy=${wizard.testing} busyLabel="测试中…" disabled=${!isSub && !draft.translateModel} onClick=${testWizard}>试一下</${Button}>
        <${Button} type="submit" variant=${isActive ? 'primary' : undefined} busy=${wizard.saving} busyLabel="保存中…">保存</${Button}>
        ${isActive ? null : html`<${Button} variant="primary" disabled=${wizard.saving} onClick=${() => submit(true)}>保存并使用</${Button}>`}
      </footer>
    </form>
  `;
}
