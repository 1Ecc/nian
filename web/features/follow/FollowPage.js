import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { GuestPreviewGuard } from '../auth/index.js';
import { FOLLOW_TABS, setFollowTab } from './actions.js';
import { LedgerTab } from './LedgerTab.js';
import { TrialsTab } from './TrialsTab.js';
import { WaitsTab } from './WaitsTab.js';

const PANES = { trials: TrialsTab, waits: WaitsTab, ledger: LedgerTab };

const FOLLOW_GUEST_MODAL = {
  eyebrow: '示例预览',
  title: '拍完板的事，小念替你盯 7 天、守条件、攒战绩',
  desc: '点「试一下」会进入 7 天最小验证并附开工清单；点「再等等」或种下长期念头，条件齐备时再叫醒你。',
  ctaLabel: '登录开启我的跟进',
  prompt: '拍完板的事，登录后小念会替你盯 7 天、守条件、攒战绩',
};

export function FollowPage() {
  const { authenticated } = slices.session.value;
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
  const content = html`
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
  if (!authenticated) return html`<${GuestPreviewGuard} modal=${FOLLOW_GUEST_MODAL}>${content}</${GuestPreviewGuard}>`;
  return content;
}
