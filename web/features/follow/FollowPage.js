import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { FOLLOW_TABS, setFollowTab } from './actions.js';
import { LedgerTab } from './LedgerTab.js';
import { TrialsTab } from './TrialsTab.js';
import { WaitsTab } from './WaitsTab.js';

const PANES = { trials: TrialsTab, waits: WaitsTab, ledger: LedgerTab };

export function FollowPage() {
  const server = slices.server.value;
  const { followTab } = slices.follow.value;
  const f = server.follow || {};
  const active = (f.trials || []).filter((t) => !t.result).length;
  const waiting = (f.waits || []).length + (f.drops || server.signals?.drops || []).length;
  const tabs = FOLLOW_TABS.map((t) => ({
    ...t,
    label: t.id === 'trials' ? `在试 (${active})` : t.id === 'waits' ? `在等 (${waiting})` : t.label,
  }));
  const Pane = PANES[followTab] || TrialsTab;
  return html`
    <div class="follow-page">
      <div class="page-head">
        <div>
          <h1 class="page-title">跟进</h1>
          <p class="page-sub">在试的、在等的，和一路走来的战绩</p>
        </div>
        <${Tabs} idBase="follow" label="跟进分类" items=${tabs} value=${followTab} onChange=${setFollowTab} class="is-segmented" />
      </div>
      <${TabPanel} idBase="follow" id=${followTab} class="follow-pane">
        <${Pane} />
      </${TabPanel}>
    </div>
  `;
}
