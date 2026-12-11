// 右侧抽屉（手机上是底部抽屉）：点一个方向，点亮过的先看小念记下了什么（关于你 / 目标 / 动态），可以接着聊或直接改；
// 没聊过的直接开聊。「你的牌面」的「聊聊更新」也用它。对话是小念的口吻：左边小念、右边你，选项一点就答，聊够了出一张草稿，一键记下。
import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { formatAt } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Menu } from '../../ui/Menu.js';
import { Svg } from '../../ui/Svg.js';
import { openSettings } from '../settings/index.js';
import {
  backToDetail, closeDrawer, commitChat, dismissDraft, patchDrawer, pickChatOption, resetDimension, revokeTimeline,
  saveDimension, sendChatMessage, startDimChat,
} from './actions.js';

const I = {
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  hand: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 6V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-5"/>',
};

/* ---------- 详情 ---------- */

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

function Detail({ dim }) {
  const groups = groupTimeline(dim.timeline);
  return html`
    <div class="me-blk">
      <h5>关于你</h5>
      <p class="me-blk-prose">${dim.about || '聊过之后，这里会写下小念对你的了解。'}</p>
    </div>
    <div class="me-blk">
      <h5>目标</h5>
      ${dim.goals?.length
        ? html`<ul class="me-blk-goals">${dim.goals.map((g) => html`<li key=${g}>${g}</li>`)}</ul>`
        : html`<p class="me-blk-muted">还没定也没关系，小念先按对你的了解替你留心。</p>`}
    </div>
    <div class="me-blk">
      <h5>动态</h5>
      ${groups.length ? html`
        <div class="me-tl">
          ${groups.flatMap((g) => g.items.map((it) => html`
            <div key=${it.id} class=${cx('me-tl-i', it.kind === 'auto' && 'is-auto')}>
              <span class="me-tl-w">${g.date}${it.kind === 'auto' ? ' · 小念推断' : ''}</span>
              <b>${it.title}</b>
              ${it.detail ? html`<span class="me-tl-d">${it.detail}</span>` : null}
              ${it.revocable ? html`<button type="button" class="me-link me-tl-undo" onClick=${() => revokeTimeline(dim.id, it.id)}>不对，撤回</button>` : null}
            </div>`))}
        </div>`
        : html`<p class="me-blk-muted">还没有记录。</p>`}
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
    <form class="me-edit" onSubmit=${onSubmit}>
      <label class="me-blk"><h5>一句话（格子上显示的）</h5>
        <input class="me-edit-in" value=${summary} required onInput=${(e) => setSummary(e.currentTarget.value)} /></label>
      <label class="me-blk"><h5>关于你</h5>
        <textarea class="me-edit-in" rows="4" value=${about} onInput=${(e) => setAbout(e.currentTarget.value)} /></label>
      <label class="me-blk"><h5>目标（一行一条，可以空着）</h5>
        <textarea class="me-edit-in" rows="3" value=${goals} onInput=${(e) => setGoals(e.currentTarget.value)} /></label>
      <div class="me-edit-acts">
        <${Button} size="sm" variant="ghost" onClick=${() => patchDrawer({ editing: false })}>算了</${Button}>
        <${Button} type="submit" size="sm" variant="primary" busy=${busy}>改好了</${Button}>
      </div>
    </form>
  `;
}

/* ---------- 对话 ---------- */

function conditionLines(draft) {
  const items = [];
  if (draft.hoursPerWeek != null) items.push(['能投入的', `每周约 ${draft.hoursPerWeek} 小时`]);
  if (draft.budgetPerMonth != null) items.push(['能投入的', `每月 ¥${draft.budgetPerMonth} 以内`]);
  for (const t of draft.addHave || []) items.push(['手里的牌', t]);
  for (const t of draft.addWont || []) items.push(['不碰的', t]);
  for (const t of draft.addLimit || []) items.push(['现实限制', t]);
  return items;
}

function Draft({ chat, name, lit }) {
  const d = chat.draft;
  if (chat.mode === 'conditions') {
    const lines = conditionLines(d);
    if (!lines.length) return null;
    return html`
      <div class="me-draft">
        <span class="me-draft-k">将写进「你的牌面」</span>
        <ul>${lines.map(([k, t]) => html`<li key=${k + t}><span>${k}</span>${t}</li>`)}</ul>
        <div class="me-draft-acts">
          <${Button} size="sm" variant="primary" onClick=${commitChat}>对，记下</${Button}>
          <${Button} size="sm" variant="ghost" onClick=${dismissDraft}>再聊两句</${Button}>
        </div>
      </div>`;
  }
  return html`
    <div class="me-draft">
      <span class="me-draft-k">将写进「${name}」</span>
      <b>${d.summary}</b>
      ${d.about ? html`<p>${d.about}</p>` : null}
      ${d.goals?.length ? html`<ul class="me-draft-goals">${d.goals.map((g) => html`<li key=${g}>${g}</li>`)}</ul>` : null}
      <div class="me-draft-acts">
        <${Button} size="sm" variant="primary" onClick=${commitChat}>${lit ? '对，更新' : '对，点亮'}</${Button}>
        <${Button} size="sm" variant="ghost" onClick=${dismissDraft}>再聊两句</${Button}>
      </div>
    </div>`;
}

