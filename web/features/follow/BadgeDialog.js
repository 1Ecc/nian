import { BADGE_ICONS } from '../../copy.js';
import { formatAt } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Svg } from '../../ui/Svg.js';
import { closeBadge, openShare } from './actions.js';
import { DEFAULT_BADGE_ICON } from './icons.js';

export function BadgeDialog() {
  const { badgeId } = slices.follow.value;
  const badge = badgeId ? (slices.server.value.follow?.achievements || []).find((b) => b.id === badgeId) : null;
  return html`
    <${Dialog} open=${Boolean(badge)} onClose=${closeBadge} title=${badge?.name || ''} titleId="badge-title" class="is-narrow">
      ${badge ? html`
        <div class="ui-dialog-body badge-body">
          <p class="dialog-sub">${badge.family}线 · ${badge.rarity}</p>
          <div class=${cx('badge-modal-emblem', badge.unlocked ? 'is-unlocked' : 'is-locked')}>
            <${Svg} paths=${BADGE_ICONS[badge.id] || DEFAULT_BADGE_ICON} />
          </div>
          <p class="muted">${badge.desc}</p>
          ${badge.unlocked ? html`
            <div class="badge-modal-meta">
              <div>已于 ${formatAt(badge.unlockedAt) || '近期'} 点亮</div>
              ${badge.sourceTitle ? html`<div>点亮项目：<strong>${badge.sourceTitle}</strong></div>` : null}
            </div>
            <${Button} size="sm" variant="primary" onClick=${() => openShare('badge', badge.id)}>生成勋章长图</${Button}>
          ` : html`
            <div class="badge-modal-meta">当前进度：<span class="tabular">${Math.min(badge.progress || 0, badge.target || 1)} / ${badge.target || 1}</span> · 尚未点亮</div>
          `}
        </div>
      ` : null}
    </${Dialog}>
  `;
}
