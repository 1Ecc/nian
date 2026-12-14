// 「这周的新认识」卡组：小念从拍板里看出来的认识，一张张拍板；没有就整块不显示。默认收起成一行，点开再看。
// 记忆还空着的新用户，这里变成「快速认识」，五个方向各问一句（答了就从那个方向和小念聊；没接模型就去那个方向写一句）。可以整块不看（记在本机）；处理完先一行收尾，几秒后收走。
import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { answerAsk, markHandled, resolveDiscovery, setDeckMode, setHours } from './actions.js';

const KIND = {
  disc: (c) => `从你的拍板里看出来的 · 改「${c.target}」`,
  ask: (c) => `聊三句 · ${c.target}`,
  time: () => '能投入的',
};

function DiscBody({ card }) {
  return html`
    <div class="me-k-body">
      <h3 class="me-k-title">${card.title}</h3>
      ${card.evidence.length ? html`
        <div class="me-k-ev">
          <h4>依据 · ${card.evidence.length} 条</h4>
          <ul>${card.evidence.map((line) => html`<li key=${line}>${line}</li>`)}</ul>
        </div>` : null}
      <div class="me-k-fx"><h4>记下后</h4><p>${card.effect}</p></div>
    </div>
  `;
}

function AskBody({ card, onAnswer }) {
  const [text, setText] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (text.trim()) onAnswer(text.trim());
  };
  return html`
    <div class="me-k-body">
      <h3 class="me-k-title">${card.title}</h3>
      <div class="me-k-opts">
        ${card.options.map((o, i) => html`
          <button key=${i} type="button" class="me-k-opt" onClick=${() => onAnswer(o)}>
            <span>${typeof o === 'string' ? o : html`${o.label} <small>· ${o.hint}</small>`}</span><kbd>${i + 1}</kbd>
          </button>`)}
      </div>
      ${card.type === 'ask' ? html`
        <form class="me-k-free" onSubmit=${submit}>
          <input value=${text} onInput=${(e) => setText(e.currentTarget.value)} placeholder="都不是？直接说…" aria-label="直接说说你的情况" />
          <${Button} type="submit" size="sm" disabled=${!text.trim()}>说</${Button}>
        </form>` : null}
    </div>
  `;
}

export function DiscoveryDeck({ cards, mode: deckMode, onboarding }) {
  const { deckHandled, deckEnd } = slices.me.value;
  const [leaving, setLeaving] = useState(null);
  const busy = useRef(false);
  const queue = cards.filter((c) => !deckHandled.includes(c.id));
  const current = queue[0];
  const done = deckHandled.length;
  const total = queue.length + done;

  const finish = async (card, how, work) => {
    if (busy.current) return;
    busy.current = true;
    setLeaving({ id: card.id, how });
    await new Promise((r) => setTimeout(r, 420));
    const ok = work ? await work() : true;
    setLeaving(null);
    busy.current = false;
    if (ok !== false) markHandled(card.id, queue.length - 1);
  };
  const keep = (card) => finish(card, 'keep', () => resolveDiscovery(card.discId, 'confirm'));
  const no = (card) => finish(card, 'no', () => resolveDiscovery(card.discId, 'dismiss'));
  const skip = (card) => finish(card, 'skip');
  const answer = (card, value) => {
    if (card.type === 'time') return finish(card, 'answer', () => { setHours(value.hours); });
    return finish(card, 'answer', () => answerAsk(card.dimId, value));
  };

  useEffect(() => {
    if (deckMode !== 'open' || !current) return undefined;
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, [contenteditable], dialog')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (current.type === 'disc' && k === 'y') keep(current);
      else if (current.type === 'disc' && k === 'n') no(current);
      else if (k === 'arrowright') skip(current);
      else if (current.type !== 'disc' && ['1', '2', '3'].includes(k)) {
        const o = current.options[Number(k) - 1];
        if (o) answer(current, o);
      } else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  if (deckMode === 'hidden' || deckEnd === 'gone') return null;
  if (deckEnd === 'done' || (!current && deckHandled.length)) {
    return html`<section class=${cx('me-deck-sec', 'is-done')} aria-label="这周的新认识">
      <p class="me-deck-end" role="status"><span aria-hidden="true">✓</span>${onboarding ? '认识好了。明早的卡会按上面这份「你」来挑。' : '这一轮认识完了，记下的已经写进上面的「关于你」。'}</p>
    </section>`;
  }
  if (!current) return null;

  const head = html`
    <div class="me-sec-head">
      <h2 class="me-sec-title">${onboarding ? '快速认识' : '这周的新认识'} <small>${deckMode === 'collapsed' ? `${queue.length} 条待看` : `${done + 1} / ${total}`}</small></h2>
      <div class="me-sec-acts">
        <button type="button" class="me-link" onClick=${() => setDeckMode(deckMode === 'collapsed' ? 'open' : 'collapsed')}>${deckMode === 'collapsed' ? '展开' : '收起'}</button>
        <button type="button" class="me-link" onClick=${() => setDeckMode('hidden')}>${onboarding ? '先跳过' : '不想看这个'}</button>
      </div>
    </div>`;

  if (deckMode === 'collapsed') {
    return html`<section class="me-deck-sec" aria-label="这周的新认识">
      ${head}
      <button type="button" class="me-deck-peek" onClick=${() => setDeckMode('open')}>
        <b>${queue.length}</b>
        <span><strong>${current.title}</strong><small>${current.type === 'disc' ? '对的话记下，不对就划掉' : '回答一下，30 秒'}</small></span>
        <i aria-hidden="true">›</i>
      </button>
    </section>`;
  }

  return html`
    <section class="me-deck-sec" aria-label="这周的新认识">
      ${head}
      <div class="me-deck">
        ${queue.slice(0, 3).map((card, pos) => html`
          <article key=${card.id} class=${cx('me-kcard', `pos-${pos}`, card.type === 'disc' && 'is-disc', leaving?.id === card.id && `out-${leaving.how}`)}
            aria-hidden=${pos !== 0} inert=${pos !== 0}>
            <div class="me-k-top"><span class="me-k-kind">${KIND[card.type](card)}</span></div>
            ${card.type === 'disc' ? html`<${DiscBody} card=${card} />` : html`<${AskBody} card=${card} onAnswer=${(v) => answer(card, v)} />`}
            ${card.type === 'disc'
              ? html`<div class="me-k-acts">
                  <${Button} variant="primary" class="me-k-keep" onClick=${() => keep(card)}>对，记下</${Button}>
                  <${Button} class="me-k-no" onClick=${() => no(card)}>不太对</${Button}>
                  <${Button} variant="ghost" class="me-k-skip" onClick=${() => skip(card)}>跳过</${Button}>
                </div>`
              : html`<div class="me-k-acts is-single"><${Button} variant="ghost" class="me-k-skip" onClick=${() => skip(card)}>以后再说 →</${Button}></div>`}
            ${leaving?.id === card.id && leaving.how !== 'skip' ? html`<span class=${cx('me-stamp', leaving.how === 'no' && 'is-no')} aria-hidden="true">${{ keep: '记下', no: '不对', answer: '好' }[leaving.how]}</span>` : null}
          </article>`)}
      </div>
      <div class="me-deck-dots" aria-hidden="true">
        ${Array.from({ length: total }, (_, i) => html`<i key=${i} class=${cx(i < done && 'is-done', i === done && 'is-on')}></i>`)}
      </div>
      <p class="me-deck-keys">键盘：${current.type === 'disc' ? 'Y 记下 · N 不太对 · → 跳过' : '1 / 2 / 3 选一个 · → 跳过'}</p>
    </section>
  `;
}
