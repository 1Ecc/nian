import { useEffect, useRef } from 'preact/hooks';
import { cx, html } from '../../../core/html.js';
import { formatAt } from '../../../core/format.js';
import { Button } from '../../../ui/Button.js';
import { Menu } from '../../../ui/Menu.js';
import {
  acceptWriteOffer, closeConnect, connectTarget, deleteConnection, openConnect, pickConnectProvider, recheckConnection,
  replaceConnectionKey, setConnectField, setConnectionEnabled, submitConnect,
} from '../actions.js';
import {
  WORKS, connectionFor, connectionsOf, detectProvider, errorOf, formatMoney, monthlyCost, providerOf, providersOf, resolveRef,
} from '../model-view.js';
import { UndoRow } from '../UndoRow.js';
import { Icon, ProviderMark, Spinner } from './parts.js';

function ConnectionCard({ cfg, conn, checking }) {
  const p = providerOf(cfg, conn.providerId);
  const name = p?.name || conn.name;
  // 改过接口地址后旧 Key 已清掉（B6），要重新粘贴才能用。
  const needsKey = Boolean(conn.needsKey);
  const bad = !needsKey && conn.enabled !== false && conn.check?.ok === false;
  const err = bad ? errorOf(conn.check) : null;
  const count = (conn.models || []).length;
  let status;
  if (checking) status = html`<small class="cc-st"><${Spinner} />正在检查…</small>`;
  else if (needsKey) status = html`<small class="cc-st is-bad"><${Icon} name="alert" />接口地址改过，需重新粘贴 Key</small>`;
  else if (conn.needsCheck) status = html`<small class="cc-st">还没检查，点菜单里的「重新检查」后才会用它</small>`;
  else if (conn.enabled === false) status = html`<small class="cc-st">已暂停</small>`;
  else if (bad) status = html`<small class="cc-st is-bad"><${Icon} name="alert" />${err.title}</small>`;
  else status = html`<small class="cc-st"><span class="mc-dot is-ok is-sm"></span>连接正常${count ? ` · ${count} 个模型` : ''}</small>`;
  const items = [
    { id: 'check', label: checking ? '检查中…' : '重新检查', disabled: checking, onSelect: () => recheckConnection(conn.id) },
    { id: 'key', label: '换一把 Key', onSelect: () => replaceConnectionKey(conn.id) },
    ...(p?.keyUrl ? [{ id: 'console', label: `打开 ${name} 控制台`, onSelect: () => globalThis.open?.(p.keyUrl, '_blank', 'noopener') }] : []),
    conn.enabled === false
      ? { id: 'resume', label: '恢复使用', onSelect: () => setConnectionEnabled(conn.id, true) }
      : { id: 'pause', label: '暂停这条', onSelect: () => setConnectionEnabled(conn.id, false) },
    { id: 'delete', label: '断开', danger: true, onSelect: () => deleteConnection(conn.id) },
  ];
  return html`
    <li class=${cx('cc', bad && 'is-bad', conn.enabled === false && 'is-off')}>
      <div class="cc-top">
        <${ProviderMark} provider=${p} />
        <div class="cc-name"><b>${name}</b>${status}</div>
        <${Menu} label=${`${name} 的操作`} items=${items} />
      </div>
      ${bad ? html`<p class="cc-tip">${err.tip}</p>` : null}
      ${needsKey ? html`<p class="cc-tip">为了不把旧 Key 发到新地址，小念已经清掉了它。<button type="button" class="mini-link" onClick=${() => replaceConnectionKey(conn.id)}>重新粘贴 Key</button></p>` : null}
      <div class="cc-meta">
        <span class="mono">${conn.keyHint || '••••'}</span>
        <span>${conn.check?.at ? `${formatAt(conn.check.at)} 检查` : ''}</span>
      </div>
    </li>
  `;
}

function Steps({ c, target }) {
  const row = (i, label, sub = '') => {
    const err = c.phase === 'bad' && i === c.stage;
    const done = c.phase === 'ok' || i < c.stage;
    const now = c.phase === 'busy' && i === c.stage;
    return html`
      <li class=${cx('cs-step', done && 'is-done', now && 'is-now', err && 'is-err')}>
        <span class="cs-ic">${done ? html`<${Icon} name="check" />` : now ? html`<${Spinner} />` : err ? html`<${Icon} name="alert" />` : html`<span class="mc-dot"></span>`}</span>
        ${label}${sub ? html`<span class="cs-sub">${sub}</span>` : null}
      </li>
    `;
  };
  return html`
    <ol class="cs-steps" aria-live="polite">
      ${row(0, `认出服务商：${target?.name || ''}`)}
      ${row(1, '验证 Key')}
      ${row(2, '拉取可用模型', c.phase === 'ok' && c.count ? `${c.count} 个` : '')}
    </ol>
  `;
}

