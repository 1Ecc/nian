// 记忆（ADR-0018）的纯函数：标签、目标排序、规则分组、投入人话、草稿行与一句话复述。组件与测试共用。
// 「我」分三部分（09-从记住用户到帮用户选对事）：目标（替你盯什么）、记忆（你的情况）、规则（怎么替你选）。

/** 五个方向只是「从哪聊起」的开场，不显示在目标上，也不改变推荐。 */
export const DIRECTIONS = [
  { id: 'works', name: '作品与副业', hint: '想自己做出点东西', sample: '比如：月底前做出一段能放进作品集的短片' },
  { id: 'career', name: '本职破局', hint: '用 AI 让工作上台阶', sample: '比如：找能直接用在周报里的办法' },
  { id: 'tools', name: '效率与工具', hint: '省出时间和精力', sample: '比如：帮我留意能少开会的工具' },
  { id: 'learn', name: '学新本事', hint: '想补上的能力', sample: '比如：想看能直接改现有网页的设计教程' },
  { id: 'far', name: '远一点的念头', hint: '现在做不到，先挂着', sample: '比如：等普通笔记本能免费离线转写再叫我' },
];

export const STAGES = ['找切口', '做验证', '打磨中', '在等'];

/** 意愿：先看看（只关注）/ 想推进（默认）。 */
export const MODES = [
  { id: 'watch', label: '先看看', hint: '有相关的变化告诉我，不急着做' },
  { id: 'pursue', label: '想推进', hint: '优先找能帮我往前走一步的' },
];

/** 记忆：你的情况。规则：怎么替你选。投入单独一行，也算规则。 */
export const MEMORY_KINDS = [
  { id: 'background', label: '背景', placeholder: '比如：做了 6 年产品经理' },
  { id: 'card', label: '能力', placeholder: '比如：会用 Claude Code' },
  { id: 'resource', label: '资源', placeholder: '比如：认识两位诊所前台' },
];
export const RULE_KINDS = [
  { id: 'bottom_line', label: '底线', placeholder: '比如：不碰需要真人出镜的事', hint: '碰到就跳过' },
  { id: 'preference', label: '偏好', placeholder: '比如：更想要能一个人做完的', hint: '尽量照顾' },
  { id: 'stage_limit', label: '临时限制', placeholder: '比如：这个月只有周末有空', hint: '这阵子先避开' },
];
export const FACT_KINDS = [...MEMORY_KINDS, ...RULE_KINDS];
const RULE_IDS = new Set(RULE_KINDS.map((k) => k.id));
export const isRuleKind = (kind) => RULE_IDS.has(kind);

/** 硬 / 软 / 描述只在后端用，页面上不显示（保留给旧引用）。 */
export const STRENGTH = {
  hard: { label: '硬', hint: '直接排除' },
  soft: { label: '软', hint: '只降分' },
  desc: { label: '描述', hint: '用来写「为什么是你」' },
};

export const SOURCE = { said: '你说的', picked: '你点选的', inferred: '从拍板推测', imported: '导入', legacy: '旧档案', dialog: '小念对话', user: '你改的', migration: '旧档案', system: '小念' };

export const kindLabel = (kind) => FACT_KINDS.find((k) => k.id === kind)?.label || kind || '';
export const dirName = (id) => DIRECTIONS.find((d) => d.id === id)?.name || id;
export const modeOf = (intent) => (intent?.mode === 'watch' ? 'watch' : 'pursue');
export const modeLabel = (mode) => MODES.find((m) => m.id === mode)?.label || '';

/** 后端的记忆块；还没迁移好的旧数据返回 null，页面退回旧版。 */
export function memoryOf(server) {
  const m = server?.me?.memory;
  return m && Array.isArray(m.intents) && Array.isArray(m.facts) ? m : null;
}

export const activeIntents = (m) => (m?.intents || []).filter((i) => (i.state || 'active') === 'active' || i.state === 'paused');
export const activeFacts = (m) => (m?.facts || []).filter((f) => (f.state || 'active') === 'active');

const idNum = (id) => {
  const n = Number(String(id || '').replace(/^\D+/, ''));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};

/**
 * 目标的稳定次序：你指定的优先在最前；其余沿用后端创建顺序，推进排在关注之前，不因系统更新、删镜头或负反馈而跳动。
 * 返回 { current: 正在盯的, resting: 暂停或已完成的 }。
 */
