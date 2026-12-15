// 非首屏组件按需加载：首屏只下载今日需要的模块，其余页面和弹窗在首次用到或浏览器空闲时再取。
import { useEffect, useState } from 'preact/hooks';
import { html } from './html.js';

const loaders = new Set();

/**
 * 包一层可延迟加载的组件。load 返回模块 Promise，pick 从模块里取组件。
 * 未加载完时渲染 fallback（默认不渲染），加载失败时下次渲染会重试。
 */
export function lazy(load, pick, fallback = null) {
  let Component = null;
  let pending = null;
  const fetchOnce = () => {
    pending ??= load().then((mod) => { Component = pick(mod); return Component; }, (err) => { pending = null; throw err; });
    return pending;
  };
  loaders.add(fetchOnce);
  function Lazy(props) {
    const [, setReady] = useState(0);
    useEffect(() => {
      if (Component) return undefined;
      let alive = true;
      fetchOnce().then(() => { if (alive) setReady((n) => n + 1); }, () => {});
      return () => { alive = false; };
    }, []);
    return Component ? html`<${Component} ...${props} />` : (typeof fallback === 'function' ? fallback(props) : fallback);
  }
  Lazy.preload = fetchOnce;
  return Lazy;
}

/** 首屏绘制后，浏览器空闲时依次预取全部延迟组件，让第一次切页、开弹窗不等网络。 */
export function preloadLazyWhenIdle() {
  const idle = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 200));
  const queue = [...loaders];
  const next = () => {
    const fn = queue.shift();
    if (!fn) return;
    fn().catch(() => {}).finally(() => idle(next, { timeout: 2000 }));
  };
  idle(next, { timeout: 2000 });
}
