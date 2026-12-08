import { useMemo } from 'preact/hooks';
import { formatAt } from '../../core/format.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { renderShareCardDataUrl, slugifyFilename } from '../../share-card.js';
import { Dialog } from '../../ui/Dialog.js';
import { closeShare } from './actions.js';

/** 把分享类型换成标题、文件名和绘图数据；找不到对应条目时返回 null。 */
function shareModel(follow, share) {
  if (share.kind === 'work') {
    const work = (follow.works || []).find((w) => w.ledgerId === share.id || w.id === share.id);
    if (!work) return null;
    return {
      title: '作品卡片',
      file: `${slugifyFilename(work.title, work.serial).replace(/\.md$/, '')}-work.png`,
      data: { ...work, date: formatAt(work.date) },
    };
  }
  if (share.kind === 'badge') {
    const badge = (follow.achievements || []).find((b) => b.id === share.id);
    if (!badge) return null;
    return {
      title: `成就勋章 · ${badge.name}`,
      file: `nian-badge-${badge.id}.png`,
      data: { ...badge, unlockedAt: formatAt(badge.unlockedAt) },
    };
  }
  return {
    title: '个人战绩长图',
    file: 'nian-summary.png',
    data: { stats: follow.stats || {}, works: follow.works || [], badges: follow.achievements || [] },
  };
}

function SharePreview({ model, kind, id }) {
  const theme = slices.server.value.settings?.theme;
  const url = useMemo(() => renderShareCardDataUrl({
    kind: kind || 'summary',
    data: model.data,
    isDark: document.documentElement.getAttribute('data-theme') === 'dark',
  }), [kind, id, theme]);
  return html`
    <div class="share-preview">
      <img src=${url} alt=${model.title} />
      <a class="btn primary sm" href=${url} download=${model.file}>保存分享长图 PNG</a>
    </div>
  `;
}

export function ShareDialog() {
  const server = slices.server.value;
  const { share } = slices.follow.value;
  const model = share ? shareModel(server.follow || {}, share) : null;
  return html`
    <${Dialog} open=${Boolean(model)} onClose=${closeShare} title=${model?.title || ''} titleId="share-title" class="is-wide">
      ${model ? html`<div class="ui-dialog-body"><${SharePreview} key=${`${share.kind}-${share.id}`} model=${model} kind=${share.kind} id=${share.id} /></div>` : null}
    </${Dialog}>
  `;
}
