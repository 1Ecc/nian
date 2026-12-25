import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cardDecision, cardReason, computeEnergySummary, normalizeSignals } from '../../core/cards.js';
import { safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { openLaunch } from '../follow/actions.js';
import { openSettings } from '../settings/actions.js';
import { RocketIcon } from '../follow/icons.js';
import {
  decide, openRefine, setCardFace, setReason, skipWild, undoDecide,
} from './actions.js';
import { afterDecisionText, cardMetaLabel, effectiveCard, settledOf } from './model.js';
import { useHeightMorph } from './useSlideDeck.js';
import { CapacityNote } from './CapacityNote.js';
import { Button } from '../../ui/Button.js';
import { markFromToday, pauseGoal, retireItem, saveFact, saveIntent } from '../memory/actions.js';
import { memoryOf, whyRefItems } from '../memory/model.js';

const VERDICTS = ['try', 'wait', 'pass'];
const FACES = [
  { id: 'overview', label: '概览' },
  { id: 'how', label: '怎么做' },
  { id: 'why', label: '为什么' },
];

const pad2 = (n) => String(n).padStart(2, '0');

/** 小标签：英文等宽小字在前、中文在后（COST 要投入）。英文只做装饰，读屏只念中文。 */
const Label = ({ en, children }) => html`<em class="today-en" aria-hidden="true">${en}</em>${children}`;

const ChatIcon = () => html`<svg class="today-refine-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12.5a7.5 7.5 0 0 1-10.9 6.7L4.5 20.5l1.3-4.2A7.5 7.5 0 1 1 20 12.5Z" /></svg>`;
const ArrowIcon = () => html`<svg class="today-arrow-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>`;

function ExternalLink({ url, children }) {
  return html`<a class="today-sig-link" href=${safeUrl(url)} target="_blank" rel="noopener noreferrer">${children} ↗</a>`;
}

function LaunchButton({ id }) {
  return html`
    <button type="button" class="today-link-btn is-accent today-launch-btn" disabled=${Boolean(slices.today.value.pendingDecision)} onClick=${() => openLaunch('card', id)}>
      <${RocketIcon} /><span>开工指令</span>
    </button>
  `;
}

/** 野卡上方的引导条：不算在每天 3 张里，可以跳过。 */
export function WildIntro({ coreAllDecided }) {
  return html`
    <div class="wild-intro">
      <span>${coreAllDecided ? '三张拍完了。还有一张野的，不算数，看看就好。' : '多给你一张野的，不算在每天 3 张里，看看就好。'}</span>
      <button type="button" class="wild-skip-btn" onClick=${skipWild}>${coreAllDecided ? '不看了' : '回到前面'}</button>
    </div>
  `;
}

/**
 * 拍板条：先聊两句（或已定稿开工指令）+ 试一下 / 再等等 / 不做（建议的那个是金色主按钮）。
 * 桌面在卡片底部；手机由卡组放进吸底条（见 Deck 的 deck-dock）。
 */
export function CardFoot({ card }) {
  const { todayRefineId, pendingDecision: pending } = slices.today.value;
  const refining = todayRefineId === card.id;
  const submitting = pending?.id === card.id;
  const isFixed = card.tier === 'blueprint';
  // 没接自己的模型时聊不了：入口不装作可用，点了直接去接模型。
  const hasModel = Boolean(slices.server.value.llm?.live);
  return html`
    <div class="today-card-foot">
      ${isFixed ? html`<${LaunchButton} id=${card.id} />` : hasModel ? html`
        <button type="button" class=${cx('today-refine-btn', refining && 'is-active')} aria-pressed=${refining ? 'true' : 'false'}
          disabled=${Boolean(pending)} title="拍板前先和小念把这件事改得更合你" onClick=${() => openRefine(card.id)}>
          <${ChatIcon} /><span>先聊两句</span>
        </button>
      ` : html`
        <button type="button" class="today-refine-btn is-locked" disabled=${Boolean(pending)}
          title="「先聊两句」要用你自己的模型，接上后就能和小念把这件事改得更合你" onClick=${() => openSettings('models')}>
          <${ChatIcon} /><span>先聊两句</span><small class="today-refine-lock">接模型后可用</small>
        </button>
      `}
      <div class="today-verdicts" role="group" aria-label="拍板" aria-busy=${submitting ? 'true' : 'false'}>
        ${VERDICTS.map((v) => html`
          <button key=${v} type="button" aria-live="polite" class=${cx('today-verdict-btn', card.suggest === v && 'is-suggested')}
            disabled=${Boolean(pending)} onClick=${() => decide(card.id, v)}>${submitting && pending.action === v ? '提交中…' : COPY.decisionLabel[v]}</button>
        `)}
      </div>
    </div>
  `;
}

function Recipe({ recipe }) {
  return html`
    <div class="today-recipe">
      ${recipe.tools?.length ? html`
        <ul class="today-recipe-tools">
          ${recipe.tools.map((t) => html`<li key=${t.name}><strong>${t.name}</strong><span class="faint"> — </span><span>${t.role}</span></li>`)}
        </ul>
      ` : null}
      ${recipe.effort || recipe.cost ? html`
        <div class="today-recipe-meta"><span>投入与花费：${recipe.effort || '—'} · ${recipe.cost || '—'}</span></div>
      ` : null}
      ${recipe.references?.length ? html`
        <div class="today-recipe-refs">
          参考：${recipe.references.map((r, i) => html`${i ? ' · ' : ''}<${ExternalLink} key=${r.url} url=${r.url}>${r.title || r.url}</${ExternalLink}>`)}
        </div>
      ` : null}
    </div>
  `;
}

function OverviewFace({ card, eff, full }) {
  return html`
    <h2 class="today-card-title">${card.title}</h2>
    <div class="today-card-hook"><span class="today-hook-pre">因为</span><p>${card.hook}</p></div>

    <dl class="today-metrics">
      <div class="today-metric">
        <dt class="today-metric-k"><${Label} en="COST">要投入</${Label}></dt>
        <dd class=${cx('today-metric-v', eff.patch?.cost && 'diff-mark')}>${eff.cost}</dd>
      </div>
      <div class="today-metric">
        <dt class="today-metric-k"><${Label} en="PASS">怎么算成</${Label}></dt>
        <dd class=${cx('today-metric-sub', eff.patch?.test?.pass && 'diff-mark')}>${eff.pass}</dd>
      </div>
      <div class="today-metric is-verdict">
        <dt class="today-metric-k"><${Label} en="ADVICE">它的建议</${Label}></dt>
        <dd class="today-metric-v"><span class="today-sug-dot" aria-hidden="true"></span>${COPY.decisionLabel[card.suggest] || card.suggest}</dd>
        <dd class="today-metric-sub">${card.suggestWhy}</dd>
      </div>
    </dl>

    ${full ? html`<${CapacityNote} energy=${full} />` : null}
  `;
}

function HowFace({ card, eff }) {
  const [checked, setChecked] = useState({});
  const [lite, setLite] = useState(false);
  const toggleStep = (i) => setChecked((prev) => ({ ...prev, [i]: !prev[i] }));
  return html`
    <h2 class="today-card-title is-sm">${card.title}</h2>
    <div class="today-face-head">
      <h3 class="today-subhead"><${Label} en="PLAN">你可以这样做</${Label}></h3>
      ${card.cheaper ? html`
        <button type="button" class=${cx('today-lite-toggle', lite && 'is-on')} aria-pressed=${lite ? 'true' : 'false'} onClick=${() => setLite((v) => !v)}>
          ${lite ? '✓ 已切为更省做法' : '看更省的做法'}
        </button>
      ` : null}
    </div>

    ${lite && card.cheaper ? html`
      <div class="today-plan-lead is-lite">
        <span class="today-lite-label"><${Label} en="LITE">更省的做法</${Label}></span>
        <p>${card.cheaper}</p>
      </div>
    ` : html`
      <p class=${cx('today-plan-lead', eff.patch?.yours && 'diff-mark')}>${eff.yours}</p>
    `}

    ${eff.steps?.length ? html`
      <section class="today-detail-sec">
        <h4 class="today-subhead"><${Label} en="STEPS">步骤 · 点一下预演节奏</${Label}></h4>
        <div class="today-step-list">
          ${eff.steps.map((s, i) => {
            const done = Boolean(checked[i]);
            return html`
              <button key=${`${i}-${s}`} type="button" class=${cx('today-step-btn', done && 'is-done')} aria-pressed=${done ? 'true' : 'false'} onClick=${() => toggleStep(i)}>
                <span class="today-step-num">${done ? '✓' : i + 1}</span>
                <span class="today-step-txt">${s}</span>
              </button>
            `;
          })}
        </div>
      </section>
    ` : null}

    <div class="today-guards">
      <div class="today-guard is-pass">
        <span class="today-guard-k"><${Label} en="PASS">算成立</${Label}></span>
        <span class=${eff.patch?.test?.pass ? 'diff-mark' : undefined}>${eff.pass}</span>
      </div>
      <div class="today-guard is-stop">
        <span class="today-guard-k"><${Label} en="STOP">止损线</${Label}></span>
        <span class=${eff.patch?.test?.stop ? 'diff-mark' : undefined}>${eff.stop}</span>
      </div>
    </div>

    ${card.cheaper && !lite ? html`
      <section class="today-detail-sec today-cheaper-box">
        <h4><${Label} en="LITE">更省的做法</${Label}></h4>
        <p>${card.cheaper}</p>
      </section>
    ` : null}

    ${card.recipe ? html`
      <section class="today-detail-sec today-recipe-box">
        <h4><${Label} en="RECIPE">原作者是怎么做的</${Label}></h4>
        <${Recipe} recipe=${card.recipe} />
      </section>
    ` : null}
  `;
}

function WhyFace({ card }) {
  const sigs = normalizeSignals(card.signals);
  return html`
    <h2 class="today-card-title is-sm">${card.title}</h2>
    <div class="today-shift-box">
      <h4 class="today-subhead"><${Label} en="SHIFT">什么变得可能了</${Label}></h4>
      <p class="today-shift-text">${card.shift}</p>
      ${sigs.length ? html`
        <ul class="today-signals" aria-label="发生了什么">
          ${sigs.map((s) => html`
            <li key=${s.title}>
              <span class="today-sig-src">${s.src}</span>
              ${safeUrl(s.url) !== '#' ? html`<${ExternalLink} url=${s.url}>${s.title}</${ExternalLink}>` : html`<span>${s.title}</span>`}
              ${s.when ? html`<span class="today-sig-when">${s.when}</span>` : null}
            </li>
          `)}
        </ul>
      ` : null}
    </div>

    ${(card.fit?.length || card.against?.length) ? html`
      <div class="today-debate">
        ${card.fit?.length ? html`
          <section class="today-debate-col is-pro">
            <h4 class="today-debate-head"><${Label} en="FIT">为什么是你</${Label}></h4>
            <ul class="today-debate-list">${card.fit.map((f) => html`<li key=${f}>${f}</li>`)}</ul>
            <${WhyRefs} why=${card.why} cardId=${card.id} />
          </section>
        ` : null}
        ${card.against?.length ? html`
          <section class="today-debate-col is-con">
            <h4 class="today-debate-head"><${Label} en="AGAINST">反方意见</${Label}></h4>
            <ul class="today-debate-list">${card.against.map((a) => html`<li key=${a}>${a}</li>`)}</ul>
          </section>
        ` : null}
      </div>
    ` : null}
    ${!card.fit?.length ? html`<${WhyRefs} why=${card.why} cardId=${card.id} standalone />` : null}
  `;
}

const RELATION = { direct: '直接推进', unblock: '解开卡点', leverage: '用上你手里的', lens: '换个角度找到的', awaken: '等的事有动静了', cross: '跨界借鉴' };

/**
 * 这张卡依据的记忆（ADR-0018）：对上哪件事、用到哪几条关于你的事。
 * 点一条就在卡上直接改；改完留在今日，不用来回跳。要看全部再去「我」，那边顶上有一键回来的路。
 */
function WhyRefs({ why, cardId, standalone = false }) {
  const memory = memoryOf(slices.server.value);
  const items = whyRefItems(why, memory);
  const [open, setOpen] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!items.length) return null;
  const item = open != null ? items[open] : null;
  const editable = (it) => Boolean(memory && it.id && it.live && !it.gone);
  const boxId = `why-edit-${cardId}`;
  const toggle = (i) => {
    if (open === i) { setOpen(null); return; }
    setOpen(i);
    setText(items[i].text);
  };
  const close = () => setOpen(null);
  const save = async (e) => {
    e.preventDefault();
    const next = text.trim();
    if (!item || !next) return;
    if (next === item.text) { close(); return; }
    setBusy(true);
    const ok = item.type === 'intents' ? await saveIntent(item.id, { text: next }) : await saveFact(item.id, { text: next });
    setBusy(false);
    if (ok) close();
  };
  const drop = async () => {
    if (!item) return;
    const ok = item.type === 'intents' ? await pauseGoal(item.id) : await retireItem('facts', item.id);
    if (ok) close();
  };
  const relation = why?.relation && RELATION[why.relation] ? `${RELATION[why.relation]}${why.lens ? `：${why.lens}` : ''}` : '';
  return html`
    <div class=${cx('mem-why', standalone && 'today-detail-sec')}>
      <p class="mem-why-k">${standalone ? '小念按你的这些记忆挑的' : '依据你的这些记忆'}${memory ? '，不对点一下直接改' : ''}</p>
      <div class="mem-why-refs" aria-label="这张卡依据的记忆">
        ${relation ? html`<span class="mem-why-ref is-plain">${relation}</span>` : null}
        ${items.map((it, i) => (editable(it)
          ? html`<button key=${`${it.type}-${it.id}`} type="button" class="mem-why-ref" aria-expanded=${open === i ? 'true' : 'false'} aria-controls=${boxId}
              onClick=${() => toggle(i)}>${it.label}：${it.text}</button>`
          : html`<span key=${`${it.type}-${it.id || i}`} class=${cx('mem-why-ref', it.gone && 'is-gone')} title=${it.gone ? '这条已经不用了' : ''}>${it.label}：${it.text}</span>`))}
      </div>
      ${item ? html`
        <form class="mem-why-edit" id=${boxId} onSubmit=${save} aria-label=${`改「${item.text}」`}>
          <input value=${text} maxlength="120" autoFocus aria-label=${`改「${item.text}」`} onInput=${(e) => setText(e.currentTarget.value)}
            onKeyDown=${(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } }} />
          <div class="mem-why-edit-acts">
            <${Button} type="submit" size="sm" variant="primary" busy=${busy}>改好</${Button}>
            <${Button} size="sm" variant="ghost" onClick=${close}>算了</${Button}>
            <button type="button" class="me-link is-danger" onClick=${drop}>${item.type === 'intents' ? '这件先放一放' : '不再适用'}</button>
            <a class="me-link" href="#/me" onClick=${markFromToday}>在「我」里看全部</a>
          </div>
        </form>` : null}
    </div>
  `;
}

