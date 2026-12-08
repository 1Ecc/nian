import { html } from '../../core/html.js';
import { Button } from '../../ui/Button.js';
import { undoRemoval } from './actions.js';

/** 刚删掉的条目在原位留 5 秒：说明已删除，可以撤销。 */
export function UndoRow({ pendingKey, label }) {
  return html`
    <li class="undo-row" role="status">
      <span>已移除「${label}」</span>
      <${Button} size="sm" variant="ghost" onClick=${() => undoRemoval(pendingKey)}>撤销</${Button}>
    </li>
  `;
}
