import { useState } from 'preact/hooks';
import { cx, html } from '../../../core/html.js';
import { formatAt } from '../../../core/format.js';
import { toast } from '../../../core/toast.js';
import { Button } from '../../../ui/Button.js';
import { Field } from '../../../ui/Field.js';
import { openDeviceAuth, reloadDevices, revokeDevice } from '../actions.js';
import { deviceCommand, normalizeUserCode } from '../model-draft.js';
import { UndoRow } from '../UndoRow.js';

function copyText(text) {
  const done = globalThis.navigator?.clipboard?.writeText(text);
  if (!done) {
    toast('复制不了，请手动选中命令');
    return;
  }
  done.then(() => toast('已复制命令'), () => toast('复制不了，请手动选中命令'));
}

/** 接入一台电脑的三步说明（设置里和添加连接的弹窗里共用）。 */
export function DeviceSetupSteps() {
  const cmd = deviceCommand();
  return html`
    <ol class="device-steps">
      <li>
        <span>在要用订阅的电脑上，进入 Nian 项目目录，运行：</span>
        <span class="device-cmd">
          <code>${cmd}</code>
          <${Button} size="sm" variant="ghost" aria-label="复制命令" onClick=${() => copyText(cmd)}>复制</${Button}>
        </span>
      </li>
      <li>终端会显示一个 8 位授权码和一个链接。打开链接，或者把授权码填到「设置 → 模型连接」最下面。</li>
      <li>核对电脑名称，点「允许」。之后保持那个终端窗口开着就行。</li>
    </ol>
  `;
}

function CodeForm() {
  const [code, setCode] = useState('');
  const onSubmit = (e) => {
    e.preventDefault();
    openDeviceAuth(code);
    setCode('');
  };
  return html`
    <form class="device-code-form" onSubmit=${onSubmit}>
      <${Field} label="已经拿到授权码？">
        <input class="input device-code-input" autocomplete="off" autocapitalize="characters" spellcheck="false"
          placeholder="例如 WDJB-MJHT" required minlength="9" maxlength="9" pattern="[A-Za-z]{4}-[A-Za-z]{4}"
          value=${code} onInput=${(e) => setCode(normalizeUserCode(e.currentTarget.value))} />
      </${Field}>
      <${Button} type="submit" size="sm">查看并确认</${Button}>
    </form>
  `;
}

function DeviceRow({ device }) {
  return html`
    <li class="device-row">
      <span class=${cx('device-dot', device.online && 'is-online')} aria-hidden="true"></span>
      <div class="device-main">
        <strong class="device-name">${device.name}</strong>
        <span class="settings-meta">${device.online ? '在线' : '离线'}${device.createdAt ? ` · ${formatAt(device.createdAt)} 接入` : ''}</span>
      </div>
      <${Button} size="sm" variant="ghost" aria-label=${`解除配对：${device.name}`} onClick=${() => revokeDevice(device.id)}>解除配对</${Button}>
    </li>
  `;
}

/** 本机订阅的电脑：接入说明、授权码入口、已接入列表。 */
export function DevicesSection({ settings }) {
  const devices = settings.modelDevices || [];
  const pending = settings.pendingRemovals || {};
  return html`
    <section class="settings-section" aria-labelledby="devices-title">
      <div class="settings-section-head">
        <h3 class="settings-h" id="devices-title">本机订阅的电脑</h3>
        <${Button} size="sm" variant="ghost" onClick=${reloadDevices}>刷新状态</${Button}>
      </div>
      <p class="settings-note">想用电脑上已登录的 Claude 或 ChatGPT 订阅，先把那台电脑接进来，小念会把模型任务交给它运行。</p>
      ${devices.length ? html`
        <ul class="device-list" aria-label="已接入的电脑">
          ${devices.map((d) => {
            const key = `device:${d.id}`;
            return pending[key]
              ? html`<${UndoRow} key=${key} pendingKey=${key} label=${pending[key]} />`
              : html`<${DeviceRow} key=${d.id} device=${d} />`;
          })}
        </ul>
      ` : null}
      <details class="device-howto" open=${!devices.length}>
        <summary>${devices.length ? '再接入一台电脑' : '接入一台电脑'}</summary>
        <${DeviceSetupSteps} />
      </details>
      <${CodeForm} />
    </section>
  `;
}
