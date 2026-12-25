// 和小念聊（ADR-0018）：同一个小念，从哪进来只是开场白不同。右侧抽屉（手机上是底部抽屉），沿用「我」抽屉的样式。
// 每轮小念最多问一句；聊够了、到了追问上限、或你点「先这样」/ 关掉抽屉，都按已聊的内容出一张草稿，逐条勾选后记下。
// 开场选项即使没有追问也能点；没整理出东西、没接模型时，都能改成自己写一句，不留死路。
import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Svg } from '../../ui/Svg.js';
import { openSettings } from '../settings/actions.js';
import { cancelChat, closeChat, commitChat, leaveChat, sendChat, undoRevision } from './actions.js';
import { openDirection } from '../me/actions.js';
import { chatState, dirName, draftRowView, draftSummary } from './model.js';

const I = {
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
};

const TITLES = { first: '认识一下', me: '和小念聊聊', gap: '补一句', empty: '补一句', edit: '改一下', import: '从一段文字里认识你' };

export function chatTitle(ctx, chat) {
  const scene = chat?.scene || ctx?.scene || 'me';
  const dir = chat?.direction || ctx?.direction;
  if (scene === 'me' && dir) return `从「${dirName(dir)}」聊起`;
  return TITLES[scene] || TITLES.me;
}

/** 草稿：每行可取消勾选、可改字；意愿 / 优先 / 阶段只在几个值里点选。上方一句话说清记下后会怎样。 */
export function DraftReview({ chat, busy, onCommit, commitLabel = '就这样记下' }) {
  const rows = chat.draft || [];
  const [off, setOff] = useState(() => new Set());
  const [edits, setEdits] = useState({});
  const [editing, setEditing] = useState(null);
  if (!rows.length) return null;
  const numOf = (r, i) => r.row ?? i;
  // 取消一个新目标时，不单独提交它的意愿、成功标准和局部规则。
  const omitted = new Set(rows.filter((r, i) => r.field === '念头' && !r.target && off.has(numOf(r, i))).map(r => r.id));
  const dependsOnOmitted = r => (r.field !== '念头' && omitted.has(r.id)) || omitted.has(r.scope);
  const selected = rows.filter((r, i) => !dependsOnOmitted(r) && !off.has(numOf(r, i)));
  const accept = selected.map(r => numOf(r, rows.indexOf(r)));
  const toggle = (n) => setOff((s) => { const next = new Set(s); next.has(n) ? next.delete(n) : next.add(n); return next; });
  const summary = draftSummary(selected.map((r, i) => {
    const n = accept[i];
    return edits[n] != null ? { ...r, value: edits[n] } : r;
  }));
  return html`
    <div class="mem-draft" role="group" aria-label="小念整理的草稿">
      <p class="mem-draft-k">小念整理出这些，逐条看看：不对的点掉，可以改字。</p>
      <ul>
        ${rows.map((r, i) => {
          const n = numOf(r, i);
          const v = draftRowView(r);
          const isOff = off.has(n) || dependsOnOmitted(r);
          const value = edits[n] ?? v.text;
          return html`
            <li key=${n} class=${cx('mem-draft-row', isOff && 'is-off', v.isRemoval && 'is-removal')}>
              <label class="mem-draft-check">
                <input type="checkbox" checked=${!isOff} disabled=${dependsOnOmitted(r)} onChange=${() => toggle(n)} aria-label=${`记下「${value}」`} />
              </label>
              <div class="mem-draft-main">
                <span class="mem-draft-label">${v.label}</span>
                ${v.choices ? html`
                  <span class="mem-seg is-sm" role="radiogroup" aria-label=${v.label}>
                    ${v.choices.map((c) => html`<button key=${c} type="button" role="radio" aria-checked=${value === c ? 'true' : 'false'}
                      class=${cx(value === c && 'is-on')} disabled=${isOff} onClick=${() => setEdits({ ...edits, [n]: c })}>${c}</button>`)}
                  </span>
                ` : editing === n && !v.isRemoval ? html`
                  <input class="mem-draft-in" value=${value} autoFocus aria-label=${`改「${v.label}」`}
                    onInput=${(e) => setEdits({ ...edits, [n]: e.currentTarget.value })}
                    onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); setEditing(null); } }} onBlur=${() => setEditing(null)} />
                ` : html`<span class="mem-draft-text">${value}</span>`}
              </div>
              ${!v.isRemoval && !v.choices ? html`<button type="button" class="me-link mem-draft-edit" onClick=${() => setEditing(editing === n ? null : n)}>${editing === n ? '好' : '改'}</button>` : null}
            </li>
          `;
        })}
      </ul>
      ${summary ? html`<p class="mem-draft-sum">${summary}</p>` : null}
      <div class="mem-draft-acts">
        <${Button} size="sm" variant="primary" busy=${busy} disabled=${!accept.length} onClick=${() => onCommit(accept, Object.fromEntries(Object.entries(edits).filter(([k]) => accept.some(n => String(n) === k))))}>${commitLabel}</${Button}>
        <${Button} size="sm" variant="ghost" onClick=${cancelChat}>这次不用记</${Button}>
      </div>
    </div>
  `;
}

