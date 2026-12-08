import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { exportData } from './actions.js';

export function DataPane() {
  const { allowRemote } = slices.session.value;
  return html`
    <section class="settings-section">
      <h3 class="settings-h">数据主权与本地访问范围</h3>
      <p class="muted settings-lead">你的数据只存在这台电脑上，每个账号各自隔离，密钥单独加密保存。导出时会自动去掉密钥和带登录信息的链接。</p>
      <p class="settings-note">${allowRemote
        ? '已允许从其他设备访问，所有内容都需要登录后才能看。'
        : '目前只能在这台电脑上打开；想从手机或局域网访问，需要管理员在部署设置里开启。'}</p>
      <div class="settings-inline">
        <${Button} size="sm" variant="primary" onClick=${exportData}>导出我的数据（JSON）</${Button}>
      </div>
    </section>
  `;
}
