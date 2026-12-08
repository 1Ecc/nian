import { useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { closeDrop, submitDrop } from './actions.js';

const DESTS = [
  { id: 'daily', label: '放入明天早上自动筛选优先评估' },
  { id: 'wish', label: '直接放进「跟进 → 在等」替我守着条件' },
];

function DropForm() {
  const [text, setText] = useState('');
  const [dest, setDest] = useState('daily');
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    if (!(await submitDrop(value, dest))) setBusy(false);
  };
  return html`
    <form onSubmit=${onSubmit} class="drop-form">
      <div class="ui-dialog-body">
        <p class="drop-guide">${COPY.dropGuide}</p>
        <textarea class="input" rows="4" required data-autofocus aria-label="链接或念头"
          placeholder="贴一个链接（需公开 HTTP/HTTPS），或者记下一句一闪而过的念头…"
          value=${text} onInput=${(e) => setText(e.currentTarget.value)}></textarea>
        <fieldset class="drop-dests">
          <legend class="sr">放到哪里</legend>
          ${DESTS.map((d) => html`
            <label key=${d.id} class="drop-dest">
              <input type="radio" name="dest" value=${d.id} checked=${dest === d.id} onChange=${() => setDest(d.id)} />
              <span>${d.label}</span>
            </label>
          `)}
        </fieldset>
      </div>
      <div class="ui-dialog-foot">
        <${Button} variant="ghost" onClick=${closeDrop}>取消</${Button}>
        <${Button} type="submit" variant="primary" busy=${busy}>丢进去</${Button}>
      </div>
    </form>
  `;
}

/** 全局「丢给小念」弹窗（导航栏和手机顶栏都能打开）。 */
export function DropDialog() {
  const { dropOpen } = slices.shell.value;
  return html`
    <${Dialog} open=${dropOpen} onClose=${closeDrop} title="丢给小念" titleId="drop-title" class="is-narrow">
      ${dropOpen ? html`<${DropForm} />` : null}
    </${Dialog}>
  `;
}