/** 卡片左上的页码：No.01 / 03 · 分类。 */
function Folio({ card, serial }) {
  const cat = card.slot === 'main' ? cardMetaLabel(card) : card.goal || '';
  return html`
    <div class="today-card-meta">
      ${serial ? html`<span class="today-serial">No.<b>${serial.no}</b><span class="today-serial-of">/ ${serial.of}</span></span>` : null}
      ${cat ? html`<span class="today-cat">${cat}</span>` : null}
      ${card.tier === 'blueprint' ? html`<span class="meta-fixed">已定稿</span>` : null}
    </div>
  `;
}

/** 叫醒卡 / 野卡在标题上方多一行眉标。 */
function Eyebrow({ card }) {
  if (card.slot === 'main') return null;
  return html`<p class=${cx('today-eyebrow-line', card.slot === 'awaken' && 'is-awaken')}><i aria-hidden="true"></i>${cardMetaLabel(card)}</p>`;
}

/** 三面切换：文字标签 + 一道滑动的金线。 */
function FaceTabs({ card, active }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const box = ref.current;
    const on = box?.querySelector('.is-active');
    if (!box || !on) return;
    box.style.setProperty('--ix', `${on.offsetLeft}px`);
    box.style.setProperty('--iw', `${on.offsetWidth}px`);
  });
  return html`
    <div class="today-face-nav" role="tablist" aria-label="卡片面切换" ref=${ref}>
      ${FACES.map((f) => {
        const selected = active === f.id;
        return html`
          <button key=${f.id} type="button" role="tab" class=${cx('today-face-btn', selected && 'is-active')}
            aria-selected=${selected ? 'true' : 'false'}
            aria-controls=${selected ? `${f.id}-${card.id}` : undefined}
            onClick=${() => setCardFace(card.id, f.id)}>
            ${f.label}
          </button>
        `;
      })}
      <i class="today-face-ind" aria-hidden="true"></i>
    </div>
  `;
}

