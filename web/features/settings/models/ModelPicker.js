import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../../core/html.js';
import {
  broken, connectionsOf, modelFacts, modelTags, providerOf, refKey, resolveRef, usable,
} from '../model-view.js';
import { Icon, ProviderMark, Tags } from './parts.js';

const SHOW_MAX = 80;

/** 选择器按钮上显示的当前模型。 */
function Current({ cfg, value, follow, followName }) {
  const m = resolveRef(cfg, value);
  if (!m && follow) {
    return html`<span class="mp-ph" aria-hidden="true"></span><span class="mp-text"><b class="is-follow">跟随默认模型</b><small>${followName || '还没选默认模型'}</small></span>`;
  }
  if (!m) return html`<span class="mp-ph" aria-hidden="true"></span><span class="mp-text"><b>选一个模型</b><small>从已连接的服务商里挑</small></span>`;
  const facts = modelFacts(m);
  return html`
    <${ProviderMark} provider=${m.provider} size="sm" />
    <span class="mp-text"><b>${m.name}</b><small>${[m.provider?.name, facts].filter(Boolean).join(' · ')}</small></span>
  `;
}

/**
 * 模型选择器：按已连接的服务商分组，带上下文 / 单价 / 标签，可搜索。
 * value / onChange 用 { connectionId, model }；follow=true 时多一项「跟随默认模型」（值为 null）。
 */
export function ModelPicker({ cfg, value, onChange, follow = false, followName = '', label, size, disabled }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrap = useRef(null);
  const search = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    search.current?.focus();
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const choose = (ref) => {
    setOpen(false);
    setQuery('');
    if (refKey(ref) !== refKey(value)) onChange(ref);
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      wrap.current?.querySelector('.mp-btn')?.focus();
    }
  };
  const q = query.trim().toLowerCase();
  const live = connectionsOf(cfg).filter(usable);
  const down = connectionsOf(cfg).filter(broken);
  let shown = 0;
  const groups = live.map((conn) => {
    const provider = providerOf(cfg, conn.providerId);
    const list = (conn.models || []).filter((m) => !q || m.id.toLowerCase().includes(q) || String(m.name || '').toLowerCase().includes(q));
    if (!list.length || shown >= SHOW_MAX) return null;
    const slice = list.slice(0, SHOW_MAX - shown);
    shown += slice.length;
    return html`
      <div class="mp-group" key=${conn.id} role="group" aria-label=${provider?.name}>
        <div class="mp-gh"><${ProviderMark} provider=${provider} size="xs" />${provider?.name || conn.name}</div>
        ${slice.map((m) => {
          const ref = { connectionId: conn.id, model: m.id };
          const on = refKey(ref) === refKey(value);
          const facts = modelFacts(m);
          return html`
            <button type="button" key=${m.id} role="option" aria-selected=${on ? 'true' : 'false'} class=${cx('mp-row', on && 'is-on')} onClick=${() => choose(ref)}>
              <span class="mp-n"><b>${m.name || m.id}</b><${Tags} tags=${modelTags(cfg, { ...m, conn })} /></span>
              ${facts || m.name !== m.id ? html`<span class="mp-f">${facts || m.id}</span>` : null}
              ${on ? html`<${Icon} name="check" class="mp-ck" />` : null}
            </button>
          `;
        })}
      </div>
    `;
  });
  const total = live.reduce((n, c) => n + (c.models || []).filter((m) => !q || m.id.toLowerCase().includes(q) || String(m.name || '').toLowerCase().includes(q)).length, 0);
  return html`
    <div class=${cx('mp', size && `is-${size}`, open && 'is-open')} ref=${wrap} onKeyDown=${onKeyDown}>
      <button type="button" class="mp-btn" aria-haspopup="listbox" aria-expanded=${open ? 'true' : 'false'} aria-label=${label} disabled=${disabled}
        onClick=${() => setOpen(!open)}>
        <${Current} cfg=${cfg} value=${value} follow=${follow} followName=${followName} />
        <${Icon} name="chev" class="mp-chev" />
      </button>
      ${open ? html`
        <div class="mp-pop" role="listbox" aria-label=${label}>
          <label class="mp-search"><${Icon} name="search" /><input ref=${search} type="search" placeholder="搜索模型" value=${query}
            onInput=${(e) => setQuery(e.currentTarget.value)} aria-label="搜索模型" /></label>
          <div class="mp-list">
            ${follow ? html`
              <button type="button" role="option" aria-selected=${!value ? 'true' : 'false'} class=${cx('mp-row', 'mp-follow', !value && 'is-on')} onClick=${() => choose(null)}>
                <span class="mp-n"><b>跟随默认模型${followName ? `（${followName}）` : ''}</b></span>
                <span class="mp-f">默认模型换了，这里跟着换</span>
                ${!value ? html`<${Icon} name="check" class="mp-ck" />` : null}
              </button>
            ` : null}
            ${groups}
            ${!total ? html`<p class="mp-empty">${live.length ? `没有找到「${query}」` : '还没有能用的连接'}</p>` : null}
            ${total > SHOW_MAX ? html`<p class="mp-empty">还有 ${total - SHOW_MAX} 个，输入关键词缩小范围</p>` : null}
            ${down.length ? html`<p class="mp-dead"><${Icon} name="alert" />${down.map((c) => providerOf(cfg, c.providerId)?.name || c.name).join('、')} 暂时连不上，它的模型先不列出</p>` : null}
          </div>
        </div>
      ` : null}
    </div>
  `;
}
