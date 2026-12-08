import { html } from '../../../core/html.js';
import { cx } from '../../../core/html.js';
import { Dialog } from '../../../ui/Dialog.js';
import { closeWizard } from '../actions.js';
import { SUBSCRIPTION } from '../model-draft.js';
import { ModelStep } from './ModelStep.js';
import { ProviderStep } from './ProviderStep.js';
import { SetupStep } from './SetupStep.js';

const ORDER = ['provider', 'setup', 'model'];

function StepIndicator({ step, isSub }) {
  const labels = ['选服务商', isSub ? '选电脑' : '填 Key', '选模型'];
  const at = ORDER.indexOf(step);
  return html`
    <ol class="wizard-steps" aria-label="步骤">
      ${labels.map((label, i) => html`
        <li key=${label} class=${cx('wizard-step', i < at && 'is-done', i === at && 'is-current')} aria-current=${i === at ? 'step' : undefined}>
          <span class="wizard-step-num" aria-hidden="true">${i + 1}</span><span>${label}</span>
        </li>
      `)}
    </ol>
  `;
}

/** 添加 / 编辑模型连接：三步弹窗（手机上是全高底板）。状态在 slices.settings.wizard。 */
export function ConnectionWizard({ settings }) {
  const w = settings.wizard;
  const editing = Boolean(w?.draft?.id);
  const title = editing ? `编辑「${w.draft.name || '连接'}」` : '添加模型连接';
  const Step = { provider: ProviderStep, setup: SetupStep, model: ModelStep }[w?.step] || ProviderStep;
  return html`
    <${Dialog} open=${Boolean(settings.open && w)} onClose=${closeWizard} title=${title} titleId="conn-wizard-title" class="conn-wizard">
      ${w ? html`
        <${StepIndicator} step=${w.step} isSub=${w.draft?.mode === SUBSCRIPTION} />
        <${Step} key=${w.step} wizard=${w} settings=${settings} />
      ` : null}
    </${Dialog}>
  `;
}
