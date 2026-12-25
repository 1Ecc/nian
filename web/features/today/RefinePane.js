import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { route } from '../../core/router.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { openSettings } from '../settings/actions.js';
import { closeRefine, forge, refineTurn } from './actions.js';
import { getRefineCapsules } from './model.js';

/** 「先聊两句」开着的那张卡；不在今日页、没建档或卡不在了返回 null。 */
export function useRefineCard() {
  const id = slices.today.value.todayRefineId;
  const server = slices.server.value;
  if (!id || route.value !== 'today' || !server.profileReady) return null;
  return (server.today?.cards || []).find((c) => c.id === id) || null;
}

function Preview({ card, patch }) {
  const steps = patch?.test?.steps || card.test?.steps || [];
  return html`
    <div class="chat-preview-card">
      <div class="chat-preview-head">
        <strong>改完的样子</strong>
        ${card.tier === 'blueprint' ? html`<span class="chat-saved-tag">已定稿 ✓</span>` : null}
      </div>
      <div class="chat-preview-block">
        <div class="chat-preview-k">版本</div>
        <div class=${cx('chat-preview-v', patch?.yours && 'diff-mark')}>${patch?.yours || card.yours}</div>
      </div>
      <div class="chat-preview-block">
        <div class="chat-preview-k">投入</div>
        <div class=${cx('chat-preview-v', patch?.cost && 'diff-mark')}>${patch?.cost || card.cost}</div>
      </div>
      <div class="chat-preview-block">
        <div class="chat-preview-k">步骤</div>
        <div class=${cx('chat-preview-v', patch?.test?.steps && 'diff-mark')}>${steps.length} 步（${steps[0] || ''} …）</div>
      </div>
    </div>
  `;
}

function RefineForm({ id, disabled }) {
  const [text, setText] = useState('');
  const onSubmit = (e) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setText('');
    refineTurn(id, { message: msg });
  };
  return html`
    <form class="chat-input-wrap" onSubmit=${onSubmit}>
      <input class="chat-input" aria-label="想怎么调" placeholder="例如：去掉后端，只留纯前端和 1 个样本" autocomplete="off" required
        value=${text} disabled=${disabled} onInput=${(e) => setText(e.currentTarget.value)} />
      <button class="chat-send-btn" type="submit" aria-label="发送" disabled=${disabled}>↑</button>
    </form>
  `;
}

/** 今日「先聊两句」对话栏（桌面右侧分栏，手机全屏覆盖）。 */
export function RefinePane() {
  const card = useRefineCard();
  const today = slices.today.value;
  const hasModel = Boolean(slices.server.value.llm?.live);
  const body = useRef(null);
  const session = card ? today.refineSessions[card.id] : null;
  const messages = session?.messages || [];
  const busy = Boolean(card) && today.busyRefineId === card.id;

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [card?.id, messages.length, busy]);

  useEffect(() => {
    if (!card) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
      closeRefine();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [Boolean(card)]);

  if (!card) return null;
  const patch = card.draftPatch || session?.draftPatch || null;
  const locked = busy || !hasModel;

  return html`
    <div class="chat-inner">
      <div class="chat-head">
        <button type="button" class="chat-back-btn" aria-label="返回" onClick=${closeRefine}>← 返回</button>
        <div class="chat-title-group">
          <span class="chat-avatar" aria-hidden="true">念</span>
          <div class="chat-title-text">
            <strong class="chat-title">先聊两句</strong>
            <div class="chat-subtitle today-refine-sub">${card.title}</div>
          </div>
        </div>
        <button type="button" class="chat-close-btn" aria-label="关闭分栏" onClick=${closeRefine}>×</button>
      </div>

      <div class="chat-body" ref=${body}>
        <${Preview} card=${card} patch=${patch} />
        ${!hasModel ? html`
          <div class="state-banner warn">
            <span>「先聊两句」要用你自己的模型。接上后，小念能按你的情况把这件事改得更合你。</span>
            <${Button} size="sm" variant="primary" onClick=${() => openSettings('models')}>接上模型</${Button}>
          </div>
        ` : null}
        ${messages.length ? messages.map((m, i) => html`
          <div key=${i} class=${cx('chat-row', m.role === 'user' ? 'user' : 'assistant')}>
            <div class=${cx('chat-bubble', m.role === 'user' ? 'user' : 'assistant')}>${m.content}</div>
          </div>
        `) : html`
          <div class="chat-row assistant">
            <div class="chat-bubble assistant">点一个快捷切口，或者直接告诉我想怎么调，我帮你压实成能动手的样子。</div>
          </div>
        `}
        ${busy ? html`<div class="chat-row assistant"><div class="chat-bubble assistant faint">小念正在帮你调整方案…</div></div>` : null}
        <div class="today-refine-capsules" role="group" aria-label="快捷切口">
          ${getRefineCapsules(card).map((c) => html`
            <button key=${c.key} type="button" class="chat-opt-btn" disabled=${locked} onClick=${() => refineTurn(card.id, { preset: c.key })}>${c.label}</button>
          `)}
        </div>
      </div>

      <div class="chat-foot today-refine-foot">
        <${RefineForm} id=${card.id} disabled=${locked} />
        <div class="today-refine-actions">
          <${Button} size="sm" variant="primary" disabled=${busy} onClick=${() => forge(card.id)}>就这么定</${Button}>
        </div>
      </div>
    </div>
  `;
}
