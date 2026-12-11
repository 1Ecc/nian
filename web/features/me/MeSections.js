// 「我」页下半：七个方向（格子，圈越满越清楚）和你的牌面（能投入的 / 手里的牌 / 不碰的 / 现实限制）。
// 牌面全部就地改：加减小时、点某一天、直接敲数字；牌和条目点一下就地改字，× 删掉，「+」就地加一条。
import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { toEpochMs } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Svg } from '../../ui/Svg.js';
import {
  nudgeBudget, nudgeHours, openDimension, resetWeek, saveList, setAllowOverCap, setBudget, setHours, startConditionsChat, tapDay,
} from './actions.js';
import { ago, clarity, DAY_MAX, slotsFor, stepSize, weekOf, WEEKDAYS } from './portrait.js';

const RING = 2 * Math.PI * 10;
const ICON = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  hand: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 6V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-5"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/>',
  wall: '<path d="M3 6h18M3 12h18M3 18h18M8 6v6M16 6v6M12 12v6"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
};

function MiniRing({ value }) {
  return html`
    <svg class="me-mini-ring" viewBox="0 0 26 26" aria-hidden="true">
      <circle class="bg" cx="13" cy="13" r="10" />
      <circle class="fg" cx="13" cy="13" r="10" stroke-dasharray=${RING} stroke-dashoffset=${RING * (1 - value / 4)} />
    </svg>
  `;
}

/** 点亮过的在前（最近更新的在前），没聊过的按固定顺序排后面。 */
function sortedDims(me) {
  const rows = COPY.dimensions.map((meta, idx) => ({
    meta, idx,
    data: (me.dimensions || []).find((d) => d.id === meta.id) || { id: meta.id, lit: false, updatedAt: null, summary: '', goals: [], timeline: [] },
  }));
  const lit = rows.filter((r) => r.data.lit).sort((a, b) => toEpochMs(b.data.updatedAt) - toEpochMs(a.data.updatedAt) || a.idx - b.idx);
  return [...lit, ...rows.filter((r) => !r.data.lit)];
}

export function DirectionGrid({ me, authenticated }) {
  const { drawer, justLitDimId } = slices.me.value;
  const rows = sortedDims(me);
  const unlit = rows.filter((r) => !r.data.lit).length;
  return html`
    <section class="me-section" aria-label="七个方向">
      <div class="me-sec-head">
        <h2 class="me-sec-title">七个方向 <small>圈越满，小念越懂这块</small></h2>
        ${unlit ? html`<span class="me-sec-note">还有 ${unlit} 个没聊过</span>` : null}
      </div>
      <div class="me-grid">
        ${rows.map(({ meta, data }) => {
          const on = authenticated && drawer?.mode === 'dim' && drawer.dimId === meta.id;
          return html`
            <button key=${meta.id} type="button" class=${cx('me-tile', data.lit ? 'is-lit' : 'is-empty', justLitDimId === meta.id && 'just-lit', on && 'is-on')}
              onClick=${() => openDimension(meta.id)} aria-label=${`${meta.name}${data.lit ? '' : '，还没聊过'}`}>
              <span class="me-tile-top">
                <span class="me-tile-ic"><${Svg} paths=${meta.icon} stroke=${1.65} /></span>
                ${data.lit ? html`<${MiniRing} value=${clarity(data)} />` : html`<span class="me-tile-plus" aria-hidden="true">+</span>`}
              </span>
              <span class="me-tile-name">${meta.name}</span>
              <span class="me-tile-sum">${data.lit ? data.summary || '聊过了，点开看看小念记下了什么。' : '还没聊过。点一下，30 秒聊三句。'}</span>
              ${data.lit ? html`<span class="me-tile-foot">
                ${data.goals?.length ? html`<span>目标 ${data.goals.length}</span>` : null}
                ${data.updatedAt ? html`<span>${ago(data.updatedAt)}更新</span>` : null}
              </span>` : null}
            </button>
          `;
        })}
      </div>
    </section>
  `;
}

/* ---------- 你的牌面 ---------- */

function Stepper({ label, onMinus, onPlus, disabled }) {
  return html`
    <span class="me-step" role="group" aria-label=${label}>
      <button type="button" onClick=${onMinus} disabled=${disabled} aria-label=${`${label}减少`}>−</button>
      <button type="button" onClick=${onPlus} disabled=${disabled} aria-label=${`${label}增加`}>+</button>
    </span>
  `;
}

