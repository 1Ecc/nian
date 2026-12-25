// 设置 →「写卡时间」：每天几点按你的情况写卡。微信与推送通知已下线（ADR-0014）。
import { useState } from 'preact/hooks';
import { html } from '../../core/html.js';
import { canScanManually } from '../../core/permissions.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Field } from '../../ui/Field.js';
import { saveDaily } from './actions.js';

function DailySection({ settings }) {
  const publicAt = settings.publicAt || '06:00';
  // 远程部署下的普通成员不能手动扫描，每日写卡常开，只能改时间（ADR-0016）。
  const fixedOn = !canScanManually();
  const savedOn = fixedOn || Boolean(settings.autoDaily);
  const [form, setForm] = useState({ autoDaily: savedOn, dailyTime: settings.dailyTime || '06:30' });
  const dirty = form.autoDaily !== savedOn || form.dailyTime !== (settings.dailyTime || '06:30');
  const early = form.dailyTime < publicAt;
  const onSubmit = async (e) => {
    e.preventDefault();
    if (early) return;
    await saveDaily(form);
  };
  return html`
    <form class="settings-section" onSubmit=${onSubmit}>
      <div class="card-top">
        <h3 class="settings-h">每日写卡</h3>
      </div>
      <p class="settings-note">公共信号每天 ${publicAt} 统一整理，不花你的模型额度。到了你定的时间，小念用你自己的模型按你的情况写卡。</p>
      ${fixedOn ? null : html`
        <label class="settings-check">
          <input type="checkbox" checked=${form.autoDaily}
            onChange=${(e) => setForm({ ...form, autoDaily: e.currentTarget.checked })} />
          <span>每天定时写卡</span>
        </label>
      `}
      <p class="settings-note">${form.autoDaily
        ? (slices.server.value.llm?.live
          ? `每天 ${form.dailyTime} 自动筛你的私人信号并写卡。`
          : `接上你自己的模型后，每天 ${form.dailyTime} 自动筛你的私人信号并写卡。现在还没接，到点不会写卡。`)
        : '关闭时不会自动写卡，需要时在「今日」手动扫描。'}</p>
      <div class="settings-push-foot">
        <${Field} label="写卡时间" class="settings-push-time" hint=${early ? `不能早于 ${publicAt}，那时公共信号还没整理好` : ''}>
          <input type="time" class="input" min=${publicAt} value=${form.dailyTime} disabled=${!form.autoDaily}
            onInput=${(e) => setForm({ ...form, dailyTime: e.currentTarget.value })} />
        </${Field}>
        <${Button} type="submit" size="sm" variant="primary" disabled=${!dirty || early}>保存</${Button}>
      </div>
    </form>
  `;
}

export function PushPane() {
  const settings = slices.server.value.settings || {};
  return html`<${DailySection} settings=${settings} />`;
}
