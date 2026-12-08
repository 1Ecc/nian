import { useEffect, useRef } from 'preact/hooks';
import { html } from '../core/html.js';
import { toastMessage } from '../core/toast.js';

const VISIBLE_MS = 2800;
const FADE_MS = 200;

/**
 * 轻提示。用 popover 进入顶层，所以在原生模态弹窗之上也看得见；
 * 每次出新提示都重新 showPopover()，保证压在最新打开的弹窗上面。
 */
export function Toast() {
  const ref = useRef(null);
  const { id, text } = toastMessage.value;
  useEffect(() => {
    const el = ref.current;
    if (!el || !id) return undefined;
    const canPop = typeof el.showPopover === 'function';
    if (canPop) {
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    }
    el.classList.add('show');
    const fade = setTimeout(() => el.classList.remove('show'), VISIBLE_MS);
    const hide = setTimeout(() => {
      if (canPop && el.matches(':popover-open')) el.hidePopover();
    }, VISIBLE_MS + FADE_MS);
    return () => { clearTimeout(fade); clearTimeout(hide); };
  }, [id]);
  return html`<div ref=${ref} class="toast" popover="manual" role="status" aria-live="polite">${text}</div>`;
}
