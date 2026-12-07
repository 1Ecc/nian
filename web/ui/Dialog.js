import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { cx, html } from '../core/html.js';

/**
 * 模态弹窗，基于原生 <dialog> + showModal()：焦点圈在弹窗内、背景自动不可交互。
 * 受控：open 决定开关；Esc、点遮罩、点 × 都只调用 onClose，由调用方改 open。
 * 打开时聚焦 [data-autofocus]（没有就聚焦弹窗本身），关闭后把焦点还给打开前的元素。
 */
export function Dialog({ open, onClose, title, titleId, class: className, headExtra, children }) {
  const ref = useRef(null);
  const returnTo = useRef(null);
  const pressStartedOnBackdrop = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnTo.current = document.activeElement;
      dialog.showModal();
      (dialog.querySelector('[data-autofocus]') || dialog).focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => () => {
    if (ref.current?.open) ref.current.close();
  }, []);

  const handleClose = () => {
    const target = returnTo.current;
    returnTo.current = null;
    if (target?.isConnected) target.focus();
  };
  const handleCancel = (e) => {
    e.preventDefault();
    onClose?.();
  };
  // 弹窗内的按键不再冒泡到页面（今日左右翻卡、Esc 关对话栏等全局快捷键）。
  const handleKeyDown = (e) => e.stopPropagation();
  const handlePointerDown = (e) => { pressStartedOnBackdrop.current = e.target === ref.current; };
  const handleClick = (e) => {
    if (e.target === ref.current && pressStartedOnBackdrop.current) onClose?.();
    pressStartedOnBackdrop.current = false;
  };

  return html`
    <dialog
      ref=${ref}
      class=${cx('ui-dialog', className)}
      aria-labelledby=${titleId}
      tabindex="-1"
      onClose=${handleClose}
      onCancel=${handleCancel}
      onKeyDown=${handleKeyDown}
      onPointerDown=${handlePointerDown}
      onClick=${handleClick}
    >
      ${open ? html`
        <div class="ui-dialog-frame">
          <header class="ui-dialog-head">
            <h2 class="ui-dialog-title" id=${titleId}>${title}</h2>
            ${headExtra}
            <button type="button" class="icon-circle-btn" aria-label="关闭" onClick=${() => onClose?.()}>×</button>
          </header>
          ${children}
        </div>
      ` : null}
    </dialog>
  `;
}
