import { useEffect, useRef } from 'preact/hooks';
import { cx, html } from '../../../core/html.js';
import { Button } from '../../../ui/Button.js';
import { Field } from '../../../ui/Field.js';
import { fetchWizardModels, skipToModels, updateWizardDraft, wizardBack } from '../actions.js';
import { MODEL_FETCH_ERRORS, providerOf } from '../model-draft.js';
import { DeviceSetupSteps } from './DevicesSection.js';

const onText = (field) => (e) => updateWizardDraft(field, e.currentTarget.value);

function useFocusFirst() {
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('[data-autofocus], input, select')?.focus(); }, []);
  return ref;
}

function FetchError({ fetch }) {
  if (fetch.status !== 'error') return null;
  const known = MODEL_FETCH_ERRORS[fetch.code];
  return html`
    <div class="state-banner warn" role="alert">
      <div><strong>${known?.title || fetch.error || MODEL_FETCH_ERRORS.unknown.title}</strong>${known?.tip ? html`<div>${known.tip}</div>` : null}</div>
    </div>
  `;
}

function ProviderLine({ name, editing }) {
  return html`
    <div class="wizard-provider-line">
      <span class="faint">服务商</span><strong>${name}</strong>
      ${editing ? null : html`<button type="button" class="link-btn" onClick=${wizardBack}>换一家</button>`}
    </div>
  `;
}

function KeySetup({ wizard, cfg }) {
  const { draft, fetch } = wizard;
  const ref = useFocusFirst();
  const provider = providerOf(cfg, draft.providerId);
  const isCustom = draft.providerId === 'custom';
  const editing = Boolean(draft.id);
  const urlChanged = Boolean(draft.baseUrl) && draft.baseUrl !== provider?.baseUrl;
  const onSubmit = (e) => {
    e.preventDefault();
    fetchWizardModels();
  };
  const onSkip = (e) => {
    if (e.currentTarget.form?.reportValidity()) skipToModels();
  };
  const urlField = html`
    <${Field} label="接口地址" hint=${isCustom ? '以 https:// 开头，通常以 /v1 结尾' : '一般不用改；走代理或中转时才填。'}>
      <input class="input" type="url" inputmode="url" autocomplete="off" required=${isCustom}
        placeholder=${provider?.baseUrl || 'https://example.com/v1'} value=${draft.baseUrl} onInput=${onText('baseUrl')} />
    </${Field}>
  `;
  return html`
    <form class="ui-dialog-form" onSubmit=${onSubmit}>
      <div class="ui-dialog-body" ref=${ref}>
        <${ProviderLine} name=${provider?.name || draft.providerId} editing=${editing} />
        ${isCustom ? urlField : null}
        <${Field} label="API Key" hint="在服务商的控制台创建。保存后只用来调用模型，不会再显示出来。">
          <input class="input" type="password" autocomplete="off" spellcheck="false" required=${!draft.hasKey} data-autofocus
            placeholder=${draft.hasKey ? '已保存，留空不修改' : '粘贴你的 API Key'} value=${draft.apiKey} onInput=${onText('apiKey')} />
        </${Field}>
        ${isCustom ? null : html`
          <details class="wizard-advanced" open=${urlChanged}>
            <summary>高级</summary>
            ${urlField}
          </details>
        `}
        <${FetchError} fetch=${fetch} />
      </div>
      <footer class="ui-dialog-foot">
        <${Button} variant="ghost" onClick=${onSkip}>跳过，手动填模型</${Button}>
        <${Button} type="submit" variant="primary" busy=${fetch.status === 'loading'} busyLabel="正在检查…">检查并获取模型</${Button}>
      </footer>
    </form>
  `;
}

function SubscriptionSetup({ wizard, cfg, devices }) {
  const { draft } = wizard;
  const ref = useFocusFirst();
  const adapters = cfg?.subscriptionAdapters || [];
  const onSubmit = (e) => {
    e.preventDefault();
    skipToModels();
  };
  return html`
    <form class="ui-dialog-form" onSubmit=${onSubmit}>
      <div class="ui-dialog-body" ref=${ref}>
        <p class="dialog-text">小念把任务交给你电脑上已登录的订阅工具运行，用的是订阅额度，不按量计费。</p>
        <fieldset class="choice-group">
          <legend class="ui-field-label">用哪个订阅</legend>
          ${adapters.map((a) => html`
            <label key=${a.providerId} class=${cx('choice-card', draft.providerId === a.providerId && 'is-selected')}>
              <input type="radio" name="wizard-adapter" value=${a.providerId} checked=${draft.providerId === a.providerId}
                onChange=${() => updateWizardDraft('providerId', a.providerId)} />
              <span class="choice-text">
                <strong>${a.name}</strong>
                <span class="choice-note">${a.description}${a.login ? html` 没登录的话先在电脑上运行 <code>${a.login}</code>。` : null}</span>
              </span>
            </label>
          `)}
        </fieldset>
        ${devices.length ? html`
          <${Field} label="在哪台电脑上运行" hint="电脑要开着，并保持 Nian 的终端窗口运行。">
            <select class="input" required value=${draft.deviceId} onChange=${onText('deviceId')}>
              <option value="">选择一台电脑</option>
              ${devices.map((d) => html`<option key=${d.id} value=${d.id}>${d.name} · ${d.online ? '在线' : '离线'}</option>`)}
            </select>
          </${Field}>
        ` : html`
          <div class="wizard-device-empty">
            <p class="settings-h4">还没有接入电脑</p>
            <${DeviceSetupSteps} />
            <p class="settings-note">允许后回到这里，电脑就会出现在列表里。</p>
          </div>
        `}
      </div>
      <footer class="ui-dialog-foot">
        <${Button} type="submit" variant="primary" disabled=${!devices.length}>下一步</${Button}>
      </footer>
    </form>
  `;
}

/** 第二步：填 Key（可展开高级填接口地址），或给本机订阅选电脑。 */
export function SetupStep({ wizard, settings }) {
  return wizard.draft?.mode === 'subscription'
    ? html`<${SubscriptionSetup} wizard=${wizard} cfg=${settings.modelConfig} devices=${settings.modelDevices || []} />`
    : html`<${KeySetup} wizard=${wizard} cfg=${settings.modelConfig} />`;
}
