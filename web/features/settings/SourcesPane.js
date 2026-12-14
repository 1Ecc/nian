// 设置 → 信号源（信源 v3 方案 A）：全站一个公共池。顶部一行状态 + X 桥横幅，下面分「信源池 / 公众号目录 / 审核（我的申请）」。
import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { safeUrl } from '../../core/format.js';
import { Button } from '../../ui/Button.js';
import { Menu } from '../../ui/Menu.js';
import { openAuthDialog } from '../auth/index.js';
import { Icon, Spinner } from './models/parts.js';
import {
  addSource, approveRequest, closeSettings, deleteSource, dismissSourceImport, exportOpml, importOpmlFile, previewSource,
  loadWechatCatalog, rejectRequest, requestCatalogItem, setSourcesTab, testSource, testXBridge, toggleCatalogItem, toggleSource, withdrawRequest,
} from './actions.js';
import { agoText, importSummary, sourceHealth } from './source-health.js';

const fmt = (n) => Number(n || 0).toLocaleString('en-US');

/** 分组：内置聚合站、X、公众号、订阅地址、关键词。 */
export const SOURCE_GROUPS = [
  { id: 'agg', label: '聚合站', note: '内置，全站共用', test: (s) => !['x-account', 'wechat-mp', 'rss', 'keyword'].includes(s.kind) },
  { id: 'x', label: 'X 账号', note: '经 fxtwitter 免费读取，只收前一天和当天的原帖', test: (s) => s.kind === 'x-account' },
  { id: 'wx', label: '公众号', note: '来自 Wechat2RSS 目录', test: (s) => s.kind === 'wechat-mp' },
  { id: 'rss', label: '订阅地址', note: 'RSS / Atom / RSSHub 路由', test: (s) => s.kind === 'rss' },
  { id: 'kw', label: '关键词', note: '在 AIHOT 和 Hacker News 里搜', test: (s) => s.kind === 'keyword' },
];
const KIND_LABEL = { 'x-account': 'X 账号', 'wechat-mp': '公众号', rss: '订阅地址', keyword: '关键词' };
const EXAMPLES = [['@karpathy', 'X 账号'], ['机器之心', '公众号名'], ['https://simonwillison.net/atom/everything/', '博客订阅'], ['rsshub://hackernews/best', 'RSSHub 路由'], ['小模型 评测', '关键词']];
const REJECT_REASONS = ['和「做东西」关系不大', '更新太少', '只转发不原创', '已有同类信源'];

/** 近 7 天每天进来几条，画成一排小竖条。 */
export function Spark({ values = [] }) {
  const max = Math.max(1, ...values);
  return html`
    <svg class="sp-spark" viewBox="0 0 70 20" aria-hidden="true">
      ${values.map((v, i) => html`<rect key=${i} x=${i * 10 + 1} y=${20 - Math.max(1.5, (v / max) * 18)} width="7" height=${Math.max(1.5, (v / max) * 18)} rx="1.5" />`)}
    </svg>
  `;
}

/**
 * 行尾 ⋯ 里的操作：测试、打开网站、移出公共池 / 删除自己的订阅。抓取出错时「重试」直接摆在外面，不进菜单。
 * 公共信号源由站点每天自动检查，只有站长能手动测试；成员只能测试自己添加的源（canTest）。
 */
export function rowMenu(src, { failing = false, testing = false, website = '#', canTest = true } = {}) {
  return [
    ...(canTest && src.runnable !== false && !failing ? [{ id: 'test', label: testing ? '测试中…' : '测试一下', disabled: testing, onSelect: () => testSource(src.id) }] : []),
    ...(website !== '#' ? [{ id: 'site', label: '打开它的网站', onSelect: () => globalThis.open?.(website, '_blank', 'noopener') }] : []),
    ...(src.removable ? [{ id: 'remove', label: src.public ? '移出公共池' : '删除这个订阅', danger: true, onSelect: () => deleteSource(src.id) }] : []),
  ];
}