export function goalGroups(m) {
  const list = activeIntents(m).slice().sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0) || Number(modeOf(a) === 'watch') - Number(modeOf(b) === 'watch'));
  const resting = (i) => i.state === 'paused' || i.completed === true;
  return { current: list.filter((i) => !resting(i)), resting: list.filter(resting) };
}

/** 你明确说了「这件优先」的那件；没说就不假装知道。 */
export const priorityGoal = (m) => goalGroups(m).current.find((i) => Number(i.priority) === 1) || null;

/** 在等却没写清等什么：还没开始盯。 */
export const waitingUnclear = (intent) => intent?.stage === '在等' && !String(intent?.waitingFor || '').trim();

/** 目标的一行状态：先看看 / 阶段 / 暂停 / 做成了。 */
export function goalStatus(intent) {
  if (intent?.completed) return { id: 'done', label: '做成了' };
  if (intent?.state === 'paused') return { id: 'paused', label: '先放一放' };
  if (modeOf(intent) === 'watch') return { id: 'watch', label: '先看看' };
  return intent?.stage ? { id: intent.stage === '在等' ? 'wait' : 'stage', label: intent.stage } : null;
}

/** 规则和记忆分开；规则里正在生效的限制（底线、临时限制）在前。 */
export function factGroups(m) {
  const order = { bottom_line: 0, stage_limit: 1, preference: 2, card: 0, resource: 1, background: 2 };
  const sort = (list) => list.slice().sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || idNum(a.id) - idNum(b.id));
  const facts = activeFacts(m);
  return { memory: sort(facts.filter((f) => !isRuleKind(f.kind))), rules: sort(facts.filter((f) => isRuleKind(f.kind))) };
}

/** 旧接口：事实按种类排好（规则在前）。 */
export function sortedFacts(m) {
  const { memory, rules } = factGroups(m);
  return [...rules, ...memory];
}

/** 方向格子：后端给开场白和数量，没给就用默认。 */
export function directionTiles(m) {
  const fromServer = new Map((m?.directions || []).map((d) => [d.id, d]));
  return DIRECTIONS.map((d) => {
    const s = fromServer.get(d.id) || {};
    const count = s.intentCount ?? activeIntents(m).filter((i) => (i.tags || []).includes(d.id)).length;
    return { ...d, ...s, name: s.name || d.name, intentCount: count };
  });
}

/** 'YYYY-MM-DD…' → '12 月 20 日'。 */
export function dayText(value) {
  const s = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return '';
  return `${Number(s.slice(5, 7))} 月 ${Number(s.slice(8, 10))} 日`;
}

/** 规则的作用范围与期限：只对某件事 / 到哪天。 */
export function factScope(fact, m) {
  const goal = fact?.intentId ? (m?.intents || []).find((i) => i.id === fact.intentId) : null;
  return {
    goalText: goal ? goal.text : fact?.intentId ? '一件已收起的事' : '',
    until: dayText(fact?.validUntil),
  };
}

const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** 投入的人话：0 和「还没说」不一样。 */
export function investParts(invest) {
  const h = numOrNull(invest?.hoursPerWeek);
  const b = numOrNull(invest?.budgetPerMonth);
  return {
    hours: h, budget: b,
    hoursText: h == null ? '' : h > 0 ? `每周约 ${h} 小时` : '这阵子腾不出时间',
    budgetText: b == null ? '' : b > 0 ? `每月 ${b} 元以内` : '只用免费的',
  };
}

export function investText(invest) {
  const p = investParts(invest);
  return [p.hoursText, p.budgetText].filter(Boolean).join(' · ');
}

/** 输入框的值 → 接口：空是「还不确定」（null），0 就是 0。 */
export function parseInvestInput(raw, max) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(n, max);
}

/** 草稿里「意愿 / 优先 / 阶段」只能在几个值里选，其余可以改字。 */
export const DRAFT_CHOICES = {
  意愿: MODES.map((m) => m.label),
  优先: ['这件优先', '取消优先'],
  阶段: STAGES,
};

