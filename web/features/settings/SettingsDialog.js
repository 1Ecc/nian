import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Dialog } from '../../ui/Dialog.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { useMediaQuery } from '../../ui/useMediaQuery.js';
import { AccountPane } from './AccountPane.js';
import { SETTINGS_TABS, closeSettings, selectTab } from './actions.js';
import { AppearancePane } from './AppearancePane.js';
import { DataPane } from './DataPane.js';
import { ConnectionWizard } from './models/ConnectionWizard.js';
import { ModelsPane } from './models/ModelsPane.js';
import { PushPane } from './PushPane.js';
import { SourcesPane } from './SourcesPane.js';

const PANES = {
  appearance: AppearancePane,
  models: ModelsPane,
  sources: SourcesPane,
  push: PushPane,
  data: DataPane,
  account: AccountPane,
};

export function SettingsDialog() {
  const settings = slices.settings.value;
  const compact = useMediaQuery('(max-width: 820px)');
  const Pane = PANES[settings.tab] || AppearancePane;
  return html`
    <${Dialog} open=${settings.open} onClose=${closeSettings} title="设置" titleId="settings-title" class="settings-dialog">
      <div class="settings-layout">
        <${Tabs} idBase="settings" label="设置分类" items=${SETTINGS_TABS} value=${settings.tab} onChange=${selectTab}
          orientation=${compact ? 'horizontal' : 'vertical'} class="settings-menu" autofocus />
        <${TabPanel} idBase="settings" id=${settings.tab} class="settings-pane">
          <${Pane} key=${settings.tab} settings=${settings} />
        </${TabPanel}>
      </div>
    </${Dialog}>
    <${ConnectionWizard} settings=${settings} />
  `;
}
