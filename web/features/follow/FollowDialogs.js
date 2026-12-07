import { html } from '../../core/html.js';
import { BadgeDialog } from './BadgeDialog.js';
import { DetailDialog } from './DetailDialog.js';
import { DueDialog } from './DueDialog.js';
import { LaunchDialog } from './LaunchDialog.js';
import { ShareDialog } from './ShareDialog.js';
import { WishDialog } from './WishDialog.js';

/**
 * 跟进板块的全部弹窗。常驻挂在根上：今日页也会唤起到期验收和开工指令。
 * 先挂详情，再挂叠在它上面的弹窗，后打开的在最上层。
 */
export function FollowDialogs() {
  return html`
    <${DetailDialog} />
    <${DueDialog} />
    <${WishDialog} />
    <${BadgeDialog} />
    <${LaunchDialog} />
    <${ShareDialog} />
  `;
}
