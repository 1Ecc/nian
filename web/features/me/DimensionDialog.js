import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { formatAt } from '../../core/format.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Field } from '../../ui/Field.js';
import { Svg } from '../../ui/Svg.js';
import {
  closeMeDialogs, patchDimDialog, resetDimension, revokeTimeline, saveDimension, startDimChat,
} from './actions.js';

/** 把时间线按日期标签分组，保持接口给的顺序（新的在前）。 */
function groupTimeline(timeline) {
  const groups = [];
  for (const item of timeline || []) {
    const date = item.dateLabel || item.dateGroup || formatAt(item.createdAt) || '今天';
    let group = groups.find((g) => g.date === date);
    if (!group) groups.push((group = { date, items: [] }));
    group.items.push(item);
  }
  return groups;
}

function MoreMenu({ dim, open, editing }) {
  const wrap = useRef(null);
  const toggle = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!wrap.current?.contains(e.target)) patchDimDialog({ menuOpen: false }); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const onKeyDown = (e) => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    patchDimDialog({ menuOpen: false });
    toggle.current?.focus();
  };
  return html`
    <div class="me-menu-wrap" ref=${wrap} onKeyDown=${onKeyDown}>
      <button ref=${toggle} type="button" class="icon-circle-btn" aria-label="更多操作" aria-haspopup="menu" aria-expanded=${open ? 'true' : 'false'}
        onClick=${() => patchDimDialog({ menuOpen: !open })}>···</button>
      ${open ? html`
        <div class="me-dropdown" role="menu">
          <button type="button" role="menuitem" onClick=${() => patchDimDialog({ editing: !editing, menuOpen: false })}>${editing ? '取消手动编辑' : '手动编辑内容'}</button>
          <button type="button" role="menuitem" class="danger-item" onClick=${() => resetDimension(dim.id)}>清空并重新聊</button>
        </div>
      ` : null}
    </div>
  `;
}

function EditForm({ dim }) {
  const [about, setAbout] = useState(dim.about || '');
  const [goals, setGoals] = useState((dim.goals || []).join('\n'));
  const [summary, setSummary] = useState(dim.summary || '');
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await saveDimension(dim.id, {
      about: about.trim(),
      goals: goals.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      summary: summary.trim(),
    });
    if (!ok) setBusy(false);
  };
  return html`
    <form class="me-manual-form" onSubmit=${onSubmit}>
      <${Field} label="关于你"><textarea class="input" rows="3" value=${about} onInput=${(e) => setAbout(e.currentTarget.value)} data-autofocus /></${Field}>
      <${Field} label="目标（每行一条，可留空）"><textarea class="input" rows="3" placeholder="暂未设定具体目标可留空" value=${goals} onInput=${(e) => setGoals(e.currentTarget.value)} /></${Field}>
      <${Field} label="列表 1 行摘要"><input class="input" value=${summary} required onInput=${(e) => setSummary(e.currentTarget.value)} /></${Field}>
      <div class="dialog-actions me-form-actions">
        <${Button} variant="ghost" size="sm" onClick=${() => patchDimDialog({ editing: false })}>取消</${Button}>
        <${Button} type="submit" variant="primary" size="sm" busy=${busy}>保存修改</${Button}>
      </div>
    </form>
  `;
}

function Timeline({ dim }) {
  const groups = groupTimeline(dim.timeline);
  if (!groups.length) return html`<p class="dialog-empty">暂无记录</p>`;
  return groups.map((g) => html`
    <div key=${g.date} class="me-tl-group">
      <div class="me-tl-date">${g.date}</div>
      ${g.items.map((it) => html`
        <div key=${it.id} class="me-tl-row">
          <span class=${`me-tl-mark${it.kind === 'auto' ? ' is-auto' : ''}`} aria-hidden="true">${it.kind === 'auto' ? '○' : '✓'}</span>
          <div class="me-tl-content">
            <div class="me-tl-title">
              <span>${it.title}</span>
              ${it.revocable ? html`<button type="button" class="me-revoke-btn" onClick=${() => revokeTimeline(dim.id, it.id)}>不对</button>` : null}
            </div>
            ${it.detail ? html`<div class="me-tl-desc">${it.detail}</div>` : null}
          </div>
        </div>
      `)}
    </div>
  `);
}

export function DimensionDialog() {
  const { dimDialog } = slices.me.value;
  const dim = dimDialog ? (slices.server.value.me?.dimensions || []).find((d) => d.id === dimDialog.dimId) : null;
  const meta = dimDialog ? COPY.dimensions.find((d) => d.id === dimDialog.dimId) : null;
  const open = Boolean(dim && meta);
  const { menuOpen = false, editing = false } = dimDialog || {};
  return html`
    <${Dialog} open=${open} onClose=${closeMeDialogs} titleId="me-dim-title" class="me-detail-dialog"
      title=${meta ? html`<span class="me-detail-title-wrap"><${Svg} class="me-dim-icon" paths=${meta.icon} stroke=${1.7} />${meta.name}</span>` : ''}
      headExtra=${dim ? html`
        <div class="me-detail-tools">
          ${!editing ? html`<${Button} size="sm" onClick=${() => startDimChat(dim.id)}>继续聊聊</${Button}>` : null}
          <${MoreMenu} dim=${dim} open=${menuOpen} editing=${editing} />
        </div>
      ` : null}>
      ${dim ? html`
        <div class="ui-dialog-body">
          ${editing ? html`<${EditForm} key=${dim.id} dim=${dim} />` : html`
            <section class="dialog-sec">
              <h3 class="dialog-k">关于你</h3>
              <p class="dialog-text">${dim.about || '聊过之后，这里会记录小念对你的了解。'}</p>
            </section>
            <section class="dialog-sec">
              <h3 class="dialog-k">目标</h3>
              ${dim.goals?.length
                ? html`<ul class="me-detail-goals">${dim.goals.map((g) => html`<li key=${g}>${g}</li>`)}</ul>`
                : html`<p class="dialog-empty">暂未设定具体目标，小念会先按上面对你的了解替你留心机会。</p>`}
            </section>
            <section class="dialog-sec">
              <h3 class="dialog-k">动态</h3>
              <${Timeline} dim=${dim} />
            </section>
          `}
        </div>
      ` : null}
    </${Dialog}>
  `;
}