function Done({ cfg, c, target }) {
  const offer = c.offer ? resolveRef(cfg, c.offer) : null;
  const write = offer || null;
  let text;
  if (c.autoRouted) text = '已替你选好：写卡用强一点的，杂活用便宜快的。随时可以在下面改。';
  else if (write) {
    const cost = monthlyCost(write, WORKS[0].share);
    text = html`要让 <b>${write.name}</b> 负责写卡吗？${cost != null ? `预计每月约 ${formatMoney(cost)}。` : ''}`;
  } else text = '它的模型已经可以在下面选了。';
  return html`
    <div class="cs-done" role="status">
      <span class="cs-ok"><${Icon} name="check" /></span>
      <div>
        <b>${c.replaced ? `已换成新 Key，${target?.name} 连接正常` : `连上了 ${target?.name || ''}`}</b>
        <p>${text}</p>
        <div class="cs-acts">
          ${write ? html`
            <${Button} size="sm" variant="primary" onClick=${acceptWriteOffer}>好，用它写卡</${Button}>
            <${Button} size="sm" onClick=${closeConnect}>先不用</${Button}>
          ` : html`<${Button} size="sm" variant="primary" onClick=${closeConnect}>完成</${Button}>`}
        </div>
      </div>
    </div>
  `;
}

