// 跟进页的小动效钩子。位置、宽度这类随布局变的值都在挂载后写进 style，渲染出的 HTML 不带内联样式。
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

/** 页签下面那道金线：跟着选中的那一项滑过去。返回挂在标签栏上的 ref。 */
export function useSlidingInk(activeKey) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) return undefined;
    const place = () => {
      const on = bar.querySelector('[aria-selected="true"]');
      const ink = bar.querySelector('.fl-ink');
      if (!on || !ink || !on.offsetWidth) return;
      const pad = parseFloat(getComputedStyle(on).paddingLeft) || 0;
      const padR = parseFloat(getComputedStyle(on).paddingRight) || 0;
      ink.style.width = `${on.offsetWidth - pad - padR}px`;
      ink.style.transform = `translateX(${on.offsetLeft + pad}px)`;
    };
    place();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    ro?.observe(bar);
    return () => ro?.disconnect();
  }, [activeKey]);
  return ref;
}

/** 把一个 CSS 变量写到元素上（进度条填充比例之类）。 */
export function useCssVar(name, value) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    ref.current?.style.setProperty(name, value);
  }, [name, value]);
  return ref;
}

/** 数值变了就让元素「跳」一下；首次挂载不跳。 */
export function useBump(value) {
  const ref = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = ref.current;
    if (!el) return;
    el.classList.remove('is-bump');
    void el.offsetWidth;
    el.classList.add('is-bump');
  }, [value]);
  return ref;
}

/** 首屏入场动画放完就收起来：之后勾选、记一笔、翻周，都只动被点到的那一块。 */
export function useIntro(ms = 1200) {
  const ref = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => ref.current?.classList.remove('is-intro'), ms);
    return () => clearTimeout(t);
  }, []);
  return ref;
}
