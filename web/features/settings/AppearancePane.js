import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { saveAppearance } from './actions.js';

const THEMES = [['light', '暖白亮色'], ['dark', '深邃暗色'], ['system', '跟随系统']];
const ACCENTS = [['amber', '琥珀金'], ['ink', '曜石黑'], ['teal', '远山青'], ['indigo', '靛蓝']];

export function AppearancePane() {
  const { theme, accent } = slices.server.value.settings || {};
  return html`
    <section class="settings-section">
      <h3 class="settings-h">外观与主题</h3>
      <div class="settings-chip-row" role="group" aria-label="外观主题">
        ${THEMES.map(([v, label]) => html`
          <${Button} key=${v} size="sm" variant=${theme === v ? 'primary' : undefined} aria-pressed=${theme === v ? 'true' : 'false'}
            onClick=${() => saveAppearance({ theme: v })}>${label}</${Button}>
        `)}
      </div>
      <h4 class="settings-label" id="settings-accent-label">强调色</h4>
      <div class="settings-chip-row" role="group" aria-labelledby="settings-accent-label">
        ${ACCENTS.map(([v, label]) => html`
          <${Button} key=${v} size="sm" class=${cx('accent-chip', accent === v && 'is-selected')} data-accent=${v}
            aria-pressed=${accent === v ? 'true' : 'false'} onClick=${() => saveAppearance({ accent: v })}>
            <span class="accent-swatch" aria-hidden="true"></span>
            <span>${label}</span>
            ${accent === v ? html`<span class="accent-check" aria-hidden="true">✓</span>` : null}
          </${Button}>
        `)}
      </div>
    </section>
  `;
}
