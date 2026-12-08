import { useState } from 'preact/hooks';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Field } from '../../ui/Field.js';
import { closeWish, submitWish } from './actions.js';

function WishForm() {
  const [draft, setDraft] = useState({ title: '', ready: '', missing: '' });
  const [busy, setBusy] = useState(false);
  const bind = (key) => ({ value: draft[key], onInput: (e) => { const v = e.currentTarget.value; setDraft((d) => ({ ...d, [key]: v })); } });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await submitWish({ title: draft.title.trim(), ready: draft.ready.trim(), missing: draft.missing.trim() });
    if (!ok) setBusy(false);
  };
  return html`
    <form onSubmit=${submit} class="wish-form">
      <div class="ui-dialog-body">
        <p class="muted">现在做不了没关系，写清楚缺哪块积木，小念替你盯着世界直到条件齐备。</p>
        <${Field} label="念头 / 梦想">
          <input class="input" data-autofocus required placeholder="例如：用本地模型做自己的数字分身播客" ...${bind('title')} />
        </${Field}>
        <${Field} label="目前已经就绪的积木（可选）">
          <input class="input" placeholder="例如：脚本流程已跑通" ...${bind('ready')} />
        </${Field}>
        <${Field} label="还在等的关键积木">
          <input class="input" required placeholder="例如：中文情感合成自然度过关且本地可跑" ...${bind('missing')} />
        </${Field}>
      </div>
      <div class="ui-dialog-foot">
        <${Button} variant="ghost" onClick=${closeWish}>取消</${Button}>
        <${Button} type="submit" variant="primary" busy=${busy}>种进「在等」</${Button}>
      </div>
    </form>
  `;
}

export function WishDialog() {
  const { wishOpen } = slices.follow.value;
  return html`
    <${Dialog} open=${wishOpen} onClose=${closeWish} title="+ 种一个念头" titleId="wish-title" class="is-narrow">
      ${wishOpen ? html`<${WishForm} />` : null}
    </${Dialog}>
  `;
}
