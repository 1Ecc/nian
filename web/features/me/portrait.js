// 「我」页的纯计算（ADR-0018 记忆 + ADR-0019 三块式）：五个方向怎么装目标、人设卡（模型写的或按记忆拼的）与画线出处、
// 牌面四列从记忆里怎么取、这周的新认识卡组，以及「能投入的」一周怎么拆。组件与测试共用，不碰网络。
import { toEpochMs } from '../../core/cards.js';
import { DIRECTIONS, SOURCE, activeFacts, goalGroups, goalStatus, modeOf } from '../memory/model.js';

const ICONS = {
  works: '<path d="M12 3a9 9 0 1 0 9 9c0-.9-.7-1.5-1.5-1.5h-1.8a1.7 1.7 0 0 1-1.6-2.2l.4-1.2A4 4 0 0 0 12 3Z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="14.5" cy="8.5" r="1"/>',
  career: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
  tools: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
  learn: '<path d="M12 20V9"/><path d="M12 13c-4 0-6-3-6-7 4 0 6 3 6 7Z"/><path d="M12 11c0-4 2-7 6-7 0 4-2 7-6 7Z"/>',
  far: '<path d="M12 3l2.5 5.4 5.9.7-4.4 4 1.2 5.9L12 16.1 6.8 19l1.2-5.9-4.4-4 5.9-.7Z"/>',
};

/** 和后端 memory-directions.js 同一份开场白与首轮选项；游客示例与没接口时也能用。 */
const OPENINGS = {
  works: { opening: '你想自己做出点什么？哪怕还只是个念头。', options: ['有个产品想法', '想多一份收入', '还没想好'] },
  career: { opening: '工作里有什么事，你觉得用 AI 能做得完全不一样？', options: ['有件重复的活', '想做个新项目', '想换个方向'] },
  tools: { opening: '最近哪件事最耗你时间或精力？', options: ['写东西', '开会和沟通', '找信息'] },
  learn: { opening: '有没有一项本事，你觉得补上了能做成更大的事？', options: ['写代码', '做设计', '做增长'] },
  far: { opening: '有没有一件你想做、但觉得现在还做不到的事？', options: ['技术还不够', '没时间没钱', '说不清'] },
};

/** 旧七格的 id 并进新五格（与后端 directionId 一致）。 */
const LEGACY = { interest: 'works', finance: 'works', efficiency: 'tools', health: 'tools', growth: 'learn', other: 'far' };
export const dirId = (id) => LEGACY[id] || id;
export const DIRS = DIRECTIONS.map((d) => ({ ...d, ...OPENINGS[d.id], icon: ICONS[d.id] }));
export const dirMeta = (id) => (id ? DIRS.find((d) => d.id === dirId(id)) || null : null);
export const dimName = (id) => dirMeta(id)?.name || id || '';

export const EMPTY_MEMORY = { intents: [], facts: [], directions: [], know: { known: [], gap: null }, revisions: [] };

const strip = (text) => String(text || '').trim().replace(/[。.；;，,\s]+$/, '');
const idNum = (id) => {
  const n = Number(String(id || '').replace(/^\D+/, ''));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};
const byId = (a, b) => idNum(a.id) - idNum(b.id);

/* ---------- 目标：五个方向 ---------- */

/** 一件事放在哪个方向：第一个认得的标签；都不认得就是「还没放进方向」。 */
export const primaryDir = (intent) => (intent?.tags || []).map(dirId).find((t) => ICONS[t]) || null;

/** 格子上的一个小印章：优先 / 先看看 / 阶段 / 想推进。 */
export function goalStamp(intent) {
  if (Number(intent?.priority) === 1 && !intent.completed && intent.state !== 'paused') return { id: 'first', label: '优先' };
  const s = goalStatus(intent);
  if (s) return s;
  return { id: 'pursue', label: '想推进' };
}

/**
 * 五个方向各自装着哪些事（current 正在盯的，resting 先放一放和做成了的），以及还没放进方向的。
 * 次序沿用 goalGroups：你说优先的在前，推进在关注前，其余按后端的稳定次序。
 */
export function goalBoard(memory) {
  const { current, resting } = goalGroups(memory);
  const tiles = DIRS.map((d) => ({
    ...d,
    current: current.filter((i) => primaryDir(i) === d.id),
    resting: resting.filter((i) => primaryDir(i) === d.id),
  }));
  return { tiles, loose: current.filter((i) => !primaryDir(i)), looseResting: resting.filter((i) => !primaryDir(i)) };
}

/** 一个方向（或 null：还没放进方向的）里的事。 */
export function dirGoals(memory, id) {
  const board = goalBoard(memory);
  if (!id) return { current: board.loose, resting: board.looseResting };
  const tile = board.tiles.find((t) => t.id === dirId(id));
  return { current: tile?.current || [], resting: tile?.resting || [] };
}

