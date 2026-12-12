import { html } from '../../../core/html.js';
import { Connections } from './Connections.js';
import { Icon } from './parts.js';
import { Routing } from './Routing.js';
import { StatusHero } from './StatusHero.js';

/** 模型连接（v3「一页说清」）：现在的状态 → 连接卡片 / 粘贴即连 → 用哪个模型。 */
export function ModelsPane({ settings }) {
  if (settings.modelConfigLoading && !settings.modelConfig) return html`<p class="settings-empty">正在读取模型连接…</p>`;
  if (!settings.modelConfig) return html`<p class="settings-empty">模型连接没读到，关掉设置再打开试试。</p>`;
  return html`
    <div class="mc">
      <${StatusHero} settings=${settings} />
      <${Connections} settings=${settings} />
      <${Routing} settings=${settings} />
      <p class="mc-foot"><${Icon} name="info" /><span>Key 只存在服务器上仅你可读的文件里，只用来调用模型，不会再完整显示，也不会出现在日志和导出里。钱直接付给服务商，小念不加价。</span></p>
    </div>
  `;
}
