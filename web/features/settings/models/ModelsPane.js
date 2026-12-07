import { html } from '../../../core/html.js';
import { ConnectionList } from './ConnectionList.js';
import { DevicesSection } from './DevicesSection.js';
import { DivisionSection } from './DivisionSection.js';

/** 模型连接：已连接列表 → 模型分工 → 本机订阅的电脑。添加 / 编辑在 ConnectionWizard 弹窗里。 */
export function ModelsPane({ settings }) {
  return html`
    <${ConnectionList} settings=${settings} />
    <${DivisionSection} settings=${settings} />
    <${DevicesSection} settings=${settings} />
  `;
}