/** 看起来是一个大数字，点一下就能直接敲。 */
function NumberField({ value, label, prefix = '', onCommit, disabled, class: className }) {
  const [draft, setDraft] = useState(null);
  const commit = () => {
    if (draft == null) return;
    const v = Number(draft);
    setDraft(null);
    if (Number.isFinite(v) && v !== value) onCommit(v);
  };
  return html`
    <label class=${cx('me-num', className)}>
      ${prefix ? html`<span aria-hidden="true">${prefix}</span>` : null}
      <input type="number" inputmode="decimal" aria-label=${label} disabled=${disabled}
        value=${draft ?? (value || '')} placeholder="—"
        onFocus=${(e) => { setDraft(String(value || '')); e.currentTarget.select(); }}
        onInput=${(e) => setDraft(e.currentTarget.value)}
        onBlur=${commit}
        onKeyDown=${(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }} />
    </label>
  `;
}

/** 一周七天的柱子：高度写在 SVG 属性上；点一天加 1 小时，满 6 小时再点归零。 */
function WeekBars({ days, disabled }) {
  return html`
    <div class="me-week" role="group" aria-label="一周怎么拆：点一天加 1 小时">
      ${days.map((h, i) => {
        const fill = Math.min(1, h / DAY_MAX) * 60;
        return html`
          <button key=${i} type="button" class=${cx('me-day', h > 0 && 'has')} disabled=${disabled} onClick=${() => tapDay(i)}
            aria-label=${`周${WEEKDAYS[i]} ${h} 小时，点一下${h >= DAY_MAX ? '清零' : '加 1 小时'}`}>
            <svg viewBox="0 0 20 60" preserveAspectRatio="none" aria-hidden="true">
              <rect class="bg" x="0" y="0" width="20" height="60" rx="4" />
              ${fill ? html`<rect class="fg" x="0" y=${60 - fill} width="20" height=${fill} />` : null}
            </svg>
            <span class="me-day-h">${h ? `${h}h` : ''}</span>
            <span class="me-day-n">${WEEKDAYS[i]}</span>
          </button>`;
      })}
    </div>
  `;
}

function InvestCard({ c, editable, focused }) {
  const invest = c.invest || {};
  const hours = Number(invest.hoursPerWeek) || 0;
  const budget = Number(invest.budgetPerMonth) || 0;
  const { days, custom } = weekOf(invest);
  const slots = slotsFor(hours);
  const step = stepSize(days);
  return html`
    <div id="me-hand-invest" class=${cx('me-cc', 'me-cc-time', focused && 'is-focus')}>
      <div class="me-cc-h"><h3><${Svg} paths=${ICON.clock} />能投入的</h3><span>小念按这个拆试做步骤</span></div>
      <div class="me-big">
        <span class="me-big-n">
          <${NumberField} value=${hours} label="每周能投入的小时" disabled=${!editable} onCommit=${setHours} />
          <small>小时 / 周</small>
        </span>
        <${Stepper} label="每周小时" disabled=${!editable} onMinus=${() => nudgeHours(-1)} onPlus=${() => nudgeHours(1)} />
      </div>
      <${WeekBars} days=${days} disabled=${!editable} />
      <p class="me-week-hint">${custom
        ? html`按你拆的来。<button type="button" class="me-link" disabled=${!editable} onClick=${resetWeek}>改回自动分</button>`
        : '点某一天加 1 小时，按你的实际作息拆。'}</p>
      <p class="me-consq"><${Svg} paths=${ICON.spark} />${hours
        ? html`<span>够同时开 <b>${slots}</b> 个试做${step ? html`，每步按 <b>${step}</b> 拆` : null}</span>`
        : html`<span>还没填。填了之后，小念会按它拆每一步要花的时间。</span>`}</p>
      <label class="me-over">
        <input type="checkbox" checked=${Boolean(invest.allowOverCap)} disabled=${!editable} onChange=${(e) => setAllowOverCap(e.currentTarget.checked)} />
        <span><b>在试满了也让我开新的</b><small>不按上限拦你，卡上只提醒一句</small></span>
      </label>
      <div class="me-budget">
        <span>每月愿意为尝试花</span>
        <span class="me-budget-v">
          <${NumberField} value=${budget} prefix="¥" label="每月愿意花的钱" class="is-budget" disabled=${!editable} onCommit=${setBudget} />
          <${Stepper} label="每月预算" disabled=${!editable} onMinus=${() => nudgeBudget(-100)} onPlus=${() => nudgeBudget(100)} />
        </span>
      </div>
    </div>
  `;
}

