import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

/*
 * 今日卡组的滑卡引擎（UX-09 v2）：卡片绝对定位叠在舞台里，每帧按「离当前卡 d 张」算位置。
 * - 跟手拖拽（鼠标 / 手指），松手按速度惯性翻页，一次最多翻一张，到头橡皮筋回弹；
 * - 触控板横滑同样跟手，停下后吸附；
 * - 下标由外面（store 的 todayIndex）说了算：圆点、按钮、键盘、自动翻页改下标，这里用弹簧动过去；
 *   用户拖完 / 横滑完，通过 onSettle 把新下标写回去。
 * 旁边两张露出一截、盖一层纸色蒙版（--veil），非当前卡 inert，点它由卡组按落点左右翻页。
 */

const GAP_WIDE = 36;
const GAP_NARROW = 12;
const NARROW = '(max-width: 820px)';
const REDUCED = '(prefers-reduced-motion: reduce)';
const SPRING_K = 200;
const SPRING_C = 2 * Math.sqrt(SPRING_K) * 0.86;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rubber = (x) => (0.38 * x) / (1 + x);
const matches = (q) => Boolean(globalThis.matchMedia?.(q).matches);

/** 离当前卡 d 张的那张：并排平移，略缩小下沉，盖纸色蒙版，两张以外淡出。 */
function place(el, d, w) {
  const ad = Math.abs(d);
  const near = Math.min(ad, 1);
  const gap = matches(NARROW) ? GAP_NARROW : GAP_WIDE;
  // 邻卡缩小后两边会往里收；把收进去的那段补回来，卡与卡之间看上去始终隔 gap
  const tx = d * (w + gap) - Math.sign(d) * near * w * 0.0375;
  el.style.transform = `translate3d(${tx.toFixed(2)}px, ${(near * 16).toFixed(2)}px, 0) scale(${(1 - near * 0.075).toFixed(4)})`;
  el.style.setProperty('--veil', (near * 0.5).toFixed(3));
  el.style.opacity = ad > 1.5 ? String(Math.max(0, 1 - (ad - 1.5) * 1.8)) : '1';
  el.style.visibility = ad > 2.6 ? 'hidden' : '';
  el.style.zIndex = String(100 - Math.round(ad * 10));
  el.style.setProperty('--k', String(Math.round(ad)));
}

