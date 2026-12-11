// 「我」页的纯计算：懂你几分、人设卡（模型写的或按档案拼的）、画线句子的来源，以及「这周的新认识」卡组。
import { COPY } from '../../copy.js';
import { toEpochMs } from '../../core/cards.js';
import { formatAt } from '../../core/format.js';

const DIM_ORDER = ['career', 'interest', 'growth', 'efficiency', 'finance', 'health', 'other'];
export const COND_LABEL = { invest: '能投入的', have: '手里的牌', wont: '不碰的', limits: '现实限制' };
const dimMeta = (id) => COPY.dimensions.find((d) => d.id === id);
export const dimName = (id) => dimMeta(id)?.name || id;

const hasInvest = (cond) => Number(cond?.invest?.hoursPerWeek) > 0 || Number(cond?.invest?.budgetPerMonth) > 0;
const strip = (text) => String(text || '').trim().replace(/[。.；;，,\s]+$/, '');

/** 一个维度被聊清楚的程度，0–4：点亮、写了关于你、有目标、有过两条以上动态。 */
export function clarity(dim) {
  if (!dim?.lit) return 0;
  return 1 + Number(Boolean(dim.about)) + Number(Boolean(dim.goals?.length)) + Number((dim.timeline?.length || 0) >= 2);
}

/** 小念有多懂你（0–100）：7 个维度占 70，4 项条件占 30。 */
export function grasp(me) {
  const dims = me.dimensions || [];
  const dimScore = dims.reduce((sum, d) => sum + clarity(d) * 2.5, 0);
  const c = me.conditions || {};
  const condScore = [hasInvest(c), c.have?.length, c.wont?.length, c.limits?.length].filter(Boolean).length * 7.5;
  return Math.min(100, Math.round(dimScore + condScore));
}

/** 按档案拼一张人设卡：没让模型写过时用它垫底。 */
export function fallbackPortrait(me) {
  const lit = DIM_ORDER.map((id) => (me.dimensions || []).find((d) => d.id === id && d.lit && d.summary)).filter(Boolean);
  const c = me.conditions || {};
  if (!lit.length) return null;
  const [lead, ...rest] = lit;
  const lines = rest.map((d) => ({ text: `在「${dimName(d.id)}」上，${strip(d.summary)}。`, ref: d.id }));
  if (c.have?.length) lines.push({ text: `手里有${c.have.slice(0, 3).map((x) => strip(x.text)).join('、')}。`, ref: 'have' });
  if (hasInvest(c)) {
    const parts = [];
    if (Number(c.invest.hoursPerWeek) > 0) parts.push(`每周大概能挤出 ${c.invest.hoursPerWeek} 小时`);
    if (Number(c.invest.budgetPerMonth) > 0) parts.push(`每月愿意花 ¥${c.invest.budgetPerMonth} 以内`);
    lines.push({ text: `${parts.join('，')}。`, ref: 'invest' });
  }
  if (c.limits?.length) lines.push({ text: `${strip(c.limits[0].text)}。`, ref: 'limits' });
  if (c.wont?.length) lines.push({ text: `不碰${c.wont.slice(0, 3).map((x) => strip(x.text)).join('、')}。`, ref: 'wont' });
  return { headline: `${strip(lead.summary)}。`, headRef: lead.id, tags: [], lines, writtenAt: null, stale: false, fallback: true };
}

/** 页面上用的人设卡：优先用模型写的那张。 */
export function portraitOf(me) {
  return me.portrait?.lines?.length ? { ...me.portrait, fallback: false } : fallbackPortrait(me);
}

const EFFECT = {
  dimension: '筛信号、写卡时，小念按它判断一件事合不合你。',
  invest: '写卡时按这个估每一步要花的时间和钱。',
  have: '写卡时优先用你手里已经有的东西。',
  wont: '筛信号时直接挡掉沾边的。',
  limits: '排步骤时绕开这些限制。',
};

/** 点开画线的一句：它来自哪里、在起什么作用、能去哪改。 */
export function refInfo(me, ref) {
  if (COND_LABEL[ref]) {
    const list = ref === 'invest' ? [] : me.conditions?.[ref] || [];
    const auto = list.some((x) => x.fromAuto);
    return { kind: 'condition', key: ref, label: COND_LABEL[ref],
      source: auto ? `「你的牌面 · ${COND_LABEL[ref]}」，其中有小念从你的拍板里归纳、你确认过的` : `你在「你的牌面 · ${COND_LABEL[ref]}」里写的`,
      effect: EFFECT[ref] };
  }
  const dim = (me.dimensions || []).find((d) => d.id === ref);
  const last = dim?.timeline?.[0];
  const when = last ? (last.dateLabel || formatAt(last.createdAt)) : '';
  return { kind: 'dimension', key: ref, label: dimName(ref),
    source: last ? `${when ? `${when} · ` : ''}${last.title}` : `你在「${dimName(ref)}」里聊过的`,
    effect: EFFECT.dimension };
}

