// 「小念眼里的你」人设卡（记忆，ADR-0019）：一句定性、几个标签、一段画线的画像（默认露三行，可展开），底部几个数。
// 画线的每一句都指回一条记忆：点开看出处和作用，去对应的地方改，或者直接告诉小念「不对」。
// 展开后是「小念记下的你」：背景、经历、兴趣，一条一句，就地改。
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Menu } from '../../ui/Menu.js';
import { Svg } from '../../ui/Svg.js';
import {
  clearAboutEdit, closeRef, disputeLine, dropFact, editAbout, focusHand, openDirection, openPanel, openRef, setDeckMode,
  summarizeDiscoveries, togglePortrait, writePortrait, addFactText, editFactText,
} from './actions.js';
import { ICON, InlineInput } from './MeSections.js';
import { ago, daysSince, handOf, portraitOf, refInfo } from './portrait.js';

function RefPopover({ memory, portrait, index, canChat, editable }) {
  const ref = useRef(null);
  const line = portrait.lines[index];
  const info = refInfo(memory, line.ref);
  useLayoutEffect(() => {
    const pop = ref.current;
    const anchor = pop?.parentElement?.querySelector(`[data-ref-index="${index}"]`);
    if (!pop || !anchor) return;
    const box = pop.parentElement.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const left = Math.max(0, Math.min(a.left - box.left, box.width - pop.offsetWidth));
    pop.style.left = `${left}px`;
    pop.style.top = `${a.bottom - box.top + 8}px`;
  }, [index]);
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.('.me-ref')) closeRef(); };
    const esc = (e) => { if (e.key === 'Escape') closeRef(); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, []);
  const go = () => {
    closeRef();
    if (info.kind === 'intent') return openDirection(info.dirId, { focusId: info.id });
    if (info.kind === 'invest') return focusHand('invest');
    if (info.spot === 'about') return editAbout(info.id);
    return focusHand(info.spot, { editId: info.id });
  };
  const goLabel = !info ? '' : info.kind === 'intent' ? '看这件事' : info.spot === 'about' ? '就地改' : `去牌面上改「${info.label.replace('你的牌面 · ', '')}」`;
  return html`
    <div class="me-pop" ref=${ref} role="dialog" aria-label="这句话从哪来">
      <p class="me-pop-quote">${line.text}</p>
      ${info ? html`
        <dl class="me-pop-dl">
          <dt>出处</dt><dd>${info.label}${info.text ? `「${info.text}」` : ''}${info.source ? ` · ${info.source}` : ''}${info.gone ? ' · 已经不用了' : ''}</dd>
          <dt>作用</dt><dd>${info.effect}</dd>
        </dl>` : html`<p class="me-blk-muted">这句的出处已经忘掉了，下次重写时会去掉。</p>`}
      ${editable && info ? html`
        <div class="me-pop-acts">
          ${!info.gone ? html`<${Button} size="sm" variant="primary" onClick=${go}>${goLabel}</${Button}>` : null}
          ${canChat && portrait.id && info.kind !== 'invest' ? html`<${Button} size="sm" variant="ghost" onClick=${() => disputeLine(portrait, index, info)}>不对，跟小念说</${Button}>` : null}
        </div>` : null}
    </div>
  `;
}

/** 小念记下的你：背景、经历、兴趣。一条一句，点字改，× 拿掉。 */
function AboutList({ items, editable }) {
  const { aboutEdit } = slices.me.value;
  const [editing, setEditing] = useState(null);
  useEffect(() => { if (aboutEdit) { setEditing(aboutEdit); clearAboutEdit(); } }, [aboutEdit]);
  const save = async (fact, text) => {
    setEditing(null);
    if (!fact) { if (text) await addFactText('background', text); return; }
    if (!text) await dropFact(fact.id);
    else await editFactText(fact.id, text);
  };
  return html`
    <div class="me-p-about">
      <h3 class="me-p-about-k">小念记下的你 <small>背景、经历、兴趣。判断一件事适不适合你时用</small></h3>
      <ul>
        ${items.map((x) => html`
          <li key=${x.id}>
            ${editing === x.id
              ? html`<${InlineInput} initial=${x.text} placeholder="写什么" onSave=${(v) => save(x, v)} onCancel=${() => setEditing(null)} />`
              : html`<button type="button" class="me-lim-t" disabled=${!editable} onClick=${() => setEditing(x.id)} aria-label=${`改「${x.text}」`}>${x.text}${x.sourceType === 'inferred' ? html`<sup>小念补</sup>` : null}</button>`}
            ${editable && editing !== x.id ? html`<button type="button" class="me-x" aria-label=${`拿掉「${x.text}」`} onClick=${() => dropFact(x.id)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
          </li>`)}
      </ul>
      ${editing === 'new'
        ? html`<${InlineInput} placeholder="比如：做了 6 年产品经理" onSave=${(v) => save(null, v)} onCancel=${() => setEditing(null)} />`
        : editable ? html`<button type="button" class="me-add-row" onClick=${() => setEditing('new')}>+ 加一条</button>` : null}
      ${!items.length && editing !== 'new' ? html`<p class="me-cc-empty">做什么的、做过什么、平时迷什么，写一句就行。</p>` : null}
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
    s.blockedWeek > 0 ? { n: s.blockedWeek, label: '本周替你挡掉' } : filtered > 0 ? { n: filtered, label: '本周替你筛掉' } : null,
  ].filter(Boolean);
  return html`
    <div class="me-p-stats">
      ${items.map((it) => html`<div key=${it.label}><b>${it.n}</b><span>${it.label}</span></div>`)}
    </div>
  `;
}

