import { cloneElement, toChildArray } from 'preact';
import { useId } from 'preact/hooks';
import { cx, html } from '../core/html.js';

/**
 * 表单字段：标签 + 控件 + 提示 + 错误。
 * 唯一的子元素就是控件（input / select / textarea），这里给它补上 id、aria-describedby、aria-invalid。
 */
export function Field({ label, hint, error, class: className, children }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : '';
  const errorId = error ? `${id}-error` : '';
  const [control] = toChildArray(children);
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const input = control && typeof control === 'object'
    ? cloneElement(control, {
      id: control.props.id || id,
      'aria-describedby': describedBy,
      'aria-invalid': error ? 'true' : undefined,
    })
    : control;
  return html`
    <div class=${cx('ui-field', className)}>
      <label class="ui-field-label" for=${control?.props?.id || id}>${label}</label>
      ${input}
      ${hint ? html`<p class="ui-field-hint" id=${hintId}>${hint}</p>` : null}
      ${error ? html`<p class="ui-field-error" id=${errorId} role="alert">${error}</p>` : null}
    </div>
  `;
}