export function useSlideDeck({ portRef, stageRef, index, count, onSettle, onStep }) {
  const s = useRef({ pos: index, vel: 0, target: index, raf: 0, last: 0, drag: null, suppressUntil: 0, wheelBase: null, wheelTimer: 0, mounted: false }).current;
  const settleRef = useRef(onSettle);
  const stepRef = useRef(onStep);
  settleRef.current = onSettle;
  stepRef.current = onStep;

  const width = () => stageRef.current?.clientWidth || 1;
  const slides = () => Array.from(stageRef.current?.children || []);
  const last = () => Math.max(0, slides().length - 1);

  function paint() {
    const w = width();
    slides().forEach((el, i) => place(el, i - s.pos, w));
  }

  function syncHeight() {
    const stage = stageRef.current;
    const el = slides()[s.target];
    if (!stage || !el) return;
    stage.style.height = `${el.offsetHeight}px`;
  }

  function frame(now) {
    const dt = Math.min(0.032, (now - s.last) / 1000 || 0.016);
    s.last = now;
    const a = -SPRING_K * (s.pos - s.target) - SPRING_C * s.vel;
    s.vel += a * dt;
    s.pos += s.vel * dt;
    if (Math.abs(s.pos - s.target) < 0.0006 && Math.abs(s.vel) < 0.003) {
      s.pos = s.target;
      s.vel = 0;
      s.raf = 0;
      paint();
      return;
    }
    paint();
    s.raf = requestAnimationFrame(frame);
  }

  function kick() {
    if (matches(REDUCED)) {
      s.pos = s.target;
      s.vel = 0;
      paint();
      return;
    }
    if (!s.raf) {
      s.last = performance.now();
      s.raf = requestAnimationFrame(frame);
    }
  }

  function stop() {
    cancelAnimationFrame(s.raf);
    s.raf = 0;
  }

  /* 下标变了（或张数变了）：弹簧动过去；第一次直接就位。 */
  useLayoutEffect(() => {
    s.target = clamp(index, 0, last());
    if (!s.mounted) {
      s.mounted = true;
      s.pos = s.target;
      paint();
    } else if (!s.drag?.on) {
      kick();
    }
    syncHeight();
  }, [index, count]);

  /* 舞台高度跟当前卡走；卡里换面、拍板时高度变化也跟上。 */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { syncHeight(); paint(); });
    ro.observe(stage);
    slides().forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [count]);

  useEffect(() => {
    const port = portRef.current;
    if (!port) return undefined;

    const onDown = (e) => {
      if (e.button !== 0 || e.target.closest('input, textarea, select, [contenteditable]')) return;
      s.drag = { x0: e.clientX, y0: e.clientY, p0: s.pos, id: e.pointerId, on: false, samples: [{ t: e.timeStamp, x: e.clientX }] };
    };
    const onMove = (e) => {
      const d = s.drag;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x0;
      const dy = e.clientY - d.y0;
      if (!d.on) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          d.on = true;
          try { port.setPointerCapture(e.pointerId); } catch { /* 已松手 */ }
          port.classList.add('is-dragging');
          stop();
          s.vel = 0;
        } else if (Math.abs(dy) > 10) {
          s.drag = null;
          return;
        } else return;
      }
      const max = last();
      let p = d.p0 - dx / width();
      if (p < 0) p = -rubber(-p);
      else if (p > max) p = max + rubber(p - max);
      s.pos = p;
      paint();
      d.samples.push({ t: e.timeStamp, x: e.clientX });
      if (d.samples.length > 6) d.samples.shift();
    };
    const onUp = (e) => {
      const d = s.drag;
      if (!d || e.pointerId !== d.id) return;
      s.drag = null;
      if (!d.on) return;
      port.classList.remove('is-dragging');
      s.suppressUntil = performance.now() + 120;
      const a = d.samples[0];
      const b = d.samples[d.samples.length - 1];
      const v = (-((b.x - a.x) / Math.max(8, b.t - a.t)) * 1000) / width();
      const base = Math.round(d.p0);
      const t = clamp(clamp(Math.round(s.pos + v * 0.2), base - 1, base + 1), 0, last());
      s.vel = clamp(v, -6, 6);
      s.target = t;
      kick();
      settleRef.current?.(t);
    };

    const onWheel = (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      stop();
      if (s.wheelBase == null) s.wheelBase = s.target;
      const max = last();
      s.pos = clamp(s.pos + (e.deltaX / width()) * 0.9, Math.max(-0.22, s.wheelBase - 1), Math.min(max + 0.22, s.wheelBase + 1));
      s.vel = 0;
      paint();
      clearTimeout(s.wheelTimer);
      s.wheelTimer = setTimeout(() => {
        s.wheelBase = null;
        const t = clamp(Math.round(s.pos), 0, max);
        s.target = t;
        kick();
        settleRef.current?.(t);
      }, 110);
    };

    /* 点到两边露出来的卡（它们 inert，点击落在卡组上）：按落点翻一张。 */
    const onClick = (e) => {
      if (e.target.closest('.deck-slide.is-current, .deck-nav')) return;
      const cur = stageRef.current?.querySelector('.deck-slide.is-current');
      if (!cur) return;
      const r = cur.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom + 24) return;
      if (e.clientX > r.right) stepRef.current?.(1);
      else if (e.clientX < r.left) stepRef.current?.(-1);
    };

    /* 拖完松手的那次 click 在最外层捕获阶段吞掉（游客示例的拦截层也就不会误弹） */
    const swallow = (e) => {
      if (performance.now() < s.suppressUntil && port.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onResize = () => paint();

    port.addEventListener('pointerdown', onDown);
    port.addEventListener('pointermove', onMove);
    port.addEventListener('pointerup', onUp);
    port.addEventListener('pointercancel', onUp);
    port.addEventListener('wheel', onWheel, { passive: false });
    port.addEventListener('click', onClick);
    window.addEventListener('click', swallow, true);
    window.addEventListener('resize', onResize);
    return () => {
      stop();
      clearTimeout(s.wheelTimer);
      port.removeEventListener('pointerdown', onDown);
      port.removeEventListener('pointermove', onMove);
      port.removeEventListener('pointerup', onUp);
      port.removeEventListener('pointercancel', onUp);
      port.removeEventListener('wheel', onWheel);
      port.removeEventListener('click', onClick);
      window.removeEventListener('click', swallow, true);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  /* 卡组左右露卡要伸到主舞台两边：算出页面列和主舞台的宽度差，写成 --deck-bleed。 */
  useEffect(() => {
    const port = portRef.current;
    const main = port?.closest('.main');
    const column = port?.parentElement;
    if (!port || !main || !column || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const m = main.getBoundingClientRect();
      const c = column.getBoundingClientRect();
      const bleed = Math.max(0, Math.min(c.left - m.left, m.right - c.right, 320));
      port.style.setProperty('--deck-bleed', `${Math.floor(bleed)}px`);
      paint();
    };
    const ro = new ResizeObserver(update);
    ro.observe(main);
    ro.observe(column);
    update();
    return () => ro.disconnect();
  }, []);
}

/**
 * 卡片内容变了（换面、拍板、改主意、留理由）：高度从旧值平滑过渡到新值。
 * key 变化时才动；ref 指向卡片本身（换成另一个组件时也跟着换）。
 */
export function useHeightMorph(ref, key) {
  const prev = useRef({ key, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const h1 = el.offsetHeight;
    const { key: k0, h: h0 } = prev.current;
    prev.current = { key, h: h1 };
    if (k0 === key || !h0 || Math.abs(h1 - h0) < 2 || matches(REDUCED)) return undefined;
    el.style.height = `${h0}px`;
    el.style.overflow = 'hidden';
    void el.offsetHeight;
    el.style.transition = 'height 460ms var(--ease)';
    el.style.height = `${h1}px`;
    const done = () => {
      el.style.height = '';
      el.style.overflow = '';
      el.style.transition = '';
      prev.current.h = el.offsetHeight;
    };
    const timer = setTimeout(done, 500);
    return () => { clearTimeout(timer); done(); };
  }, [key]);
  /* 不在动画里时也记下最新高度（窗口变宽、字体载入） */
  useEffect(() => {
    const el = ref.current;
    if (el && !el.style.height) prev.current.h = el.offsetHeight;
  });
}
