// 信号页 · 晨报：报头、版面目录（四格漏斗即页签）、悬停导语，下面按页签换版面。
import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { openSettings } from '../settings/index.js';
import { ensureSignalsLoaded, setFunnelRange, setSignalTab } from './actions.js';
import { CardPreviewDialog, EmergingDialog, ShiftDialog } from './SignalDialogs.js';
import { CardsTab, EmergingTab } from './SignalCards.js';
import { ItemsTab } from './SignalItems.js';
import { ShiftsTab } from './SignalShifts.js';
import { dayLabel, num } from './parts.js';

const RANGES = [{ id: 'today', label: '今天' }, { id: 'week', label: '近 7 天' }];

function SourceChip({ sources, authenticated }) {
  const enabled = sources.filter((s) => s.on);
  const broken = enabled.filter((s) => Boolean(s.error));
  const label = authenticated ? '信号源' : '公共信号源';
  const tip = broken.length ? `${broken[0].name || broken[0].id} 抓取异常：点开去「设置 · 信号源」看` : '点开去「设置 · 信号源」管理';
  return html`
    <button type="button" class=${cx('sig-source-entry', 'sig-tip', broken.length && 'has-warn')} data-tip=${tip} onClick=${() => openSettings('sources')}>
      <span class=${cx('sig-health-dot', broken.length ? 'warn' : 'ok')} aria-hidden="true"></span>
      <span>${label} <b>${enabled.length - broken.length}/${sources.length}</b>${broken.length ? ` · ${broken.length} 处异常` : ''}</span>
      <span class="sig-chevron" aria-hidden="true">›</span>
    </button>
  `;
}

/** 第一格下面的筛子条：金色是留下的，其余按略过的去向排。SVG 画，HTML 不带内联样式。 */
function Sieve({ f }) {
  const parts = [['shift', f.byFate?.shift ?? f.relevant], ['offtopic', f.offtopic], ['weak', f.weak], ['dup', f.dup]].map(([k, v]) => [k, Number(v || 0)]);
  const total = parts.reduce((a, [, v]) => a + v, 0);
  if (!total) return null;
  let x = 0;
  return html`
    <svg class="sig-sieve" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
      ${parts.map(([k, v]) => {
        const w = Math.max(0, (v / total) * 100 - 0.8);
        const r = html`<rect key=${k} class=${`is-${k}`} x=${x.toFixed(2)} y="0" width=${w.toFixed(2)} height="6" rx="1.2" />`;
        x += (v / total) * 100;
        return r;
      })}
    </svg>
  `;
}

/** 「一句话读懂今天」：导语收进一个小标识，悬停或点一下才展开。 */
function Brief({ f, range, shifts }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const go = (tab) => { setOpen(false); setSignalTab(tab); };
  const big = [...shifts].sort((a, b) => (b.count || 0) - (a.count || 0))[0];
  const when = range === 'today' ? '今天' : '这 7 天';
  const kept = f.byFate?.shift ?? f.relevant ?? 0;
  return html`
    <div ref=${ref} class=${cx('sig-brief', open && 'is-open')}>
      <button type="button" class="sig-brief-btn" aria-expanded=${open ? 'true' : 'false'} aria-controls="sig-brief-pop" onClick=${() => setOpen(!open)}>
        <span class="sig-brief-dot" aria-hidden="true"></span>一句话读懂${range === 'today' ? '今天' : '这 7 天'}
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
      </button>
      <div class="sig-brief-pop" id="sig-brief-pop" role="note">
        <em class="sig-en">小念的导语</em>
        <p>
          ${when}它刷了 <button type="button" onClick=${() => go('items')}>${num(f.scanned)}</button> 条。${num(f.offtopic)} 条和你无关，${num(f.weak)} 条分量不够，${num(f.dup)} 条别处说过。
          剩下的 ${num(kept)} 条，合成了 <button type="button" onClick=${() => go('shifts')}>${num(f.formed ?? f.shifts)} 个变化</button>${big ? html`——依据最多的是<b>「${big.title}」</b>，${big.count || 0} 个来源在说同一件事` : null}。
          其中 <button type="button" onClick=${() => go('cards')}>${num(f.cards)} 个</button>写成了你的卡；另有 <button type="button" onClick=${() => go('emerging')}>${num(f.emerging)} 条苗头</button>证据还不够，先记着。
        </p>
      </div>
    </div>
  `;
}