function SourceRow({ src, testing, readOnly = false, canManage = false, xDown = false }) {
  const [open, setOpen] = useState(false);
  const paused = xDown && src.kind === 'x-account' && src.on;
  const health = paused ? { tone: 'warn', text: '今天暂停：X 订阅桥不可用', failing: false } : sourceHealth(src);
  const website = safeUrl(src.websiteUrl);
  const f = src.funnel;
  const canTest = canManage || !src.public;
  const menu = readOnly ? [] : rowMenu(src, { failing: health.failing, testing, website, canTest });
  return html`
    <li class=${cx('row-item source-row', !src.on && 'is-off')}>
      <div class="source-row-main">
        <div class="source-row-line">
          <span class=${`sig-health-dot ${health.tone}`} aria-hidden="true"></span>
          <strong class="source-row-name">
            ${website === '#' ? src.name : html`<a class="source-name-link" href=${website} target="_blank" rel="noopener noreferrer">${src.name}</a>`}
          </strong>
          ${src.public && src.watch != null ? html`<span class="sp-watch" title="开着它的人数"><${Icon} name="users" />${src.watch}</span>` : null}
          ${!src.public ? html`<span class="mc-tag">仅自己</span>` : null}
        </div>
        <div class=${`source-row-health ${health.tone}`}>${health.text}</div>
        ${src.desc ? html`<div class="faint source-row-desc">${src.desc}</div>` : null}
      </div>
      ${src.spark ? html`<span class="sp-spk" title="近 7 天每天进来几条"><${Spark} values=${src.spark} /></span>` : null}
      <div class="muted source-row-stats">
        ${readOnly ? `近 7 天看了 ${fmt(src.scanned)} 条` : html`近 7 天看了 ${fmt(src.scanned)} · 用上 <b>${fmt(src.used ?? src.picked)}</b> · 进卡 <b>${fmt(src.cards ?? src.picked)}</b>`}
      </div>
      ${!readOnly ? html`
        <div class="source-row-actions">
          ${f ? html`<button type="button" class=${cx('sp-more', open && 'is-open')} aria-expanded=${open} title="这一轮抓了什么" onClick=${() => setOpen(!open)}><${Icon} name="chev" /></button>` : null}
          ${health.failing && canTest && src.runnable !== false ? html`
            <${Button} size="sm" variant="primary" busy=${testing} busyLabel="重试中…" onClick=${() => testSource(src.id)}>重试</${Button}>
          ` : testing ? html`<span class="sp-testing"><${Spinner} />测试中…</span>` : null}
          <button type="button" role="switch" aria-checked=${src.on} aria-label=${`${src.on ? '关掉' : '打开'}「${src.name}」`}
            class=${cx('sp-sw', src.on && 'is-on')} onClick=${() => toggleSource(src.id)}></button>
          ${menu.length ? html`<${Menu} label=${`「${src.name}」的更多操作`} items=${menu} />` : null}
        </div>
      ` : null}
      ${open && f ? html`
        <div class="sp-fun">
          ${f.via === 'rsshub' ? 'RSSHub' : 'fxtwitter'} 读到 <b>${f.got}</b> 条 <span class="sp-arrow">→</span>
          去掉转发 <b>${f.rt}</b> · 回复 <b>${f.reply}</b> · 早于前一天 <b>${f.old}</b> <span class="sp-arrow">→</span>
          <span class="sp-keep">留下 ${f.keep} 条原帖</span>
          <span class="sp-fun-end">${f.at ? `${agoText(f.at)} · ` : ''}全站只请求 1 次${src.watch ? `，${src.watch} 人共用` : ''}</span>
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

const LineIcon = ({ tone }) => html`<${Icon} name=${tone === 'bad' ? 'alert' : tone === 'ok' ? 'check' : 'info'} />`;

function PreviewLines({ lines = [] }) {
  return html`<ul class="sp-lines">${lines.map((l, i) => html`<li key=${i} class=${`is-${l.tone}`}><${LineIcon} tone=${l.tone} /><span>${l.text}</span></li>`)}</ul>`;
}

/** 添加 / 申请：输入停一下就识别并试抓，结果摆在输入框下面。 */
function AddBox({ canManage, sources }) {
  const [text, setText] = useState('');
  const [why, setWhy] = useState('');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const t = text.trim();
    if (t.length < 2) { setPreview(null); setLoading(false); return undefined; }
    const my = ++seq.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      const res = await previewSource(t);
      if (my !== seq.current) return;
      setPreview(res);
      setLoading(false);
    }, 600);
    return () => clearTimeout(timer);
  }, [text]);
  const submit = async (e) => {
    e?.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    const ok = await addSource(text.trim(), why.trim());
    setSaving(false);
    if (ok) { setText(''); setWhy(''); setPreview(null); }
  };
  const dupRow = preview?.dup && sources.find((s) => s.id === preview.dup.id);
  return html`
    <form class="sp-add" onSubmit=${submit}>
      <input class="input" aria-label="新信号源" placeholder="想多盯一个信源？" value=${text} onInput=${(e) => setText(e.currentTarget.value)} />
      <div class="sp-hint">
        ${canManage ? '贴 X 账号（@名字）、公众号名或文章链接、订阅地址、关键词。你加的直接进公共池。' : '贴 X 账号（@名字）、公众号名或文章链接、订阅地址、关键词。成员加的信源要站长看过才进公共池。'}
      </div>
      <div class="sp-hint">试试：${EXAMPLES.map(([v, l]) => html`<button type="button" key=${v} class="sp-ex" onClick=${() => setText(v)}>${l}</button>`)}</div>
      ${loading ? html`<div class="sp-rec is-loading"><${Spinner} /><span class="muted">正在识别并试抓…</span></div>` : preview?.error ? html`
        <div class="sp-rec"><${PreviewLines} lines=${[{ tone: 'bad', text: preview.error }]} /></div>
      ` : preview ? html`
        <div class="sp-rec">
          <div class="sp-rec-h"><span class=${cx('mc-tag', !preview.dup && 'is-write')}>${KIND_LABEL[preview.kind] || '信源'}</span>${preview.name}</div>
          <${PreviewLines} lines=${preview.lines} />
          <div class="sp-rec-foot">
            ${preview.dup ? html`
              <span class="muted">不用再加，${dupRow && !dupRow.on ? '它被你关了' : '你已经开着了'}</span>
              ${dupRow && !dupRow.on ? html`<${Button} size="sm" onClick=${() => toggleSource(dupRow.id)}>打开它</${Button}>` : null}
            ` : canManage ? html`
              <span class="muted">${preview.catalog ? '会从 Wechat2RSS 目录上架' : '加进公共池后，所有人都能开关'}</span>
              <${Button} type="submit" size="sm" variant="primary" busy=${saving} disabled=${!preview.canSubmit}>${preview.catalog ? '上架到公共池' : '加入公共池'}</${Button}>
            ` : html`
              <input class="input sp-why" aria-label="申请理由" placeholder="一句话说说为什么想看（可不填，站长会看到）" maxlength="200"
                value=${why} onInput=${(e) => setWhy(e.currentTarget.value)} />
              <${Button} type="submit" size="sm" variant="primary" busy=${saving} disabled=${!preview.canSubmit}>提交申请</${Button}>
            `}
          </div>
        </div>
      ` : null}
    </form>
  `;
}

