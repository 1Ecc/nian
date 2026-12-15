import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Svg } from '../../ui/Svg.js';
import { closeStar, goStar } from './actions.js';

export const GITHUB_ICON = '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>';
const STAR_ICON = '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z"/>';

/** 一次性的「去 GitHub 点个 Star」弹窗。只会出现一次，关掉就不再出现。 */
export function StarDialog() {
  const { starOpen } = slices.shell.value;
  return html`
    <${Dialog} open=${starOpen} onClose=${closeStar} title="给小念点个 Star" titleId="star-title" class="is-narrow star-dialog">
      ${starOpen ? html`
        <div class="ui-dialog-body">
          <div class="star-hero" aria-hidden="true"><${Svg} paths=${STAR_ICON} stroke=${1.6} /></div>
          <p class="star-lede">如果小念帮你少刷了几条、选对了一件事，去 GitHub 点个 Star，是对我们最大的鼓励。</p>
          <p class="star-hint">小念是开源的，Star 越多，越多人能找到它。这个提示只出现这一次。</p>
        </div>
        <div class="ui-dialog-foot">
          <${Button} variant="ghost" onClick=${closeStar}>不再提示</${Button}>
          <${Button} variant="primary" onClick=${goStar} data-autofocus>
            <${Svg} paths=${GITHUB_ICON} stroke=${1.8} /> 去 GitHub 点 Star
          </${Button}>
        </div>
      ` : null}
    </${Dialog}>
  `;
}
