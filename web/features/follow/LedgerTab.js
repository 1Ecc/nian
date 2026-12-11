import { useState } from 'preact/hooks';
import { BADGE_ICONS, COPY } from '../../copy.js';
import { formatAt, safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { FilterBar } from '../../ui/FilterBar.js';
import { SearchInput } from '../../ui/SearchInput.js';
import { Svg } from '../../ui/Svg.js';
import {
  openBadge, openDetail, openShare, reopenLedger, setOnlyReopen, setRecordFilter, setRecordQuery,
} from './actions.js';
import { WEEKDAYS, addDays, mondayOf } from './calendar.js';
import { DEFAULT_BADGE_ICON, DEFAULT_WORK_ICON } from './icons.js';
import { buildFollowRecords, filterRecords } from './records.js';
import { Label } from './TrialLeaf.js';

const SEAL_DAYS = 35;

/** 印谱：最近五周每天拍了哪几块板，一块板一枚小印。 */
function SealBook({ seals, today, decided }) {
  const byDay = new Map((seals || []).map((s) => [s.day, s.verdicts || []]));
  const start = addDays(today, 1 - SEAL_DAYS);
  const lead = Array.from({ length: (Math.round((new Date(`${start}T00:00:00Z`) - new Date(`${mondayOf(start)}T00:00:00Z`)) / 864e5)) });
  const days = Array.from({ length: SEAL_DAYS }, (_, i) => addDays(start, i));
  return html`
    <section class="fl-panel" aria-label="印谱">
      <div class="fl-panel-h"><h3>印谱 · 最近五周</h3><span class="fl-faint">一共拍了 <b class="tabular">${decided}</b> 次板</span></div>
      <div class="fl-yinpu">
        ${WEEKDAYS.map((d) => html`<span key=${`w-${d}`} class="fl-yp-dow">${d}</span>`)}
        ${lead.map((_, i) => html`<span key=${`l-${i}`}></span>`)}
        ${days.map((d) => {
          const vs = byDay.get(d) || [];
          return html`
            <span key=${d} class=${cx('fl-yp', d === today && 'is-today', vs.length === 1 && 'is-one')} title=${`${d.slice(5)}${vs.length ? ` · 拍了 ${vs.length} 次` : ' · 没拍'}`}>
              ${vs.slice(0, 4).map((v, i) => html`<span key=${i} class=${cx('fl-mini-seal', `v-${v}`)} aria-hidden="true">${COPY.decisionMark[v] || '·'}</span>`)}
            </span>
          `;
        })}
      </div>
      <div class="fl-yp-legend">
        ${['try', 'wait', 'pass'].map((v) => html`<span key=${v}><span class=${cx('fl-mini-seal', `v-${v}`)} aria-hidden="true">${COPY.decisionMark[v]}</span>${COPY.decisionLabel[v]}</span>`)}
      </div>
    </section>
  `;
}

function Score({ stats, works }) {
  return html`
    <section class="fl-panel fl-score" aria-label="战绩汇总">
      <div><span class="fl-faint"><${Label} en="WORKS">做成作品</${Label}></span><div class="fl-score-big tabular">${stats.worksCount ?? works.length}<small>件</small></div></div>
      <dl>
        <div><dt>认真拍板</dt><dd class="tabular">${stats.decidedCount || 0} 次</dd></div>
        <div><dt>替你过滤</dt><dd class="tabular">${Number(stats.filteredNoise || 0).toLocaleString('en-US')} 条</dd></div>
        <div><dt>避坑省下</dt><dd class="tabular">约 ${stats.savedHours || 0}h</dd></div>
      </dl>
      <${Button} size="sm" onClick=${() => openShare('summary')}>生成战绩长图</${Button}>
    </section>
  `;
}

/** 藏书票：每做成一件，夹进一张。 */
function ExLibris({ works }) {
  return html`
    <div class="fl-sec-head"><h3>藏书票 · 做成的作品</h3><span class="fl-faint">每做成一件，夹进一张</span></div>
    <div class="fl-exlibris">
      ${works.map((w, i) => html`
        <button key=${w.ledgerId} type="button" class="fl-ex" onClick=${() => openDetail('ledger', w.ledgerId)}>
          <span class="fl-ex-in">
            <span class="fl-ex-k">EX LIBRIS · ${w.serial || `No.${String(i + 1).padStart(2, '0')}`}</span>
            <span class="fl-ex-ico"><${Svg} paths=${w.svgIcon || DEFAULT_WORK_ICON} /></span>
            <span class="fl-ex-t">${w.title}</span>
            <span class="fl-ex-v">${w.impact ? `${w.impact} · ` : ''}${formatAt(w.date)}</span>
          </span>
        </button>
      `)}
      <div class="fl-ex is-empty">No.${String(works.length + 1).padStart(2, '0')} · 下一件作品的位置</div>
    </div>
  `;
}

function Badges({ badges }) {
  const [all, setAll] = useState(false);
  const lit = badges.filter((b) => b.unlocked).length;
  const near = badges.filter((b) => !b.unlocked && b.progress > 0)
    .sort((a, b) => b.progress / (b.target || 1) - a.progress / (a.target || 1)).slice(0, 3);
  return html`
    <div class="fl-sec-head"><h3>成就勋章 · 已点亮 ${lit} / ${badges.length}</h3>
      <button type="button" class="fl-link" aria-expanded=${all ? 'true' : 'false'} onClick=${() => setAll(!all)}>${all ? '收起' : `看全部 ${badges.length} 枚`}</button>
    </div>
    <section class="fl-panel fl-badges" aria-label="成就勋章">
      ${near.length ? html`<span class="fl-faint">离点亮最近的</span>` : null}
      ${near.map((b) => html`
        <button key=${b.id} type="button" class="fl-bnext" onClick=${() => openBadge(b.id)}>
          <span class="fl-bic"><${Svg} paths=${BADGE_ICONS[b.id] || DEFAULT_BADGE_ICON} stroke=${1.75} /></span>
          <span><strong>${b.name}</strong><span class="fl-faint">${b.desc}</span></span>
          <span class="fl-bprog"><span class="tabular">${b.progress} / ${b.target}</span><progress max=${b.target || 1} value=${b.progress} aria-label=${`${b.name}进度`}></progress></span>
        </button>
      `)}
      ${all || !near.length ? html`
        <div class="fl-bgrid">
          ${badges.map((b) => html`
            <button key=${b.id} type="button" class=${cx('fl-bdg', b.unlocked && 'is-on')} onClick=${() => openBadge(b.id)}>
              <span class="fl-bic"><${Svg} paths=${BADGE_ICONS[b.id] || DEFAULT_BADGE_ICON} stroke=${1.75} /></span>${b.name}
            </button>
          `)}
        </div>
      ` : null}
    </section>
  `;
}

const SEAL_OF = { win: 'v-win', stop: 'v-try', pass: 'v-pass' };
const CHAR_OF = { win: '成', stop: '止', pass: '放' };

function RecordRow({ rec }) {
  return html`
    <li class="fl-hist-row">
      <span class=${cx('fl-mini-seal', rec.canReopen ? 'v-wait' : SEAL_OF[rec.kind])} aria-hidden="true">${rec.canReopen ? '捡' : CHAR_OF[rec.kind]}</span>
      <button type="button" class="fl-hist-open" onClick=${() => openDetail('ledger', rec.id)}>
        <strong>${rec.title}</strong>
        <span class="fl-faint">${rec.statusLabel}${rec.detail && rec.detail !== rec.statusLabel ? ` · ${rec.detail}` : ''}</span>
      </button>
      <span class="fl-hist-right">
        ${rec.canReopen ? html`<${Button} size="sm" variant="primary" onClick=${() => reopenLedger(rec.id)}>捡回来</${Button}>` : html`<time class="tabular">${rec.date}</time>`}
        ${rec.evidenceUrl ? html`<a class="fl-ext" href=${safeUrl(rec.evidenceUrl)} target="_blank" rel="noopener noreferrer">依据 ↗</a>` : null}
      </span>
    </li>
  `;
}

export function LedgerTab() {
  const server = slices.server.value;
  const { recordFilter, recordQuery, recordOnlyReopen } = slices.follow.value;
  const f = server.follow || {};
  const today = server.today?.day || server.day || new Date().toISOString().slice(0, 10);
  const stats = f.stats || { worksCount: 0, decidedCount: 0, filteredNoise: 0, savedHours: 0 };
  const works = f.works || [];
  const all = buildFollowRecords(server);
  const visible = filterRecords(all, { filter: recordFilter, query: recordQuery, onlyReopen: recordOnlyReopen });
  const count = (kind) => all.filter((r) => r.kind === kind).length;
  const filters = [
    { id: 'all', label: '全部', count: all.length },
    { id: 'win', label: '做成了', count: count('win') },
    { id: 'stop', label: '停掉了', count: count('stop') },
    { id: 'pass', label: '放过了', count: count('pass') },
  ];
  return html`
    <div class="fl-rec-top">
      <${SealBook} seals=${f.seals} today=${today} decided=${stats.decidedCount || 0} />
      <${Score} stats=${stats} works=${works} />
    </div>
    <${ExLibris} works=${works} />
    <${Badges} badges=${f.achievements || []} />
    <section class="fl-records" aria-label="过往记录">
      <div class="fl-sec-head"><h3>过往</h3>
        <label class="fl-toggle"><input type="checkbox" checked=${recordOnlyReopen} onChange=${(e) => setOnlyReopen(e.currentTarget.checked)} />只看可捡回</label>
      </div>
      <div class="fl-toolbar">
        <${FilterBar} label="记录筛选" items=${filters} value=${recordFilter} onChange=${setRecordFilter} />
        <div class="fl-toolbar-right">
          <${SearchInput} label="搜做过或放过的事" placeholder="搜做过或放过的事…" value=${recordQuery} onInput=${setRecordQuery} />
        </div>
      </div>
      ${visible.length
        ? html`<ul class="fl-hist">${visible.map((r) => html`<${RecordRow} key=${r.id} rec=${r} />`)}</ul>`
        : html`<${EmptyState} kind="filtered" title=${all.length ? '没有符合筛选条件的记录。' : '还没有过往记录。'}
            body=${all.length ? '换个分类或清掉搜索词看看。' : '试过、放过的事都会记在这里，一个月后回头看这步对不对。'} />`}
    </section>
  `;
}
