// 「你的牌面」（ADR-0019）：能投入的 / 手里的牌 / 不碰的 / 现实限制。每一条都是一条记忆，全部就地改：
// 加减小时、点某一天、直接敲数字；条目点一下改字、× 拿掉（可在修改记录里撤销）、「+」就地加一条。
// 不碰的每条有「绝不 / 尽量不」：绝不碰到就挡，尽量不只往后排。现实限制可以写到哪天为止。
import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Svg } from '../../ui/Svg.js';
import { chatAbout, addFactText, clearHandEdit, dropFact, editFactText, nudgeBudget, nudgeHours, resetWeek, setAllowOverCap, setBudget, setFactKind, setFactUntil, setHours, tapDay } from './actions.js';
import { DAY_MAX, WEEKDAYS, handOf, slotsFor, stepSize, weekOf } from './portrait.js';
import { MEMORY_KINDS, dayText } from '../memory/model.js';
import { Seg } from '../memory/Seg.js';

export const ICON = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  hand: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 6V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-5"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/>',
  wall: '<path d="M3 6h18M3 12h18M3 18h18M8 6v6M16 6v6M12 12v6"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
};

/* ---------- 小部件 ---------- */

function Stepper({ label, onMinus, onPlus, disabled }) {
  return html`
    <span class="me-step" role="group" aria-label=${label}>
      <button type="button" onClick=${onMinus} disabled=${disabled} aria-label=${`${label}减少`}>−</button>
      <button type="button" onClick=${onPlus} disabled=${disabled} aria-label=${`${label}增加`}>+</button>
    </span>
  `;
}

/** 看起来是一个大数字，点一下就能直接敲。清空是「还没说」（null），0 就是 0。 */
function NumberField({ value, label, prefix = '', onCommit, disabled, class: className }) {
  const [draft, setDraft] = useState(null);
  const shown = value == null ? '' : String(value);
  const commit = () => {
    if (draft == null) return;
    const raw = draft.trim();
    setDraft(null);
    if (raw === shown) return;
    if (!raw) { onCommit(null); return; }
    const v = Number(raw);
    if (Number.isFinite(v) && v >= 0) onCommit(v);
  };
  return html`
    <label class=${cx('me-num', className)}>
      ${prefix ? html`<span aria-hidden="true">${prefix}</span>` : null}
      <input type="number" inputmode="decimal" min="0" aria-label=${label} disabled=${disabled}
        value=${draft ?? shown} placeholder="—"
        onFocus=${(e) => { setDraft(shown); e.currentTarget.select(); }}
        onInput=${(e) => setDraft(e.currentTarget.value)}
        onBlur=${commit}
        onKeyDown=${(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }} />
    </label>
  `;
}

