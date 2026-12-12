import { useEffect, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cx, html } from '../../core/html.js';
import { route } from '../../core/router.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import { Svg } from '../../ui/Svg.js';
import {
  GROUP, KINDS, MAX_TEXT, closeFeedback, copyWechatId, loadFeedbackRecords, markFeedbackSeen, submitFeedback,
} from './actions.js';

const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label || '其他';
const pageLabel = () => COPY.nav.find((n) => n.id === route.peek())?.label || '';

/** 交流群卡片。compact：反馈弹窗底部的横条；否则是「加交流群」弹窗里的大码。 */
function GroupCard({ compact = false }) {
  const [hasQr, setHasQr] = useState(true);
  return html`
    <div class=${cx('fb-group', compact ? 'is-compact' : 'is-big', !hasQr && 'no-qr')}>
      ${hasQr ? html`<img class="fb-qr" src=${GROUP.qr} alt=${`${GROUP.name} 的微信二维码`} width="200" height="200" onError=${() => setHasQr(false)} />` : null}
      <div class="fb-group-text">
        ${compact ? html`<b>想直接聊？加交流群</b>` : null}
        <p>${compact || !hasQr ? '加 ' : '扫码加 '}<strong>${GROUP.name}</strong> 为微信好友，备注「<strong>${GROUP.note}</strong>」，通过后拉你进交流群。</p>
        <div class="fb-group-acts">
          ${GROUP.wechatId ? html`<${Button} size="sm" onClick=${copyWechatId}>复制微信号</${Button}>` : null}
          ${hasQr ? html`<a class="btn sm fb-save" href=${GROUP.qr} download="xiaonian-wechat.png">保存二维码</a>` : null}
        </div>
        ${hasQr ? html`<p class="fb-hint fb-mobile-only">在微信里打开时，可以长按二维码识别。</p>` : null}
      </div>
    </div>
  `;
}

function FeedbackForm() {
  const { authenticated } = slices.session.value;
  const [kind, setKind] = useState('bug');
  const [text, setText] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const page = pageLabel();
  const over = text.length > MAX_TEXT;

  if (done) {
    return html`
      <div class="ui-dialog-body">
        <div class="fb-done" role="status">
          <span class="fb-done-ok"><${Svg} paths=${CHECK} stroke=${2} /></span>
          <h3>收到了，谢谢你</h3>
          <p>每一条我们都会看，改好了会写在更新里。</p>
        </div>
        <${GroupCard} compact />
      </div>
      <div class="ui-dialog-foot"><${Button} variant="primary" onClick=${closeFeedback} data-autofocus>完成</${Button}></div>
    `;
  }

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!text.trim() || over || busy) return;
    setBusy(true);
    const ok = await submitFeedback({ kind, text, contact: authenticated ? '' : contact, page });
    setBusy(false);
    if (ok) setDone(true);
  };

  return html`
    <form class="ui-dialog-form" onSubmit=${onSubmit}>
      <div class="ui-dialog-body">
        <p class="fb-lede">遇到问题、想要什么功能，直接告诉我们。每一条都会看。</p>
        <div class="fb-kinds" role="radiogroup" aria-label="反馈类型">
          ${KINDS.map((k) => html`
            <button key=${k.id} type="button" role="radio" aria-checked=${kind === k.id ? 'true' : 'false'}
              class=${cx('fb-kind', kind === k.id && 'is-on')} onClick=${() => setKind(k.id)}>${k.label}</button>
          `)}
        </div>
        <div class="fb-ta">
          <textarea class="input" rows="5" data-autofocus aria-label="反馈内容" placeholder=${KINDS.find((k) => k.id === kind).placeholder}
            value=${text} onInput=${(e) => setText(e.currentTarget.value)}></textarea>
          <span class=${cx('fb-count', over && 'is-over')} aria-live="polite">${text.length} / ${MAX_TEXT}</span>
        </div>
        ${authenticated ? null : html`
          <label class="fb-field">
            <span>怎么联系你 <small>（选填，微信号或邮箱）</small></span>
            <input class="input" maxlength="100" placeholder="不填也行，只是没法回你" value=${contact} onInput=${(e) => setContact(e.currentTarget.value)} />
          </label>
        `}
        <p class="fb-hint">会一起带上：当前页面${page ? `（${page}）` : ''}、浏览器和系统版本${authenticated ? '、你的账号' : ''}。</p>
        <${GroupCard} compact />
      </div>
      <div class="ui-dialog-foot">
        <${Button} variant="ghost" onClick=${closeFeedback}>取消</${Button}>
        <${Button} type="submit" variant="primary" busy=${busy} disabled=${!text.trim() || over}>提交</${Button}>
      </div>
    </form>
  `;
}