/** 首次认识到上限、或平台代付结束后：引导接上自己的模型再自由聊。 */
export function ConnectGuide() {
  return html`
    <div class="mem-guide">
      <p>想接着聊、随时改，接上你自己的模型就行（DeepSeek、通义等都可以，几分钟配好）。没接之前，「我」页里每一条也都能手动改、删、撤销。</p>
      <${Button} size="sm" variant="primary" onClick=${() => openSettings('models')}>去接模型</${Button}>
    </div>
  `;
}

export function ChatLog({ chat, busy }) {
  const messages = chat?.messages || [];
  const st = chatState(chat);
  const options = busy ? [] : st.options;
  return html`
    <div class="me-chat" role="log" aria-live="polite">
      ${messages.map((m) => html`<div key=${m.id} class=${cx('me-bub', m.role === 'user' ? 'is-me' : 'is-nian')}>${m.content}</div>`)}
      ${(chat?.autoCommitted || []).map((a) => html`
        <div key=${a.revisionId} class="mem-learned">
          <span>记下了：${a.summary}</span>
          <button type="button" class="me-link is-danger" onClick=${() => undoRevision(a.revisionId)}>不对</button>
        </div>`)}
      ${busy ? html`<div class="me-bub is-nian" aria-label="小念在想"><span class="me-typing"><i></i><i></i><i></i></span></div>` : null}
      ${options.length ? html`
        <div class="me-opts" role="group" aria-label="点一个，或者直接说">
          ${options.map((o) => html`<button key=${o} type="button" class="me-opt" onClick=${() => sendChat(o)}>${o}</button>`)}
        </div>` : null}
    </div>
  `;
}

export function SayBox({ disabled, placeholder = '直接说说你的想法…' }) {
  const [text, setText] = useState('');
  const onSubmit = (e) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setText('');
    sendChat(msg);
  };
  return html`
    <form class="me-say" onSubmit=${onSubmit}>
      <input aria-label=${placeholder} placeholder=${placeholder} autocomplete="off"
        value=${text} disabled=${disabled} onInput=${(e) => setText(e.currentTarget.value)} />
      <button type="submit" aria-label="发送" disabled=${disabled || !text.trim()}><${Svg} paths=${I.send} stroke=${2} /></button>
    </form>
  `;
}

/** 关掉对话，改成在「我」页上自己写一句：从哪个方向聊起的，就在那个方向里写。 */
function writeMyself() {
  const ctx = slices.memory.peek().ctx;
  const direction = slices.memory.peek().chat?.direction || ctx?.direction || null;
  closeChat();
  openDirection(direction, { adding: true });
}

/** 「我」页、今日页空卡日共用的对话抽屉。 */
export function MemoryChat() {
  const { chatOpen, chat, ctx, busy } = slices.memory.value;
  const body = useRef(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [chat?.messages?.length, chat?.draft?.length, busy]);
  useEffect(() => {
    if (!chatOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open], .ui-menu-list')) return;
      leaveChat();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen]);
  if (!chatOpen) return null;

  const st = chatState(chat);
  const blocked = chat?.status === 'blocked';
  const committed = chat?.status === 'committed';
  const onMe = slices.shell.value.route === 'me';
  const myself = onMe
    ? html`<button type="button" class="me-link" onClick=${writeMyself}>自己写一句</button>`
    : html`<a class="me-link" href="#/me" onClick=${closeChat}>去「我」自己写一句</a>`;
  return html`
    <div class="me-scrim" onClick=${leaveChat} aria-hidden="true"></div>
    <aside class="me-drawer mem-drawer" role="dialog" aria-modal="true" aria-labelledby="mem-chat-title">
      <header class="me-dr-h">
        <h3 id="mem-chat-title">${chatTitle(ctx, chat)}</h3>
        ${st.open && st.userSaid && !st.hasDraft && !blocked ? html`<${Button} size="sm" busy=${busy} onClick=${leaveChat}>先这样</${Button}>` : null}
        <button type="button" class="me-icon-btn" aria-label="关闭" onClick=${leaveChat}><${Svg} paths=${I.close} stroke=${1.8} /></button>
      </header>
      <div class="me-dr-b" ref=${body}>
        ${blocked ? html`
          <p class="me-dr-note">小念要接上模型才能和你聊。没接之前，「我」页里每一条都能直接改，也可以${myself}。</p>
          <${ConnectGuide} />
        ` : html`
          <${ChatLog} chat=${chat} busy=${busy && !st.hasDraft} />
          ${st.hasDraft ? html`<${DraftReview} chat=${chat} busy=${busy} onCommit=${commitChat} />` : null}
          ${st.collected ? html`<p class="me-dr-note" role="status">已经整理了 ${st.collected} 条，聊完一起给你确认。</p>` : null}
          ${st.done && !st.hasDraft && !committed && !chat?.guide ? html`
            <p class="me-dr-note">这次没整理出要改的，小念记着之前的。想直接写，${myself}。<button type="button" class="me-link" onClick=${closeChat}>好</button></p>` : null}
          ${chat?.guide === 'connect_model' ? html`<${ConnectGuide} />` : null}
          ${chat && st.open && !st.asking && !st.hasDraft && chat.left === 0 ? html`<p class="me-dr-note">问得差不多了，点「先这样」整理一下。</p>` : null}
        `}
      </div>
      ${!blocked && st.open && !st.hasDraft ? html`<footer class="me-dr-f"><${SayBox} disabled=${busy || !chat?.id} /></footer>` : null}
    </aside>
  `;
}