function DecidedCard({ card, fresh, flash, serial, cardRef }) {
  const dec = cardDecision(card);
  const pending = slices.today.value.pendingDecision;
  const reason = cardReason(card);
  const reasons = COPY.decisionReasons[dec] || COPY.passReasons;
  const label = COPY.decisionLabel[dec] || dec;
  const settled = settledOf(card, slices.server.value);
  return html`
    <article ref=${cardRef} class=${cx('today-card', 'is-decided', `v-${dec}`, fresh && 'is-thud', flash && 'card-jump-flash')} data-card-id=${card.id}>
      <div class=${cx('stamp', fresh && 'stamp-in')} role="img" aria-label=${`已拍板：${label}`}>${COPY.decisionMark[dec] || ''}</div>
      <div class="today-card-topbar"><${Folio} card=${card} serial=${serial} /></div>
      <div class="today-decided-body">
        <p class="today-decided-k"><${Label} en="DECIDED">已拍板 · ${label}</${Label}></p>
        <h2 class="today-card-title">${card.title}</h2>
        <p class="today-after"><${ArrowIcon} /><span>${afterDecisionText(card, { hasModel: Boolean(slices.server.value.llm?.live), settled })}</span></p>
        ${reason ? html`<p class="today-reason-saved">${reason}</p>` : html`
          <div class="today-reasons">
            <span class="today-reasons-label"><${Label} en="WHY">留一句理由（可以跳过）</${Label}></span>
            <div class="today-reason-chips">
              ${reasons.map((r) => html`<button key=${r} type="button" class="reason-chip" disabled=${Boolean(pending)} onClick=${() => setReason(card.id, r)}>${r}</button>`)}
            </div>
          </div>
        `}
      </div>
      <div class="today-decided-foot">
        ${settled ? html`<a class="today-undo-btn" href="#/follow">去跟进看结果</a>` : html`
          <button type="button" class="today-undo-btn" disabled=${Boolean(pending)} onClick=${() => undoDecide(card.id)}>${pending?.id === card.id && pending.action === 'undo' ? '撤回中…' : '改主意'}</button>`}
        ${card.tier === 'blueprint' ? html`<${LaunchButton} id=${card.id} />` : null}
        ${fresh ? html`<span class="today-next-hint">翻到下一张 <${ArrowIcon} /></span>` : null}
      </div>
    </article>
  `;
}

