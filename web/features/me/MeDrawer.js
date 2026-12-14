// 右侧面板（手机上是底部抽屉，ADR-0019）：
// - dir：一个方向里的事（dirId 为 null 是还没放进方向的），每件事一张卡、直接在卡上改；顶上「聊聊这个方向」接新版对话。
// - history：修改记录，能撤销的点一下撤销。
// - import：贴一段关于你的文字，小念整理成草稿让你逐条确认（原文不保存）。
// 和小念的对话（memory/MemoryChat）在同一个位置打开，开对话时这里先收起。
import { useEffect, useState } from 'preact/hooks';
import { client } from '../../core/api.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { Button } from '../../ui/Button.js';
import { Svg } from '../../ui/Svg.js';
import { openSettings } from '../settings/index.js';
import { undoRevision } from '../memory/actions.js';
import { SOURCE, memoryOf } from '../memory/model.js';
import { chatAbout, closeDrawer, patchDrawer } from './actions.js';
import { GoalAdd, GoalCard } from './GoalCard.js';
import { EMPTY_MEMORY, ago, dirGoals, dirMeta } from './portrait.js';

const I = {
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  loose: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  paste: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6"/>',
};

function DirBody({ drawer, memory, canChat }) {
  const meta = dirMeta(drawer.dirId);
  const { current, resting } = dirGoals(memory, meta?.id || null);
  const adding = drawer.adding || (!current.length && !resting.length);
  return html`
    ${meta && !current.length ? html`<p class="me-dr-lead">${meta.opening}</p>` : null}
    ${!meta && !current.length && !adding ? html`<p class="me-blk-muted">都已经放进方向了。</p>` : null}
    ${current.map((i) => html`<${GoalCard} key=${i.id} intent=${i} memory=${memory} editable=${true} canChat=${canChat}
      focused=${drawer.focusId === i.id} field=${drawer.focusId === i.id ? drawer.field : null} />`)}
    ${adding
      ? html`<${GoalAdd} key=${`add-${meta?.id || 'loose'}`} dirId=${meta?.id || null} sample=${meta?.sample}
          onCancel=${current.length || resting.length ? () => patchDrawer({ adding: false }) : null} />`
      : html`<button type="button" class="me-add-row" onClick=${() => patchDrawer({ adding: true })}>+ 再写一件</button>`}
    ${resting.length ? html`
      <details class="me-gc-rest" open=${resting.some((i) => i.id === drawer.focusId)}>
        <summary>先放一放和做成了的 · ${resting.length} 件</summary>
        ${resting.map((i) => html`<${GoalCard} key=${i.id} intent=${i} memory=${memory} editable=${true} canChat=${canChat} focused=${drawer.focusId === i.id} />`)}
      </details>` : null}
    ${!canChat ? html`
      <p class="me-dr-note">接上你自己的模型后，就能和小念聊这个方向，让它帮你理清楚。没接之前，上面每一条都能直接改。
        <button type="button" class="me-link" onClick=${() => openSettings('models')}>去接模型</button></p>` : null}
  `;
}

const clock = (v) => {
  const d = new Date(v || '');
  return Number.isNaN(d.getTime()) ? '' : `${ago(d.getTime())} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function HistoryBody({ memory }) {
  const list = memory.revisions || [];
  if (!list.length) return html`<p class="me-blk-muted">还没有改动。</p>`;
  return html`
    <p class="me-blk-muted">最近 ${list.length} 次改动。收起的条目、改过的字都能在这里撤销；彻底忘掉的不在这里。</p>
    <ul class="me-hist">
      ${list.map((r) => html`
        <li key=${r.id}>
          <span class="me-hist-t">${r.summary}</span>
          <span class="me-hist-m">${[SOURCE[r.sourceType], clock(r.createdAt)].filter(Boolean).join(' · ')}</span>
          ${r.undoable ? html`<button type="button" class="me-link" onClick=${() => undoRevision(r.id)}>撤销</button>` : null}
        </li>`)}
    </ul>
  `;
}

function ImportBody() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await client.importMemory(text.trim());
      closeDrawer();
      slices.memory.value = { ...slices.memory.peek(), chatOpen: true, chat: res.session, ctx: { scene: 'import' } };
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };
  return html`
    <form class="me-edit" onSubmit=${submit}>
      <p class="me-blk-muted">自我介绍、简历片段，或者其他 AI 记下的关于你的内容都行。小念只整理出草稿让你逐条确认，原文不保存。</p>
      <textarea class="me-edit-in" rows="9" maxlength="8000" value=${text} aria-label="关于你的文字" onInput=${(e) => setText(e.currentTarget.value)} placeholder="粘贴到这里…"></textarea>
      <div class="me-edit-acts">
        <${Button} size="sm" variant="ghost" onClick=${closeDrawer}>算了</${Button}>
        <${Button} type="submit" size="sm" variant="primary" busy=${busy}>整理成草稿</${Button}>
      </div>
    </form>
  `;
}

export function MeDrawer() {
  const { drawer } = slices.me.value;
  const server = slices.server.value;
  const memory = memoryOf(server) || EMPTY_MEMORY;
  const canChat = Boolean(server.llm?.live);
  const open = Boolean(drawer);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('dialog[open], .ui-menu-list')) return;
      closeDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const meta = drawer.mode === 'dir' ? dirMeta(drawer.dirId) : null;
  const title = drawer.mode === 'history' ? '修改记录' : drawer.mode === 'import' ? '贴一段关于你的文字' : meta?.name || '还没放进方向的事';
  const icon = drawer.mode === 'history' ? I.history : drawer.mode === 'import' ? I.paste : meta?.icon || I.loose;

  return html`
    <div class="me-scrim" onClick=${closeDrawer} aria-hidden="true"></div>
    <aside class="me-drawer" role="dialog" aria-modal="true" aria-labelledby="me-drawer-title">
      <header class="me-dr-h">
        <span class="me-dr-ic" aria-hidden="true"><${Svg} paths=${icon} stroke=${1.7} /></span>
        <h3 id="me-drawer-title">${title}</h3>
        ${drawer.mode === 'dir' && canChat ? html`<${Button} size="sm" onClick=${() => chatAbout(meta?.id || null)}>${meta ? '聊聊这个方向' : '和小念聊聊'}</${Button}>` : null}
        <button type="button" class="me-icon-btn" aria-label="关闭" onClick=${closeDrawer}><${Svg} paths=${I.close} stroke=${1.8} /></button>
      </header>
      <div class="me-dr-b">
        ${drawer.mode === 'history' ? html`<${HistoryBody} memory=${memory} />`
          : drawer.mode === 'import' ? html`<${ImportBody} />`
          : html`<${DirBody} drawer=${drawer} memory=${memory} canChat=${canChat} />`}
      </div>
    </aside>
  `;
}
