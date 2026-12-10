import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { cardDecision } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { useMediaQuery } from '../../ui/useMediaQuery.js';
import { goToSlide, stepSlide, syncSlideFromScroll } from './actions.js';
import { ClosingSlide } from './ClosingSlide.js';
import { CardFoot, DeckCard, WildIntro } from './DeckCard.js';

/** 与 today.css 的断点一致：这以下拍板条做成吸底条。 */
export const DOCK_QUERY = '(max-width: 1023px)';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const SCROLL_IDLE_MS = 120;

function isTyping(el) {
  return Boolean(el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable));
}

function slideLabel(slide, i, total) {
  return slide.type === 'closing' ? `第 ${i + 1} / ${total} 张：收尾页` : `第 ${i + 1} / ${total} 张：${slide.card.title}`;
}

function Dots({ slides, index }) {
  return html`
    <div class="deck-dots" role="group" aria-label="卡片进度">
      ${slides.map((s, i) => {
        const kind = s.type === 'closing' ? 'is-closing' : s.card.slot === 'awaken' ? 'is-awaken' : s.card.slot === 'wild' ? 'is-wild' : 'is-main';
        return html`
          <button key=${s.type === 'closing' ? 'closing' : s.card.id} type="button"
            class=${cx('deck-dot', kind, s.type === 'card' && cardDecision(s.card) && 'is-decided', i === index && 'is-current')}
            aria-label=${s.type === 'closing' ? '收尾页' : `第 ${i + 1} 张：${s.card.title}`}
            aria-current=${i === index ? 'step' : undefined}
            onClick=${() => goToSlide(i)}></button>
        `;
      })}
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

/**
 * 横向 scroll-snap 卡组（UX-09）：手指 / 触控板跟手滑动、惯性和回弹都交给浏览器；
 * 停下后（scrollend，旧浏览器用滚动静止兜底）把看到的那张写回 todayIndex；
 * 反过来圆点、按钮、键盘、自动翻页改了下标，就把卡组滚过去。
 * 只有当前这张占高度、可聚焦，其余的高度为 0 并且 inert，所以页面高度跟着当前卡走。
 */
function useSnapTrack(trackRef, index, count) {
  const reduced = useMediaQuery(REDUCED_MOTION);
  const settled = useRef(false);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const target = track?.children[index];
    if (!target) return;
    const visible = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (visible !== index) {
      track.scrollTo({ left: target.offsetLeft, behavior: settled.current && !reduced ? 'smooth' : 'instant' });
    }
    settled.current = true;
    // 焦点留在已经翻走（inert）的那张里会丢，交给当前这张。
    if (track.contains(document.activeElement) && !target.contains(document.activeElement)) target.focus({ preventScroll: true });
  }, [index, count]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    let idle = null;
    const settle = () => {
      clearTimeout(idle);
      const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      if (i >= 0 && i < track.children.length) syncSlideFromScroll(i);
    };
    const supportsScrollEnd = 'onscrollend' in window;
    const onScroll = () => {
      clearTimeout(idle);
      idle = setTimeout(settle, SCROLL_IDLE_MS);
    };
    if (supportsScrollEnd) track.addEventListener('scrollend', settle);
    else track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(idle);
      track.removeEventListener('scrollend', settle);
      track.removeEventListener('scroll', onScroll);
    };
  }, []);
}

/** 今日卡组：进度圆点、「1 / N」、左右按钮、横向滑动的卡片，手机上加吸底拍板条。 */
export function Deck({ deck, index, flashId }) {
  const trackRef = useRef(null);
  const docking = useMediaQuery(DOCK_QUERY);
  const { slides } = deck;
  useArrowKeys();
  useSnapTrack(trackRef, index, slides.length);

  const current = slides[index];
  const dockCard = docking && current?.type === 'card' && !cardDecision(current.card) ? current.card : null;

  return html`
    <section class=${cx('today-deck', dockCard && 'has-dock')} aria-label="今日卡片" aria-roledescription="卡组">
      <div class="deck-progress-bar">
        <${Dots} slides=${slides} index=${index} />
        ${slides.length > 1 ? html`<div class="deck-locator" aria-live="polite">${index + 1} / ${slides.length}</div>` : null}
      </div>

      <div class="deck-stage">
        <button type="button" class="deck-nav prev" disabled=${index <= 0} aria-label="上一张" onClick=${() => stepSlide(-1)}>‹</button>
        <div class="deck-column">
          <div class="deck-track" ref=${trackRef}>
            ${slides.map((s, i) => html`
              <div key=${s.type === 'closing' ? 'closing' : s.card.id}
                class=${cx('deck-slide', i === index && 'is-current')}
                role="group" aria-roledescription="卡片" aria-label=${slideLabel(s, i, slides.length)}
                tabindex="-1" inert=${i !== index}>
                ${s.type === 'closing'
                  ? html`<${ClosingSlide} coreCount=${deck.coreCards.length} />`
                  : html`
                    ${s.card.slot === 'wild' ? html`<${WildIntro} coreAllDecided=${deck.coreAllDecided} />` : null}
                    <${DeckCard} card=${s.card} cardIndex=${i} cardTotal=${slides.filter((x) => x.type === 'card').length} docked=${docking} flash=${flashId === s.card.id} />
                  `}
              </div>
            `)}
          </div>
          ${dockCard ? html`<div class="deck-dock"><${CardFoot} card=${dockCard} /></div>` : null}
        </div>
        <button type="button" class="deck-nav next" disabled=${index >= slides.length - 1} aria-label="下一张" onClick=${() => stepSlide(1)}>›</button>
      </div>

      ${slides.length > 1 ? html`<p class="mobile-swipe-hint" aria-hidden="true">左右滑动翻页</p>` : null}
    </section>
  `;
}

/** 当前下标夹在卡组范围内。 */
export function clampIndex(deck) {
  return Math.max(0, Math.min(slices.today.value.todayIndex || 0, Math.max(0, deck.slides.length - 1)));
}