/** 就地改一条：回车存，Esc 或点别处（没改动）收起；清空再存等于删掉。 */
function InlineInput({ initial = '', placeholder, onSave, onCancel, class: className }) {
  const [text, setText] = useState(initial);
  const ref = useRef(null);
  const cancelled = useRef(false);
  useEffect(() => { ref.current?.focus(); }, []);
  const done = () => {
    if (cancelled.current) return undefined;
    const v = text.trim();
    if (v === initial.trim()) return onCancel();
    return onSave(v);
  };
  return html`
    <input ref=${ref} class=${cx('me-inline', className)} value=${text} placeholder=${placeholder} maxlength="200" aria-label=${placeholder}
      onInput=${(e) => setText(e.currentTarget.value)}
      onBlur=${done}
      onKeyDown=${(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelled.current = true; onCancel(); }
      }} />
  `;
}

/** 一列可就地增删改的条目。renderItem 负责不在改时的样子。 */
function useListEditor(key, items) {
  const [editing, setEditing] = useState(null); // 下标或 'new'
  const save = (index, text) => {
    setEditing(null);
    const next = [...items];
    if (index === 'new') { if (text) next.push({ text }); else return; }
    else if (!text) next.splice(index, 1);
    else next[index] = { text }; // 改过字就是你的了，不再算小念归纳
    saveList(key, next);
  };
  const remove = (index) => saveList(key, items.filter((_, i) => i !== index));
  return { editing, setEditing, save, remove };
}