function XBanner({ x, canManage, count }) {
  const { sourceBusy } = slices.settings.value;
  if (!x || x.ok || !count) return null;
  return html`
    <div class="sp-banner is-bad" role="status">
      <${Icon} name="alert" />
      <div>
        <b>X 账号${x.via === 'off' ? '暂停抓取' : '今天抓不到'}</b>
        <p>
          ${x.via === 'off' ? '站点关闭了 X 订阅桥。' : `fxtwitter ${x.since ? `从 ${agoText(x.since)}起` : ''}不可用${x.error ? `（${x.error}）` : ''}，`}
          ${count} 个 X 账号先暂停，其余信源照常。
          ${canManage ? '恢复后会自动补抓前一天和当天的帖子。' : '站长已收到提醒，恢复后自动补抓前一天和当天的帖子，你不用做什么。'}
        </p>
        ${canManage ? html`
          <details class="sp-details">
            <summary>它经常挂？自建 RSSHub 换条路（免费，约 10 分钟）</summary>
            <ol class="sp-steps">
              <li>服务器上跑 <code>docker run -d -p 1200:1200 diygod/rsshub</code></li>
              <li>用一个 X 小号登录，从浏览器 Cookie 里复制 <code>auth_token</code>，填到 RSSHub 的 <code>TWITTER_AUTH_TOKEN</code></li>
              <li>小念的 <code>.env</code> 里加 <code>NIAN_X_BRIDGE=rsshub</code>、<code>NIAN_RSSHUB_BASE=你的 RSSHub 地址</code>，重启</li>
              <li class="muted">风险：小号可能被限流或封；Cookie 隔几周失效要换。不考虑付费接口。</li>
            </ol>
          </details>
        ` : null}
      </div>
      ${canManage && x.via !== 'off' ? html`<${Button} size="sm" busy=${sourceBusy === 'bridge:x'} busyLabel="试抓中…" onClick=${testXBridge}>再试一次</${Button}>` : null}
    </div>
  `;
}

