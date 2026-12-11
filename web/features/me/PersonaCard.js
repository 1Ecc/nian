// 「小念眼里的你」人设卡：一句定性、几个标签、一段画线的画像（默认露三行，可展开），底部几个数。
// 画线的每一句都能点开：来自哪里、在起什么作用、去哪改。
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Menu } from '../../ui/Menu.js';
import { Svg } from '../../ui/Svg.js';
import {
  closeRef, openCondEdit, openDimension, openRef, setDeckMode, startDimChat, summarizeDiscoveries, togglePortrait, writePortrait,
} from './actions.js';
import { ago, daysSince, portraitOf, refInfo } from './portrait.js';

const MARK = '<path d="M5 19V10a7 7 0 0 1 14 0v9"/><circle cx="12" cy="17" r="1.6" fill="currentColor" stroke="none"/>';

function RefPopover({ me, line, anchorIndex }) {
  const ref = useRef(null);
  const info = refInfo(me, line.ref);
  useLayoutEffect(() => {
    const pop = ref.current;
    const anchor = pop?.parentElement?.querySelector(`[data-ref-index="${anchorIndex}"]`);
    if (!pop || !anchor) return;
    const box = pop.parentElement.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const left = Math.max(0, Math.min(a.left - box.left, box.width - pop.offsetWidth));
    pop.style.left = `${left}px`;
    pop.style.top = `${a.bottom - box.top + 8}px`;
  }, [anchorIndex]);
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('.me-ref')) closeRef(); };
    const esc = (e) => { if (e.key === 'Escape') closeRef(); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, []);
  return html`
    <div class="me-pop" ref=${ref} role="dialog" aria-label="这句话从哪来">
      <p class="me-pop-quote">${line.text}</p>
      <dl class="me-pop-dl">
        <dt>来源</dt><dd>${info.source}</dd>
        <dt>作用</dt><dd>${info.effect}</dd>
      </dl>
      <div class="me-pop-acts">
        ${info.kind === 'dimension'
          ? html`
            <${Button} size="sm" variant="primary" onClick=${() => { closeRef(); startDimChat(info.key); }}>聊聊，改一下</${Button}>
            <${Button} size="sm" variant="ghost" onClick=${() => { closeRef(); openDimension(info.key); }}>看「${info.label}」</${Button}>`
          : html`<${Button} size="sm" variant="primary" onClick=${() => { closeRef(); openCondEdit(info.key); }}>去改「${info.label}」</${Button}>`}
      </div>
    </div>
  `;
}

function Stats({ me, filtered, authenticated }) {
  const s = me.stats;
  if (!authenticated || !s) return null;
  const items = [
    s.since ? { n: daysSince(s.since), label: '认识你的天数' } : null,
    { n: s.talks, label: '聊过的次数' },
    { n: s.decisions, label: '看过你的拍板' },
    filtered > 0 ? { n: filtered, label: '本周替你筛掉' } : null,
  ].filter(Boolean);
  return html`
    <div class="me-p-stats">
      ${items.map((it) => html`<div key=${it.label}><b>${it.n}</b><span>${it.label}</span></div>`)}
    </div>
  `;
}

export function PersonaCard({ me, pending, authenticated }) {
  const { portraitOpen, refOpen, fresh, busyPortrait, deckMode, deckEnd } = slices.me.value;
  const week = slices.server.value.signals?.funnel?.week || {};
  const filtered = (Number(week.offtopic) || 0) + (Number(week.weak) || 0);
  const p = portraitOf(me);
  const deckAway = deckMode !== 'open' || deckEnd === 'gone';
  const menuItems = [
    { id: 'rewrite', label: busyPortrait ? '小念在写…' : '让小念重写这一段', disabled: busyPortrait || !p, onSelect: writePortrait },
    { id: 'scan', label: '从最近的拍板里找新认识', onSelect: summarizeDiscoveries },
    { id: 'deck', label: deckMode === 'hidden' ? '在页面上显示新认识' : '不在页面上显示新认识', onSelect: () => setDeckMode(deckMode === 'hidden' ? 'open' : 'hidden') },
  ];
  const updated = p?.fallback ? '按你的档案拼的' : p?.writtenAt ? `${ago(p.writtenAt)}写的` : '';

  return html`
    <article class=${cx('me-persona', !p && 'is-blank')} aria-label="小念眼里的你">
      <div class="me-p-top">
        <span class="me-p-mark" aria-hidden="true"><${Svg} paths=${MARK} stroke=${2.2} /></span>
        <span class="me-p-who">小念眼里的你</span>
        ${updated ? html`<span class="me-p-when">· ${updated}</span>` : null}
        <span class="me-p-sp"></span>
        ${authenticated && deckAway && pending > 0 ? html`
          <button type="button" class="me-newchip" onClick=${() => setDeckMode('open')}><i aria-hidden="true"></i>${pending} 条新认识</button>` : null}
        ${authenticated ? html`<${Menu} label="人设卡的更多操作" items=${menuItems} class="me-p-menu" />` : null}
      </div>

      ${p ? html`
        <h2 class="me-p-headline">${p.headline}</h2>
        ${p.tags?.length ? html`<div class="me-p-tags">${p.tags.map((t) => html`<span key=${t}>${t}</span>`)}</div>` : null}
        ${fresh ? html`<p class="me-p-fresh" role="status"><i aria-hidden="true">✓</i>刚写进：${fresh}</p>` : null}
        ${p.stale || p.fallback ? html`
          <p class="me-p-note">
            ${p.fallback ? '这是按你的档案拼出来的。' : '你的档案有了变化，这一段可能过时了。'}
            ${authenticated ? html`<button type="button" class="me-link" disabled=${busyPortrait} onClick=${writePortrait}>${busyPortrait ? '小念在写…' : p.fallback ? '让小念写成一段话' : '让小念重写'}</button>` : null}
          </p>` : null}
        <div class="me-p-body">
          <p class=${cx('me-p-prose', !portraitOpen && 'is-clamped')}>
            ${p.lines.map((line, i) => html`
              <span key=${i} role="button" tabindex="0" class=${cx('me-ref', refOpen?.index === i && 'is-on')} data-ref-index=${i} aria-expanded=${refOpen?.index === i}
                onClick=${() => openRef(i)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRef(i); } }}>${line.text}</span>
            `)}
          </p>
          ${refOpen && p.lines[refOpen.index] ? html`<${RefPopover} me=${me} line=${p.lines[refOpen.index]} anchorIndex=${refOpen.index} />` : null}
        </div>
        ${p.lines.length > 2 ? html`
          <button type="button" class=${cx('me-p-more', portraitOpen && 'is-open')} aria-expanded=${portraitOpen} onClick=${togglePortrait}>
            ${portraitOpen ? '收起' : '展开全部'}<span aria-hidden="true">›</span>
          </button>` : null}
        ${portraitOpen ? html`<p class="me-p-hint">画线的每一句都在影响明天的卡。点它看来源，不对就改。</p>` : null}
      ` : html`
        <h2 class="me-p-headline">还是一张白纸。</h2>
        <p class="me-p-blank">${authenticated ? '下面几张卡答完，小念会在这里一句句写出它眼里的你。' : '登录后和小念聊几句，这里会写出它眼里的你。'}</p>
      `}

      <${Stats} me=${me} filtered=${filtered} authenticated=${authenticated} />
    </article>
  `;
}
