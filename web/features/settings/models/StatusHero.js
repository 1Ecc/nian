import { html } from '../../../core/html.js';
import { Button } from '../../../ui/Button.js';
import { recheckConnection } from '../actions.js';
import { WORKS, broken, connectionsOf, effectiveRef, errorOf, formatMoney, providerOf, refKey, resolveRef, usable } from '../model-view.js';
import { Icon } from './parts.js';

function Spark({ days }) {
  const max = Math.max(1, ...days.map((d) => d.calls || 0));
  return html`
    <div class="mh-spark" aria-hidden="true">
      ${days.map((d) => html`<i key=${d.day} style=${`height:${Math.max(6, Math.round(((d.calls || 0) / max) * 100))}%`} title=${`${d.day} · ${d.calls} 次`}></i>`)}
    </div>
  `;
}

/** 顶部一句话：小念现在能不能正常工作、写卡和其余各用什么、近 7 天用量。 */
export function StatusHero({ settings }) {
  const cfg = settings.modelConfig;
  const usage = settings.modelUsage;
  const conns = connectionsOf(cfg);
  if (!conns.length) {
    return html`
      <div class="mh">
        <div class="mh-main">
          <span class="mh-eyebrow"><span class="mc-dot"></span>还没连上模型</span>
          <h3 class="mh-title">粘贴一把 Key，小念就能开始<em>读信号、写卡片</em></h3>
          <p class="mh-line">用你自己的 Key，按用量付给服务商。没有 Key 的话，下面每家都能直接点去官网拿。</p>
        </div>
      </div>
    `;
  }
  const live = conns.filter(usable);
  const down = conns.filter(broken);
  const write = resolveRef(cfg, effectiveRef(cfg, 'write'));
  const rest = ['sift', 'refine', 'learn'].map((w) => effectiveRef(cfg, w));
  const restSame = rest.every((r) => refKey(r) === refKey(rest[0]));
  const other = resolveRef(cfg, rest[0]);
  const orphans = WORKS.filter((w) => !effectiveRef(cfg, w.key));
  const defConn = cfg?.routing?.default ? conns.find((c) => c.id === cfg.routing.default.connectionId) : null;
  const defName = providerOf(cfg, defConn?.providerId)?.name || '那条连接';
  const defState = defConn?.enabled === false ? '暂停了' : '连不上';
  let line;
  if (!live.length) line = '所有连接都暂停或出了问题，小念暂停调用模型。';
  else if (!write && cfg?.routing?.default) line = `默认模型在 ${defName} 上，它现在${defState}。恢复它，或在下面换一个默认模型。`;
  else if (orphans.length && cfg?.routing?.default) line = `「${orphans.map((w) => w.label).join('」「')}」跟随默认模型，但 ${defName} 现在${defState}，这几项暂时做不了。恢复它，或在下面换一个默认模型。`;
  else if (!write) line = '还没选模型，在下面「用哪个模型」里选一个。';
  else if (restSame && other && refKey(rest[0]) !== refKey(effectiveRef(cfg, 'write'))) line = html`写卡用 <b>${write.name}</b>，其余用 <b>${other.name}</b>`;
  else if (restSame) line = html`全部工作用 <b>${write.name}</b>`;
  else line = html`写卡用 <b>${write.name}</b>，其余按下面的分工`;
  const ok = live.length && write && !orphans.length;
  return html`
    <div class="mh">
      <div class="mh-main">
        <span class="mh-eyebrow"><span class=${`mc-dot ${ok ? 'is-ok' : 'is-bad'}`}></span>${live.length ? `${live.length} 条连接正常` : '暂停中'}</span>
        <h3 class="mh-title">${ok ? '小念正常工作中' : write ? '有几项工作停下了' : '小念现在用不了模型'}</h3>
        <p class="mh-line">${line}</p>
      </div>
      ${usage?.days?.length ? html`
        <div class="mh-stat">
          <${Spark} days=${usage.days} />
          <b class="num">${formatMoney(usage.cost)}${usage.partial ? html`<sup title="有的模型查不到单价，没算进去">*</sup>` : null}</b>
          <small>近 7 天 · ${usage.calls} 次调用</small>
        </div>
      ` : null}
      ${down.map((c) => html`
        <div class="mh-warn" key=${c.id} role="status">
          <${Icon} name="alert" />
          <span><b>${providerOf(cfg, c.providerId)?.name || c.name}：${errorOf(c.check).title}</b>，用到它的工作先改用默认模型。</span>
          <${Button} size="sm" busy=${settings.checkingConnId === c.id} busyLabel="检查中…" onClick=${() => recheckConnection(c.id)}>重新检查</${Button}>
        </div>
      `)}
    </div>
  `;
}
