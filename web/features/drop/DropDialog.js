import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Icon, Spinner } from '../settings/models/parts.js';
import { agoText } from '../settings/source-health.js';
import { canReadLinks, closeDrop, firstUrl, glanceLink, readLink, stripUrls, submitDrop } from './actions.js';

const DESTS = [
  { id: 'daily', label: '明早优先评估', hint: '放进明天早上的筛选，排在最前面' },
  { id: 'wish', label: '放进「在等」', hint: '替你守着条件，满足了再提醒' },
];
// 没接自己的模型时，私人筛选和在等扫描都不会跑：先如实说明「先替你记下」。
const NO_MODEL_DESTS = [
  { id: 'daily', label: '写卡时优先评估', hint: '先替你记下；接上你自己的模型后，写卡会先看它' },
  { id: 'wish', label: '放进「在等」', hint: '先替你记下；接上你自己的模型后，小念才会替你盯条件' },
];
const QUALITY = { full: ['is-cheap', '全文'], partial: ['is-weak', '部分'], wall: ['is-bad', '没读到'] };
const fmt = (n) => Number(n || 0).toLocaleString('en-US');

/** 订阅作者这一项：X 账号直接可订；公众号要在目录里；已在池里就是帮你打开。 */
function subOption(sub) {
  if (!sub) return null;
  if (sub.inPool) return { label: `也订阅 ${sub.name}（已在公共池）`, hint: '它已经在池里，帮你打开', disabled: false };
  if (sub.kind === 'wechat-mp' && !sub.inCatalog) return { label: `也订阅「${sub.name}」`, hint: '这个号不在 Wechat2RSS 目录里，暂时订不了', disabled: true };
  return { label: `也订阅 ${sub.name}`, hint: '你是站长，直接加进公共池', disabled: false };
}

/** 弹窗底部「最近丢的」：只在还没贴链接时显示，最多 5 条。 */
function RecentDrops() {
  const drops = (slices.server.value.drops || []).slice(0, 5);
  if (!drops.length) return null;
  return html`
    <div class="drop-recent">
      <div class="dr-eyebrow">最近丢的</div>
      <ul>
        ${drops.map((d) => {
          const [tone, label] = QUALITY[d.quality] || ['', '念头'];
          return html`
            <li key=${d.id}>
              <span class=${cx('mc-tag', tone)}>${label}</span>
              <div><b>${d.title || d.text}</b><span>${[agoText(d.at), statusText(d.status)].filter(Boolean).join(' · ')}</span></div>
            </li>
          `;
        })}
      </ul>
    </div>
  `;
}

function statusText(status) {
  if (!status || status === 'new' || status.startsWith('收到。')) return slices.server.peek().llm?.live ? '等明早筛选' : '已记下，接模型后筛';
  if (status === 'queued' || status === '正在读。') return '正在读';
  return status.replace(/。$/, '');
}

function Trace({ read }) {
  return html`
    <div class="dr-trace">
      <div class="dr-eyebrow">读取过程${read.site ? ` · ${read.site}` : ''}</div>
      <ul>
        ${(read.steps || []).map((s, i) => html`<li key=${i} class=${`is-${s.tone}`}><${Icon} name=${s.tone === 'bad' ? 'alert' : 'check'} /><span>${s.text}</span></li>`)}
      </ul>
    </div>
  `;
}

function ReadResult({ read, glance, pasted, setPasted }) {
  const [open, setOpen] = useState(false);
  if (read.quality === 'wall' || read.quality === 'fail') {
    return html`
      <div class="dr-wall">
        <span class="mc-tag is-bad">读不到正文</span>
        ${read.title ? html`<h3>${read.title}</h3>` : null}
        <p class="muted">${read.why}${read.fix}</p>
        <textarea class="input" rows="5" aria-label="粘贴正文" placeholder="把正文粘到这里…" value=${pasted} onInput=${(e) => setPasted(e.currentTarget.value)}></textarea>
        ${read.quality === 'wall' ? html`<span class="faint">这类要登录的网站（知乎、小红书、抖音、微博）服务器读不到，换哪个读取器都一样。</span>` : null}
      </div>
    `;
  }
  const full = read.quality === 'full';
  return html`
    <div class="dr-prev">
      <div class="dr-meta">
        <span class=${cx('mc-tag', full ? 'is-cheap' : 'is-weak')}>${full ? '读到全文' : '只读到一部分'}</span>
        ${read.author ? html`<span>${read.author}</span>` : null}
        ${read.publishedAt ? html`<span>· ${read.publishedAt.slice(0, 10)}</span>` : null}
        <span>· ${read.reader}</span>
      </div>
      <h3>${read.title}</h3>
      <div class="dr-meter">
        <div class="dr-bar"><i class=${full ? 'is-full' : 'is-part'}></i></div>
        <span>${full
          ? `${fmt(read.chars)} 字${read.images ? ` · ${read.images} 张图` : ''}，全部存下${read.chars > 1000 ? ` · 以前只用前 1,000 字（${Math.round(100000 / read.chars)}%），而且要等到第二天早上才读` : ''}`
          : `${read.why || ''}${read.fix || ''}`}</span>
      </div>
      <div class=${cx('dr-excerpt', open && 'is-open')}>${read.text}</div>
      ${read.text?.length > 200 ? html`<button type="button" class="sp-link" onClick=${() => setOpen(!open)}>${open ? '收起' : '展开读到的内容'}</button>` : null}
      ${glance === 'loading' ? html`<div class="dr-gist"><span class="dr-eyebrow"><${Spinner} /> 小念先看一眼…</span></div>`
        : glance?.ok ? html`
          <div class="dr-gist">
            <span class="dr-eyebrow"><${Icon} name="spark" /> 小念先看了一眼 · 用你的模型，约 ¥0.003</span>
            <span>${glance.gist}</span>
            <span class="muted">→ ${glance.rel}</span>
          </div>
        ` : glance && !glance.ok ? html`<div class="faint">${glance.message}</div>` : null}
    </div>
  `;
}

