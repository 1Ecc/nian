import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { html } from '../../core/html.js';
import { route } from '../../core/router.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { openSettings } from '../settings/index.js';
import { closeMeChat, commitChat, pickChatOption, sendChatMessage } from './actions.js';

/** 条件对话整理出的预览条目。 */
function conditionPreview(draft) {
  const items = [];
  if (draft.hoursPerWeek != null) items.push({ label: '能投入的', text: `每周约 ${draft.hoursPerWeek} 小时` });
  if (draft.budgetPerMonth != null) items.push({ label: '能投入的', text: `每月 ¥${draft.budgetPerMonth} 以内` });
  for (const t of draft.addHave || []) items.push({ label: '新增「你有的」', text: t });
  for (const t of draft.addWont || []) items.push({ label: '新增「不做的」', text: t });
  for (const t of draft.addLimit || []) items.push({ label: '新增「限制的」', text: t });
  return items;
}

function ConditionsPreview({ chat, items }) {
  const saved = chat.savedRound === chat.round;
  return html`
    <div class="chat-preview-card">
      <div class="chat-preview-head">
        <strong>整理好的条件调整</strong>
        ${saved ? html`<span class="chat-saved-tag">已同步左侧 ✓</span>` : null}
      </div>
      <div class="chat-preview-list">
        ${items.map((it) => html`<div key=${it.label + it.text} class="chat-preview-item"><span class="faint">${it.label}：</span><span>${it.text}</span></div>`)}
      </div>
      <div class="chat-preview-foot">
        <${Button} variant="primary" size="sm" disabled=${saved} onClick=${commitChat}>${saved ? '已更新到「我的条件」' : '确认更新条件'}</${Button}>
        <span class="chat-preview-hint">还可继续补充</span>
      </div>
    </div>
  `;
}

function DimensionPreview({ chat, name, lit }) {
  const saved = chat.savedRound === chat.round;
  const { about, goals, summary } = chat.draft;
  return html`
    <div class="chat-preview-card">
      <div class="chat-preview-head">
        <strong>「${name}」小念理解预览</strong>
        ${saved ? html`<span class="chat-saved-tag">已同步左侧 ✓</span>` : null}
      </div>
      <div class="chat-preview-block">
        <div class="chat-preview-k">关于你</div>
        <div class="chat-preview-v">${about || ''}</div>
      </div>
      <div class="chat-preview-block">
        <div class="chat-preview-k">目标</div>
        ${goals?.length
          ? html`<ul class="chat-preview-ul">${goals.map((g) => html`<li key=${g}>${g}</li>`)}</ul>`
          : html`<div class="chat-preview-v faint">暂未定具体目标，先按对你的了解留心机会</div>`}
      </div>
      <div class="chat-preview-block">
        <div class="chat-preview-k">列表摘要</div>
        <div class="chat-preview-v">${summary || ''}</div>
      </div>
      <div class="chat-preview-foot">
        <${Button} variant="primary" size="sm" disabled=${saved} onClick=${commitChat}>${saved ? '已点亮并同步左侧 ✓' : (lit ? '更新这张卡' : '写入并点亮')}</${Button}>
        <span class="chat-preview-hint">还可继续往下聊微调</span>
      </div>
    </div>
  `;
}

function Messages({ chat, busy, hasModel }) {
  const messages = chat.messages || [];
  const lastAssistant = messages.reduce((last, m, i) => (m.role === 'assistant' ? i : last), -1);
  return messages.map((m, idx) => {
    if (m.role === 'user') return html`<div key=${idx} class="chat-row user"><div class="chat-bubble user">${m.content}</div></div>`;
    const showOptions = idx === lastAssistant && m.options?.length > 0 && !busy;
    return html`
      <div key=${idx} class="chat-row assistant">
        <div class="chat-bubble assistant">${m.content}</div>
        ${showOptions ? html`
          <div class="chat-options" role="group" aria-label="快捷回答选项">
            ${m.options.map((opt, oi) => html`<button key=${opt} type="button" class="chat-opt-btn" disabled=${!hasModel} onClick=${() => pickChatOption(oi)}>${opt}</button>`)}
          </div>
        ` : null}
      </div>
    `;
  });
}

function ChatForm({ disabled }) {
  const [text, setText] = useState('');
  const onSubmit = (e) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setText('');
    sendChatMessage(msg);
  };
  return html`
    <form class="chat-input-wrap" onSubmit=${onSubmit}>
      <input class="chat-input" aria-label="对话输入" placeholder="或者直接说说你的想法…" autocomplete="off" required
        value=${text} disabled=${disabled} onInput=${(e) => setText(e.currentTarget.value)} />
      <button class="chat-send-btn" type="submit" aria-label="发送" disabled=${disabled}>↑</button>
    </form>
  `;
}

/** 右侧对话栏（桌面分栏，手机全屏覆盖）。只在「我」页、有会话时渲染。 */
export function MeChatPane() {
  const chat = slices.me.value.meChat;
  const { busyMeChat: busy } = slices.me.value;
  const server = slices.server.value;
  const active = route.value === 'me' && Boolean(chat);
  const body = useRef(null);

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [chat?.messages?.length, chat?.draft, busy]);

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      closeMeChat();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  if (!active) return null;
  const isCond = chat.mode === 'conditions';
  const dimMeta = isCond ? null : COPY.dimensions.find((d) => d.id === chat.dimId);
  const currentDim = isCond ? null : (server.me?.dimensions || []).find((d) => d.id === chat.dimId);
  const title = isCond ? '小念 · 更新我的条件' : `小念 · 聊聊「${dimMeta?.name || ''}」`;
  const sub = isCond ? '说说最近的时间、手头条件或新限制' : '不限轮次，聊透再记下来';
  const hasModel = Boolean(server.llm?.live);
  const condItems = isCond && chat.draft ? conditionPreview(chat.draft) : [];

  return html`
    <div class="chat-inner">
      <div class="chat-head">
        <button type="button" class="chat-back-btn" aria-label="返回" onClick=${closeMeChat}>← 返回</button>
        <div class="chat-title-group">
          <span class="chat-avatar" aria-hidden="true">念</span>
          <div>
            <strong class="chat-title">${title}</strong>
            <div class="chat-subtitle">${sub}</div>
          </div>
        </div>
        <button type="button" class="chat-close-btn" aria-label="关闭对话栏" onClick=${closeMeChat}>×</button>
      </div>

      <div class="chat-body" ref=${body}>
        ${!hasModel ? html`
          <div class="state-banner warn">
            <span>对话生成需要启用大模型；你也可以直接在左侧点对应条目「手动编辑」。</span>
            <${Button} size="sm" variant="primary" onClick=${() => openSettings('models')}>去配置</${Button}>
          </div>
        ` : null}
        <${Messages} chat=${chat} busy=${busy} hasModel=${hasModel} />
        ${busy ? html`<div class="chat-row assistant"><div class="chat-bubble assistant faint">小念在整理回应…</div></div>` : null}
        ${chat.draft && isCond && condItems.length ? html`<${ConditionsPreview} chat=${chat} items=${condItems} />` : null}
        ${chat.draft && !isCond ? html`<${DimensionPreview} chat=${chat} name=${dimMeta?.name || ''} lit=${Boolean(currentDim?.lit)} />` : null}
      </div>

      <div class="chat-foot">
        <${ChatForm} disabled=${busy || !hasModel} />
      </div>
    </div>
  `;
}
