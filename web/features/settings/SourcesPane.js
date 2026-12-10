import { useRef, useState } from 'preact/hooks';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { safeUrl } from '../../core/format.js';
import { Button } from '../../ui/Button.js';
import { openAuthDialog } from '../auth/index.js';
import {
  addSource, closeSettings, deleteSource, dismissSourceImport, exportOpml, importOpmlFile, testSource, toggleSource,
} from './actions.js';
import { importSummary, sourceHealth } from './source-health.js';

function SourceRow({ src, testing, readOnly = false }) {
  const health = sourceHealth(src);
  const website = safeUrl(src.websiteUrl);
  return html`
    <li class="row-item source-row">
      <div class="source-row-main">
        <div class="source-row-line">
          <span class=${`sig-health-dot ${health.tone}`} aria-hidden="true"></span>
          <strong class="source-row-name">
            ${website === '#' ? src.name : html`<a class="source-name-link" href=${website} target="_blank" rel="noopener noreferrer">${src.name}</a>`}
          </strong>
        </div>
        <div class=${`source-row-health ${health.tone}`}>${health.text}</div>
        <div class="muted source-row-stats">
          ${readOnly
            ? `近 7 天：看了 ${src.scanned || 0} 条`
            : `近 7 天：看了 ${src.scanned || 0} 条，用上 ${src.picked || 0} 条${src.ratio != null ? `（${src.ratio}%）` : ''}`}
        </div>
        ${src.desc ? html`<div class="faint source-row-desc">${src.desc}</div>` : null}
      </div>
      ${!readOnly ? html`
        <div class="source-row-actions">
          ${src.runnable !== false ? html`
            <${Button} size="sm" variant=${health.failing ? 'primary' : undefined} busy=${testing} busyLabel=${health.failing ? '重试中…' : '测试中…'}
              onClick=${() => testSource(src.id)}>${health.failing ? '重试' : '测试'}</${Button}>
          ` : null}
          <${Button} size="sm" onClick=${() => toggleSource(src.id)}>${src.on ? '停用' : '启用'}</${Button}>
          ${!src.builtin ? html`<${Button} size="sm" variant="ghost" onClick=${() => deleteSource(src.id)}>删除</${Button}>` : null}
        </div>
      ` : null}
    </li>
  `;
}

function ImportResult({ result }) {
  return html`
    <div class="source-import-result" role="status">
      <div class="source-import-head">
        <strong>${importSummary(result)}</strong>
        <${Button} size="sm" variant="ghost" onClick=${dismissSourceImport}>知道了</${Button}>
      </div>
      ${result.invalid.length ? html`
        <ul class="source-import-invalid" aria-label="没能导入的订阅">
          ${result.invalid.slice(0, 8).map((it) => html`<li key=${it.url}><span class="source-import-url">${it.url}</span>：${it.reason}</li>`)}
          ${result.invalid.length > 8 ? html`<li class="faint">还有 ${result.invalid.length - 8} 个没列出</li>` : null}
        </ul>
      ` : null}
    </div>
  `;
}

export function SourcesPane() {
  const server = slices.server.value;
  const { authenticated } = slices.session.value;
  const { testingSourceId, sourceImport, importingSources } = slices.settings.value;
  const sources = server.sources || server.signals?.sources || [];
  const [text, setText] = useState('');
  const picker = useRef(null);
  if (!authenticated) {
    const loginForSources = () => {
      closeSettings();
      openAuthDialog({ prompt: '登录后可添加自定义 RSS、X 账号、公众号或导入 OPML' });
    };
    return html`
      <section class="settings-section">
        <div class="settings-section-head">
          <h3 class="settings-h">公共信号源</h3>
          <span class="settings-note">全站每天自动抓取并筛选；登录后可添加个人订阅与启停开关</span>
        </div>
        <div class="settings-inline">
          <${Button} size="sm" variant="primary" onClick=${loginForSources}>登录管理自定义源</${Button}>
        </div>
        <ul class="settings-list" aria-label="公共信号源">
          ${sources.map((src) => html`<${SourceRow} key=${src.id} src=${src} readOnly />`)}
        </ul>
      </section>
    `;
  }
  const onSubmit = async (e) => {
    e.preventDefault();
    if (await addSource(text.trim())) setText('');
  };
  const onPick = (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    importOpmlFile(file);
  };
  return html`
    <section class="settings-section">
      <div class="settings-section-head">
        <h3 class="settings-h">信号源管理</h3>
        <span class="settings-note">每天会自动抓取并筛选，单个源异常不影响其余</span>
      </div>
      <form class="refine-form" onSubmit=${onSubmit}>
        <input class="input" aria-label="新信号源" placeholder="订阅链接、X 账号、公众号文章链接、关键词或 RSSHub 路由" required
          value=${text} onInput=${(e) => setText(e.currentTarget.value)} />
        <${Button} type="submit" size="sm" variant="primary">添加</${Button}>
      </form>
      <p class="settings-note source-add-hint">
        可以贴公开的 RSS/Atom 链接，或一个想盯的关键词；没有订阅源的网站可以用 RSSHub 路由，例如
        <code>rsshub://github/trending/daily/any</code>、<code>rsshub://hackernews/best</code>、<code>/producthunt/today</code>。
        <a href="https://docs.rsshub.app/routes/" target="_blank" rel="noopener noreferrer">RSSHub 路由大全</a>
      </p>
      <p class="settings-note source-add-hint">
        想盯 X 账号，贴主页链接或 <code>@账号名</code>；想盯公众号，贴它的任意一篇文章链接。这两类要站点先接好数据桥才能抓，没接时会先记下来。
      </p>
      <div class="settings-inline source-opml-row">
        <${Button} size="sm" busy=${importingSources} busyLabel="导入中…" onClick=${() => picker.current?.click()}>导入 OPML</${Button}>
        <${Button} size="sm" onClick=${exportOpml}>导出 OPML</${Button}>
        <input ref=${picker} type="file" accept=".opml,.xml,text/xml,text/x-opml" hidden aria-label="选择 OPML 文件" onChange=${onPick} />
        <span class="settings-note">从别的阅读器搬订阅过来，或把这里的订阅带走</span>
      </div>
      ${sourceImport ? html`<${ImportResult} result=${sourceImport} />` : null}
      <ul class="settings-list" aria-label="已有信号源">
        ${sources.map((src) => html`<${SourceRow} key=${src.id} src=${src} testing=${testingSourceId === src.id} />`)}
      </ul>
    </section>
  `;
}