function Chat({ chat, busy, hasModel, name, lit }) {
  const messages = chat.messages || [];
  const lastAssistant = messages.reduce((last, m, i) => (m.role === 'assistant' ? i : last), -1);
  const showDraft = chat.draft && chat.savedRound !== chat.round && chat.draftHiddenRound !== chat.round;
  const options = !busy && !showDraft ? messages[lastAssistant]?.options || [] : [];
  return html`
    <div class="me-chat" role="log" aria-live="polite">
      ${messages.map((m, i) => html`<div key=${i} class=${cx('me-bub', m.role === 'user' ? 'is-me' : 'is-nian')}>${m.content}</div>`)}
      ${busy ? html`<div class="me-bub is-nian" aria-label="小念在想"><span class="me-typing"><i></i><i></i><i></i></span></div>` : null}
      ${showDraft ? html`<${Draft} chat=${chat} name=${name} lit=${lit} />` : null}
      ${options.length ? html`
        <div class="me-opts" role="group" aria-label="选一个回答">
          ${options.map((o, i) => html`<button key=${o} type="button" class="me-opt" disabled=${!hasModel} onClick=${() => pickChatOption(i)}>${o}</button>`)}
        </div>` : null}
    </div>
  `;
}

function Say({ disabled }) {
  const [text, setText] = useState('');
  const onSubmit = (e) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setText('');
    sendChatMessage(msg);
  };
  return html`
    <form class="me-say" onSubmit=${onSubmit}>
      <input aria-label="直接说说你的想法" placeholder="直接说说你的想法…" autocomplete="off"
        value=${text} disabled=${disabled} onInput=${(e) => setText(e.currentTarget.value)} />
      <button type="submit" aria-label="发送" disabled=${disabled || !text.trim()}><${Svg} paths=${I.send} stroke=${2} /></button>
    </form>
  `;
}

/* ---------- 抽屉 ---------- */

export function MeDrawer() {
  const { drawer, meChat: chat, busyMeChat: busy } = slices.me.value;
  const server = slices.server.value;
  const body = useRef(null);
  const open = Boolean(drawer);

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [chat?.messages?.length, chat?.draft, chat?.draftHiddenRound, busy]);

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
  const isCond = drawer.mode === 'cond';
  const meta = isCond ? null : COPY.dimensions.find((d) => d.id === drawer.dimId);
  const dim = isCond ? null : (server.me?.dimensions || []).find((d) => d.id === drawer.dimId);
  const lit = Boolean(dim?.lit);
  const chatting = Boolean(chat);
  const hasModel = Boolean(server.llm?.live);
  const name = isCond ? '更新你的牌面' : meta?.name || '';

  const menu = !isCond && lit && !chatting ? [
    { id: 'edit', label: drawer.editing ? '不改了' : '直接改文字', onSelect: () => patchDrawer({ editing: !drawer.editing }) },
    { id: 'reset', label: '清空，重新聊', danger: true, onSelect: () => resetDimension(dim.id) },
  ] : null;

  return html`
    <div class="me-scrim" onClick=${closeDrawer} aria-hidden="true"></div>
    <aside class="me-drawer" role="dialog" aria-modal="true" aria-labelledby="me-drawer-title">
      <header class="me-dr-h">
        ${chatting && lit ? html`<button type="button" class="me-icon-btn" aria-label="回到记下的内容" onClick=${backToDetail}><${Svg} paths=${I.back} stroke=${1.8} /></button>` : null}
        <span class="me-dr-ic" aria-hidden="true"><${Svg} paths=${isCond ? I.hand : meta?.icon} stroke=${1.7} /></span>
        <h3 id="me-drawer-title">${name}</h3>
        ${!isCond && lit && !chatting && !drawer.editing ? html`<${Button} size="sm" onClick=${() => startDimChat(dim.id)}>继续聊聊</${Button}>` : null}
        ${menu ? html`<${Menu} label=${`「${name}」的更多操作`} items=${menu} class="me-dr-menu" />` : null}
        <button type="button" class="me-icon-btn" aria-label="关闭" onClick=${closeDrawer}><${Svg} paths=${I.close} stroke=${1.8} /></button>
      </header>

      <div class="me-dr-b" ref=${body}>
        ${chatting && !hasModel ? html`
          <p class="me-dr-note">小念要连上模型才能接着聊。<button type="button" class="me-link" onClick=${() => openSettings('models')}>去连接模型</button>${lit ? '，或者回到上一步直接改文字。' : ''}</p>` : null}
        ${chatting
          ? html`<${Chat} chat=${chat} busy=${busy} hasModel=${hasModel} name=${name} lit=${lit} />`
          : dim && drawer.editing ? html`<${EditForm} key=${dim.id} dim=${dim} />`
          : dim ? html`<${Detail} dim=${dim} />` : null}
      </div>

      ${chatting ? html`<footer class="me-dr-f"><${Say} disabled=${busy || !hasModel} /></footer>` : null}
    </aside>
  `;
}