export function SignalsPage() {
  const server = slices.server.value;
  const { authenticated } = slices.session.value;
  const { signalTab, funnelRange, signalsData: sd } = slices.signals.value;
  useEffect(() => { ensureSignalsLoaded(); }, [authenticated]);

  const funnel = server.signals?.funnel || { today: {}, week: {} };
  const f = funnel[funnelRange] || funnel.today || {};
  const sources = server.signals?.sources || server.sources || [];
  const day = server.today?.day || server.day || f.to || '';
  const publicAt = server.settings?.publicAt || '06:00';
  const lock = authenticated ? null : '登录后可见';
  const kept = f.byFate?.shift ?? f.relevant ?? 0;
  const toc = [
    { id: 'items', en: '01 · READ', n: num(f.scanned), label: funnelRange === 'today' ? '今天它刷了' : '近 7 天它刷了', extra: html`<${Sieve} f=${f} /><span class="sig-toc-s">金色是留下的 ${num(kept)} 条</span>` },
    { id: 'shifts', en: '02 · SIFTED', n: num(f.formed ?? f.shifts), label: '筛出的变化', extra: html`<span class="sig-toc-s">谁的墙变薄了、门开了</span>` },
    { id: 'cards', en: '03 · FOR YOU', n: authenticated ? num(f.cards) : '—', label: '写成卡交给你', extra: html`<span class="sig-toc-s">${lock || '碰过你的条件，变成你的版本'}</span>` },
    { id: 'emerging', en: '04 · NEXT', n: authenticated ? num(f.emerging) : '—', label: '预告', extra: html`<span class="sig-toc-s">${lock || '刚冒头，还差一块证据'}</span>` },
  ].map((t) => ({
    id: t.id,
    class: 'sig-toc-tab',
    label: html`<em class="sig-en">${t.en}</em><b class="sig-toc-n">${t.n}</b><span class="sig-toc-l">${t.label}</span>${t.extra}`,
  }));
  const Body = { items: ItemsTab, shifts: ShiftsTab, cards: CardsTab, emerging: EmergingTab }[signalTab] || ShiftsTab;
  const rangeText = funnelRange === 'today' ? dayLabel(day) : `${String(f.from || '').slice(5)} — ${String(f.to || day).slice(5)}`;

  return html`
    <div class="sig-page">
      <div class="sig-mast-top">
        <div class="sig-issue">
          <span>${rangeText}</span><i aria-hidden="true"></i><span>${publicAt} 筛完 · 下一期明早 ${publicAt}</span>
        </div>
        <div class="sig-head-tools">
          <div class="sig-seg" role="group" aria-label="时间范围">
            ${RANGES.map((r) => html`
              <button key=${r.id} type="button" class=${cx(funnelRange === r.id && 'is-active')} aria-pressed=${funnelRange === r.id ? 'true' : 'false'}
                onClick=${() => setFunnelRange(r.id)}>${r.label}</button>
            `)}
          </div>
          <${SourceChip} sources=${sources} authenticated=${authenticated} />
        </div>
      </div>
      <header class="sig-mast">
        <h1 class="sig-lead"><small>THE DAILY SIFT</small>信号</h1>
        <p class="sig-sub">它替你读完了今天所有的来稿。<br />留下什么、扔掉什么、为什么，<em>每一条都能查</em>。</p>
      </header>

      ${server.run?.partial && server.run.note ? html`<p class="sig-run-note" role="status">${server.run.note}</p>` : null}
      <div class="sig-toc-bar">
        <span class="sig-toc-cap"><em class="sig-en">CONTENTS</em>今日版面 · 点数字切换</span>
        <${Brief} f=${f} range=${funnelRange} shifts=${sd.shifts} />
      </div>
      <${Tabs} idBase="signals" label="信号筛选阶段" items=${toc} value=${signalTab} onChange=${setSignalTab} class="sig-toc" />
      <${TabPanel} idBase="signals" id=${signalTab} class="sig-tab-body">
        <${Body} funnel=${f} />
      </${TabPanel}>

      <${ShiftDialog} />
      <${EmergingDialog} />
      <${CardPreviewDialog} />
    </div>
  `;
}