export function PersonaCard({ me, memory, pending, authenticated, canChat, deckMode }) {
  const { portraitOpen, refOpen, fresh, busyPortrait, deckEnd } = slices.me.value;
  const week = slices.server.value.signals?.funnel?.week || {};
  const filtered = (Number(week.offtopic) || 0) + (Number(week.weak) || 0);
  const p = portraitOf(me, memory);
  const about = handOf(memory).about;
  const deckAway = deckMode !== 'open' || deckEnd === 'gone';
  const menuItems = [
    ...(canChat ? [{ id: 'rewrite', label: busyPortrait ? '小念在写…' : '让小念重写这一段', disabled: busyPortrait || !p, onSelect: writePortrait }] : []),
    { id: 'scan', label: '从最近的拍板里找新认识', onSelect: summarizeDiscoveries },
    ...(canChat ? [{ id: 'import', label: '贴一段关于你的文字', onSelect: () => openPanel('import') }] : []),
    { id: 'history', label: '修改记录', onSelect: () => openPanel('history') },
    { id: 'deck', label: deckMode === 'hidden' ? '在页面上显示新认识' : '不在页面上显示新认识', onSelect: () => setDeckMode(deckMode === 'hidden' ? 'open' : 'hidden') },
  ];
  const updated = p?.fallback ? '按你的记忆拼的' : p?.writtenAt ? `${ago(p.writtenAt)}写的` : '';
  const expandable = Boolean(p && (p.lines.length > 2 || about.length || authenticated));

  return html`
    <article class=${cx('me-persona', !p && 'is-blank')} aria-label="小念眼里的你">
      <div class="me-p-top">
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
            ${p.fallback ? '这是按你的记忆拼出来的。' : '你的记忆有了变化，这一段可能过时了，小念会在写完明天的卡后顺手重写。'}
            ${authenticated && canChat ? html`<button type="button" class="me-link" disabled=${busyPortrait} onClick=${writePortrait}>${busyPortrait ? '小念在写…' : p.fallback ? '让小念写成一段话' : '现在就重写'}</button>` : null}
          </p>` : null}
        <div class="me-p-body">
          <p class=${cx('me-p-prose', !portraitOpen && p.lines.length > 2 && 'is-clamped')}>
            ${p.lines.map((line, i) => html`
              <span key=${i} role="button" tabindex="0" class=${cx('me-ref', refOpen?.index === i && 'is-on')} data-ref-index=${i} aria-expanded=${refOpen?.index === i}
                onClick=${() => openRef(i)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRef(i); } }}>${line.text}</span>
            `)}
          </p>
          ${refOpen && p.lines[refOpen.index] ? html`<${RefPopover} memory=${memory} portrait=${p} index=${refOpen.index} canChat=${canChat} editable=${authenticated} />` : null}
        </div>
        ${portraitOpen ? html`
          <p class="me-p-hint">画线的每一句都在影响明天的卡。点它看出处，不对就改。</p>
          <${AboutList} items=${about} editable=${authenticated} />` : null}
        ${expandable ? html`
          <button type="button" class=${cx('me-p-more', portraitOpen && 'is-open')} aria-expanded=${portraitOpen} onClick=${togglePortrait}>
            ${portraitOpen ? '收起' : `展开全部${about.length ? ` · 记下的 ${about.length} 条` : ''}`}<span aria-hidden="true">›</span>
          </button>` : null}
      ` : html`
        <h2 class="me-p-headline">还是一张白纸。</h2>
        <p class="me-p-blank">${authenticated
          ? canChat ? '在下面的「目标」里和小念聊一个方向，或者写一件想让它盯的事，它会在这里一句句写出它眼里的你。' : '在下面的「目标」里写一件想让小念盯的事、在「你的牌面」里填上能投入的时间，这里就会有你的样子。'
          : '登录后和小念聊几句，这里会写出它眼里的你。'}</p>
        ${authenticated ? html`<${AboutList} items=${about} editable=${true} />` : null}
      `}

      <${Stats} me=${me} filtered=${filtered} authenticated=${authenticated} />
    </article>
  `;
}
