import { BADGE_ICONS } from '../../copy.js';
import { formatAt, safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { FilterBar } from '../../ui/FilterBar.js';
import { SearchInput } from '../../ui/SearchInput.js';
import { Svg } from '../../ui/Svg.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import { useMediaQuery } from '../../ui/useMediaQuery.js';
import {
  openBadge, openDetail, openShare, reopenLedger, setAlbumPage, setAlbumTab,
  setOnlyReopen, setRecordFilter, setRecordQuery,
} from './actions.js';
import { DEFAULT_BADGE_ICON, DEFAULT_WORK_ICON } from './icons.js';
import { buildFollowRecords, filterRecords, pageSizeFor } from './records.js';

const ALBUM_TABS = [{ id: 'badges', label: '成就勋章' }, { id: 'works', label: '作品卡册' }];

function BadgeTile({ badge }) {
  return html`
    <button type="button" class=${cx('album-tile', badge.unlocked ? 'is-unlocked' : 'is-locked')} onClick=${() => openBadge(badge.id)}>
      <span class="album-tile-top"><span class="album-tile-fam">${badge.family}</span><span class="album-tile-rarity">${badge.rarity}</span></span>
      <span class="album-emblem"><${Svg} paths=${BADGE_ICONS[badge.id] || DEFAULT_BADGE_ICON} stroke=${1.75} /></span>
      <span class="album-tile-name">${badge.name}</span>
    </button>
  `;
}

function WorkTile({ work }) {
  return html`
    <button type="button" class="album-tile is-work is-unlocked" onClick=${() => openDetail('ledger', work.ledgerId)}>
      <span class="album-tile-top"><span>作品</span><span>${formatAt(work.date)}</span></span>
      <span class="album-emblem is-work-svg"><${Svg} paths=${work.svgIcon || DEFAULT_WORK_ICON} /></span>
      <span class="album-tile-name">${work.title}</span>
    </button>
  `;
}

function Album({ badges, works }) {
  const { albumTab, albumPage } = slices.follow.value;
  const compact = useMediaQuery('(max-width: 820px)');
  const size = pageSizeFor(compact);
  const items = albumTab === 'works' ? works : badges;
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.max(0, Math.min(albumPage, pages - 1));
  const shown = items.slice(page * size, (page + 1) * size);
  const lit = badges.filter((b) => b.unlocked).length;
  return html`
    <section class="album-card" aria-label="我的卡册">
      <div class="album-head">
        <div class="album-head-left">
          <strong>我的卡册</strong>
          <${Tabs} idBase="album" label="卡册分类" items=${ALBUM_TABS} value=${albumTab} onChange=${setAlbumTab} class="album-subtabs" />
        </div>
        <span class="faint tabular">${albumTab === 'badges' ? `已点亮 ${lit} / ${badges.length}` : `已收藏 ${works.length} 件`}</span>
      </div>
      <${TabPanel} idBase="album" id=${albumTab}>
        ${albumTab === 'badges'
          ? html`<div class="album-grid">${shown.map((b) => html`<${BadgeTile} key=${b.id} badge=${b} />`)}</div>`
          : shown.length
            ? html`<div class="album-grid">${shown.map((w) => html`<${WorkTile} key=${w.ledgerId} work=${w} />`)}</div>`
            : html`<${EmptyState} kind="works" title="还没有作品卡。" body="做成第 1 件作品后，这里会收藏你的专属作品卡。" />`}
      </${TabPanel}>
      <div class="album-pager">
        <button type="button" class="pager-btn" aria-label="上一页" disabled=${page <= 0} onClick=${() => setAlbumPage(page - 1)}>‹</button>
        <div class="pager-dots">
          ${Array.from({ length: pages }, (_, i) => html`
            <button key=${i} type="button" class=${cx('pager-dot', i === page && 'is-active')} aria-label=${`第 ${i + 1} 页`}
              aria-current=${i === page ? 'true' : undefined} onClick=${() => setAlbumPage(i)}></button>
          `)}
        </div>
        <button type="button" class="pager-btn" aria-label="下一页" disabled=${page >= pages - 1} onClick=${() => setAlbumPage(page + 1)}>›</button>
      </div>
    </section>
  `;
}

function RecordRow({ rec }) {
  return html`
    <li class="compact-row is-clickable">
      <button type="button" class="compact-row-open" onClick=${() => openDetail('ledger', rec.id)}>
        <div class="compact-row-main">
          <div class="compact-row-title-row">
            <span class=${cx('rec-tag', rec.kind === 'win' && 'is-win', rec.kind !== 'win' && rec.canReopen && 'is-reopen')}>${rec.statusLabel}</span>
            <span class="compact-row-title">${rec.title}</span>
          </div>
          <div class="compact-row-sub">${rec.detail}</div>
          <div class="compact-row-meta">${rec.date}</div>
        </div>
      </button>
      <div class="compact-row-right">
        ${rec.canReopen ? html`<${Button} size="sm" variant="primary" onClick=${() => reopenLedger(rec.id)}>捡回来</${Button}>` : null}
        ${rec.evidenceUrl ? html`<a class="ext-link" href=${safeUrl(rec.evidenceUrl)} target="_blank" rel="noopener noreferrer">依据 ↗</a>` : null}
        <span class="compact-arrow" aria-hidden="true">›</span>
      </div>
    </li>
  `;
}

export function LedgerTab() {
  const server = slices.server.value;
  const { recordFilter, recordQuery, recordOnlyReopen } = slices.follow.value;
  const f = server.follow || {};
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
    <div class="ledger-hero">
      <section class="ledger-summary-card" aria-label="战绩汇总">
        <div class="faint">做成作品</div>
        <div class="ledger-big-num">${stats.worksCount ?? works.length} <span class="ledger-unit">件</span></div>
        <dl class="ledger-mini-stats">
          <div class="ledger-mini-row"><dt class="faint">认真拍板</dt><dd>${stats.decidedCount || 0} 次</dd></div>
          <div class="ledger-mini-row"><dt class="faint">过滤噪音</dt><dd>${Number(stats.filteredNoise || 0).toLocaleString('en-US')} 条</dd></div>
          <div class="ledger-mini-row"><dt class="faint">避坑省时</dt><dd>约 ${stats.savedHours || 0}h</dd></div>
        </dl>
        <${Button} size="sm" class="ledger-share-btn" onClick=${() => openShare('summary')}>生成战绩长图</${Button}>
      </section>
      <${Album} badges=${f.achievements || []} works=${works} />
    </div>

    <section class="records-section" aria-label="过往记录">
      <div class="follow-toolbar">
        <${FilterBar} label="记录筛选" items=${filters} value=${recordFilter} onChange=${setRecordFilter} />
        <div class="follow-toolbar-right">
          <label class="reopen-toggle">
            <input type="checkbox" checked=${recordOnlyReopen} onChange=${(e) => setOnlyReopen(e.currentTarget.checked)} />
            <span>只看可捡回</span>
          </label>
          <${SearchInput} label="搜做过或放过的事" placeholder="搜做过或放过的事…" value=${recordQuery} onInput=${setRecordQuery} />
        </div>
      </div>
      ${visible.length
        ? html`<ul class="compact-list">${visible.map((r) => html`<${RecordRow} key=${r.id} rec=${r} />`)}</ul>`
        : html`<${EmptyState} kind="filtered" title=${all.length ? '没有符合筛选条件的记录。' : '还没有过往记录。'}
            body=${all.length ? '换个分类或清掉搜索词看看。' : '试过、放过的事都会记在这里，一个月后回头看这步对不对。'} />`}
    </section>
  `;
}
