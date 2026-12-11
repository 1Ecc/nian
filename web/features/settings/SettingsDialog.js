import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Dialog } from '../../ui/Dialog.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { useMediaQuery } from '../../ui/useMediaQuery.js';
import { AccountPane } from './AccountPane.js';
import { GUEST_SETTINGS_TABS, SETTINGS_TABS, closeSettings, selectTab } from './actions.js';
import { AppearancePane } from './AppearancePane.js';
import { DataPane } from './DataPane.js';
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
  const { authenticated } = slices.session.value;
  const compact = useMediaQuery('(max-width: 820px)');
  // 站长有待审的信源申请时，「信号源」后面挂一个红色数字。
  const view = slices.server.value.sourcesView;
  const pending = authenticated && view?.canManage ? view.requests?.pending || 0 : 0;
  const tabs = (authenticated ? SETTINGS_TABS : GUEST_SETTINGS_TABS).map((t) => (t.id === 'sources' && pending
    ? { ...t, label: html`${t.label}<span class="settings-menu-badge" aria-label=${`${pending} 条待审核`}>${pending}</span>` }
    : t));
  const activeTab = tabs.some((t) => t.id === settings.tab) ? settings.tab : 'appearance';
  const Pane = PANES[activeTab] || AppearancePane;
  return html`
    <${Dialog} open=${settings.open} onClose=${closeSettings} title="设置" titleId="settings-title" class="settings-dialog">
      <div class="settings-layout">
        <${Tabs} idBase="settings" label="设置分类" items=${tabs} value=${activeTab} onChange=${selectTab}
          orientation=${compact ? 'horizontal' : 'vertical'} class="settings-menu" autofocus />
        <${TabPanel} idBase="settings" id=${activeTab} class="settings-pane">
          <${Pane} key=${activeTab} settings=${settings} />
        </${TabPanel}>
      </div>
    </${Dialog}>
  `;
}