/** 一张今日卡（纸墨活页）。docked：手机上拍板条移到卡组的吸底条里，卡内不再重复。 */
export function DeckCard({ card, cardIndex = 0, cardTotal = 0, docked = false, flash = false }) {
  const today = slices.today.value;
  const server = slices.server.value;
  const cardRef = useRef(null);
  const serial = cardTotal > 0 ? { no: pad2(cardIndex + 1), of: pad2(cardTotal) } : null;
  const dec = cardDecision(card);
  const open = today.openSections[card.id] || null;
  const activeFace = open === 'how' || open === 'why' ? open : 'overview';
  useHeightMorph(cardRef, `${dec || ''}|${activeFace}|${cardReason(card) || ''}|${docked}`);

  if (dec) return html`<${DecidedCard} card=${card} serial=${serial} fresh=${today.freshStampId === card.id} flash=${flash} cardRef=${cardRef} />`;

  const isFixed = card.tier === 'blueprint';
  const eff = effectiveCard(card, today.refineSessions[card.id]);
  const energy = computeEnergySummary(server);
  const full = energy.needsRoom && card.suggest === 'try' ? energy : null;
  return html`
    <article ref=${cardRef} class=${cx('today-card', card.slot === 'awaken' && 'is-awaken', isFixed && 'is-fixed', today.todayRefineId === card.id && 'is-refining', flash && 'card-jump-flash')} data-card-id=${card.id}>
      <div class="today-card-topbar">
        <${Folio} card=${card} serial=${serial} />
        <${FaceTabs} card=${card} active=${activeFace} />
      </div>
      <${Eyebrow} card=${card} />
      <div key=${activeFace} class="today-face-body" id=${`${activeFace}-${card.id}`} role="tabpanel">
        ${activeFace === 'overview' ? html`<${OverviewFace} card=${card} eff=${eff} full=${full} />` : null}
        ${activeFace === 'how' ? html`<${HowFace} card=${card} eff=${eff} />` : null}
        ${activeFace === 'why' ? html`<${WhyFace} card=${card} />` : null}
      </div>
      ${docked ? null : html`<${CardFoot} card=${card} />`}
    </article>
  `;
}
