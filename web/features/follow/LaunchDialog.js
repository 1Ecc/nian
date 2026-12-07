import { useMemo } from 'preact/hooks';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { renderShareCardDataUrl, slugifyFilename } from '../../share-card.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { TabPanel, Tabs } from '../../ui/Tabs.js';
import {
  closeLaunch, confirmLaunch, copyLaunch, downloadLaunch, launchContent, selectLaunchTab,
} from './actions.js';
import { RocketIcon } from './icons.js';

const isDarkTheme = () => document.documentElement.getAttribute('data-theme') === 'dark';

function SharePlan({ card, filename }) {
  const theme = slices.server.value.settings?.theme;
  const url = useMemo(() => renderShareCardDataUrl({ kind: 'plan', data: card, isDark: isDarkTheme() }), [card.id, theme]);
  const base = filename.replace(/\.md$/, '') || 'nian-plan';
  return html`
    <div class="share-preview">
      <img src=${url} alt="方案分享长图预览" />
      <a class="btn primary sm" href=${url} download=${`${base}-plan.png`}>保存分享长图 PNG</a>
    </div>
  `;
}

/** 开工指令：统一格式的 Markdown，可复制、下载，也能生成分享长图。 */
export function LaunchDialog() {
  const { launch, launchTab } = slices.follow.value;
  slices.server.value; // 今日卡或在试列表变化时重算内容
  const content = launch ? launchContent(launch) : null;
  const tabs = [
    { id: 'prompt', label: `开工指令（${content?.filename || ''}）` },
    { id: 'share', label: '分享长图' },
  ];
  return html`
    <${Dialog} open=${Boolean(launch)} onClose=${closeLaunch} title="开工指令" titleId="launch-title" class="is-wide">
      ${content ? html`
        <div class="ui-dialog-body">
          <p class="launch-subject"><${RocketIcon} /><span>${content.title}</span></p>
          <${Tabs} idBase="launch" label="开工指令格式" items=${tabs} value=${launchTab} onChange=${selectLaunchTab} class="is-segmented" />
          <${TabPanel} idBase="launch" id=${launchTab}>
            ${launchTab === 'share'
              ? html`<${SharePlan} card=${content.card} filename=${content.filename || slugifyFilename(content.card.title, content.card.serial)} />`
              : html`
                <div class="launch-tools">
                  <span class="dialog-sub">${launch.loading ? '正在从后端生成最新步骤…' : '统一格式，可直接丢给任意 AI 工具或代码助手开干'}</span>
                  <div class="dialog-actions">
                    <${Button} size="sm" onClick=${copyLaunch}>一键复制指令</${Button}>
                    <${Button} size="sm" onClick=${downloadLaunch}>下载 ${content.filename}</${Button}>
                  </div>
                </div>
                <pre class="code-preview">${content.markdown}</pre>`}
          </${TabPanel}>
        </div>
        <div class="ui-dialog-foot">
          ${content.isExistingTrial
            ? html`<${Button} variant="primary" onClick=${closeLaunch}>完成</${Button}>`
            : html`
              <${Button} variant="ghost" onClick=${closeLaunch}>先放着</${Button}>
              <${Button} variant="primary" onClick=${confirmLaunch}>开始试做（放入在试）</${Button}>`}
        </div>
      ` : null}
    </${Dialog}>
  `;
}
