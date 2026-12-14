import { cx, html } from '../../core/html.js';
import { Svg } from '../../ui/Svg.js';
import { setWeek, toggleCalFilter } from './actions.js';
import { WEEKDAYS, addDays, dateOf, matchesFilter, weekTitle } from './calendar.js';
import { useCssVar } from './hooks.js';

const PREV = '<path d="m15 6-6 6 6 6"/>';
const NEXT = '<path d="m9 6 6 6-6 6"/>';

const short = (day) => `${dateOf(day)} 日`;

function Bar({ bar, filter }) {
  const pct = bar.live && bar.total ? `${Math.round((bar.done / bar.total) * 100)}%` : '0%';
  const ref = useCssVar('--p', pct);
  const end = bar.live ? (bar.due ? '今天验收' : `${short(bar.endDay)}验收`) : `${short(bar.endDay)}收尾`;
  const label = `${bar.title} · ${bar.startDay.slice(5)} → ${bar.endDay.slice(5)}${bar.live ? `，做了 ${bar.done}/${bar.total} 步` : bar.result === 'win' ? '，成了' : '，停掉了'}`;
  const selected = filter?.type === 'item' && filter.id === bar.id;
  return html`
    <button
      ref=${ref}
      type="button"
      class=${cx('fl-bar', `fl-cs-${bar.colStart}`, `fl-ce-${bar.colEnd}`, `fl-row-${bar.lane + 3}`,
        bar.due && 'is-due', !bar.live && 'is-done', bar.contLeft && 'cont-l', bar.contRight && 'cont-r',
        matchesFilter(bar, filter) && 'is-hit', selected && 'is-sel')}
      aria-label=${`只看《${label}》`}
      aria-pressed=${selected ? 'true' : 'false'}
      title=${label}
      onClick=${() => toggleCalFilter({ type: 'item', id: bar.id })}
    >
      ${bar.live ? null : html`<span class=${cx('fl-mini-seal', bar.result === 'win' ? 'v-win' : 'v-try')} aria-hidden="true">${bar.result === 'win' ? '成' : '止'}</span>`}
      <span class="fl-bar-t">${bar.contLeft ? `← ${short(bar.startDay)}起 · ` : ''}${bar.title}</span>
      <em class="fl-bar-end">${end}${bar.contRight ? ' →' : ''}</em>
    </button>
  `;
}

function Energy({ used, budget }) {
  if (budget == null) return html`<span class="fl-energy">已排 <b class="tabular">${used}h</b> · <a href="#/me">补充每周时间</a></span>`;
  const full = used >= budget;
  return html`
    <span class=${cx('fl-energy', full && 'is-full')}>
      已排 <b class="tabular">${used}h</b> / ${budget}h
      <progress class="fl-meter" max=${budget || 1} value=${Math.min(used, budget)} aria-label="这周已排的时间"></progress>
      ${full ? '排满了' : `还余 ${+(budget - used).toFixed(1)}h`}
    </span>
  `;
}

/**
 * 在试顶部的周历：能前后翻周；跨周的事两头是虚线边；不重叠的事共用一行；
 * 点日期 = 只看那天在做的，点横条 = 只看这一件。
 */
export function WeekCalendar({ ws, today, range, layout, ink, filter, energy, pastSummary }) {
  const { bars, hidden, lanes } = layout;
  const isThis = ws === range.thisWeek;
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  return html`
    <section class="fl-week" aria-label="在试周历">
      <div class="fl-week-head">
        <div class="fl-wnav">
          <button type="button" class="fl-arr" aria-label="上一周" disabled=${ws <= range.min} onClick=${() => setWeek(addDays(ws, -7))}><${Svg} paths=${PREV} stroke=${1.8} /></button>
          <h3 class="fl-week-title">${weekTitle(ws)}${isThis ? html`<small>本周</small>` : null}</h3>
          <button type="button" class="fl-arr" aria-label="下一周" disabled=${ws >= range.max} onClick=${() => setWeek(addDays(ws, 7))}><${Svg} paths=${NEXT} stroke=${1.8} /></button>
          ${isThis ? null : html`<button type="button" class="fl-today-btn" onClick=${() => setWeek(null)}>回到本周</button>`}
        </div>
        ${isThis ? html`<${Energy} used=${energy.used} budget=${energy.budget} />` : html`<span class="fl-energy">${pastSummary}</span>`}
      </div>
      <div key=${ws} class=${cx('fl-wk', filter && 'has-filter', `fl-rows-${lanes + (hidden ? 1 : 0)}`)}>
        <div class="fl-wk-cols" aria-hidden="true">
          ${days.map((d) => html`<span key=${d} class=${cx('fl-wk-col', d === today && 'is-today', filter?.type === 'day' && filter.day === d && 'is-sel')}></span>`)}
        </div>
        ${days.map((d, i) => html`
          <button key=${`d-${d}`} type="button"
            class=${cx('fl-day', `fl-cs-${i + 1}`, d === today && 'is-today', d > today && 'is-future')}
            aria-label=${`只看 ${d.slice(5)} 那天在做的`}
            aria-pressed=${filter?.type === 'day' && filter.day === d ? 'true' : 'false'}
            onClick=${() => toggleCalFilter({ type: 'day', day: d })}
          >${WEEKDAYS[i]}<b>${dateOf(d)}</b></button>
        `)}
        ${days.map((d, i) => html`
          <span key=${`i-${d}`} class=${cx('fl-ink-dots', `fl-cs-${i + 1}`)} aria-hidden="true">
            ${Array.from({ length: d <= today ? ink[d] || 0 : 0 }, (_, k) => html`<i key=${k}></i>`)}
          </span>
        `)}
        ${bars.map((b) => html`<${Bar} key=${b.id} bar=${b} filter=${filter} />`)}
        ${hidden ? html`<span class=${cx('fl-wk-more', `fl-row-${lanes + 3}`)}>还有 ${hidden} 件，点日期只看那天的</span>` : null}
        ${bars.length ? null : html`<span class="fl-wk-empty fl-row-3">这一周没有在试的事</span>`}
      </div>
      <div class="fl-week-foot">
        <span><i aria-hidden="true"></i>那天记过几笔</span>
        <span class="fl-week-tip">点日期：只看那天在做的 · 点横条：只看这一件 · 虚线边：跨到别的周</span>
      </div>
    </section>
  `;
}
