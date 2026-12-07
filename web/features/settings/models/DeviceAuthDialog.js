import { cx, html } from '../../../core/html.js';
import { slices } from '../../../core/store.js';
import { Button } from '../../../ui/Button.js';
import { Dialog } from '../../../ui/Dialog.js';
import { Field } from '../../../ui/Field.js';
import {
  closeDeviceAuth, decideDeviceAuth, lookupDeviceAuth, openSettings, setDeviceAuthCode,
} from '../actions.js';

function clock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function minutesLeft(iso, now = Date.now()) {
  const ms = new Date(iso).getTime() - now;
  return Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 60_000)) : 0;
}

function CodeEntry({ auth }) {
  const onSubmit = (e) => {
    e.preventDefault();
    lookupDeviceAuth();
  };
  return html`
    <form class="ui-dialog-form" onSubmit=${onSubmit}>
      <div class="ui-dialog-body">
        <p class="dialog-text">输入电脑终端上显示的 8 位授权码。</p>
        <${Field} label="授权码" error=${auth.error}>
          <input class="input device-code-input" autocomplete="off" autocapitalize="characters" spellcheck="false" data-autofocus
            placeholder="例如 WDJB-MJHT" required minlength="9" maxlength="9" value=${auth.code}
            onInput=${(e) => setDeviceAuthCode(e.currentTarget.value)} />
        </${Field}>
      </div>
      <footer class="ui-dialog-foot">
        <${Button} variant="ghost" onClick=${closeDeviceAuth}>取消</${Button}>
        <${Button} type="submit" variant="primary" busy=${auth.status === 'loading'} busyLabel="正在查找…">查看</${Button}>
      </footer>
    </form>
  `;
}

function RequestDetails({ request }) {
  const left = minutesLeft(request.expiresAt);
  return html`
    <dl class="device-request">
      <div><dt>电脑名称</dt><dd><strong>${request.name}</strong></dd></div>
      <div><dt>授权码</dt><dd><code>${request.userCode}</code></dd></div>
      <div><dt>发起地址</dt><dd class="mono">${request.ip || '未知'}</dd></div>
      <div><dt>发起时间</dt><dd class="mono">${clock(request.createdAt)}</dd></div>
      <div><dt>有效期</dt><dd class="mono">${clock(request.expiresAt)} 前${left ? `（还剩约 ${left} 分钟）` : '（已过期）'}</dd></div>
    </dl>
  `;
}

function Review({ auth }) {
  const deciding = auth.status === 'deciding';
  const failed = auth.status === 'error';
  return html`
    <div class="ui-dialog-body">
      <p class="dialog-text">有一台电脑请求接入你的账号，核对下面的信息：</p>
      <${RequestDetails} request=${auth.request} />
      ${failed
        ? html`<p class="state-banner warn" role="alert">${auth.error}</p>`
        : html`<p class="settings-note">只有你刚刚亲自在这台电脑上运行了命令，才点「允许」。允许后它可以用你的账号运行模型任务，随时可以在设置里解除。</p>`}
    </div>
    <footer class="ui-dialog-foot">
      ${failed ? html`<${Button} variant="ghost" onClick=${closeDeviceAuth}>关闭</${Button}>` : html`
        <${Button} variant="danger" disabled=${deciding} onClick=${() => decideDeviceAuth('deny')}>拒绝</${Button}>
        <${Button} variant="primary" busy=${deciding} busyLabel="处理中…" onClick=${() => decideDeviceAuth('approve')}>允许</${Button}>
      `}
    </footer>
  `;
}

function Outcome({ auth }) {
  const approved = auth.status === 'approved';
  const toModels = () => {
    closeDeviceAuth();
    openSettings('models');
  };
  return html`
    <div class="ui-dialog-body">
      <p class=${cx('state-banner', !approved && 'warn')} role="status">
        ${approved
          ? `已允许「${auth.request.name}」接入。回到那台电脑，终端会显示「授权成功」，保持它开着就行。`
          : `已拒绝，「${auth.request.name}」不会接入你的账号。`}
      </p>
      ${approved ? html`<p class="settings-note">接下来可以在「设置 → 模型连接」里添加一条本机订阅连接，选这台电脑运行。</p>` : null}
    </div>
    <footer class="ui-dialog-foot">
      ${approved ? html`<${Button} variant="ghost" onClick=${toModels}>去模型连接</${Button}>` : null}
      <${Button} variant="primary" onClick=${closeDeviceAuth}>完成</${Button}>
    </footer>
  `;
}

/** 电脑授权确认：从 #/devices?code=… 打开或手动输入授权码。查看不等于允许，必须点按钮。 */
export function DeviceAuthDialog() {
  const auth = slices.settings.value.deviceAuth;
  let body = null;
  if (auth) {
    if (auth.status === 'approved' || auth.status === 'denied') body = html`<${Outcome} auth=${auth} />`;
    else if (auth.request) body = html`<${Review} auth=${auth} />`;
    else if (auth.status === 'loading' && auth.code.length === 9 && !auth.error) {
      body = html`<div class="ui-dialog-body"><p class="settings-empty" role="status">正在查找授权码 ${auth.code}…</p></div>`;
    } else body = html`<${CodeEntry} auth=${auth} />`;
  }
  return html`
    <${Dialog} open=${Boolean(auth)} onClose=${closeDeviceAuth} title="允许电脑接入" titleId="device-auth-title" class="is-narrow device-auth-dialog">
      ${body}
    </${Dialog}>
  `;
}
