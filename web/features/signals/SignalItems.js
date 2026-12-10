// 「今天它刷了」版面：来稿登记簿。左栏时间，中栏来稿（出处、标题、可展开摘要），右栏处理意见（去向印 + 理由 / 归进的变化）。
import { useEffect, useRef, useState } from 'preact/hooks';
import { safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { SearchInput } from '../../ui/SearchInput.js';
import {
  loadMoreItems, openShiftDetail, rescueItem, setFateFilter, setItemQuery, toggleExcerpt,
} from './actions.js';
import {
  FateStamp, KindGlyph, humanReason, itemOrigin, kindClass, num, timeParts,
} from './parts.js';

const OUT = html`<svg class="sig-out" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" /></svg>`;
const CHEV = html`<svg class="sig-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>`;

/**
 * 搜索框：文字在本地，停顿 220ms 后才写进筛选条件触发读取。
 * 输入框始终是同一个元素，列表怎么刷新焦点都不丢。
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

function Note({ item }) {
  const shift = item.shift || null;
  const shiftId = item.shiftId || shift?.id || '';
  const shiftTitle = item.shiftTitle || shift?.title || '';
  const canRescue = item.fate && item.fate !== 'shift';
  const reason = humanReason(item.reason);
  return html`
    <div class="sig-note">
      <div class="sig-note-h">
        ${item.rescued
          ? html`<${FateStamp} fate="rescued" label="已捞回 · 明早重筛" seal="捞" tip=${false} />`
          : html`<${FateStamp} fate=${item.fate} />`}
        ${canRescue ? html`
          <button type="button" class=${cx('sig-rescue', item.rescued && 'is-on')} aria-pressed=${item.rescued ? 'true' : 'false'}
            title=${item.rescued ? '放回原来的去向' : '觉得判错了：捞回来，明早重新筛'} onClick=${(e) => { e.stopPropagation(); rescueItem(item.id); }}>
            ${item.rescued ? '放回去' : '捞回来'}
          </button>
        ` : null}
      </div>
      ${item.fate === 'shift' && shiftId
        ? html`
          <button type="button" class=${cx('sig-note-to', kindClass(shift?.kind))} onClick=${(e) => { e.stopPropagation(); openShiftDetail(shiftId); }}>
            <${KindGlyph} kind=${shift?.kind} size=${9} /><span>${shiftTitle || '查看这个变化'}</span>
          </button>
        `
        : html`<p class="sig-note-rs">${item.rescued && reason ? `原判「${COPY_FATE[item.fate] || '略过'}」：${reason}` : reason || '没写理由'}</p>`}
    </div>
  `;
}
const COPY_FATE = { offtopic: '和你无关', weak: '分量不够', dup: '别处说过' };

function Row({ item, open }) {
  const o = itemOrigin(item);
  const t = timeParts(item.at);
  const hasSummary = Boolean(item.summary);
  const toggle = () => { if (hasSummary) toggleExcerpt(item.id); };
  return html`
    <div class=${cx('sig-row', open && 'is-open', item.rescued && 'is-rescued', item.fate !== 'shift' && 'is-dim')} onClick=${toggle}>
      <time class="sig-row-t">${t.hm}<small>${t.md}</small></time>
      <div class="sig-row-main">
        <div class="sig-row-meta">
          ${o.drop ? html`<span class="sig-drop">你丢的</span>` : html`<span>${o.src}</span>`}
          ${o.by ? html`<span class="sig-by">${o.by}</span>` : null}
          ${t.hm ? html`<span class="sig-mt">${t.md} ${t.hm}</span>` : null}
        </div>
        <h5 class="sig-row-title">
          <a href=${safeUrl(item.url)} target="_blank" rel="noopener noreferrer" onClick=${(e) => e.stopPropagation()}>${item.title}${OUT}</a>
        </h5>
        ${hasSummary ? html`
          <div class="sig-ex" aria-hidden=${open ? undefined : 'true'}><div><p>${item.summary}</p></div></div>
        ` : null}
      </div>
      <${Note} item=${item} />
      ${hasSummary ? html`
        <button type="button" class="sig-row-x" aria-expanded=${open ? 'true' : 'false'} aria-label=${open ? '收起摘要' : '展开摘要'}
          onClick=${(e) => { e.stopPropagation(); toggle(); }}>${CHEV}</button>
      ` : html`<span></span>`}
    </div>
  `;
}

export function ItemsTab({ funnel }) {
  const { fateFilter, openExcerpts, signalsData: sd } = slices.signals.value;
  const by = funnel.byFate || {};
  const filters = [
    ['all', '全部', funnel.scanned], ['shift', '归进变化', by.shift], ['offtopic', '和你无关', by.offtopic],
    ['weak', '分量不够', by.weak], ['dup', '别处说过', by.dup],
  ];
  return html`
    <div class="sig-reg-head">
      <div class="sig-pills" role="group" aria-label="按去向筛选">
        ${filters.map(([id, label, n]) => html`
          <button key=${id} type="button" class=${cx(fateFilter === id && 'is-on')} aria-pressed=${fateFilter === id ? 'true' : 'false'}
            onClick=${() => setFateFilter(id)}>${label} <b>${num(n)}</b></button>
        `)}
      </div>
      <div class="sig-search"><${ItemSearch} /></div>
    </div>
    <p class="sig-reg-note">每一条都有去处。点标题看原文，点一行展开摘要；觉得判错了，就捞回来。</p>
    <div class=${cx('sig-reg', sd.loading && 'is-busy')} aria-busy=${sd.loading ? 'true' : undefined}>
      <div class="sig-reg-cols" aria-hidden="true"><span>TIME</span><span>来稿</span><span>去向与理由</span><span></span></div>
      ${sd.items.length
        ? sd.items.map((it) => html`<${Row} key=${it.id} item=${it} open=${Boolean(openExcerpts[it.id])} />`)
        : html`<${EmptyState} kind=${sd.loading ? 'loading' : 'filtered'}
            title=${sd.loading ? '正在读取来稿…' : '没有符合当前条件的条目。'}
            body=${sd.loading ? '' : '换个去向，或清掉搜索词再看看。'} />`}
    </div>
    ${sd.items.length < sd.itemsTotal ? html`
      <div class="load-more-wrap">
        <${Button} size="sm" busy=${sd.loadingMore} busyLabel="正在加载…" onClick=${loadMoreItems}>加载更多（已显示 ${sd.items.length} / ${sd.itemsTotal}）</${Button}>
      </div>
    ` : null}
  `;
}
