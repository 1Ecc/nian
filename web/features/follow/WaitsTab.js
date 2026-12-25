import { useState } from 'preact/hooks';
import { formatAt } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { FilterBar } from '../../ui/FilterBar.js';
import { SearchInput } from '../../ui/SearchInput.js';
import { loadSnap, openDetail, openWish, setWaitFilter, setWaitQuery } from './actions.js';
import { buildWaitRows, filterWaitRows } from './records.js';
import { Label } from './TrialLeaf.js';

/** 便签上的「当初为什么等」：读当初那张卡的「因为」和它的建议；自己种下的念头就写当时记的条件。 */
function Origin({ wait }) {
  const snap = slices.follow.value.snaps[`wait:${wait.id}`];
  if (wait.origin === 'wish') {
    return html`<div class="fl-orig-in"><span>你种下时写的：还在等「${wait.waitFor}」</span></div>`;
  }
  if (!snap || snap.loading) return html`<div class="fl-orig-in"><span class="fl-faint">正在翻出当初那张卡…</span></div>`;
  const card = snap.data;
  if (!card) return html`<div class="fl-orig-in"><span>当初定下的触发时机：${wait.waitFor}</span></div>`;
  return html`
    <div class="fl-orig-in">
      ${card.hook ? html`<span>${card.hook}</span>` : null}
      ${card.suggestWhy ? html`<span><b>再等等</b> · ${card.suggestWhy}</span>` : null}
      <span class="fl-faint">触发时机：${wait.waitFor}</span>
    </div>
  `;
}

function Slip({ wait }) {
  const [open, setOpen] = useState(false);
  const ready = wait.readyItems || [];
  const missing = wait.missingItems || [];
  const toggle = () => {
    if (!open && wait.origin !== 'wish') loadSnap('wait', wait.id);
    setOpen(!open);
  };
  const scanned = wait.lastChecked ? formatAt(wait.lastChecked) : '';
  return html`
    <article class=${cx('fl-slip', wait.hit && 'is-hot')} aria-label=${wait.title}>
      <div class="fl-slip-k">
        <span>${wait.origin === 'wish' ? html`<${Label} en="WISH">我种下的</${Label}>` : html`<${Label} en="WATCH">小念在盯</${Label}>`}</span>
        ${wait.hit ? html`<span class="fl-hot-tag">条件齐了</span>` : null}
      </div>
      <h3 class="fl-slip-t">${wait.title}</h3>
      <ul class="fl-conds">
        ${missing.map((m, i) => html`<li key=${`m-${i}-${m}`}>还差：${m}</li>`)}
        ${ready.map((m, i) => html`<li key=${`r-${i}-${m}`} class="is-ok">${m}</li>`)}
        ${missing.length || ready.length ? null : html`<li>还在等：${wait.waitFor}</li>`}
      </ul>
      ${wait.hit ? html`<p class="fl-hot-box">条件齐了，已经叫醒回「今日」，明早的卡里会有它。</p>` : null}
      <div class="fl-slip-acts">
        <button type="button" class=${cx('fl-orig-btn', open && 'is-on')} aria-expanded=${open ? 'true' : 'false'} onClick=${toggle}>
          <span class="fl-chev" aria-hidden="true">›</span>${wait.origin === 'wish' ? '你种下时写的' : '当初为什么等'}
        </button>
        <button type="button" class="fl-link" onClick=${() => openDetail('wait', wait.id)}>改条件 ›</button>
      </div>
      <div class=${cx('fl-orig', open && 'is-on')}><div>${open ? html`<${Origin} wait=${wait} />` : null}</div></div>
      <div class="fl-slip-foot">
        <span>已等 ${wait.sinceDays || 0} 天 · 已备 ${ready.length}/${ready.length + missing.length}</span>
        <span class="fl-postmark" aria-label=${scanned ? `上次扫描 ${scanned}` : '还没扫过'}>${scanned ? html`${scanned.replace('-', '·')}<br />扫过` : html`待<br />扫描`}</span>
      </div>
    </article>
  `;
}

function DropSlip({ row }) {
  return html`
    <article class="fl-slip is-drop" aria-label=${row.title}>
      <div class="fl-slip-k"><span><${Label} en="DROP">随手丢的</${Label}></span><span>${row.meta.replace('随手丢的 · ', '')}</span></div>
      <h3 class="fl-slip-t">${row.title}</h3>
      <p class="fl-faint">${row.sub}</p>
    </article>
  `;
}

export function WaitsTab() {
  const server = slices.server.value;
  const { waitFilter, waitQuery } = slices.follow.value;
  const waits = server.follow?.waits || [];
  const rows = buildWaitRows(server);
  const count = (cat) => rows.filter((r) => r.cat === cat).length;
  const visible = filterWaitRows(rows, waitFilter, waitQuery);
  const filters = [
    { id: 'all', label: '全部', count: rows.length },
    { id: 'watch', label: '小念在盯', count: count('watch') },
    { id: 'wish', label: '我种下的', count: count('wish') },
    { id: 'drop', label: '随手丢的', count: count('drop') },
  ];
  const showAdd = !waitQuery.trim() && (waitFilter === 'all' || waitFilter === 'wish');
  return html`
    <div class="fl-toolbar">
      <${FilterBar} label="按来源筛选" items=${filters} value=${waitFilter} onChange=${setWaitFilter} />
      <div class="fl-toolbar-right">
        <${SearchInput} label="搜念头或条件" placeholder="搜念头或条件…" value=${waitQuery} onInput=${setWaitQuery} />
        <span class="fl-radar-k"><span class="fl-radar" aria-hidden="true"></span>${slices.server.value.llm?.live ? '每天替你扫一轮' : '接上模型后每天替你扫一轮'}</span>
      </div>
    </div>
    ${visible.length || showAdd
      ? html`
        <div class="fl-slips">
          ${visible.map((r) => (r.kind === 'wait'
            ? html`<${Slip} key=${`w-${r.id}`} wait=${waits.find((w) => w.id === r.id)} />`
            : html`<${DropSlip} key=${`d-${r.id}`} row=${r} />`))}
          ${showAdd ? html`
            <button type="button" class="fl-slip is-add" onClick=${openWish}>
              <strong>+ 种一个念头</strong>
              <span>写下想做的事、还差什么，小念替你每天盯着</span>
            </button>
          ` : null}
        </div>`
      : html`<${EmptyState} kind="filtered" title=${waitQuery.trim() ? '没有搜到匹配的念头。' : '这一类下暂时没有在等的事。'}
          body=${rows.length ? '换个分类或清掉搜索词看看。' : '点“种一个念头”，写清楚缺哪块积木，小念替你盯着。'} />`}
  `;
}
