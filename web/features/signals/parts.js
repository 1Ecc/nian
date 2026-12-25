// 信号页（晨报）的小部件与展示规则：类别符号、去向印、人话理由、来源拆分、以前 / 现在拆分。
import { COPY } from '../../copy.js';
import { cx, html } from '../../core/html.js';

export const KINDS = COPY.signalKinds;

// 悬停提示默认从标签左边往右展开；靠近视口右边的标签改成往左展开，不被裁掉、也不撑出横向滚动。
const TIP_WIDTH = 260;
if (typeof document !== 'undefined') {
  document.addEventListener('mouseover', (e) => {
    const el = e.target?.closest?.('.sig-tip[data-tip]');
    if (!el) return;
    el.classList.toggle('tip-flip', el.getBoundingClientRect().left + TIP_WIDTH > (globalThis.innerWidth || 0));
  }, { passive: true });
}
export const kindMeta = (k) => KINDS.find((x) => x.id === k) || null;

/** 类别的小几何符号（颜色跟随 .sig-k-* 上的 --kc）。 */
export function KindGlyph({ kind, size = 11 }) {
  const meta = kindMeta(kind);
  if (!meta) return null;
  return html`<svg class="sig-glyph" width=${size} height=${size} viewBox="0 0 12 12" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: meta.glyph }}></svg>`;
}

/** 类别：符号 + 名字；tip 为真时悬停出一句人话（纯 CSS，取 data-tip）。 */
export function Kind({ kind, tip = true, en = false }) {
  const meta = kindMeta(kind);
  if (!meta) return html`<span class="sig-kind">${kind || '变化'}</span>`;
  return html`
    <span class=${cx('sig-kind', `sig-k-${kind}`, tip && 'sig-tip')} data-tip=${tip ? `${meta.label}：${meta.tooltip}` : undefined}>
      <${KindGlyph} kind=${kind} />${en ? html`<em class="sig-en">${meta.en}</em>` : null}${meta.label}
    </span>
  `;
}
export const kindClass = (kind) => (kindMeta(kind) ? `sig-k-${kind}` : '');

/** 去向印：一枚小方印 + 去向名，悬停解释。 */
export function FateStamp({ fate, label, seal, tip = true }) {
  const meta = COPY.fateMeta[fate] || { label: fate || '待处理', seal: '待', tip: '' };
  return html`
    <span class=${cx('sig-fate', `is-${fate || 'new'}`, tip && meta.tip && 'sig-tip')} data-tip=${tip && meta.tip ? meta.tip : undefined}>
      <i aria-hidden="true">${seal || meta.seal}</i>${label || meta.label}
    </span>
  `;
}

/** 管线写的略过理由多是内部口径，这里翻成人话。 */
export function humanReason(reason) {
  const r = String(reason || '').trim();
  if (!r) return '';
  let m = r.match(/处理上限（(\d+)\s*条）/);
  if (m) return `今天排在第 ${m[1]} 条之后，没轮上细看`;
  m = r.match(/归并上限（(\d+)\s*个变化）/);
  if (m) return `今天的 ${m[1]} 个变化已经排满，这条在后面`;
  m = r.match(/^来源评分\s*(\d+)，低于\s*(\d+)/);
  if (m) return `来源打分 ${m[1]}，没过 ${m[2]} 分线`;
  m = r.match(/^和《(.+?)》?是同一条/);
  if (m) return `和《${m[1].replace(/…$/, '')}…》说的是同一件事`;
  if (r === '今天没排进前 6') return '今天排在第 6 名之后，没轮上';
  return r;
}

/** 来源拆成「出处 + 作者」：X：某人 (@handle) → X · @handle；某某（RSS）→ 某某。 */
export function itemOrigin(item) {
  const by = String(item.from || '').trim();
  const fallback = item.sourceName || item.source || '';
  if (item.source === 'drop') return { src: '你丢的', by: '', drop: true };
  const x = by.match(/^X[：:].*\(@([\w]+)\)\s*$/);
  if (x) return { src: 'X', by: `@${x[1]}` };
  if (!by || by === fallback) return { src: fallback, by: '' };
  const name = by.replace(/（(RSS|网页)）/g, '').split(/[：:]/)[0].trim();
  return { src: name || fallback, by: '' };
}

/** 「以前……；现在……」拆成两半；拆不出来就整句放在「现在」。 */
export function splitShift(text) {
  const t = String(text || '').trim();
  const m = t.match(/^(?:以前|以往)[，,]?(.+?)[；;，,]\s*(?:现在|如今)[，,]?(.+)$/);
  return m ? [m[1], m[2]] : [null, t];
}

/** 一行配方：工具 + 工具 · 投入 · 成本。 */
export function recipeLine(recipe) {
  const tools = (recipe?.tools || []).map((t) => t.name).filter(Boolean).slice(0, 3).join(' + ');
  const line = [tools, recipe?.effort, recipe?.cost].filter(Boolean).join(' · ');
  return line || '还没人公开拼法';
}

/** 时间拆成「HH:mm」和「MM-DD」，给登记簿的时间栏。 */
export function timeParts(at) {
  const d = new Date(at);
  if (!at) return { hm: '', md: '' };
  if (Number.isNaN(d.getTime())) return { hm: String(at), md: '' };
  const p = (n) => String(n).padStart(2, '0');
  return { hm: `${p(d.getHours())}:${p(d.getMinutes())}`, md: `${p(d.getMonth() + 1)}-${p(d.getDate())}` };
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
/** 2026-12-10 → 12 月 10 日 · 周四 */
export function dayLabel(day) {
  const m = String(day || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${Number(m[2])} 月 ${Number(m[3])} 日 · 周${WEEK[d.getDay()]}`;
}

export const num = (n) => Number(n || 0).toLocaleString('en-US');
