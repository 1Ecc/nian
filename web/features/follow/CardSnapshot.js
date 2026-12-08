import { normalizeSignals } from '../../core/cards.js';
import { safeUrl } from '../../core/format.js';
import { html } from '../../core/html.js';

function Recipe({ recipe }) {
  const refs = recipe.references || [];
  return html`
    <div class="snap-recipe">
      ${(recipe.tools || []).length ? html`
        <ul class="snap-tools">
          ${recipe.tools.map((t) => html`<li key=${t.name}><strong>${t.name}</strong><span class="faint"> — </span><span>${t.role}</span></li>`)}
        </ul>
      ` : null}
      ${recipe.effort || recipe.cost ? html`<p class="dialog-sub">投入与花费：${recipe.effort || '—'} · ${recipe.cost || '—'}</p>` : null}
      ${refs.length ? html`
        <p class="dialog-sub">参考：${refs.map((r, i) => html`
          <span key=${r.url || r.title}>${i ? ' · ' : ''}<a class="ext-link" href=${safeUrl(r.url)} target="_blank" rel="noopener noreferrer">${r.title || r.url} ↗</a></span>
        `)}</p>
      ` : null}
    </div>
  `;
}

function SnapSection({ title, children }) {
  return html`<div class="snap-sec"><h4 class="dialog-k">${title}</h4>${children}</div>`;
}

/** 当初推荐这件事的那张卡：为什么做、怎么做、依据是什么。默认收起，点开再看。 */
export function CardSnapshot({ snapshot }) {
  const sigs = normalizeSignals(snapshot.signals);
  return html`
    <details class="follow-snap">
      <summary class="follow-snap-summary">
        <strong>当初为什么做这个</strong>
        ${snapshot.goal ? html`<span class="faint">${snapshot.goal}</span>` : null}
      </summary>
      <div class="follow-snap-body">
        ${snapshot.yours ? html`<${SnapSection} title="你的版本"><p class="dialog-text">${snapshot.yours}</p></${SnapSection}>` : null}
        ${snapshot.cheaper ? html`<${SnapSection} title="更省的做法"><p class="dialog-text">${snapshot.cheaper}</p></${SnapSection}>` : null}
        ${snapshot.recipe ? html`<${SnapSection} title="原作者是怎么做的"><${Recipe} recipe=${snapshot.recipe} /></${SnapSection}>` : null}
        ${sigs.length ? html`
          <${SnapSection} title="发生了什么">
            <ul class="snap-signals">
              ${sigs.map((s) => html`
                <li key=${s.title}>
                  <span class="snap-src">${s.src}</span>
                  ${safeUrl(s.url) !== '#'
                    ? html`<a class="ext-link" href=${safeUrl(s.url)} target="_blank" rel="noopener noreferrer">${s.title} ↗</a>`
                    : html`<span>${s.title}</span>`}
                  ${s.when ? html`<span class="faint">${s.when}</span>` : null}
                </li>
              `)}
            </ul>
          </${SnapSection}>
        ` : null}
        ${snapshot.shift ? html`<${SnapSection} title="什么变得可能了"><p class="dialog-text">${snapshot.shift}</p></${SnapSection}>` : null}
        ${snapshot.fit?.length ? html`<${SnapSection} title="为什么是你"><ul class="snap-bullets">${snapshot.fit.map((f) => html`<li key=${f}>${f}</li>`)}</ul></${SnapSection}>` : null}
        ${snapshot.against?.length ? html`<${SnapSection} title="反方意见"><ul class="snap-bullets">${snapshot.against.map((a) => html`<li key=${a}>${a}</li>`)}</ul></${SnapSection}>` : null}
      </div>
    </details>
  `;
}
