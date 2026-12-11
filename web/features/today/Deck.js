import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cardDecision } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { useMediaQuery } from '../../ui/useMediaQuery.js';
import { goToSlide, settleSlide, stepSlide } from './actions.js';
import { ClosingSlide } from './ClosingSlide.js';
import { CardFoot, DeckCard, WildIntro } from './DeckCard.js';
import { useSlideDeck } from './useSlideDeck.js';

/** 与 today.css 的断点一致：这以下拍板条做成吸底条。 */
export const DOCK_QUERY = '(max-width: 1023px)';
const INTRO_MS = 1500;
const pad2 = (n) => String(n).padStart(2, '0');

/** 每天第一次看到卡组时，卡片依次发进来；同一天再回来不重放。 */
let introPlayedFor = '';

function isTyping(el) {
  return Boolean(el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable));
}

function slideLabel(slide, i, total) {
  return slide.type === 'closing' ? `第 ${i + 1} / ${total} 张：收尾页` : `第 ${i + 1} / ${total} 张：${slide.card.title}`;
}

const slideKey = (s) => (s.type === 'closing' ? 'closing' : s.card.id);

/** 进度：01 02 03 … 收尾；拍过的换成印章字，当前那张下面有一道滑动的墨线。 */
function Progress({ slides, index }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const box = ref.current;
    const cur = box?.querySelector('.deck-pi.is-current');
    if (!box || !cur) return;
    box.style.setProperty('--ix', `${cur.offsetLeft + 6}px`);
    box.style.setProperty('--iw', `${Math.max(10, cur.offsetWidth - 12)}px`);
  });
  return html`
    <div class="deck-progress" ref=${ref} role="group" aria-label="卡片进度">
      ${slides.map((s, i) => {
        const dec = s.type === 'card' ? cardDecision(s.card) : null;
        const label = s.type === 'closing' ? '收尾' : dec ? COPY.decisionMark[dec] : s.card.slot === 'wild' ? '✦' : pad2(i + 1);
        return html`
          <button key=${slideKey(s)} type="button"
            class=${cx('deck-pi', i === index && 'is-current', dec && `is-decided v-${dec}`, s.type === 'card' && s.card.slot === 'wild' && 'is-wild')}
            aria-label=${s.type === 'closing' ? '收尾页' : `第 ${i + 1} 张：${s.card.title}${dec ? `（已拍：${COPY.decisionLabel[dec]}）` : ''}`}
            aria-current=${i === index ? 'step' : undefined}
            onClick=${() => goToSlide(i)}>${label}</button>
        `;
      })}
      <i class="deck-pi-ind" aria-hidden="true"></i>
    </div>
  `;
}

/** 左右翻：←/→ 键（输入框里、弹窗开着、带修饰键时不响应）。 */
function useArrowKeys() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (isTyping(document.activeElement) || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      stepSlide(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function useIntro() {
  const day = slices.server.value.day || '';
  const [on, setOn] = useState(() => introPlayedFor !== day);
  useEffect(() => {
    introPlayedFor = day;
    if (!on) return undefined;
    const t = setTimeout(() => setOn(false), INTRO_MS);
    return () => clearTimeout(t);
  }, []);
  return on;
}

const ChevronLeft = () => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 6-6 6 6 6" /></svg>`;
const ChevronRight = () => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 6 6 6-6 6" /></svg>`;

/**
 * 今日卡组：进度、左右按钮、并排滑卡（两边露出相邻卡并盖纸色蒙版），手机上加吸底拍板条。
 * 只有当前这张可聚焦；其余 inert，点它们由卡组按落点翻页。
 */
export function Deck({ deck, index, flashId }) {
  const portRef = useRef(null);
  const stageRef = useRef(null);
  const docking = useMediaQuery(DOCK_QUERY);
  const intro = useIntro();
  const { slides } = deck;
  useArrowKeys();
  useSlideDeck({ portRef, stageRef, index, count: slides.length, onSettle: settleSlide, onStep: stepSlide });

  // 焦点留在已经翻走（inert）的那张里会丢，交给当前这张。
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const cur = stage?.children[index];
    if (cur && stage.contains(document.activeElement) && !cur.contains(document.activeElement)) cur.focus({ preventScroll: true });
  }, [index]);

  const current = slides[index];
  const dockCard = docking && current?.type === 'card' && !cardDecision(current.card) ? current.card : null;
  const cardTotal = slides.filter((x) => x.type === 'card').length;

  return html`
    <section class=${cx('today-deck', dockCard && 'has-dock')} aria-label="今日卡片" aria-roledescription="卡组">
      <div class="deck-progress-bar">
        <${Progress} slides=${slides} index=${index} />
      </div>

      <div class="deck-port" ref=${portRef}>
        <button type="button" class="deck-nav prev" disabled=${index <= 0} aria-label="上一张" onClick=${() => stepSlide(-1)}><${ChevronLeft} /></button>
        <div class=${cx('deck-stage', intro && 'is-intro')} ref=${stageRef}>
          ${slides.map((s, i) => html`
            <div key=${slideKey(s)}
              class=${cx('deck-slide', i === index && 'is-current')}
              role="group" aria-roledescription="卡片" aria-label=${slideLabel(s, i, slides.length)}
              tabindex="-1" inert=${i !== index}>
              ${s.type === 'closing'
                ? html`<${ClosingSlide} deck=${deck} />`
                : html`
                  ${s.card.slot === 'wild' ? html`<${WildIntro} coreAllDecided=${deck.coreAllDecided} />` : null}
                  <${DeckCard} card=${s.card} cardIndex=${i} cardTotal=${cardTotal} docked=${docking} flash=${flashId === s.card.id} />
                `}
            </div>
          `)}
        </div>
        <button type="button" class="deck-nav next" disabled=${index >= slides.length - 1} aria-label="下一张" onClick=${() => stepSlide(1)}><${ChevronRight} /></button>
      </div>
      ${dockCard ? html`<div class="deck-dock"><${CardFoot} card=${dockCard} /></div>` : null}

      ${slides.length > 1 ? html`<p class="deck-hint" aria-hidden="true">${docking ? '左右滑动翻页' : '拖动、触控板横滑，或按 ← → 翻页'}</p>` : null}
    </section>
  `;
}

/** 当前下标夹在卡组范围内。 */
export function clampIndex(deck) {
  return Math.max(0, Math.min(slices.today.value.todayIndex || 0, Math.max(0, deck.slides.length - 1)));
}
