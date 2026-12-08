import { useEffect } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { openSettings } from '../settings/index.js';
import { ensureSignalsLoaded, setFunnelRange, setSignalTab } from './actions.js';
import { CardPreviewDialog, EmergingDialog, ShiftDialog } from './SignalDialogs.js';
import { CardsTab, EmergingTab, ShiftsTab } from './SignalCards.js';
import { ItemsTab } from './SignalItems.js';

const RANGES = [{ id: 'today', label: '今天' }, { id: 'week', label: '近 7 天' }];
const num = (n) => Number(n || 0).toLocaleString('en-US');

function SourceChip({ sources }) {
  const enabled = sources.filter((s) => s.on);
  const broken = enabled.filter((s) => Boolean(s.error));
  return html`
    <button type="button" class=${cx('sig-source-entry', broken.length && 'has-warn')} title="在设置中管理信号源" onClick=${() => openSettings('sources')}>
      <span class=${cx('sig-health-dot', broken.length ? 'warn' : 'ok')} aria-hidden="true"></span>
      <span>信号源 ${enabled.length}/${sources.length}${broken.length ? ' · 含异常' : ''}</span>
      <span class="sig-chevron" aria-hidden="true">›</span>
    </button>
  `;
}

export function SignalsPage() {
  const server = slices.server.value;
  const { signalTab, funnelRange } = slices.signals.value;
  useEffect(() => { ensureSignalsLoaded(); }, []);

  const funnel = server.signals?.funnel || { today: {}, week: {} };
  const f = funnel[funnelRange] || funnel.today || {};
  const sources = server.signals?.sources || server.sources || [];
  const tabs = [
    { id: 'items', num: num(f.scanned), label: funnelRange === 'today' ? '今天它刷了' : '近 7 天它刷了' },
    { id: 'shifts', num: f.formed ?? f.shifts ?? 0, label: '筛出的变化' },
    { id: 'cards', num: f.cards || 0, label: '写成卡交给你' },
    { id: 'emerging', num: f.emerging || 0, label: '预告' },
  ].map((t) => ({
    id: t.id,
    class: 'sig-funnel-tab',
    label: html`<span class="sig-funnel-num">${t.num}</span><span class="sig-funnel-lbl">${t.label}</span>`,
  }));
  const Body = { items: ItemsTab, shifts: ShiftsTab, cards: CardsTab, emerging: EmergingTab }[signalTab] || ShiftsTab;

  return html`
    <div class="sig-page">
      <header class="sig-head">
        <div class="sig-head-main">
          <div>
            <h1 class="sig-lead">信号</h1>
            <p class="sig-sub">它替你刷的地方，和它筛的过程。每一条去了哪，都能查。</p>
          </div>
          <div class="sig-head-tools">
            <div class="sig-seg" role="group" aria-label="时间范围">
              ${RANGES.map((r) => html`
                <button key=${r.id} type="button" class=${cx(funnelRange === r.id && 'is-active')} aria-pressed=${funnelRange === r.id ? 'true' : 'false'}
                  onClick=${() => setFunnelRange(r.id)}>${r.label}</button>
              `)}
            </div>
            <${SourceChip} sources=${sources} />
          </div>
        </div>
      </header>

      ${server.run?.partial && server.run.note ? html`<p class="sig-run-note" role="status">${server.run.note}</p>` : null}
      <${Tabs} idBase="signals" label="信号筛选阶段" items=${tabs} value=${signalTab} onChange=${setSignalTab} class="sig-funnel-tabs" />
      <${TabPanel} idBase="signals" id=${signalTab} class="sig-tab-body">
        <${Body} funnel=${f} />
      </${TabPanel}>

      <${ShiftDialog} />
      <${EmergingDialog} />
      <${CardPreviewDialog} />
    </div>
  `;
}
