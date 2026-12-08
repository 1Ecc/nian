import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { formatAt, safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { FilterBar } from '../../ui/FilterBar.js';
import { SearchInput } from '../../ui/SearchInput.js';
import { Svg } from '../../ui/Svg.js';
import {
  loadMoreItems, openShiftDetail, rescueItem, setFateFilter, setItemQuery, toggleExcerpt,
} from './actions.js';

const BOOKMARK = '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/>';

/**
 * 搜索框：文字在本地，停顿 220ms 后才写进筛选条件触发读取。
 * 输入框始终是同一个元素，列表怎么刷新焦点都不丢，不需要手动补焦点。
 */
function ItemSearch() {
  const [draft, setDraft] = useState(slices.signals.peek().itemQuery);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onInput = (value) => {
    setDraft(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setItemQuery(value), 220);
  };
  return html`<${SearchInput} label="搜标题或来源" placeholder="搜标题或来源…" value=${draft} onInput=${onInput} />`;
}

function ItemCard({ item, open }) {
  const fate = COPY.fateMeta[item.fate] || { label: item.fate || '待处理' };
  const canRescue = item.fate && item.fate !== 'shift';
  const shiftId = item.shiftId || item.shift?.id || '';
  const shiftTitle = item.shiftTitle || item.shift?.title || '';
  return html`
    <article class="sig-item-card">
      <div class="sig-item-top">
        <div class="sig-item-meta">
          <span class="sig-src-dot" aria-hidden="true"></span>
          <span class="sig-src-name">${item.sourceName || item.source}</span>
          ${item.from ? html`<span class="sig-sep">·</span><span>${item.from}</span>` : null}
          ${item.at ? html`<span class="sig-sep">·</span><span>${formatAt(item.at)}</span>` : null}
        </div>
        <div class="sig-item-right">
          <span class=${cx('sig-fate-label', item.fate === 'shift' && 'is-in')}>${fate.label}</span>
          ${canRescue ? html`
            <button type="button" class=${cx('sig-rescue-btn', item.rescued && 'is-rescued')} aria-pressed=${item.rescued ? 'true' : 'false'}
              title=${item.rescued ? '已记为下次优先' : '捞回来，下次优先看'} onClick=${() => rescueItem(item.id)}>
              <${Svg} paths=${BOOKMARK} filled=${Boolean(item.rescued)} stroke=${1.8} />
              <span>${item.rescued ? '已捞回' : '捞'}</span>
            </button>
          ` : null}
        </div>
      </div>
      <a class="sig-item-title" href=${safeUrl(item.url)} target="_blank" rel="noopener noreferrer">
        <span>${item.title}</span><span class="sig-ext-arrow" aria-hidden="true">↗</span>
      </a>
      <div class="sig-item-foot">
        ${item.fate === 'shift' && shiftId
          ? html`<button type="button" class="sig-why-link" onClick=${() => openShiftDetail(shiftId)}><span>↳ 归入变化：${shiftTitle || '查看变化'}</span><span aria-hidden="true">›</span></button>`
          : html`<span class="sig-why-text">↳ 略过：${item.reason || '未入选'}</span>`}
        ${item.summary ? html`
          <button type="button" class="sig-excerpt-toggle" aria-expanded=${open ? 'true' : 'false'} onClick=${() => toggleExcerpt(item.id)}>
            ${open ? '收起摘要 ▴' : '摘要 ▾'}
          </button>
        ` : null}
      </div>
      ${open && item.summary ? html`<div class="sig-item-excerpt"><p>${item.summary}</p></div>` : null}
    </article>
  `;
}

export function ItemsTab({ funnel }) {
  const { fateFilter, openExcerpts, signalsData: sd } = slices.signals.value;
  const by = funnel.byFate || {};
  const filters = [
    { id: 'all', label: '全部', count: funnel.scanned },
    { id: 'shift', label: '入了变化', count: by.shift },
    { id: 'offtopic', label: '无关', count: by.offtopic },
    { id: 'weak', label: '低分', count: by.weak },
    { id: 'dup', label: '重复', count: by.dup },
  ];
  return html`
    <div class="sig-filter-bar">
      <${FilterBar} label="按去向筛选" items=${filters} value=${fateFilter} onChange=${setFateFilter} />
      <${ItemSearch} />
    </div>
    <div class=${cx('sig-list', sd.loading && 'is-busy')} aria-busy=${sd.loading ? 'true' : undefined}>
      ${sd.items.length
        ? sd.items.map((it) => html`<${ItemCard} key=${it.id} item=${it} open=${Boolean(openExcerpts[it.id])} />`)
        : html`<${EmptyState} kind=${sd.loading ? 'loading' : 'filtered'}
            title=${sd.loading ? '正在读取信号明细…' : '没有符合当前条件的条目。'}
            body=${sd.loading ? '' : '换个去向，或清掉搜索词再看看。'} />`}
    </div>
    ${sd.items.length < sd.itemsTotal ? html`
      <div class="load-more-wrap">
        <${Button} size="sm" busy=${sd.loadingMore} busyLabel="正在加载…" onClick=${loadMoreItems}>加载更多（已显示 ${sd.items.length} / ${sd.itemsTotal}）</${Button}>
      </div>
    ` : null}
  `;
}