function HaveCard({ items, editable, focused }) {
  const ed = useListEditor('have', items);
  return html`
    <div id="me-hand-have" class=${cx('me-cc', focused && 'is-focus')}>
      <div class="me-cc-h"><h3><${Svg} paths=${ICON.hand} />手里的牌</h3><span>${items.length} 张</span></div>
      <div class="me-cards">
        ${items.map((x, i) => ed.editing === i
          ? html`<span key=${`e${i}`} class="me-pc is-editing"><${InlineInput} initial=${x.text} placeholder="这张牌写什么" onSave=${(v) => ed.save(i, v)} onCancel=${() => ed.setEditing(null)} /></span>`
          : html`
            <span key=${`${i}-${x.text}`} class="me-pc">
              <button type="button" class="me-pc-t" disabled=${!editable} onClick=${() => ed.setEditing(i)} aria-label=${`改「${x.text}」`}>${x.text}${x.fromAuto ? html`<em>小念归纳</em>` : null}</button>
              ${editable ? html`<button type="button" class="me-x" aria-label=${`拿掉「${x.text}」`} onClick=${() => ed.remove(i)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
            </span>`)}
        ${ed.editing === 'new'
          ? html`<span class="me-pc is-editing"><${InlineInput} placeholder="又多了什么牌？" onSave=${(v) => ed.save('new', v)} onCancel=${() => ed.setEditing(null)} /></span>`
          : editable ? html`<button type="button" class="me-pc is-add" onClick=${() => ed.setEditing('new')}>+ 一张</button>` : null}
      </div>
      ${!items.length && ed.editing !== 'new' ? html`<p class="me-cc-empty">比如你会的手艺、做过的作品、认识的人。</p>` : null}
    </div>
  `;
}

function WontList({ items, editable, max }) {
  const ed = useListEditor('wont', items);
  const hasCounts = items.some((x) => typeof x.blocked === 'number');
  return html`
    <div class="me-wall">
      ${items.map((x, i) => {
        const n = Number(x.blocked) || 0;
        return html`
          <div key=${`${i}-${x.text}`} class=${cx('me-wl', !hasCounts && 'no-count')}>
            ${ed.editing === i
              ? html`<${InlineInput} initial=${x.text} placeholder="不碰什么" onSave=${(v) => ed.save(i, v)} onCancel=${() => ed.setEditing(null)} />`
              : html`<button type="button" class="me-wl-t" disabled=${!editable} onClick=${() => ed.setEditing(i)} aria-label=${`改「${x.text}」`}>${x.text}${x.fromAuto ? html`<sup>小念补</sup>` : null}</button>`}
            ${hasCounts ? html`<span class="me-wl-n">挡 ${n}</span>` : null}
            ${editable && ed.editing !== i ? html`<button type="button" class="me-x" aria-label=${`删掉「${x.text}」`} onClick=${() => ed.remove(i)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
            ${hasCounts ? html`<svg class="me-wl-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
              <rect class="bg" x="0" y="0" width="100" height="4" rx="2" />
              ${n ? html`<rect class="fg" x="0" y="0" width=${max ? (n / max) * 100 : 0} height="4" rx="2" />` : null}
            </svg>` : null}
          </div>`;
      })}
      ${ed.editing === 'new'
        ? html`<div class="me-wl no-count"><${InlineInput} placeholder="比如：不露脸口播" onSave=${(v) => ed.save('new', v)} onCancel=${() => ed.setEditing(null)} /></div>`
        : editable ? html`<button type="button" class="me-add-row" onClick=${() => ed.setEditing('new')}>+ 加一条</button>` : null}
      ${!items.length && ed.editing !== 'new' ? html`<p class="me-cc-empty">写下不想碰的，小念挑卡时直接挡掉。</p>` : null}
    </div>
  `;
}

function LimitList({ items, editable }) {
  const ed = useListEditor('limits', items);
  return html`
    <div class="me-lim">
      ${items.map((x, i) => html`
        <div key=${`${i}-${x.text}`} class="me-lim-i">
          <${Svg} paths=${ICON.chev} />
          ${ed.editing === i
            ? html`<${InlineInput} initial=${x.text} placeholder="什么限制" onSave=${(v) => ed.save(i, v)} onCancel=${() => ed.setEditing(null)} />`
            : html`<button type="button" class="me-lim-t" disabled=${!editable} onClick=${() => ed.setEditing(i)} aria-label=${`改「${x.text}」`}>${x.text}</button>`}
          ${editable && ed.editing !== i ? html`<button type="button" class="me-x" aria-label=${`删掉「${x.text}」`} onClick=${() => ed.remove(i)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
        </div>`)}
      ${ed.editing === 'new'
        ? html`<div class="me-lim-i"><${Svg} paths=${ICON.chev} /><${InlineInput} placeholder="比如：工作日晚上精力有限" onSave=${(v) => ed.save('new', v)} onCancel=${() => ed.setEditing(null)} /></div>`
        : editable ? html`<button type="button" class="me-add-row" onClick=${() => ed.setEditing('new')}>+ 加一条</button>` : null}
      ${!items.length && ed.editing !== 'new' ? html`<p class="me-cc-empty">比如「工作日晚上精力有限」。</p>` : null}
    </div>
  `;
}

export function HandSection({ me, authenticated }) {
  const c = me.conditions || { invest: {}, have: [], wont: [], limits: [] };
  const { drawer, handFocus } = slices.me.value;
  const chatting = authenticated && drawer?.mode === 'cond';
  const wont = c.wont || [];
  const max = Math.max(0, ...wont.map((x) => Number(x.blocked) || 0));
  const week = me.stats?.blockedWeek ?? (wont.some((x) => typeof x.blocked === 'number') ? wont.reduce((s, x) => s + (Number(x.blocked) || 0), 0) : null);
  return html`
    <section class="me-section" aria-label="你的牌面">
      <div class="me-sec-head">
        <h2 class="me-sec-title">你的牌面 <small>写卡时一张张对着看，点哪改哪</small></h2>
        ${authenticated ? html`<button type="button" class=${cx('me-link', chatting && 'is-active')} onClick=${startConditionsChat}>跟小念聊聊更新</button>` : null}
      </div>
      <div class="me-hand">
        <${InvestCard} c=${c} editable=${authenticated} focused=${handFocus === 'invest'} />
        <${HaveCard} items=${c.have || []} editable=${authenticated} focused=${handFocus === 'have'} />
        <div class="me-cc me-cc-wall">
          <div id="me-hand-wont" class=${cx('me-wall-col', handFocus === 'wont' && 'is-focus')}>
            <div class="me-cc-h"><h3><${Svg} paths=${ICON.shield} />不碰的</h3>${week ? html`<span>本周替你挡掉 ${week} 条</span>` : null}</div>
            <${WontList} items=${wont} editable=${authenticated} max=${max} />
          </div>
          <div id="me-hand-limits" class=${cx('me-wall-col', handFocus === 'limits' && 'is-focus')}>
            <div class="me-cc-h"><h3><${Svg} paths=${ICON.wall} />现实限制</h3></div>
            <${LimitList} items=${c.limits || []} editable=${authenticated} />
          </div>
        </div>
      </div>
    </section>
  `;
}
