import { useEffect, useRef } from 'preact/hooks';
import { html } from '../../../core/html.js';
import { chooseProvider } from '../actions.js';
import { PROVIDER_CARDS, SUBSCRIPTION, providerOf } from '../model-draft.js';

function ProviderCard({ id, name, mark, blurb, recommended }) {
  return html`
    <li>
      <button type="button" class="provider-card" onClick=${() => chooseProvider(id)}>
        <span class="provider-mark" aria-hidden="true">${mark}</span>
        <span class="provider-text">
          <span class="provider-name">${name}${recommended ? html`<span class="provider-tag">推荐</span>` : null}</span>
          <span class="provider-blurb">${blurb}</span>
        </span>
      </button>
    </li>
  `;
}

/** 第一步：选服务商卡片，或本机订阅。 */
export function ProviderStep({ settings }) {
  const cfg = settings.modelConfig;
  const ref = useRef(null);
  useEffect(() => { ref.current?.querySelector('.provider-card')?.focus(); }, []);
  const cards = PROVIDER_CARDS.map((c) => ({ ...c, p: providerOf(cfg, c.id) })).filter((c) => c.p);
  return html`
    <div class="ui-dialog-body" ref=${ref}>
      <p class="dialog-text">选一家模型服务商，用你自己的 Key。拿不定主意的话，OpenRouter 一个 Key 就能用多家的模型。</p>
      <ul class="provider-grid" aria-label="模型服务商">
        ${cards.map(({ id, p, blurb, recommended }) => html`
          <${ProviderCard} key=${id} id=${id} name=${p.name} mark=${p.mark || p.name.slice(0, 1)} blurb=${blurb} recommended=${recommended} />
        `)}
      </ul>
      <p class="provider-or">或者</p>
      <ul class="provider-grid is-single" aria-label="其他方式">
        <${ProviderCard} id=${SUBSCRIPTION} name="本机订阅" mark="⌂"
          blurb="用你电脑上已登录的 Claude / ChatGPT 订阅运行，不按量计费" />
      </ul>
    </div>
  `;
}
