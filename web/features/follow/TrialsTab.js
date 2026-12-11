import { computeEnergySummary } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { RunEmptyState } from '../shared/RunEmptyState.js';
import { clearCalFilter, setFollowTab, setWeek } from './actions.js';
import {
  calendarItems, dateOf, inkByDay, layoutWeek, matchesFilter, monthOf, mondayOf, overlapsWeek, weekRange,
} from './calendar.js';
import { useIntro } from './hooks.js';
import { TrialLeaf } from './TrialLeaf.js';
import { WeekCalendar } from './WeekCalendar.js';

const md = (day) => `${monthOf(day)} 月 ${dateOf(day)} 日`;

function Scope({ filter, items, isThis, ws, shownCount, finCount }) {
  let text;
  if (filter?.type === 'day') text = html`只看 <strong>${md(filter.day)}</strong> 那天在做的 · ${shownCount + finCount} 件`;
  else if (filter) text = html`只看《<strong>${items.find((x) => x.id === filter.id)?.title || ''}</strong>》`;
  else if (isThis) text = html`本周在试 <strong class="tabular">${shownCount}</strong> 件`;
  else text = html`${md(ws)} 这一周：${shownCount ? html`还在试 <strong class="tabular">${shownCount}</strong> 件，` : null}收尾 <strong class="tabular">${finCount}</strong> 件`;
  return html`
    <div class="fl-scope" aria-live="polite">
      <span>${text}</span>
      ${filter
        ? html`<button type="button" class="fl-clear" onClick=${clearCalFilter}>看全部</button>`
        : isThis ? null : html`<button type="button" class="fl-clear" onClick=${() => setWeek(null)}>回到本周</button>`}
    </div>
  `;
}

function DoneRows({ list }) {
  return html`
    <ul class="fl-done-rows" aria-label="这一周收尾的事">
      ${list.map((x) => html`
        <li key=${x.id}>
          <span class=${cx('fl-mini-seal', x.result === 'win' ? 'v-win' : 'v-try')} aria-hidden="true">${x.result === 'win' ? '成' : '止'}</span>
          <div><strong>${x.title}</strong><p>${x.result === 'win' ? '成了，记进了战绩' : '按止损线停掉了'}</p></div>
          <time class="tabular">${x.startDay.slice(5)} → ${x.endDay.slice(5)}</time>
        </li>
      `)}
      <li class="fl-done-more"><button type="button" class="fl-link" onClick=${() => setFollowTab('ledger')}>去「战绩」看复盘 →</button></li>
    </ul>
  `;
}

export function TrialsTab() {
  const server = slices.server.value;
  const { week, calFilter } = slices.follow.value;
  const introRef = useIntro();
  const f = server.follow || {};
  const today = server.today?.day || server.day || new Date().toISOString().slice(0, 10);
  const trials = (f.trials || []).filter((t) => !t.result);
  if (!trials.length && !(f.history || []).length) {
    return html`<div class="fl-empty"><${RunEmptyState} scope="follow" /></div>`;
  }
  const items = calendarItems(f, today);
  const range = weekRange(items, today);
  const ws = week && week >= range.min && week <= range.max ? mondayOf(week) : range.thisWeek;
  const isThis = ws === range.thisWeek;
  const layout = layoutWeek(items, ws);
  const inWeek = items.filter((x) => overlapsWeek(x, ws));
  const filter = calFilter && (calFilter.type === 'day' || inWeek.some((x) => x.id === calFilter.id)) ? calFilter : null;
  const liveIds = new Set(inWeek.filter((x) => x.live && matchesFilter(x, filter)).map((x) => x.id));
  const shown = trials.filter((t) => liveIds.has(t.id)).sort((a, b) => Number(Boolean(b.due)) - Number(Boolean(a.due)));
  const fin = inWeek.filter((x) => !x.live && matchesFilter(x, filter));
  const energy = computeEnergySummary(server);
  const pastSummary = ws > range.thisWeek
    ? `这一周还在做的 ${inWeek.length} 件`
    : `这一周做了 ${inWeek.length} 件 · 成 ${inWeek.filter((x) => x.result === 'win').length} · 止 ${inWeek.filter((x) => x.result === 'stop').length}`;
  const order = new Map(trials.map((t, i) => [t.id, i + 1]));
  return html`
    <div ref=${introRef} class="fl-try is-intro">
      ${trials.length ? null : html`<div class="fl-empty fl-empty-top"><${RunEmptyState} scope="follow" /></div>`}
      <${WeekCalendar}
        ws=${ws} today=${today} range=${range} layout=${layout} ink=${inkByDay(f, today)} filter=${filter}
        energy=${{ used: energy.usedHours, budget: energy.budget }} pastSummary=${pastSummary}
      />
      <${Scope} filter=${filter} items=${inWeek} isThis=${isThis} ws=${ws} shownCount=${shown.length} finCount=${fin.length} />
      ${fin.length ? html`<${DoneRows} key=${`fin-${ws}`} list=${fin} />` : null}
      ${shown.length
        ? html`<div key=${`list-${ws}`} class="fl-leaves">${shown.map((t) => html`<${TrialLeaf} key=${t.id} trial=${t} no=${order.get(t.id)} flash=${filter?.type === 'item' && filter.id === t.id} />`)}</div>`
        : fin.length || !trials.length ? null : html`<p class="fl-empty-line">${filter ? '那天没有在做的事。' : '这一周没有在试的事。'}</p>`}
    </div>
  `;
}