/** 只对某件事生效的事实（规则、资源），在那件事的卡上显示。 */
export const scopedFacts = (memory, intentId) => activeFacts(memory).filter((f) => f.intentId === intentId).sort(byId);

/* ---------- 你的牌面：从记忆里取四列 ---------- */

export const COND_LABEL = { invest: '能投入的', have: '手里的牌', wont: '不碰的', limits: '现实限制' };
const SPOT = { card: 'have', resource: 'have', bottom_line: 'wont', preference: 'wont', stage_limit: 'limits' };
export const spotOf = (kind) => SPOT[kind] || (kind === 'background' ? 'about' : null);

/**
 * 牌面只放对所有事都生效的条目；只对某件事生效的放在那件事的卡上，这里只报个数。
 * about 是「小念记下的你」：背景、经历、兴趣，放在人设卡里。
 */
export function handOf(memory) {
  const facts = activeFacts(memory).sort(byId);
  const global = facts.filter((f) => !f.intentId);
  const pick = (spot) => global.filter((f) => spotOf(f.kind) === spot);
  return {
    about: pick('about'),
    have: pick('have'),
    wont: pick('wont'),
    limits: pick('limits'),
    scoped: facts.filter((f) => f.intentId && spotOf(f.kind) && spotOf(f.kind) !== 'about').length,
  };
}

/* ---------- 人设卡 ---------- */

const EFFECT = {
  intent: '挑卡时先找能推进它的变化，卡上的「为什么是你」会指回它。',
  watch: '有相关的变化就告诉你，不挤掉正在推进的事。',
  background: '判断一件事适不适合你，卡上说的话你一看就懂。',
  card: '写卡时优先用你手里已经有的东西。',
  resource: '写卡时优先用你手里已经有的东西。',
  bottom_line: '挑卡时碰到就直接挡掉。',
  preference: '挑卡时尽量避开，排在后面。',
  stage_limit: '排步骤时绕开它，到期就恢复。',
  invest: '写卡时按这个估每一步要花的时间和钱。',
};

/** 点开画线的一句：它来自哪条记忆、在起什么作用、去哪改。找不到（已经忘掉）返回 null。 */
export function refInfo(memory, ref) {
  const id = typeof ref === 'string' ? ref : ref?.id;
  if (!id) return null;
  if (id === 'invest') return { kind: 'invest', id, spot: 'invest', label: '你的牌面 · 能投入的', text: '', source: '', effect: EFFECT.invest };
  const intent = (memory?.intents || []).find((i) => i.id === id);
  if (intent) {
    const dir = dirMeta(primaryDir(intent));
    return { kind: 'intent', id, dirId: dir?.id || null, label: dir ? `目标 · ${dir.name}` : '目标', text: intent.text,
      source: SOURCE[intent.sourceType] || '', effect: modeOf(intent) === 'watch' ? EFFECT.watch : EFFECT.intent };
  }
  const fact = (memory?.facts || []).find((f) => f.id === id);
  if (!fact) return null;
  const spot = spotOf(fact.kind);
  return { kind: 'fact', id, factKind: fact.kind, spot, label: spot === 'about' ? '小念记下的你' : `你的牌面 · ${COND_LABEL[spot] || ''}`,
    text: fact.text, source: SOURCE[fact.sourceType] || '', effect: EFFECT[fact.kind] || EFFECT.background,
    gone: Boolean(fact.state && fact.state !== 'active') };
}

/**
 * 用一句念头当标题。念头常是用户的原话（「我是独立开发者，白天上班…」「最近想做个医疗产品」），
 * 不能硬套「一个想 ___ 的人」：自述改成第二人称，太长就引用原话，只有短的打算才套模板。
 */
export function intentHeadline(raw) {
  const text = strip(raw || '').replace(/[。.!！]+$/u, '');
  if (!text) return '一个想把念头做出来的人。';
  if (/^我/u.test(text)) return `${text.replace(/我/gu, '你')}。`;
  const plan = text.replace(/^(?:最近|现在|一直)?(?:想要|想|打算|准备|要)/u, '');
  if (text.length > 24 || /[，,；;]/u.test(plan)) return `最近在琢磨：「${text}」。`;
  return `一个想${plan}的人。`;
}

