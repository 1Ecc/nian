import { COPY } from '../../copy.js';
import { cardDecision, cardReason, computeEnergySummary, normalizeSignals } from '../../core/cards.js';
import { safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { openLaunch } from '../follow/index.js';
import { RocketIcon } from '../follow/icons.js';
import {
  decide, openRefine, setReason, skipWild, toggleSection, undoDecide,
} from './actions.js';
import { afterDecisionText, cardMetaLabel, effectiveCard } from './model.js';

const VERDICTS = ['try', 'wait', 'pass'];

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
 * 拍板条：试一下 / 再等等 / 不做 + 「先聊两句」（UX-11）或已定稿卡的开工指令。
 * 桌面在卡片底部；手机由卡组放进吸底条（见 Deck 的 deck-dock）。
 */
export function CardFoot({ card }) {
  const refining = slices.today.value.todayRefineId === card.id;
  const isFixed = card.tier === 'blueprint';
  return html`
    <div class="today-card-foot">
      <div class="today-verdicts" role="group" aria-label="拍板">
        ${VERDICTS.map((v) => html`
          <${Button} key=${v} variant=${card.suggest === v ? 'primary' : undefined} onClick=${() => decide(card.id, v)}>${COPY.decisionLabel[v]}</${Button}>
        `)}
      </div>
      ${isFixed ? html`<${LaunchButton} id=${card.id} />` : html`
        <${Button} variant="ghost" class=${cx('today-refine-btn', refining && 'is-active')} aria-pressed=${refining ? 'true' : 'false'}
          title="拍板前先和小念把这件事改得更合你" onClick=${() => openRefine(card.id)}>
          <svg class="today-refine-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12.5a7.5 7.5 0 0 1-10.9 6.7L4.5 20.5l1.3-4.2A7.5 7.5 0 1 1 20 12.5Z" /></svg>
          <span>先聊两句</span>
        </${Button}>
      `}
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

function HowSection({ card, eff }) {
  return html`
    <div class="today-detail" id=${`how-${card.id}`}>
      <section class="today-detail-sec">
        <h4>你可以这样做</h4>
        <p class=${eff.patch?.yours ? 'diff-mark' : undefined}>${eff.yours}</p>
      </section>
      <section class="today-detail-sec">
        <h4>步骤</h4>
        <ol class="today-steps">${eff.steps.map((s) => html`<li key=${s}>${s}</li>`)}</ol>
        <div class="today-lines">
          <div><strong>算成立：</strong>${eff.pass}</div>
          <div class="muted"><strong>止损线：</strong>${eff.stop}</div>
        </div>
      </section>
      ${card.cheaper ? html`<section class="today-detail-sec"><h4>更省的做法</h4><p>${card.cheaper}</p></section>` : null}
      ${card.recipe ? html`<section class="today-detail-sec"><h4>原作者是怎么做的</h4><${Recipe} recipe=${card.recipe} /></section>` : null}
    </div>
  `;
}

function WhySection({ card }) {
  const sigs = normalizeSignals(card.signals);
  return html`
    <div class="today-detail" id=${`why-${card.id}`}>
      ${sigs.length ? html`
        <section class="today-detail-sec">
          <h4>发生了什么</h4>
          <ul class="today-signals">
            ${sigs.map((s) => html`
              <li key=${s.title}>
                <span class="today-sig-src">${s.src}</span>
                ${safeUrl(s.url) !== '#' ? html`<${ExternalLink} url=${s.url}>${s.title}</${ExternalLink}>` : html`<span>${s.title}</span>`}
                ${s.when ? html`<span class="faint">${s.when}</span>` : null}
              </li>
            `)}
          </ul>
        </section>
      ` : null}
      <section class="today-detail-sec"><h4>什么变得可能了</h4><p>${card.shift}</p></section>
      ${card.fit?.length ? html`<section class="today-detail-sec"><h4>为什么是你</h4><ul class="today-bullets">${card.fit.map((f) => html`<li key=${f}>${f}</li>`)}</ul></section>` : null}
      ${card.against?.length ? html`<section class="today-detail-sec"><h4>反方意见</h4><ul class="today-bullets">${card.against.map((a) => html`<li key=${a}>${a}</li>`)}</ul></section>` : null}
    </div>
  `;
}

function LayerToggle({ card, section, label, open }) {
  const active = open === section;
  return html`
    <button type="button" class=${cx('layer-toggle', active && 'active')} aria-expanded=${active ? 'true' : 'false'}
      aria-controls=${active ? `${section}-${card.id}` : undefined} onClick=${() => toggleSection(card.id, section)}>
      ${label} ${active ? '▴' : '▾'}
    </button>
  `;
}

function DecidedCard({ card, fresh, flash }) {
  const dec = cardDecision(card);
  const reason = cardReason(card);
  const reasons = COPY.decisionReasons[dec] || COPY.passReasons;
  const label = COPY.decisionLabel[dec] || dec;
  return html`
    <article class=${cx('today-card', 'is-decided', flash && 'card-jump-flash')} data-card-id=${card.id}>
      <div class=${cx('stamp', fresh && 'stamp-in')} role="img" aria-label=${`已拍板：${label}`}>${COPY.decisionMark[dec] || ''}</div>
      <div class="today-card-meta">
        <span>${cardMetaLabel(card)}</span>
        <span class="meta-sep">·</span>
        <span>已拍板：${label}</span>
      </div>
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
      <div class="today-decided-foot">
        <button type="button" class="today-link-btn" onClick=${() => undoDecide(card.id)}>改主意</button>
        ${card.tier === 'blueprint' ? html`<${LaunchButton} id=${card.id} />` : null}
      </div>
    </article>
  `;
}

/** 一张今日卡。docked：手机上拍板条移到卡组的吸底条里，卡内不再重复。 */
export function DeckCard({ card, docked = false, flash = false }) {
  const today = slices.today.value;
  const server = slices.server.value;
  if (cardDecision(card)) return html`<${DecidedCard} card=${card} fresh=${today.freshStampId === card.id} flash=${flash} />`;

  const isFixed = card.tier === 'blueprint';
  const eff = effectiveCard(card, today.refineSessions[card.id]);
  const open = today.openSections[card.id] || null;
  const full = computeEnergySummary(server).isFull && card.suggest === 'try';
  return html`
    <article class=${cx('today-card', isFixed && 'is-fixed', today.todayRefineId === card.id && 'is-refining', flash && 'card-jump-flash')} data-card-id=${card.id}>
      <div class="today-card-meta">
        <span>${cardMetaLabel(card)}</span>
        ${isFixed ? html`<span class="meta-sep">·</span><span class="meta-fixed">已定稿</span>` : null}
      </div>
      <h2 class="today-card-title">${card.title}</h2>
      <p class="today-card-hook"><span class="today-hook-pre">因为</span> ${card.hook}</p>

      <dl class="today-facts">
        <div class="today-fact-row"><dt>要投入</dt><dd class=${eff.patch?.cost ? 'diff-mark' : undefined}>${eff.cost}</dd></div>
        <div class="today-fact-row"><dt>怎么算成</dt><dd class=${eff.patch?.test?.pass ? 'diff-mark' : undefined}>${eff.pass}</dd></div>
        <div class="today-fact-row">
          <dt>它的建议</dt>
          <dd><strong>${COPY.decisionLabel[card.suggest] || card.suggest}</strong><span class="faint"> — </span>${card.suggestWhy}${full ? '（这周在试的已经满了）' : ''}</dd>
        </div>
      </dl>

      <div class="today-layer-toggles">
        <${LayerToggle} card=${card} section="how" label="怎么做" open=${open} />
        <${LayerToggle} card=${card} section="why" label="为什么这么说" open=${open} />
      </div>
      ${open === 'how' ? html`<${HowSection} card=${card} eff=${eff} />` : null}
      ${open === 'why' ? html`<${WhySection} card=${card} />` : null}
      ${docked ? null : html`<${CardFoot} card=${card} />`}
    </article>
  `;
}
