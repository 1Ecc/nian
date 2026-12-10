import { useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cardDecision, cardReason, computeEnergySummary, normalizeSignals } from '../../core/cards.js';
import { safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { openLaunch } from '../follow/index.js';
import { RocketIcon } from '../follow/icons.js';
import {
  decide, openRefine, setCardFace, setReason, skipWild, undoDecide,
} from './actions.js';
import { afterDecisionText, cardMetaLabel, effectiveCard } from './model.js';

const VERDICTS = ['try', 'wait', 'pass'];
const FACES = [
  { id: 'overview', label: '概览' },
  { id: 'how', label: '怎么做' },
  { id: 'why', label: '为什么' },
];

const pad2 = (n) => String(n).padStart(2, '0');

function ExternalLink({ url, children }) {
  return html`<a class="today-sig-link" href=${safeUrl(url)} target="_blank" rel="noopener noreferrer">${children} ↗</a>`;
}

function LaunchButton({ id }) {
  return html`
    <button type="button" class="today-link-btn is-accent today-launch-btn" onClick=${() => openLaunch('card', id)}>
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
 * 拍板条：先聊两句（或已定稿开工指令）+ 试一下 / 再等等 / 不做。
 * 桌面在卡片底部；手机由卡组放进吸底条（见 Deck 的 deck-dock）。
 */
export function CardFoot({ card }) {
  const refining = slices.today.value.todayRefineId === card.id;
  const isFixed = card.tier === 'blueprint';
  return html`
    <div class="today-card-foot">
      ${isFixed ? html`<${LaunchButton} id=${card.id} />` : html`
        <${Button} variant="ghost" class=${cx('today-refine-btn', refining && 'is-active')} aria-pressed=${refining ? 'true' : 'false'}
          title="拍板前先和小念把这件事改得更合你" onClick=${() => openRefine(card.id)}>
          <svg class="today-refine-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12.5a7.5 7.5 0 0 1-10.9 6.7L4.5 20.5l1.3-4.2A7.5 7.5 0 1 1 20 12.5Z" /></svg>
          <span>先聊两句</span>
        </${Button}>
      `}
      <div class="today-verdicts" role="group" aria-label="拍板">
        ${VERDICTS.map((v) => html`
          <${Button} key=${v} class=${cx('today-verdict-btn', card.suggest === v && 'is-suggested')} variant=${card.suggest === v ? 'primary' : undefined} onClick=${() => decide(card.id, v)}>${COPY.decisionLabel[v]}</${Button}>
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
    <div class="today-face-body" id=${`overview-${card.id}`}>
      <h2 class="today-card-title">${card.title}</h2>
      <div class="today-card-hook"><span class="today-hook-pre">因为</span> ${card.hook}</div>

      <dl class="today-metrics">
        <div class="today-metric">
          <dt class="today-metric-k">要投入</dt>
          <dd class=${cx('today-metric-v', eff.patch?.cost && 'diff-mark')}>${eff.cost}</dd>
        </div>
        <div class="today-metric">
          <dt class="today-metric-k">怎么算成</dt>
          <dd class=${cx('today-metric-sub', eff.patch?.test?.pass && 'diff-mark')}>${eff.pass}</dd>
        </div>
        <div class="today-metric is-verdict">
          <dt class="today-metric-k">它的建议</dt>
          <dd class="today-metric-v">${COPY.decisionLabel[card.suggest] || card.suggest}</dd>
          <dd class="today-metric-sub">${card.suggestWhy}</dd>
        </div>
      </dl>

      ${full ? html`<div class="today-capacity-note">● 这周在试的已经满了，建议先收口手头再开新的</div>` : null}
    </div>
  `;
}

function HowFace({ card, eff }) {
  const [checked, setChecked] = useState({});
  const [lite, setLite] = useState(false);
  const toggleStep = (i) => setChecked((prev) => ({ ...prev, [i]: !prev[i] }));
  return html`
    <div class="today-face-body" id=${`how-${card.id}`}>
      <div class="today-face-head">
        <h3 class="today-subhead">你可以这样做</h3>
        ${card.cheaper ? html`
          <button type="button" class=${cx('today-lite-toggle', lite && 'is-on')} aria-pressed=${lite ? 'true' : 'false'} onClick=${() => setLite((v) => !v)}>
            ${lite ? '✓ 已切为更省做法' : '⚡ 看更省的做法'}
          </button>
        ` : null}
      </div>

      ${lite && card.cheaper ? html`
        <div class="today-plan-lead is-lite">
          <span class="today-lite-label">更省的做法</span>
          <p>${card.cheaper}</p>
        </div>
      ` : html`
        <p class=${cx('today-plan-lead', eff.patch?.yours && 'diff-mark')}>${eff.yours}</p>
      `}

      ${eff.steps?.length ? html`
        <section class="today-detail-sec">
          <h4 class="today-subhead">步骤 · 点选可预演节奏</h4>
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
          <span class="today-guard-k">✓ 算成立</span>
          <span class=${eff.patch?.test?.pass ? 'diff-mark' : undefined}>${eff.pass}</span>
        </div>
        <div class="today-guard is-stop">
          <span class="today-guard-k">✕ 止损线</span>
          <span class=${eff.patch?.test?.stop ? 'diff-mark' : undefined}>${eff.stop}</span>
        </div>
      </div>

      ${card.cheaper && !lite ? html`
        <section class="today-detail-sec today-cheaper-box">
          <h4>更省的做法</h4>
          <p>${card.cheaper}</p>
        </section>
      ` : null}

      ${card.recipe ? html`
        <section class="today-detail-sec today-recipe-box">
          <h4>原作者是怎么做的</h4>
          <${Recipe} recipe=${card.recipe} />
        </section>
      ` : null}
    </div>
  `;
}

function WhyFace({ card }) {
  const sigs = normalizeSignals(card.signals);
  return html`
    <div class="today-face-body" id=${`why-${card.id}`}>
      <div class="today-shift-box">
        <h4 class="today-subhead">什么变得可能了</h4>
        <p class="today-shift-text">${card.shift}</p>
        ${sigs.length ? html`
          <div class="today-shift-sources">
            <span class="today-subhead">发生了什么</span>
            <ul class="today-signals">
              ${sigs.map((s) => html`
                <li key=${s.title}>
                  <span class="today-sig-src">${s.src}</span>
                  ${safeUrl(s.url) !== '#' ? html`<${ExternalLink} url=${s.url}>${s.title}</${ExternalLink}>` : html`<span>${s.title}</span>`}
                  ${s.when ? html`<span class="faint">${s.when}</span>` : null}
                </li>
              `)}
            </ul>
          </div>
        ` : null}
      </div>

      ${(card.fit?.length || card.against?.length) ? html`
        <div class="today-debate">
          ${card.fit?.length ? html`
            <section class="today-debate-col is-pro">
              <div class="today-debate-head">
                <h4>为什么是你</h4>
                <span>${card.fit.length} 条优势</span>
              </div>
              <ul class="today-debate-list">${card.fit.map((f) => html`<li key=${f}>${f}</li>`)}</ul>
            </section>
          ` : null}
          ${card.against?.length ? html`
            <section class="today-debate-col is-con">
              <div class="today-debate-head">
                <h4>反方意见</h4>
                <span>${card.against.length} 条风险</span>
              </div>
              <ul class="today-debate-list">${card.against.map((a) => html`<li key=${a}>${a}</li>`)}</ul>
            </section>
          ` : null}
        </div>
      ` : null}
    </div>
  `;
}

function DecidedCard({ card, fresh, flash, serial }) {
  const dec = cardDecision(card);
  const reason = cardReason(card);
  const reasons = COPY.decisionReasons[dec] || COPY.passReasons;
  const label = COPY.decisionLabel[dec] || dec;
  return html`
    <article class=${cx('today-card', 'is-decided', flash && 'card-jump-flash')} data-card-id=${card.id}>
      <div class=${cx('stamp', fresh && 'stamp-in')} role="img" aria-label=${`已拍板：${label}`}>${COPY.decisionMark[dec] || ''}</div>
      <div class="today-card-topbar">
        <div class="today-card-meta">
          ${serial ? html`<span class="today-serial">${serial}</span>` : null}
          <span>${cardMetaLabel(card)}</span>
          <span class="meta-sep">·</span>
          <span>已拍板：${label}</span>
        </div>
      </div>
      <div class="today-decided-body">
        <h2 class="today-card-title">${card.title}</h2>
        <p class="today-after">${afterDecisionText(card)}</p>
        ${reason ? html`<p class="today-reason-saved">你的理由：${reason}</p>` : html`
          <div class="today-reasons">
            <span class="today-reasons-label">留一句理由（可以跳过）</span>
            <div class="today-reason-chips">
              ${reasons.map((r) => html`<button key=${r} type="button" class="reason-chip" onClick=${() => setReason(card.id, r)}>${r}</button>`)}
            </div>
          </div>
        `}
      </div>
      <div class="today-decided-foot">
        <button type="button" class="today-link-btn" onClick=${() => undoDecide(card.id)}>改主意</button>
        ${card.tier === 'blueprint' ? html`<${LaunchButton} id=${card.id} />` : null}
      </div>
    </article>
  `;
}

/** 一张今日卡（方案 A · 三面翻转活页卡）。docked：手机上拍板条移到卡组的吸底条里，卡内不再重复。 */
export function DeckCard({ card, cardIndex = 0, cardTotal = 0, docked = false, flash = false }) {
  const today = slices.today.value;
  const server = slices.server.value;
  const serial = cardTotal > 0 ? `NO. ${pad2(cardIndex + 1)} / ${pad2(cardTotal)}` : '';
  if (cardDecision(card)) return html`<${DecidedCard} card=${card} serial=${serial} fresh=${today.freshStampId === card.id} flash=${flash} />`;

  const isFixed = card.tier === 'blueprint';
  const eff = effectiveCard(card, today.refineSessions[card.id]);
  const open = today.openSections[card.id] || null;
  const activeFace = open === 'how' || open === 'why' ? open : 'overview';
  const full = computeEnergySummary(server).isFull && card.suggest === 'try';
  return html`
    <div class="today-card-stack">
      <div class="today-stack-layer is-back" aria-hidden="true"></div>
      <div class="today-stack-layer is-mid" aria-hidden="true"></div>
      <article class=${cx('today-card', isFixed && 'is-fixed', today.todayRefineId === card.id && 'is-refining', flash && 'card-jump-flash')} data-card-id=${card.id}>
        <div class="today-card-topbar">
          <div class="today-card-meta">
            ${serial ? html`<span class="today-serial">${serial}</span>` : null}
            <span>${cardMetaLabel(card)}</span>
            ${isFixed ? html`<span class="meta-sep">·</span><span class="meta-fixed">已定稿</span>` : null}
          </div>
          <div class="today-face-nav" role="tablist" aria-label="卡片面切换">
            ${FACES.map((f) => {
              const selected = activeFace === f.id;
              return html`
                <button key=${f.id} type="button" role="tab" class=${cx('today-face-btn', selected && 'is-active')}
                  aria-selected=${selected ? 'true' : 'false'}
                  aria-controls=${selected ? `${f.id}-${card.id}` : undefined}
                  onClick=${() => setCardFace(card.id, f.id)}>
                  ${f.label}
                </button>
              `;
            })}
          </div>
        </div>

        ${activeFace === 'overview' ? html`<${OverviewFace} card=${card} eff=${eff} full=${full} />` : null}
        ${activeFace === 'how' ? html`<${HowFace} card=${card} eff=${eff} />` : null}
        ${activeFace === 'why' ? html`<${WhyFace} card=${card} />` : null}
        ${docked ? null : html`<${CardFoot} card=${card} />`}
      </article>
    </div>
  `;
}
