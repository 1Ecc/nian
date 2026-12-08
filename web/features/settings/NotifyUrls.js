import { useState } from 'preact/hooks';
import { html } from '../../core/html.js';
import { Button } from '../../ui/Button.js';
import { Field } from '../../ui/Field.js';
import { addNotifyUrl, removeNotifyUrl } from './actions.js';
import { UndoRow } from './UndoRow.js';

const KIND_LABELS = { schan: 'Server酱', ntfy: 'ntfy', bark: 'Bark', wecom: '企业微信' };
export const NOTIFY_EXAMPLES = [
  ['ntfy://你的主题', '手机装 ntfy，订阅同名主题'],
  ['bark://设备 Key', 'iPhone 装 Bark，复制 App 里的 Key'],
  ['schan://SendKey', '再加一个 Server酱'],
];

function NotifyRow({ item }) {
  const label = `${KIND_LABELS[item.kind] || item.kind} ${item.mask}`;
  return html`
    <li class="row-item notify-row">
      <div class="settings-row-main">
        <strong class="notify-kind">${KIND_LABELS[item.kind] || item.kind}</strong>
        <code class="notify-mask">${item.mask}</code>
      </div>
      <${Button} size="sm" variant="ghost" aria-label=${`移除 ${label}`} onClick=${() => removeNotifyUrl(item, label)}>移除</${Button}>
    </li>
  `;
}

/** 更多通知方式：一行一个通知地址（ntfy / Bark / Server酱 …），只显示打码后的样子。 */
export function NotifyUrls({ items, pending }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    const err = await addNotifyUrl(url.trim());
    setBusy(false);
    setError(err);
    if (!err) setUrl('');
  };
  return html`
    <section class="settings-section" aria-labelledby="notify-title">
      <div class="settings-section-head">
        <h4 class="settings-h4" id="notify-title">更多通知方式</h4>
        <span class="settings-note">最多 10 个，保存后只显示打码后的地址</span>
      </div>
      ${items.length ? html`
        <ul class="settings-list" aria-label="已添加的通知地址">
          ${items.map((item) => {
            const key = `notify:${item.id}`;
            return pending[key]
              ? html`<${UndoRow} key=${key} pendingKey=${key} label=${pending[key]} />`
              : html`<${NotifyRow} key=${item.id} item=${item} />`;
          })}
        </ul>
      ` : null}
      <form class="notify-form" onSubmit=${onSubmit}>
        <${Field} label="添加通知地址" error=${error}>
          <input class="input" autocomplete="off" spellcheck="false" placeholder="例如 ntfy://nian-我的提醒" value=${url}
            onInput=${(e) => { setUrl(e.currentTarget.value); if (error) setError(''); }} />
        </${Field}>
        <${Button} type="submit" size="sm" busy=${busy} busyLabel="添加中…">添加</${Button}>
      </form>
      <ul class="notify-examples" aria-label="地址怎么写">
        ${NOTIFY_EXAMPLES.map(([code, note]) => html`<li key=${code}><code>${code}</code><span>${note}</span></li>`)}
      </ul>
    </section>
  `;
}
