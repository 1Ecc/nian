import { useState } from 'preact/hooks';
import { html } from '../../core/html.js';
import { Button } from '../../ui/Button.js';
import { addTrialNote } from './actions.js';

// 回车照常记进展。卡点须本人明示，避免把一般手记误认作长期障碍。
export function NoteForm({ trialId }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    const kind = e.submitter?.value === 'blocker' ? 'blocker' : 'progress';
    if (await addTrialNote(trialId, value, kind)) setText('');
    setBusy(false);
  };
  return html`
    <form class="fl-note-form" onSubmit=${submit}>
      <input class="fl-note-in" aria-label="随手记一句" placeholder="记一句进展或卡点，回车记进展" required
        disabled=${busy} value=${text} onInput=${(e) => setText(e.currentTarget.value)} />
      ${text.trim() ? html`<div class="fl-note-actions">
        <${Button} type="submit" size="sm" value="progress" busy=${busy}>记进展</${Button}>
        <${Button} type="submit" size="sm" value="blocker" busy=${busy}>记为卡点</${Button}>
      </div>` : null}
    </form>
  `;
}