/** 「今早 07:38 这一轮」/「11-26 这一轮」：后端给了 round 就用它，否则退回近 7 天合计。 */
export function roundLabel(round, today) {
  if (!round) return '';
  const hm = round.at ? new Date(round.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  if (round.day === today) return `今早${hm ? ` ${hm}` : ''} 这一轮`;
  return `${String(round.day || '').slice(5)} 这一轮`;
}

function Summary({ sources, round, today }) {
  const pool = sources.filter((s) => s.public !== false);
  const on = sources.filter((s) => s.on).length;
  const scanned = sources.reduce((n, s) => n + (s.scanned || 0), 0);
  const used = sources.reduce((n, s) => n + (s.used ?? s.picked ?? 0), 0);
  const cards = sources.reduce((n, s) => n + (s.cards ?? s.picked ?? 0), 0);
  return html`
    <div class="sp-sum">
      <div><b>${pool.length}</b><span>公共池里的信源</span></div>
      <div><b>${on}</b><span>你开着的（关掉的不进你的晨报）</span></div>
      ${round ? html`
        <div class="is-flow"><span>${roundLabel(round, today)}</span><div class="sp-flow">
          <span><b>${fmt(round.fetched)}</b> 条抓到</span><i>→</i><span><b>${fmt(round.deduped)}</b> 去重后</span><i>→</i><span><b>${fmt(round.shifts)}</b> 筛进变化</span><i>→</i><span><b>${fmt(round.cards)}</b> 张卡</span>
        </div></div>
      ` : html`
        <div class="is-flow"><span>近 7 天</span><div class="sp-flow">
          <span><b>${fmt(scanned)}</b> 条看过</span><i>→</i><span><b>${fmt(used)}</b> 条用上</span><i>→</i><span><b>${fmt(cards)}</b> 次进卡</span>
        </div></div>
      `}
    </div>
  `;
}

function PoolTab({ sources, canManage, xDown, testingSourceId }) {
  const { sourceImport, importingSources } = slices.settings.value;
  const picker = useRef(null);
  const onPick = (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    importOpmlFile(file);
  };
  return html`
    <${AddBox} canManage=${canManage} sources=${sources} />
    <div class="settings-inline source-opml-row">
      <${Button} size="sm" busy=${importingSources} busyLabel="导入中…" onClick=${() => picker.current?.click()}>导入 OPML</${Button}>
      <${Button} size="sm" onClick=${exportOpml}>导出 OPML</${Button}>
      <input ref=${picker} type="file" accept=".opml,.xml,text/xml,text/x-opml" hidden aria-label="选择 OPML 文件" onChange=${onPick} />
      <span class="settings-note">${canManage ? '从别的阅读器搬订阅过来，或把这里的订阅带走' : '导入的订阅会记成申请（一次最多 50 个）'}</span>
    </div>
    ${sourceImport ? html`<${ImportResult} result=${sourceImport} />` : null}
    ${SOURCE_GROUPS.map((g) => {
      const list = sources.filter(g.test);
      if (!list.length) return null;
      return html`
        <div class="sp-grp" key=${g.id}>
          <div class="sp-grp-h">
            <h4>${g.label}<small>${list.length} 个</small></h4>
            <span class="sp-note">
              ${g.id === 'x' && xDown ? html`<span class="sp-danger">X 订阅桥不可用，今天暂停</span>` : g.note}
              ${g.id === 'wx' ? html` · <button type="button" class="sp-link" onClick=${() => setSourcesTab('catalog')}>${canManage ? '去目录里挑' : '看目录里还有谁'}</button>` : null}
            </span>
          </div>
          <ul class="settings-list" aria-label=${g.label}>
            ${list.map((src) => html`<${SourceRow} key=${src.id} src=${src} testing=${testingSourceId === src.id} canManage=${canManage} xDown=${xDown} />`)}
          </ul>
        </div>
      `;
    })}
  `;
}

function CatalogTab({ canManage }) {
  const { wechatCatalog: cat, sourceBusy } = slices.settings.value;
  const [filter, setFilter] = useState(canManage ? 'ai' : 'on');
  const [q, setQ] = useState('');
  useEffect(() => { if (!cat) loadWechatCatalog(); }, []);
  if (!cat) return html`<div class="sp-empty"><${Spinner} />正在读目录…</div>`;
  const items = cat.items || [];
  const cats = [...new Set(items.map((i) => i.category))];
  const pills = [['ai', '和做东西相关', items.filter((i) => i.related).length], ['on', '已上架', items.filter((i) => i.enabled).length], ['all', '全部', items.length],
    ...cats.map((c) => [c, c, items.filter((i) => i.category === c).length])];
  let list = items;
  if (filter === 'ai') list = list.filter((i) => i.related);
  else if (filter === 'on') list = list.filter((i) => i.enabled);
  else if (filter !== 'all') list = list.filter((i) => i.category === filter);
  if (q.trim()) list = items.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
  const shown = list.slice(0, 120);
  const security = items.filter((i) => i.category === '安全').length;
  return html`
    <div class="sp-banner is-info">
      <${Icon} name="book" />
      <div>
        <b>公众号目录来自 Wechat2RSS 公开服务</b>
        <p>共 ${items.length} 个号，每天同步一次${cat.syncedAt ? `（上次 ${agoText(cat.syncedAt)}）` : ''}。${canManage ? '勾上的号进公共池，所有人都能开关。' : '站长勾上的号才会抓。想要目录里别的号，点它申请。'}
          说实话：目录里 ${security} 个是网络安全类，和 AI / 做东西相关的只有 ${items.filter((i) => i.related).length} 个左右。</p>
      </div>
    </div>
    <div class="sp-cat-tools">
      <input class="input" type="search" aria-label="搜公众号名" placeholder="搜公众号名" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} />
      ${pills.map(([k, l, n]) => html`<button type="button" key=${k} class=${cx('sp-pill', filter === k && !q && 'is-on')} aria-pressed=${filter === k && !q} onClick=${() => { setFilter(k); setQ(''); }}>${l}<small>${n}</small></button>`)}
    </div>
    <div class="sp-cat-grid">
      ${shown.map((i) => canManage ? html`
        <button type="button" key=${i.name} class=${cx('sp-wx', i.enabled && 'is-on')} aria-pressed=${i.enabled} disabled=${sourceBusy === `wx:${i.name}`} onClick=${() => toggleCatalogItem(i.name, !i.enabled)}>
          <span class="sp-ck">${i.enabled ? html`<${Icon} name="check" />` : null}</span><span class="sp-n">${i.name}</span>${i.related ? html`<span class="sp-star" title="和做东西相关">★</span>` : null}
        </button>
      ` : html`
        <button type="button" key=${i.name} class=${cx('sp-wx', i.enabled && 'is-on')} disabled=${i.enabled || sourceBusy === `wx:${i.name}`} onClick=${() => requestCatalogItem(i.name)}>
          <span class="sp-n">${i.name}</span>${i.enabled ? html`<span class="mc-tag is-cheap">在抓</span>` : html`<span class="mc-tag">申请</span>`}
        </button>
      `)}
      ${shown.length ? null : html`<div class="sp-empty">没找到</div>`}
    </div>
    ${list.length > shown.length ? html`<p class="sp-note">还有 ${list.length - shown.length} 个，搜名字找。</p>` : null}
    <p class="sp-note">目录里没有的号暂时订不了；单篇文章仍然可以「丢给小念」读全文（灰度中）。</p>
  `;
}

const STATUS = { pending: ['is-weak', '审核中'], approved: ['is-cheap', '已加入公共池'], rejected: ['is-bad', '没通过'], withdrawn: ['', '已撤回'] };

function ReviewCard({ r }) {
  const { sourceBusy } = slices.settings.value;
  const [rejecting, setRejecting] = useState(false);
  const done = r.status !== 'pending';
  const lines = r.preview?.lines || [];
  const blocked = lines.some((l) => l.tone === 'bad' && /目录/.test(l.text));
  const busy = sourceBusy === `req:${r.id}`;
  return html`
    <div class=${cx('sp-req', done && 'is-done')}>
      <div class="sp-req-h">
        <span class="sp-who"><span class="sp-av" aria-hidden="true">${(r.who || '?').slice(0, 1)}</span>${r.who} · ${agoText(r.at) || r.at}</span>
        <span class=${cx('mc-tag', STATUS[r.status]?.[0])}>${done ? STATUS[r.status]?.[1] : '待审核'}</span>
      </div>
      <div class="sp-req-t"><span class="mc-tag is-write">${KIND_LABEL[r.kind] || '信源'}</span>${r.name}</div>
      <div class="sp-raw">${r.raw}</div>
      ${r.why ? html`<div class="sp-quote">“${r.why}”</div>` : null}
      ${lines.length ? html`<div class="sp-rec"><${PreviewLines} lines=${lines} /></div>` : null}
      ${r.inPool && !done ? html`<div class="sp-rec"><${PreviewLines} lines=${[{ tone: 'muted', text: '已经在公共池里——通过即可，申请人会看到「已在池里，打开就行」' }]} /></div>` : null}
      ${r.reason ? html`<div class="sp-note">原因：${r.reason}</div>` : null}
      ${done ? null : html`<div class="sp-ai"><${Icon} name="spark" />AI 预审：下一期上线（先试抓、看更新频率、判断和「做东西」的相关度，给你建议）</div>`}
      ${done ? null : rejecting ? html`
        <div class="sp-req-a">
          <span class="muted">拒绝原因（申请人会看到）：</span>
          ${REJECT_REASONS.map((x) => html`<button type="button" key=${x} class="sp-ex" disabled=${busy} onClick=${() => rejectRequest(r.id, x)}>${x}</button>`)}
          <${Button} size="sm" variant="ghost" onClick=${() => setRejecting(false)}>算了</${Button}>
        </div>
      ` : html`
        <div class="sp-req-a">
          ${blocked
            ? html`<${Button} size="sm" busy=${busy} onClick=${() => rejectRequest(r.id, '目录里暂时没有这个号，已记下')}>记下，暂不支持</${Button}>`
            : html`<${Button} size="sm" variant="primary" busy=${busy} onClick=${() => approveRequest(r.id, r.name, r.inPool)}>${r.inPool ? '通过（已在池里）' : '通过，加入公共池'}</${Button}>`}
          <${Button} size="sm" variant="ghost" onClick=${() => setRejecting(true)}>拒绝…</${Button}>
        </div>
      `}
    </div>
  `;
}

function RequestsTab({ view, canManage, sources }) {
  const { sourceBusy } = slices.settings.value;
  if (canManage) {
    const pending = view.requests.review.filter((r) => r.status === 'pending');
    const done = view.requests.review.filter((r) => r.status !== 'pending');
    return html`
      <div class="sp-grp-h"><h4>待审核<small>${pending.length} 条 · 按提交时间</small></h4><span class="sp-note">通过后进公共池，全站一起抓、一起筛</span></div>
      ${pending.length ? pending.map((r) => html`<${ReviewCard} key=${r.id} r=${r} />`) : html`<div class="sp-empty"><${Icon} name="check" />都审完了</div>`}
      ${done.length ? html`<div class="sp-grp-h"><h4>刚处理的<small>${done.length}</small></h4></div>${done.map((r) => html`<${ReviewCard} key=${r.id} r=${r} />`)}` : null}
    `;
  }
  const mine = view.requests.mine;
  return html`
    <${AddBox} canManage=${false} sources=${sources} />
    <div class="sp-grp-h"><h4>我的申请<small>${mine.length}</small></h4><span class="sp-note">站长看过后这里会更新，通过的会出现在信源池里</span></div>
    ${mine.length ? html`
      <ul class="settings-list" aria-label="我的申请">
        ${mine.map((m) => html`
          <li key=${m.id} class="row-item sp-mine">
            <div class="source-row-main">
              <div class="source-row-line"><span class="mc-tag">${KIND_LABEL[m.kind] || '信源'}</span><strong>${m.name}</strong></div>
              <div class="faint source-row-desc">${m.reason ? `原因：${m.reason}` : m.raw} · ${agoText(m.at) || m.at}</div>
            </div>
            <span class=${cx('mc-tag', STATUS[m.status]?.[0])}>${STATUS[m.status]?.[1]}</span>
            ${m.status === 'pending' ? html`<${Button} size="sm" variant="ghost" busy=${sourceBusy === `req:${m.id}`} onClick=${() => withdrawRequest(m.id)}>撤回</${Button}>` : null}
          </li>
        `)}
      </ul>
    ` : html`<div class="sp-empty">还没有申请过</div>`}
  `;
}

const EMPTY_VIEW = { canManage: false, bridges: { x: { via: 'fxtwitter', ok: true } }, requests: { pending: 0, mine: [], review: [] }, catalog: { total: 0, enabled: 0 } };

export function SourcesPane() {
  const server = slices.server.value;
  const { authenticated, user } = slices.session.value;
  const { testingSourceId, sourcesTab = 'pool' } = slices.settings.value;
  const sources = server.sources || server.signals?.sources || [];
  if (!authenticated) {
    const loginForSources = () => {
      closeSettings();
      openAuthDialog({ prompt: '登录后可开关信源、申请新的 X 账号、公众号或订阅' });
    };
    return html`
      <section class="settings-section">
        <div class="settings-section-head">
          <h3 class="settings-h">公共信号源</h3>
          <span class="settings-note">全站每天自动抓取并筛选；登录后可开关想看的、申请新的信源</span>
        </div>
        <div class="settings-inline">
          <${Button} size="sm" variant="primary" onClick=${loginForSources}>登录管理信源</${Button}>
        </div>
        <ul class="settings-list" aria-label="公共信号源">
          ${sources.map((src) => html`<${SourceRow} key=${src.id} src=${src} readOnly />`)}
        </ul>
      </section>
    `;
  }
  const view = { ...EMPTY_VIEW, ...server.sourcesView, canManage: server.sourcesView?.canManage ?? user?.role === 'owner' };
  const { canManage } = view;
  const x = view.bridges?.x;
  const xCount = sources.filter((s) => s.kind === 'x-account' && s.on).length;
  const xDown = Boolean(x && !x.ok);
  const reqCount = canManage ? view.requests.pending : view.requests.mine.filter((m) => m.status === 'pending').length;
  const tabs = [
    ['pool', '信源池', sources.length, false],
    ['catalog', '公众号目录', `${view.catalog.enabled}/${view.catalog.total || '—'}`, false],
    ['req', canManage ? '审核' : '我的申请', reqCount, canManage && reqCount > 0],
  ];
  return html`
    <section class="settings-section sp">
      <div class="settings-section-head">
        <h3 class="settings-h">信号源</h3>
        <span class="settings-note">全站共用一个信源池：每天抓一次、筛一次，你只管开关想看的${canManage ? '；成员加的源要你点头才进池' : ''}</span>
      </div>
      <${Summary} sources=${sources} round=${view.round} today=${server.day} />
      <${XBanner} x=${x} canManage=${canManage} count=${xCount} />
      <div class="sp-tabs" role="tablist" aria-label="信号源分页">
        ${tabs.map(([id, label, n, hot]) => html`
          <button type="button" role="tab" key=${id} aria-selected=${sourcesTab === id} class=${cx(sourcesTab === id && 'is-on')} onClick=${() => setSourcesTab(id)}>
            ${label}<span class=${cx('sp-cnt', hot && 'is-hot')}>${n}</span>
          </button>
        `)}
      </div>
      <div class="sp-panel" role="tabpanel">
        ${sourcesTab === 'catalog' ? html`<${CatalogTab} canManage=${canManage} />`
          : sourcesTab === 'req' ? html`<${RequestsTab} view=${view} canManage=${canManage} sources=${sources} />`
            : html`<${PoolTab} sources=${sources} canManage=${canManage} xDown=${xDown} testingSourceId=${testingSourceId} />`}
      </div>
    </section>
  `;
}