const timeText = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`;
  if (d.toDateString() === new Date(now - 864e5).toDateString()) return `昨天 ${hm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
};

const deviceText = (ua = '') => {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone / iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const app = /MicroMessenger/.test(ua) ? '微信内置浏览器' : /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return [os, app].filter(Boolean).join(' · ') || ua || '未知';
};

function Records() {
  const [kind, setKind] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState('');
  // 打开时的「新」标记以打开那一刻为准；随后记为已看，角标清零。
  const [freshCount, setFreshCount] = useState(null);

  useEffect(() => {
    let live = true;
    setData(null);
    setError('');
    loadFeedbackRecords(kind).then((res) => {
      if (!live) return;
      setData(res);
      if (freshCount === null) {
        setFreshCount(Number(res.unseen) || 0);
        if (res.unseen) markFeedbackSeen();
      }
    }).catch((err) => live && setError(err.message));
    return () => { live = false; };
  }, [kind]);

  const items = data?.items || [];
  // 新反馈按时间排在最前；全部视图里前 freshCount 条是新的。
  const freshIds = new Set(kind ? [] : items.slice(0, freshCount || 0).map((r) => r.id));

  return html`
    <div class="ui-dialog-body">
      <div class="fb-filters">
        ${[{ id: '', label: '全部' }, ...KINDS].map((k) => html`
          <button key=${k.id} type="button" class=${cx('fb-kind', 'is-sm', kind === k.id && 'is-on')} aria-pressed=${kind === k.id ? 'true' : 'false'}
            onClick=${() => { setKind(k.id); setOpenId(''); }}>${k.label}</button>
        `)}
        ${data ? html`<span class="fb-total">共 ${data.total ?? items.length} 条</span>` : null}
      </div>
      ${error ? html`<p class="dialog-empty">${error}</p>`
        : !data ? html`<p class="dialog-empty">正在读取…</p>`
          : !items.length ? html`<p class="dialog-empty fb-empty">${kind ? '这一类还没有反馈' : '还没有人提反馈'}</p>`
            : html`
              <ul class="fb-list">
                ${items.map((r) => {
                  const open = openId === r.id;
                  const who = r.user ? (r.user.displayName || r.user.username) : '游客';
                  return html`
                    <li key=${r.id}>
                      <button type="button" class=${cx('fb-row', open && 'is-open')} aria-expanded=${open ? 'true' : 'false'} onClick=${() => setOpenId(open ? '' : r.id)}>
                        <span class="fb-row-top">
                          ${freshIds.has(r.id) ? html`<i class="fb-new" aria-label="新"></i>` : null}
                          <span class=${cx('fb-tag', `is-${r.kind}`)}>${kindLabel(r.kind)}</span>
                          <span class="fb-who">${who}${r.user?.username && r.user.displayName ? ` · ${r.user.username}` : ''}${r.contact ? ` · ${r.contact}` : ''}</span>
                          <time datetime=${r.createdAt}>${timeText(r.createdAt)}</time>
                        </span>
                        <span class="fb-row-text">${r.text}</span>
                        ${open ? html`
                          <span class="fb-row-meta">
                            <span>页面：${r.page || '未记录'}</span>
                            <span>设备：${deviceText(r.ua)}</span>
                            ${!r.user && !r.contact ? html`<span>没有留联系方式</span>` : null}
                          </span>
                        ` : null}
                      </button>
                    </li>
                  `;
                })}
              </ul>
            `}
      <p class="fb-hint">点一条展开，看页面和设备。只有管理员能看到这里。</p>
    </div>
  `;
}

/** 账号菜单打开的三个弹窗：反馈、加交流群、反馈记录（管理员）。 */
export function FeedbackDialogs() {
  const { feedback } = slices.shell.value;
  const owner = slices.session.value.user?.role === 'owner';
  return html`
    <${Dialog} open=${feedback === 'form'} onClose=${closeFeedback} title="反馈" titleId="fb-title" class="is-narrow fb-dialog">
      ${feedback === 'form' ? html`<${FeedbackForm} />` : null}
    </${Dialog}>
    <${Dialog} open=${feedback === 'group'} onClose=${closeFeedback} title="加交流群" titleId="fb-group-title" class="is-narrow fb-dialog">
      ${feedback === 'group' ? html`
        <div class="ui-dialog-body">
          <p class="fb-lede">和其他用户、和做小念的人直接聊。</p>
          <${GroupCard} />
        </div>
      ` : null}
    </${Dialog}>
    <${Dialog} open=${feedback === 'records' && owner} onClose=${closeFeedback} title="反馈记录" titleId="fb-rec-title" class="fb-dialog">
      ${feedback === 'records' && owner ? html`<${Records} />` : null}
    </${Dialog}>
  `;
}
