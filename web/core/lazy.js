// 非首屏组件按需加载：首屏只下载今日需要的模块，其余页面和弹窗在首次用到或浏览器空闲时再取。
import { useEffect, useState } from 'preact/hooks';
import { html } from './html.js';

const loaders = new Set();
/** 加载失败、等着重试的组件实例。网络恢复或用户再点一下时统一重试。 */
const waiting = new Set();
let lastRetry = 0;

function retryWaiting() {
  const now = Date.now();
  if (!waiting.size || now - lastRetry < 1500) return;
  lastRetry = now;
  for (const retry of [...waiting]) retry();
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', retryWaiting);
  // 弹窗类组件失败时页面上没有重试按钮：用户的下一次点击就顺手重试一次。
  window.addEventListener('pointerdown', retryWaiting, { capture: true, passive: true });
}

function LoadFailed({ onRetry }) {
  return html`
    <div class="lazy-failed" role="alert">
      <p>这一页没打开，可能是网络不稳。</p>
      <button type="button" class="btn primary" onClick=${onRetry}>重试</button>
    </div>
  `;
}

/**
 * 包一层可延迟加载的组件。load 返回模块 Promise，pick 从模块里取组件。
 * 未加载完时渲染 fallback（默认不渲染）。加载失败时：页面类（有 fallback）显示「重试」，
 * 弹窗类（无 fallback）在网络恢复或下一次点击时自动重试，不会永远停在「正在打开…」。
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
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (Component) return undefined;
      let alive = true;
      const retry = () => { waiting.delete(retry); if (alive) { setFailed(false); setAttempt((n) => n + 1); } };
      fetchOnce().then(() => { if (alive) setReady((n) => n + 1); }, () => {
        if (!alive) return;
        setFailed(true);
        waiting.add(retry);
      });
      return () => { alive = false; waiting.delete(retry); };
    }, [attempt]);
    if (Component) return html`<${Component} ...${props} />`;
    if (failed && fallback) return html`<${LoadFailed} onRetry=${() => setAttempt((n) => n + 1)} />`;
    return typeof fallback === 'function' ? fallback(props) : fallback;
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
