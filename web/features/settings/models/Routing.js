import { cx, html } from '../../../core/html.js';
import { applyPreset, setRoute, toggleRoutingOpen } from '../actions.js';
import {
  PRESETS, WORKS, connectionsOf, effectiveRef, formatMoney, monthlyCost, presetOf, presetRouting, resolveRef, routingCost, usable,
} from '../model-view.js';
import { Icon } from './parts.js';
import { ModelPicker } from './ModelPicker.js';

/** 用哪个模型：默认模型 + 三套预设 + 按工作分开选（每项可跟随默认）。 */
export function Routing({ settings }) {
  const cfg = settings.modelConfig;
  const none = !connectionsOf(cfg).some(usable);
  const routing = cfg?.routing || {};
  const current = presetOf(cfg);
  const def = resolveRef(cfg, routing.default);
  const open = settings.routingOpen || current === 'custom';
  return html`
    <section class=${cx('mc-sec', none && 'is-blocked')} aria-labelledby="mc-route-title" aria-disabled=${none ? 'true' : undefined}>
      <div class="mc-h"><h3 id="mc-route-title">用哪个模型</h3>${none ? html`<span class="mc-note">连上之后再选</span>` : null}</div>
      <p class="mc-lede">所有工作默认用它，不用逐项配置。</p>
      <${ModelPicker} cfg=${cfg} value=${routing.default} label="默认模型" size="lg" disabled=${none}
        onChange=${(ref) => setRoute('default', ref)} />
      ${none ? null : html`
        <div class="mr-presets" role="radiogroup" aria-label="预设">
          ${PRESETS.map((p) => {
            const cost = routingCost(cfg, presetRouting(cfg, p.id));
            const on = current === p.id;
            return html`
              <button type="button" key=${p.id} role="radio" aria-checked=${on ? 'true' : 'false'} class=${cx('mr-pre', on && 'is-on')} onClick=${() => applyPreset(p.id)}>
                <b>${p.label}${p.recommended ? html`<span class="mr-rec">推荐</span>` : null}</b>
                <small>${p.note}</small>
                <span class="mr-cost num">${cost == null ? '价格未知' : html`${formatMoney(cost)}<span> / 月</span>`}</span>
              </button>
            `;
          })}
        </div>
        <button type="button" class=${cx('mr-toggle', open && 'is-open')} aria-expanded=${open ? 'true' : 'false'} onClick=${toggleRoutingOpen}>
          ${current === 'custom' ? '自定义分工' : '按工作分开选'}<${Icon} name="chev" /><span class="mc-note">写卡 · 归并 · 先聊两句 · 归纳</span>
        </button>
        ${open ? html`
          <div class="mr-works">
            ${WORKS.map((w) => {
              const m = resolveRef(cfg, effectiveRef(cfg, w.key));
              const cost = monthlyCost(m, w.share);
              return html`
                <div class="mr-work" key=${w.key}>
                  <div class="mr-label">
                    <b>${w.label}<span class="mr-c num">${cost == null ? '' : `约 ${formatMoney(cost)}/月`}</span></b>
                    <small>${w.note} · ${w.advice}</small>
                  </div>
                  <${ModelPicker} cfg=${cfg} value=${routing[w.key]} follow followName=${def?.name || ''} label=${`${w.label}用的模型`}
                    onChange=${(ref) => setRoute(w.key, ref)} />
                </div>
              `;
            })}
          </div>
        ` : null}
        <p class="mc-foot"><${Icon} name="info" /><span>每月花费按约 1,000 次调用（每次约 3K 输入 + 0.8K 输出）估算，实际以服务商账单为准。</span></p>
      `}
    </section>
  `;
}
