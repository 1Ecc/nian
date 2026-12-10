import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { GuestPreviewGuard } from '../auth/index.js';
import { FOLLOW_TABS, setFollowTab } from './actions.js';
import { WEEKDAYS, dateOf, mondayOf, monthOf } from './calendar.js';
import { useSlidingInk } from './hooks.js';
import { LedgerTab } from './LedgerTab.js';
import { TrialsTab } from './TrialsTab.js';
import { WaitsTab } from './WaitsTab.js';

const PANES = { trials: TrialsTab, waits: WaitsTab, ledger: LedgerTab };
const EN = { trials: 'TRYING', waits: 'WAITING', ledger: 'RECORD' };

const FOLLOW_GUEST_MODAL = {
  eyebrow: '示例预览',
  title: '拍完板的事，小念替你盯 7 天、守条件、攒战绩',
  desc: '点「试一下」会进入 7 天最小验证并附开工清单；点「再等等」或种下长期念头，条件齐备时再叫醒你。',
  ctaLabel: '登录开启我的跟进',
  prompt: '拍完板的事，登录后小念会替你盯 7 天、守条件、攒战绩',
};

function eyebrow(day) {
  if (!day) return '';
  const dow = Math.round((new Date(`${day}T00:00:00Z`) - new Date(`${mondayOf(day)}T00:00:00Z`)) / 864e5);
  return `${monthOf(day)} 月 ${dateOf(day)} 日 · 周${WEEKDAYS[dow]}`;
}

function subline(due, hot) {
  if (!due && !hot) return '手头的事都在按节奏走，今天没有要你拍板的。';
  const parts = [due ? `${due} 件试满了该验收` : '', hot ? `${hot} 个在等的念头条件齐了` : ''].filter(Boolean);
  return html`今天有 <strong class="tabular">${due + hot}</strong> 件要你看一眼：${parts.join('，')}。`;
}

export function FollowPage() {
  const { authenticated } = slices.session.value;
  const server = slices.server.value;
  const { followTab } = slices.follow.value;
  const inkRef = useSlidingInk(followTab);
  const f = server.follow || {};
  const open = (f.trials || []).filter((t) => !t.result);
  const due = open.filter((t) => t.due).length;
  const hot = (f.waits || []).filter((w) => w.hit).length;
  const waiting = (f.waits || []).length + (f.drops || server.signals?.drops || []).length;
  const tabs = FOLLOW_TABS.map((t) => ({
    ...t,
    class: t.id === 'trials' && due ? 'fl-tab has-due' : 'fl-tab',
    label: html`<em class="fl-en" aria-hidden="true">${EN[t.id]}</em>${t.label}${t.id === 'trials' ? html`<b class="tabular">${open.length}</b>` : t.id === 'waits' ? html`<b class="tabular">${waiting}</b>` : null}`,
  }));
  const Pane = PANES[followTab] || TrialsTab;
  const content = html`
    <div class="follow-page">
      <header class="fl-head">
        <p class="fl-eyebrow">${eyebrow(server.today?.day || server.day)}</p>
        <h1 class="fl-lead">拍过的板，小念替你<em>接着盯</em></h1>
        <p class="fl-sub">${subline(due, hot)}</p>
      </header>
      <div ref=${inkRef} class="fl-tabs">
        <${Tabs} idBase="follow" label="跟进分类" items=${tabs} value=${followTab} onChange=${setFollowTab} class="fl-tablist" />
        <i class="fl-ink" aria-hidden="true"></i>
      </div>
      <${TabPanel} key=${followTab} idBase="follow" id=${followTab} class="fl-pane">
        <${Pane} />
      </${TabPanel}>
    </div>
  `;
  if (!authenticated) return html`<${GuestPreviewGuard} modal=${FOLLOW_GUEST_MODAL}>${content}</${GuestPreviewGuard}>`;
  return content;
}