/** 新发现的依据：后端给的是「一行一条，末尾带 [证据键]」。 */
export function evidenceLines(evidence) {
  return String(evidence || '').split('\n').map((line) => line.replace(/\s*\[[^\]]+\]\s*$/, '').trim()).filter(Boolean).slice(0, 4);
}

function discoveryCard(p) {
  const target = p.targetType === 'condition' ? COND_LABEL[p.condKey] || '你的牌面' : dimName(p.dimId);
  const add = p.targetType === 'condition' ? p.addText : p.appendAbout || p.addText;
  const where = p.targetType === 'condition' ? `加进「${target}」` : `写进「${target}」的${p.appendAbout ? '「关于你」' : '目标'}`;
  return { id: `disc:${p.id}`, type: 'disc', discId: p.id, target, title: p.text, evidence: evidenceLines(p.evidence),
    effect: add ? `记下后，${where}：${add}` : `记下后，${where}。` };
}

/** 一个方向都还没聊过：新认识卡组变成「快速认识」，问全部 7 个方向。 */
export function isOnboarding(me) {
  return !(me.dimensions || []).some((d) => d.lit);
}

/**
 * 这周的新认识：只放小念从拍板里看出来、等你确认的新发现；没有就整块不显示。
 * 例外是一个方向都没聊过的新用户：卡组用来快速认识，问 7 个方向，还没填时间时再问一句时间。
 */
export function deckCards(me) {
  const cards = (me.pendingDiscoveries || []).filter((p) => p.status === 'pending').map(discoveryCard);
  if (!isOnboarding(me)) return cards;
  for (const meta of COPY.dimensions) {
    cards.push({ id: `ask:${meta.id}`, type: 'ask', dimId: meta.id, target: meta.name, title: meta.openingPrompt, options: meta.initialOptions });
  }
  if (!(Number(me.conditions?.invest?.hoursPerWeek) > 0)) {
    cards.push({ id: 'time', type: 'time', target: '能投入的', title: '每周大概能挤出多少时间，给自己做点东西？',
      options: [{ hours: 3, label: '3 小时左右', hint: '零碎时间，先试小的' }, { hours: 8, label: '8 小时左右', hint: '周末能整块用一天' }, { hours: 15, label: '15 小时以上', hint: '可以认真搞一件事' }] });
  }
  return cards;
}

/* ---------- 能投入的：一周怎么拆 ---------- */

export const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
export const DAY_MAX = 6;
const half = (n) => Math.round(n * 2) / 2;
const sum = (arr) => +arr.reduce((a, b) => a + b, 0).toFixed(1);

/** 没自己拆过时，按总时长推一个「周末为主、工作日晚上补一点」的分布。 */
export function spreadWeek(hours) {
  const h = Math.max(0, Number(hours) || 0);
  if (!h) return [0, 0, 0, 0, 0, 0, 0];
  const w = h <= 3 ? [0, 0, 0, 0, 0, 1, 0] : h <= 8 ? [0, 1, 0, 1, 0, 3, 3] : h <= 12 ? [0, 1, 1, 1, 0, 4, 3] : [1, 2, 1, 2, 1, 4, 4];
  const total = sum(w);
  const days = w.map((x) => half((x * h) / total));
  const peak = days.indexOf(Math.max(...days));
  days[peak] = Math.max(0, half(days[peak] + h - sum(days)));
  return days;
}

/** 这一周每天的小时数：自己拆过用自己的，没拆过按总时长推。custom 表示是不是自己拆的。 */
export function weekOf(invest) {
  const own = Array.isArray(invest?.days) && invest.days.length === 7 ? invest.days.map((x) => Math.max(0, Number(x) || 0)) : null;
  return { days: own || spreadWeek(invest?.hoursPerWeek), custom: Boolean(own) };
}

export const daysTotal = sum;

/** 与后端 trialSlots 同一口径：每 4 小时一个试做槽位，1–4 个。 */
export function slotsFor(hours) {
  return Math.max(1, Math.min(4, Math.floor((Number(hours) || 0) / 4) || 2));
}

/** 每一步按多大的块来拆：周末有整块时间按半天，否则按一个晚上。 */
export function stepSize(days) {
  if (!sum(days)) return '';
  if (Math.max(days[5], days[6]) >= 3) return '周末半天';
  return Math.max(...days) >= 2 ? '一个晚上（约 2 小时）' : '1 小时';
}

/** 认识你多少天了（含今天）。 */
export function daysSince(since, now = Date.now()) {
  const t = new Date(since || '').getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(1, Math.floor((now - t) / 86400000) + 1);
}

/** 「今天 / 昨天 / N 天前 / M月D日」，给维度格子和人设卡的更新时间用。 */
export function ago(value, now = Date.now()) {
  const t = toEpochMs(value);
  if (!t) return '';
  const day = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const diff = Math.round((day(now) - day(t)) / 86400000);
  if (diff <= 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff < 7) return `${diff} 天前`;
  const d = new Date(t);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}