/** 没让小念写过时，按记忆拼一张人设卡垫底：每一句都指回一条记忆。 */
export function fallbackPortrait(memory, invest) {
  const { current } = goalGroups(memory);
  const hand = handOf(memory);
  if (!current.length && !hand.about.length && !hand.have.length && !hand.wont.length && !hand.limits.length) return null;
  const push = current.filter((i) => modeOf(i) !== 'watch');
  const watch = current.filter((i) => modeOf(i) === 'watch');
  // 标题：有背景就用第一条背景（下面的句子不再重复它），否则用最想推进的那件事。
  const [lead, ...about] = hand.about;
  const headline = lead ? `${strip(lead.text)}。` : intentHeadline((push[0] || watch[0])?.text);
  const lines = [];
  for (const f of about.slice(0, 2)) lines.push({ text: `${strip(f.text)}。`, ref: f.id });
  for (const i of push.slice(0, 2)) lines.push({ text: `正在推进「${strip(i.text)}」${i.stage ? `，到了${i.stage}这一步` : ''}。`, ref: i.id });
  if (watch.length) lines.push({ text: `想先看看「${strip(watch[0].text)}」${watch.length > 1 ? `等 ${watch.length} 件事` : ''}。`, ref: watch[0].id });
  if (hand.have.length) lines.push({ text: `手里的牌：${hand.have.slice(0, 3).map((f) => strip(f.text)).join('、')}。`, ref: hand.have[0].id });
  const hours = Number(invest?.hoursPerWeek);
  if (hours > 0) lines.push({ text: `每周大概能挤出 ${hours} 小时${Number(invest.budgetPerMonth) > 0 ? `，每月愿意花 ¥${invest.budgetPerMonth} 以内` : ''}。`, ref: 'invest' });
  if (hand.limits.length) lines.push({ text: `${strip(hand.limits[0].text)}。`, ref: hand.limits[0].id });
  const never = hand.wont.filter((f) => f.kind === 'bottom_line');
  if (never.length) lines.push({ text: `不碰${never.slice(0, 3).map((f) => strip(f.text).replace(/^不(做|碰)/, '')).join('、')}。`, ref: never[0].id });
  if (lead && !lines.length) lines.push({ text: `${strip(lead.text)}。`, ref: lead.id });
  return { headline, tags: [], lines: lines.slice(0, 8), writtenAt: null, stale: false, fallback: true };
}

/** 页面上用的人设卡：优先用模型写的那张（只留还能找到出处的句子）。 */
export function portraitOf(me, memory) {
  const p = me?.portrait;
  if (p?.lines?.length) return { ...p, fallback: false };
  return fallbackPortrait(memory, me?.conditions?.invest);
}

/* ---------- 这周的新认识（卡组） ---------- */

/** 新发现的依据：后端给的是「一行一条，末尾带 [证据键]」。 */
export function evidenceLines(evidence) {
  return String(evidence || '').split('\n').map((line) => line.replace(/\s*\[[^\]]+\]\s*$/, '').trim()).filter(Boolean).slice(0, 4);
}

function discoveryCard(p) {
  const isCond = p.targetType === 'condition';
  const target = isCond ? COND_LABEL[p.condKey] || '你的牌面' : dimName(p.dimId) || '目标';
  const add = isCond ? p.addText : p.appendAbout || p.addText;
  const where = isCond ? `加进「你的牌面 · ${target}」` : p.appendAbout ? '写进「小念记下的你」' : `写进「目标 · ${target}」`;
  return { id: `disc:${p.id}`, type: 'disc', discId: p.id, target, title: p.text, evidence: evidenceLines(p.evidence),
    effect: add ? `记下后，${where}：${add}` : `记下后，${where}。` };
}

/** 记忆里还什么都没有：新认识卡组变成「快速认识」，从五个方向各问一句。 */
export function isOnboarding(memory) {
  return !(memory?.intents || []).length && !(memory?.facts || []).length;
}

/**
 * 这周的新认识：只放小念从拍板里看出来、等你确认的新发现；没有就整块不显示。
 * 例外是记忆还空着的新用户：卡组用来快速认识，五个方向各问一句，还没说每周时间时再问一句时间。
 */
export function deckCards(me, memory) {
  const cards = (me.pendingDiscoveries || []).filter((p) => p.status === 'pending').map(discoveryCard);
  if (!isOnboarding(memory)) return cards;
  const fromServer = new Map((memory?.directions || []).map((d) => [d.id, d]));
  for (const d of DIRS) {
    const s = fromServer.get(d.id) || {};
    cards.push({ id: `ask:${d.id}`, type: 'ask', dimId: d.id, target: d.name, title: s.opening || d.opening, options: s.options || d.options });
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

/** 「今天 / 昨天 / N 天前 / M月D日」，给方向格子和人设卡的更新时间用。 */
export function ago(value, now = Date.now()) {
  const t = toEpochMs(value);
  if (!t) return '';
  const day = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const diff = Math.round((day(now) - day(t)) / 86400000);
  if (diff <= 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff < 7) return `${diff} 天前`;
  const d = new Date(t);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}
