import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { FilterBar } from '../../ui/FilterBar.js';
import { SearchInput } from '../../ui/SearchInput.js';
import { openDetail, openWish, setWaitFilter, setWaitQuery } from './actions.js';
import { buildWaitRows, filterWaitRows } from './records.js';

function WaitRow({ row }) {
  const body = html`
    <div class="compact-row-main">
      <div class="compact-row-title">${row.title}</div>
      <div class="compact-row-sub">${row.sub}</div>
      <div class="compact-row-meta">${row.meta}</div>
    </div>
  `;
  if (row.kind !== 'wait') {
    return html`<li class="compact-row">${body}<div class="compact-row-right"><span class="faint">${row.progress}</span></div></li>`;
  }
  return html`
    <li class="compact-row is-clickable">
      <button type="button" class="compact-row-open" onClick=${() => openDetail('wait', row.id)}>${body}</button>
      <div class="compact-row-right"><span class="faint tabular">${row.progress}</span><span class="compact-arrow" aria-hidden="true">›</span></div>
    </li>
  `;
}

export function WaitsTab() {
  const server = slices.server.value;
  const { waitFilter, waitQuery } = slices.follow.value;
  const rows = buildWaitRows(server);
  const count = (cat) => rows.filter((r) => r.cat === cat).length;
  const visible = filterWaitRows(rows, waitFilter, waitQuery);
  const filters = [
    { id: 'all', label: '全部', count: rows.length },
    { id: 'watch', label: '小念在盯', count: count('watch') },
    { id: 'wish', label: '我种下的', count: count('wish') },
    { id: 'drop', label: '随手丢的', count: count('drop') },
  ];
  return html`
    <div class="follow-toolbar">
      <${FilterBar} label="按来源筛选" items=${filters} value=${waitFilter} onChange=${setWaitFilter} />
      <div class="follow-toolbar-right">
        <${SearchInput} label="搜念头或条件" placeholder="搜念头或条件…" value=${waitQuery} onInput=${setWaitQuery} />
        <${Button} size="sm" variant="primary" onClick=${openWish}>+ 种一个念头</${Button}>
      </div>
    </div>
    ${visible.length
      ? html`<ul class="compact-list">${visible.map((r) => html`<${WaitRow} key=${`${r.kind}-${r.id}`} row=${r} />`)}</ul>`
      : html`<${EmptyState} kind="filtered" title=${waitQuery.trim() ? '没有搜到匹配的念头。' : '这一类下暂时没有在等的事。'}
          body=${rows.length ? '换个分类或清掉搜索词看看。' : '点“种一个念头”，写清楚缺哪块积木，小念替你盯着。'} />`}
  `;
}