/** 就地改一条：回车存，Esc 或点别处（没改动）收起；清空再存等于拿掉。 */
export function InlineInput({ initial = '', placeholder, onSave, onCancel, class: className, max = 200 }) {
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
    <input ref=${ref} class=${cx('me-inline', className)} value=${text} placeholder=${placeholder} maxlength=${max} aria-label=${placeholder}
      onInput=${(e) => setText(e.currentTarget.value)}
      onBlur=${done}
      onKeyDown=${(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelled.current = true; onCancel(); }
      }} />
  `;
}

/**
 * 一列可就地增删改的记忆：editing 是正在改的 id 或 'new'。
 * 人设卡上点「去牌面上改」会带着 handEdit 过来，这一列就直接进入改字。
 */
export function useFactList(key, { kind, intentId = null }) {
  const { handEdit } = slices.me.value;
  const [editing, setEditing] = useState(null);
  useEffect(() => {
    if (handEdit?.key === key) { setEditing(handEdit.id); clearHandEdit(); }
  }, [handEdit?.key, handEdit?.id]);
  const save = async (fact, text) => {
    setEditing(null);
    if (!fact) { if (text) await addFactText(kind, text, intentId); return; }
    if (!text) await dropFact(fact.id);
    else await editFactText(fact.id, text);
  };
  return { editing, setEditing, save };
}

const auto = (f) => f.sourceType === 'inferred';

/* ---------- 能投入的 ---------- */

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

const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

function InvestCard({ invest = {}, editable, focused }) {
  const hours = numOrNull(invest.hoursPerWeek);
  const budget = numOrNull(invest.budgetPerMonth);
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
      <p class=${cx('me-consq', !(hours > 0) && 'is-warn')}><${Svg} paths=${ICON.spark} />${hours > 0
        ? html`<span>够同时开 <b>${slots}</b> 个试做${step ? html`，每步按 <b>${step}</b> 拆` : null}</span>`
        : hours === 0
          ? html`<span>这阵子腾不出时间，小念先不写新卡。有空了改个数就行。</span>`
          : html`<span>还没填。说个大概的每周小时数，小念才能开始写卡，也会按它拆每一步。</span>`}</p>
      <label class="me-over">
        <input type="checkbox" checked=${Boolean(invest.allowOverCap)} disabled=${!editable} onChange=${(e) => setAllowOverCap(e.currentTarget.checked)} />
        <span><b>在试满了也让我开新的</b><small>不按上限拦你，卡上只提醒一句</small></span>
      </label>
      <div class="me-budget">
        <span>每月愿意为尝试花${budget === 0 ? html`<small class="me-budget-k">只用免费的</small>` : budget == null ? html`<small class="me-budget-k">还没说</small>` : null}</span>
        <span class="me-budget-v">
          <${NumberField} value=${budget} prefix="¥" label="每月愿意花的钱" class="is-budget" disabled=${!editable} onCommit=${setBudget} />
          <${Stepper} label="每月预算" disabled=${!editable} onMinus=${() => nudgeBudget(-100)} onPlus=${() => nudgeBudget(100)} />
        </span>
      </div>
    </div>
  `;
}

/* ---------- 手里的牌 ---------- */

const HAND_PAGE_SIZE = 5;
const HAND_KINDS = MEMORY_KINDS.filter((k) => k.id === 'card' || k.id === 'resource');

function HandKind({ fact, editable }) {
  const [busy, setBusy] = useState(false);
  const change = async (event) => {
    const select = event.currentTarget;
    setBusy(true);
    const saved = await setFactKind(fact.id, select.value);
    if (!saved) select.value = fact.kind;
    setBusy(false);
  };
  return html`
    <span class=${cx('me-pc-kind', fact.kind === 'resource' && 'is-resource')}>
      ${editable ? html`
        <select aria-label=${`「${fact.text}」的类型`} value=${fact.kind} disabled=${busy} onChange=${change}>
          ${HAND_KINDS.map((k) => html`<option key=${k.id} value=${k.id}>${k.label}</option>`)}
        </select>
        <${Svg} paths=${ICON.chev} stroke=${2} />`
        : HAND_KINDS.find((k) => k.id === fact.kind)?.label}
    </span>
  `;
}

/** 新牌的类型和文字一起保存。切换类型时保留正在输入的内容。 */
function AddHandCard({ onCancel, onAdded }) {
  const [kind, setKind] = useState('card');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    if (await addFactText(kind, text.trim())) onAdded();
    else setBusy(false);
  };
  return html`
    <form class="me-pc-new" onSubmit=${submit}
      onKeyDown=${(e) => { if (!busy && !e.isComposing && e.key === 'Escape') onCancel(); }}>
      <input ref=${input} class="me-inline" aria-label="这张牌写什么" maxlength="300" value=${text} disabled=${busy}
        placeholder=${HAND_KINDS.find((k) => k.id === kind).placeholder} onInput=${(e) => setText(e.currentTarget.value)} />
      <${Seg} label="新牌的类型" size="sm" options=${HAND_KINDS} value=${kind} onChange=${setKind} disabled=${busy} />
      <div class="me-edit-acts">
        <${Button} size="sm" variant="ghost" disabled=${busy} onClick=${onCancel}>取消</${Button}>
        <${Button} size="sm" type="submit" disabled=${!text.trim()} busy=${busy}>保存</${Button}>
      </div>
    </form>
  `;
}