/** 草稿里每一行给用户看的样子。label 后端已带上适用的目标。 */
export function draftRowView(row) {
  const label = row.label || row.field || kindLabel(row.kind);
  const isRemoval = row.kind === 'retire' || row.kind === 'forget' || row.field === '撤回' || row.field === '忘掉';
  const target = row.target?.text ? `「${row.target.text}」` : '';
  const text = isRemoval ? `${row.kind === 'forget' || row.field === '忘掉' ? '忘掉' : '不再适用'}${target}` : row.value;
  const choices = !isRemoval ? DRAFT_CHOICES[row.field] || null : null;
  return { label, text, isRemoval, choices };
}

const quote = (s, n = 18) => {
  const t = String(s || '').trim();
  return `「${t.length > n ? `${t.slice(0, n)}…` : t}」`;
};

/**
 * 确认前的一句话复述：记下这些后小念会怎么做。只用草稿本身，不多花一次模型。
 * rows 是勾选中的草稿行（已带用户改过的值）。
 */
export function draftSummary(rows) {
  const live = (rows || []).filter((r) => r && !(r.kind === 'retire' || r.kind === 'forget'));
  const goals = new Map();
  for (const r of live.filter((x) => x.kind === 'intent')) {
    const g = goals.get(r.id) || { text: r.target?.text || '', mode: null, first: false };
    if (r.field === '念头') g.text = r.value;
    if (r.field === '意愿') g.mode = r.value === '先看看' ? 'watch' : 'pursue';
    if (r.field === '优先' && r.value === '这件优先') g.first = true;
    goals.set(r.id, g);
  }
  const list = [...goals.values()].filter((g) => g.text);
  const push = list.filter((g) => g.mode !== 'watch').sort((a, b) => Number(b.first) - Number(a.first));
  const watch = list.filter((g) => g.mode === 'watch');
  const parts = [];
  if (push.length) parts.push(`先帮你找能推进${quote(push[0].text)}的办法`);
  if (watch.length) parts.push(`${quote(watch[0].text)}有相关的变化就告诉你`);
  const no = live.find((r) => r.field === '底线');
  if (no) parts.push(`${no.scopeName ? '只在' + quote(no.scopeName) + '中' : ''}按${quote(no.value, 14)}排除不合适的做法`);
  const limit = live.find((r) => r.field === '阶段性限制' || r.field === '临时限制');
  if (limit && parts.length < 3) parts.push(`这阵子照顾${quote(limit.value, 14)}`);
  if (!parts.length) return '';
  return `记下后，小念会${parts.join('，')}。`;
}

/** 对话还能不能继续：服务端给的 left 与状态。 */
export function chatState(chat) {
  if (!chat) return { open: false, asking: false, hasDraft: false, done: false, userSaid: false, options: [] };
  const done = Boolean(chat.status && chat.status !== 'open');
  // 追问中（open）也可能已经边问边记了几条：先攒着，聊完（drafted）再一起确认，期间照常回答追问。
  const collected = (chat.draft || []).length;
  const hasDraft = collected > 0 && done;
  // 开场选项即使没有追问字段（ask 为空）也能点。
  const options = !done ? (chat.options || []).filter(Boolean) : [];
  return { open: !done, asking: Boolean(chat.ask) && !done, hasDraft, collected: done ? 0 : collected, done, userSaid: (chat.messages || []).some((m) => m.role === 'user'), options };
}

/** 「还不知道」那一问要带给对话的焦点：念头缺口带 intentId，能力复核带 factId。 */
export function gapFocus(gap) {
  if (!gap) return null;
  return { key: gap.key, ...(gap.intentId ? { intentId: gap.intentId } : {}), ...(gap.factId ? { factId: gap.factId } : {}) };
}

/** 今日卡「为什么」里的一条记忆引用：用最新的记忆内容，找不到（已忘掉）就退回卡上存的原文。 */
export function whyRefItems(why, m) {
  if (!why) return [];
  const out = [];
  if (why.intentId || why.intentText) {
    const live = (m?.intents || []).find((i) => i.id === why.intentId);
    out.push({ type: 'intents', id: why.intentId || '', label: '目标', text: live?.text || why.intentText, gone: Boolean(m) && (!live || live.state === 'retired'), live });
  }
  for (const f of why.facts || []) {
    const live = (m?.facts || []).find((x) => x.id === f.id);
    out.push({ type: 'facts', id: f.id, label: live ? kindLabel(live.kind) : '记忆', text: live?.text || f.text, gone: Boolean(m) && (!live || Boolean(live.state && live.state !== 'active')), live });
  }
  return out.filter((r) => r.text);
}