function DropForm() {
  const [text, setText] = useState('');
  const [dest, setDest] = useState('daily');
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState(null);
  const [glance, setGlance] = useState(null);
  const [pasted, setPasted] = useState('');
  const seq = useRef(0);
  const reader = canReadLinks();
  const url = firstUrl(text);
  const blocked = Boolean(url) && !reader;

  useEffect(() => {
    if (!url || !reader) { setRead(null); setGlance(null); return undefined; }
    if (read?.url === url) return undefined;
    const my = ++seq.current;
    setRead({ url, loading: true });
    setGlance(null);
    setPasted('');
    const timer = setTimeout(async () => {
      const res = await readLink(url);
      if (my !== seq.current) return;
      setRead({ ...res, url, loading: false });
      if (res.quality === 'full' && !res.error) {
        setGlance('loading');
        const g = await glanceLink(url);
        if (my === seq.current) setGlance(g);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [url, reader]);

  const sub = read && !read.loading && !read.error ? subOption(read.sub) : null;
  useEffect(() => { if (dest === 'sub' && (!sub || sub.disabled)) setDest('daily'); }, [sub?.label]);
  const base = slices.server.value.llm?.live ? DESTS : NO_MODEL_DESTS;
  const dests = sub ? [...base, { id: 'sub', label: sub.label, hint: sub.hint, disabled: sub.disabled }] : base;
  const textOnly = blocked ? stripUrls(text) : '';
  const wide = Boolean(read);

  const onSubmit = async (e) => {
    e.preventDefault();
    const value = [text.trim(), pasted.trim()].filter(Boolean).join('\n\n');
    if (!value || blocked || read?.loading) return;
    setBusy(true);
    if (!(await submitDrop(value, dest))) setBusy(false);
  };
  return html`
    <form onSubmit=${onSubmit} class=${cx('drop-form', wide && 'is-wide')}>
      <div class="ui-dialog-body drop-body">
        <div class="drop-l">
          <p class="drop-guide">${slices.server.value.llm?.live ? COPY.dropGuide : COPY.dropGuideNoModel}</p>
          <textarea class="input" rows="4" required data-autofocus aria-label="链接或念头"
            placeholder=${reader ? '贴一个链接（会当场读全文），或者记下一句一闪而过的念头…' : '贴一段你看到的话，或者记下一句一闪而过的念头…'}
            value=${text} onInput=${(e) => setText(e.currentTarget.value)}></textarea>
          ${blocked ? html`
            <div class="drop-gray" role="status">
              <${Icon} name="lock" />
              <div>
                <b>链接读取在灰度中，暂时只对站长开放</b><br />可以把文章里打动你的几句话粘进来，或写下你的想法，小念照样替你记下。
                ${textOnly ? html`<div class="drop-gray-act"><${Button} size="sm" variant="ghost" onClick=${() => setText(textOnly)}>去掉链接，只交文字</${Button}></div>` : null}
              </div>
            </div>
          ` : null}
          <fieldset class="drop-dests">
            <legend class="sr">放到哪里</legend>
            ${dests.map((d) => html`
              <label key=${d.id} class=${cx('drop-dest', dest === d.id && 'is-on', d.disabled && 'is-disabled')}>
                <input type="radio" name="dest" value=${d.id} checked=${dest === d.id} disabled=${d.disabled} onChange=${() => setDest(d.id)} />
                <span><b>${d.label}</b>${d.hint ? html`<small>${d.hint}</small>` : null}</span>
              </label>
            `)}
          </fieldset>
          ${read?.quality === 'full' ? html`<p class="faint drop-saved">全文已存下，明早筛选和写卡直接用</p>` : null}
          ${read ? null : html`<${RecentDrops} />`}
        </div>
        ${wide ? html`
          <div class="drop-r" aria-live="polite">
            ${read.loading ? html`<div class="dr-trace"><div class="dr-eyebrow">读取过程</div><ul><li><${Spinner} /><span class="muted">正在读这个链接…</span></li></ul></div>`
              : read.error ? html`<div class="dr-wall"><span class="mc-tag is-bad">读不到</span><p class="muted">${read.error}</p></div>`
                : html`<${Trace} read=${read} /><${ReadResult} read=${read} glance=${glance} pasted=${pasted} setPasted=${setPasted} />`}
          </div>
        ` : null}
      </div>
      <div class="ui-dialog-foot">
        <${Button} variant="ghost" onClick=${closeDrop}>取消</${Button}>
        <${Button} type="submit" variant="primary" busy=${busy} disabled=${blocked || Boolean(read?.loading)}>丢进去</${Button}>
      </div>
    </form>
  `;
}

/** 全局「丢给小念」弹窗（导航栏和手机顶栏都能打开）。站长贴链接后弹窗向右展开，显示读取过程和读到的内容。 */
export function DropDialog() {
  const { dropOpen } = slices.shell.value;
  return html`
    <${Dialog} open=${dropOpen} onClose=${closeDrop} title="丢给小念" titleId="drop-title" class="is-narrow">
      ${dropOpen ? html`<${DropForm} />` : null}
    </${Dialog}>
  `;
}