/** 粘贴即连：粘 Key → 认出服务商 → 验证并拉取模型。 */
function ConnectPanel({ cfg, c, closable }) {
  const keyRef = useRef(null);
  const timer = useRef(0);
  useEffect(() => { keyRef.current?.focus(); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const det = detectProvider(c.key);
  const targetId = connectTarget(c);
  const target = providerOf(cfg, targetId);
  const shown = target || null;
  const isCustom = targetId === 'custom';
  const busy = c.phase === 'busy';
  const canGo = c.key.trim().length >= 8 && targetId && !busy && (!isCustom || c.baseUrl.trim());
  const onKey = (e) => {
    const value = e.currentTarget.value.trim();
    setConnectField('key', value);
    clearTimeout(timer.current);
    // 粘贴整把 Key、认得出是哪家（或已手动选好）时自动开始连接。
    const d = detectProvider(value);
    if (value.length >= 20 && (c.providerId || d?.sure)) timer.current = setTimeout(submitConnect, 500);
  };
  const onSubmit = (e) => {
    e.preventDefault();
    if (canGo) submitConnect();
  };
  let hint;
  if (!c.key && !shown) hint = html`<span>还没有 Key？先点一家，再去它的官网拿</span><span>拿不定主意：国内用 DeepSeek，想用 Claude / GPT 选 OpenRouter</span>`;
  else if (!c.key && shown) {
    hint = shown.keyUrl
      ? html`<span>${shown.blurb || ''}</span><a class="link" href=${shown.keyUrl} target="_blank" rel="noopener">去 ${shown.name} 官网拿 Key <${Icon} name="ext" /></a>`
      : html`<span>${isCustom ? '填接口地址和 Key' : shown.blurb || ''}</span>`;
  } else if (c.providerId) {
    hint = html`<span>连到 <b>${shown?.name}</b>${connectionFor(cfg, c.providerId) ? '，已经连过，会换成这把新 Key' : ''}</span>`;
  } else if (det?.sure) {
    hint = html`<span>认出来了：这是 <b>${shown?.name}</b> 的 Key${connectionFor(cfg, det.id) ? '，已经连过，会换成这把新 Key' : ''}</span>`;
  } else if (det?.id) hint = html`<span>看起来是 <b>${shown?.name}</b>；不对的话点上面换一家</span>`;
  else hint = html`<span>认不出是哪家，点上面选一下</span>`;
  const base = shown?.baseUrl || 'https://example.com/v1';
  const urlField = html`
    <input class="input mono" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder=${base}
      value=${c.baseUrl} disabled=${busy} aria-label="接口地址" onInput=${(e) => setConnectField('baseUrl', e.currentTarget.value)} />
    <span class="cs-url">实际请求：${(c.baseUrl.trim() || base).replace(/\/+$/, '')}/chat/completions</span>
  `;
  return html`
    <div class="cs" role="region" aria-label="添加连接">
      <div class="cs-head">
        <b>${c.providerId && connectionFor(cfg, c.providerId) && c.phase !== 'ok' ? `换一把 ${shown?.name || ''} 的 Key` : '添加连接'}</b>
        ${closable ? html`<button type="button" class="cs-x" aria-label="收起" onClick=${closeConnect}><${Icon} name="x" /></button>` : null}
      </div>
      ${c.phase === 'ok' ? null : html`
        <form class="cs-form" onSubmit=${onSubmit}>
          ${isCustom ? html`<label class="cs-field"><span>接口地址（通常以 /v1 结尾）</span>${urlField}</label>` : null}
          <div class="cs-paste">
            <${Icon} name="key" />
            <input ref=${keyRef} class="input mono" type="password" autocomplete="off" spellcheck="false" placeholder="粘贴 API Key"
              aria-label="API Key" value=${c.key} disabled=${busy} onInput=${onKey} />
            <${Button} type="submit" variant="primary" disabled=${!canGo} busy=${busy} busyLabel="检查中…">连接</${Button}>
          </div>
          <div class="cs-provs" role="group" aria-label="服务商">
            ${providersOf(cfg).map((p) => {
              const on = c.providerId === p.id || (!c.providerId && det?.id === p.id);
              const dim = !c.providerId && det && det.alt && det.alt.length && !det.alt.includes(p.id) && det.id !== p.id;
              const had = Boolean(connectionFor(cfg, p.id));
              return html`
                <button type="button" key=${p.id} class=${cx('cs-prov', on && 'is-on', dim && 'is-dim')} aria-pressed=${on ? 'true' : 'false'}
                  disabled=${busy} onClick=${() => { pickConnectProvider(p.id); keyRef.current?.focus(); }}>
                  <${ProviderMark} provider=${p} size="xs" />${p.name}
                  ${had ? html`<span class="cs-had">已连</span>` : p.recommended ? html`<span class="cs-rec">荐</span>` : null}
                </button>
              `;
            })}
          </div>
          <div class="cs-hint">${hint}</div>
          ${isCustom ? null : html`
            <details class="cs-adv" open=${Boolean(c.baseUrl)}>
              <summary><${Icon} name="chev" />走代理或中转？改接口地址</summary>
              <div class="cs-field">${urlField}</div>
            </details>
          `}
        </form>
      `}
      ${c.phase !== 'idle' ? html`<${Steps} c=${c} target=${target} />` : null}
      ${c.phase === 'bad' ? html`<div class="cs-err" role="alert"><b>${c.error?.title}</b><span>${c.error?.tip}</span></div>` : null}
      ${c.phase === 'ok' ? html`<${Done} cfg=${cfg} c=${c} target=${target} />` : null}
    </div>
  `;
}

/** 模型连接：每家一张卡片 + 添加连接。 */
export function Connections({ settings }) {
  const cfg = settings.modelConfig;
  const conns = connectionsOf(cfg);
  const c = settings.connect;
  const pending = settings.pendingRemovals || {};
  return html`
    <section class="mc-sec" aria-labelledby="mc-conn-title">
      <div class="mc-h"><h3 id="mc-conn-title">模型连接</h3>${conns.length ? html`<span class="mc-note">${conns.length} 条</span>` : null}</div>
      ${c ? html`<${ConnectPanel} key=${c.session} cfg=${cfg} c=${c} closable=${conns.length > 0} />` : null}
      ${conns.length ? html`
        <ul class="cc-grid" aria-label="已连接的服务商">
          ${conns.map((conn) => {
            const key = `conn:${conn.id}`;
            return pending[key]
              ? html`<${UndoRow} key=${key} pendingKey=${key} label=${pending[key]} />`
              : html`<${ConnectionCard} key=${conn.id} cfg=${cfg} conn=${conn} checking=${settings.checkingConnId === conn.id} />`;
          })}
          ${c ? null : html`
            <li><button type="button" class="cc-add" onClick=${() => openConnect()}>
              <span class="cc-plus"><${Icon} name="plus" /></span><span>添加连接</span><small>粘贴 Key，自动认出是哪家</small>
            </button></li>
          `}
        </ul>
      ` : null}
    </section>
  `;
}