function HaveCard({ items, editable, focused }) {
  const ed = useFactList('have', { kind: 'card' });
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const pages = Math.ceil(items.length / HAND_PAGE_SIZE);
  const current = Math.max(0, Math.min(page, pages - 1));
  const offset = current * HAND_PAGE_SIZE;
  // 从画像出处跳来时，让被编辑的那张牌出现在当前页。删空末页则回到上一页。
  const target = ed.editing ? items.findIndex((x) => x.id === ed.editing) : -1;
  useEffect(() => {
    setPage(target < 0 ? current : Math.floor(target / HAND_PAGE_SIZE));
  }, [target, current]);
  return html`
    <div id="me-hand-have" class=${cx('me-cc', focused && 'is-focus')}>
      <div class="me-cc-h"><h3><${Svg} paths=${ICON.hand} />手里的牌</h3><span>${items.length} 张</span></div>
      ${items.length ? html`
        <ul class=${cx('me-cards', pages > 1 && 'is-paged')}>
          ${items.slice(offset, offset + HAND_PAGE_SIZE).map((x) => html`
            <li key=${x.id} class="me-pc">
              <${HandKind} fact=${x} editable=${editable} />
              ${ed.editing === x.id
                ? html`<${InlineInput} initial=${x.text} max=${300} placeholder="这张牌写什么" onSave=${(v) => ed.save(x, v)} onCancel=${() => ed.setEditing(null)} />`
                : html`<button type="button" class="me-pc-t" disabled=${!editable} onClick=${() => ed.setEditing(x.id)}
                    title=${x.text} aria-label=${`改「${x.text}」`}>${x.text}${auto(x) ? html`<small>小念归纳</small>` : null}</button>`}
              ${editable && ed.editing !== x.id ? html`<button type="button" class="me-x" aria-label=${`拿掉「${x.text}」`} onClick=${() => dropFact(x.id)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
            </li>`)}
        </ul>`
        : !adding ? html`<p class="me-cc-empty">比如你会的手艺、做过的作品、能找到的人。</p>` : null}
      ${adding ? html`<${AddHandCard} onCancel=${() => setAdding(false)}
        onAdded=${() => { setAdding(false); setPage(Math.floor(items.length / HAND_PAGE_SIZE)); }} />`
        : editable || pages > 1 ? html`
          <div class="me-cards-foot">
            ${editable ? html`<button type="button" class="me-add-row" onClick=${() => setAdding(true)}>+ 一张</button>` : null}
            ${pages > 1 ? html`
              <div class="me-cards-pages">
                <button type="button" aria-label="上一页手牌" disabled=${!current} onClick=${() => setPage(current - 1)}><${Svg} paths=${ICON.chev} /></button>
                <span aria-live="polite">${current + 1} / ${pages}</span>
                <button type="button" aria-label="下一页手牌" disabled=${current + 1 === pages} onClick=${() => setPage(current + 1)}><${Svg} paths=${ICON.chev} /></button>
              </div>` : null}
          </div>` : null}
    </div>
  `;
}

/* ---------- 不碰的 ---------- */

/** 「绝不 / 尽量不」：一点就换。 */
export function StrengthToggle({ fact, editable }) {
  const never = fact.kind === 'bottom_line';
  return html`
    <button type="button" class=${cx('me-str', never ? 'is-never' : 'is-soft')} disabled=${!editable}
      title=${never ? '碰到就挡掉。点一下改成「尽量不」' : '只往后排，不挡。点一下改成「绝不」'}
      aria-label=${`「${fact.text}」现在是${never ? '绝不' : '尽量不'}，点一下改成${never ? '尽量不' : '绝不'}`}
      onClick=${() => setFactKind(fact.id, never ? 'preference' : 'bottom_line')}>${never ? '绝不' : '尽量不'}</button>
  `;
}

function WontList({ items, editable, blocked }) {
  const ed = useFactList('wont', { kind: 'bottom_line' });
  const counts = items.map((x) => blocked.get(x.text.trim()));
  const hasCounts = counts.some((n) => typeof n === 'number');
  const max = Math.max(0, ...counts.map((n) => Number(n) || 0));
  return html`
    <div class="me-wall">
      ${items.map((x, i) => {
        const n = Number(counts[i]) || 0;
        return html`
          <div key=${x.id} class=${cx('me-wl', !hasCounts && 'no-count', x.kind !== 'bottom_line' && 'is-soft')}>
            <${StrengthToggle} fact=${x} editable=${editable} />
            ${ed.editing === x.id
              ? html`<${InlineInput} initial=${x.text} placeholder="不碰什么" onSave=${(v) => ed.save(x, v)} onCancel=${() => ed.setEditing(null)} />`
              : html`<button type="button" class="me-wl-t" disabled=${!editable} onClick=${() => ed.setEditing(x.id)} aria-label=${`改「${x.text}」`}>${x.text}${auto(x) ? html`<sup>小念补</sup>` : null}</button>`}
            ${hasCounts ? html`<span class="me-wl-n">${x.kind === 'bottom_line' ? `挡 ${n}` : ''}</span>` : null}
            ${editable && ed.editing !== x.id ? html`<button type="button" class="me-x" aria-label=${`删掉「${x.text}」`} onClick=${() => dropFact(x.id)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
            ${hasCounts && x.kind === 'bottom_line' ? html`<svg class="me-wl-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
              <rect class="bg" x="0" y="0" width="100" height="4" rx="2" />
              ${n ? html`<rect class="fg" x="0" y="0" width=${max ? (n / max) * 100 : 0} height="4" rx="2" />` : null}
            </svg>` : null}
          </div>`;
      })}
      ${ed.editing === 'new'
        ? html`<div class="me-wl no-count"><span class="me-str is-never">绝不</span><${InlineInput} placeholder="比如：不露脸口播" onSave=${(v) => ed.save(null, v)} onCancel=${() => ed.setEditing(null)} /></div>`
        : editable ? html`<button type="button" class="me-add-row" onClick=${() => ed.setEditing('new')}>+ 加一条</button>` : null}
      ${!items.length && ed.editing !== 'new' ? html`<p class="me-cc-empty">写下不想碰的。「绝不」碰到就挡掉，「尽量不」只往后排。</p>` : null}
    </div>
  `;
}

/* ---------- 现实限制 ---------- */

/** 到哪天为止：点日期改，清掉就一直有效。 */
function UntilField({ fact, editable }) {
  const [open, setOpen] = useState(false);
  const until = dayText(fact.validUntil);
  if (open) {
    return html`
      <span class="me-until is-editing">
        <input type="date" aria-label=${`「${fact.text}」到哪天为止`} value=${fact.validUntil ? String(fact.validUntil).slice(0, 10) : ''}
          onChange=${(e) => { setOpen(false); setFactUntil(fact.id, e.currentTarget.value); }}
          onKeyDown=${(e) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } }} />
        ${fact.validUntil ? html`<button type="button" class="me-link" onClick=${() => { setOpen(false); setFactUntil(fact.id, null); }}>一直有效</button>` : null}
        <button type="button" class="me-link" onClick=${() => setOpen(false)}>算了</button>
      </span>`;
  }
  if (until) return html`<button type="button" class="me-until" disabled=${!editable} onClick=${() => setOpen(true)}>到 ${until}，到期就恢复</button>`;
  if (fact.capability) return html`<span class="me-until is-quiet">过段时间问问你还是不是这样</span>`;
  return editable ? html`<button type="button" class="me-until is-ask" onClick=${() => setOpen(true)}>到哪天？</button>` : null;
}

function LimitList({ items, editable }) {
  const ed = useFactList('limits', { kind: 'stage_limit' });
  return html`
    <div class="me-lim">
      ${items.map((x) => html`
        <div key=${x.id} class="me-lim-i">
          <${Svg} paths=${ICON.chev} />
          <span class="me-lim-b">
            ${ed.editing === x.id
              ? html`<${InlineInput} initial=${x.text} placeholder="什么限制" onSave=${(v) => ed.save(x, v)} onCancel=${() => ed.setEditing(null)} />`
              : html`<button type="button" class="me-lim-t" disabled=${!editable} onClick=${() => ed.setEditing(x.id)} aria-label=${`改「${x.text}」`}>${x.text}${auto(x) ? html`<sup>小念补</sup>` : null}</button>`}
            <${UntilField} fact=${x} editable=${editable} />
          </span>
          ${editable && ed.editing !== x.id ? html`<button type="button" class="me-x" aria-label=${`删掉「${x.text}」`} onClick=${() => dropFact(x.id)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
        </div>`)}
      ${ed.editing === 'new'
        ? html`<div class="me-lim-i"><${Svg} paths=${ICON.chev} /><${InlineInput} placeholder="比如：这个月只有周末有空" onSave=${(v) => ed.save(null, v)} onCancel=${() => ed.setEditing(null)} /></div>`
        : editable ? html`<button type="button" class="me-add-row" onClick=${() => ed.setEditing('new')}>+ 加一条</button>` : null}
      ${!items.length && ed.editing !== 'new' ? html`<p class="me-cc-empty">比如「工作日晚上精力有限」。写上到哪天，到期就恢复。</p>` : null}
    </div>
  `;
}

/* ---------- 你的牌面 ---------- */

export function HandSection({ me, memory, authenticated, canChat }) {
  const hand = handOf(memory);
  const { handFocus } = slices.me.value;
  const blocked = new Map((me.conditions?.wont || []).filter((x) => typeof x.blocked === 'number').map((x) => [String(x.text).trim(), x.blocked]));
  const week = me.stats?.blockedWeek ?? null;
  return html`
    <section class="me-section" aria-label="你的牌面">
      <div class="me-sec-head">
        <h2 class="me-sec-title">你的牌面 <small>写卡时一张张对着看，点哪改哪</small></h2>
        ${canChat ? html`<button type="button" class="me-link" onClick=${() => chatAbout(null)}>跟小念聊聊更新</button>` : null}
      </div>
      <div class="me-hand">
        <${InvestCard} invest=${me.conditions?.invest || {}} editable=${authenticated} focused=${handFocus === 'invest'} />
        <${HaveCard} items=${hand.have} editable=${authenticated} focused=${handFocus === 'have'} />
        <div class="me-cc me-cc-wall">
          <div id="me-hand-wont" class=${cx('me-wall-col', handFocus === 'wont' && 'is-focus')}>
            <div class="me-cc-h"><h3><${Svg} paths=${ICON.shield} />不碰的</h3>${week ? html`<span>本周替你挡掉 ${week} 条</span>` : null}</div>
            <${WontList} items=${hand.wont} editable=${authenticated} blocked=${blocked} />
          </div>
          <div id="me-hand-limits" class=${cx('me-wall-col', handFocus === 'limits' && 'is-focus')}>
            <div class="me-cc-h"><h3><${Svg} paths=${ICON.wall} />现实限制</h3></div>
            <${LimitList} items=${hand.limits} editable=${authenticated} />
          </div>
          ${hand.scoped ? html`<p class="me-scope-note">另有 ${hand.scoped} 条只对某一件事生效，写在「目标」里那件事的卡上。</p>` : null}
        </div>
      </div>
    </section>
  `;
}
