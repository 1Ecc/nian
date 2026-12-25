import { injection, sensitive, filler, safeText, negativePreference } from './memory-text.js';
import { UserError } from './follow.js';
import { directionId, directions } from './memory-directions.js';
import { effectiveMemory, forgetMemory, intentStages, memoryKey, memoryRows, retireMemory, saveFact, saveIntent } from './memory.js';
import { updateInvestment } from './me-profile.js';
import { hasProfileText } from './profile-values.js';

export const intentFields = { 念头: 'text', 阶段: 'stage', 给谁: 'audience', 卡点: 'blocker', 在等: 'waitingFor', 标签: 'tags',
  意愿: 'mode', 优先: 'priority', 成功标准: 'success' };
const watchOnly = /先看|先关注|只(?:想|是|是想)?看|暂不做|先不做|还不打算|留意|关注|跟踪/u;
const selectValue = {
  意愿: { 先看看: 'watch', 想推进: 'pursue' },
  优先: { 这件优先: 1, 取消优先: 0 },
};
export const factFields = { 背景: 'background', 手里的牌: 'card', 资源: 'resource', 偏好: 'preference', 底线: 'bottom_line', 阶段性限制: 'stage_limit' };
const investFields = { 每周小时: 'hoursPerWeek', 每月元: 'budgetPerMonth' };
export const focusFields = { intent: '念头', stage: '阶段', audience: '给谁', blocker: '卡点', waitingFor: '在等',
  resource: '资源', invest: '每周小时', hoursPerWeek: '每周小时', budgetPerMonth: '每月元', bottom_line: '底线', fact: '指代' };
const typeOf = field => Object.hasOwn(intentFields, field) ? 'intent' : Object.hasOwn(factFields, field) ? 'fact'
  : Object.hasOwn(investFields, field) ? 'invest' : field === '撤回' ? 'retire' : field === '忘掉' ? 'forget' : null;
const askFields = new Set([...Object.keys(intentFields), ...Object.keys(factFields), ...Object.keys(investFields), '指代']);
const directionNames = new Map(directions.map(d => [d.name, d.id]));
const temp = /^\+[1-9]\d{0,3}$/u;
const thirdParty = /(?:^|[，。；、\n])\s*(?:我(?:的)?(?:朋友|同事|家人|伴侣|同学)|(?:一个|有个)?(?:朋友|同事)|他|她)(?:想|要|打算|是|做|不想|绝不|不会)/u;
const hypothetical = /(?:如果|假如|假设|比如说|举个例子).{0,24}(?:我|本人)|(?:就好了|只是举例)/u;
const capabilities = /(?:不会|不懂|不擅长|没(?:有)?学过|没(?:有)?做过|未做过|做不来|没(?:有)?[^。！？]{0,16}经验|(?:从未|尚未|从来没)(?:做|学))/u;
const temporary = /(?:最近|暂时|现阶段|这段时间|目前|现在|才有空|之前|以前|年底前|[月日号]前|这次)/u;
const refusal = /^(?:我)?(?:绝对|绝|坚决)?不想?(?:做|碰|搞).{1,60}$/u;
const freeBudget = text => !/这次|一次性|单次|或|也可以|不想用免费|不免费/u.test(text) &&
  /(?:^(?:我)?免费(?:的)?$|(?:只|尽量|最好)(?:做|用|选|接受)免费|不花钱|预算\s*(?:最好|尽量)?(?:是|为)?\s*(?:0(?![.\d])|零))/u.test(text);
const absolute = /(?:绝不|绝对不|坚决不|从不|一律不|不想?(?:碰|做|搞)|不接受|不能碰|拒绝|必须|底线|只(?:能|做|用|接受))/u;
const unknown = /^(?:还|暂时|目前|我|也|真|真是|先)?(?:不知道|不清楚|没想好|还没想|说不清|不确定|不了解)(?:.*)?$/u;
const placeholder = /^(?:未知|待定|不详|unknown|null|n\/a|无|没有|暂无|没有限制|不限|不碰(?:无|暂无|没有))$/iu;
const stopAsking = /^(?:(?:就|那就)?先这样|不用问了|别问了|不想聊了|到这吧|就这些)[。！!\s]*$/u;
export const cancelMessage = /^(?:(?:这次|本次)(?:先)?(?:不用|不要|别)记(?:了)?|(?:不用|不要|别)记这次(?:说的(?:了)?)?|(?:请)?取消(?:这次|本次)?(?:记录|对话)?)[。！!\s]*$/u;
const genericLens = /^(?:最新)?(?:ai|人工智能|科技|技术|行业)(?:的)?(?:新进展|进展|动态|趋势|新技术|新工具|新应用)$/iu;
const normalize = s => memoryKey(s).replace(/[\s\p{P}]/gu, '');
const fail = message => { throw new UserError(message, 400); };
const concrete = value => hasProfileText(value) && !filler(value) && !placeholder.test(memoryKey(value)) && !unknown.test(memoryKey(value));
export const noMoreQuestions = message => stopAsking.test(message) || unknown.test(memoryKey(message));
export const inferenceHasText = value => !value || (concrete(value) && !injection.test(value) && !sensitive.test(value));

function evidenceClause(content, quote) {
  const at = content.indexOf(quote);
  const before = content.slice(0, at).split(/[。！？；\n]/u).at(-1);
  return before + content.slice(at).split(/[。！？；\n]/u)[0];
}

function explicitTarget(row, message, focus) {
  return focus?.intentId === row.id || focus?.factId === row.id ||
    message.match(/\b[if]\d+\b/gu)?.includes(row.id) || (row.text && message.includes(row.text));
}

function chineseNumber(text) {
  if (/^\d+(?:\.\d+)?$/u.test(text)) return Number(text);
  const digits = '零一二三四五六七八九';
  const s = text.replaceAll('两', '二').replaceAll('〇', '零');
  let sum = 0;
  let n = 0;
  for (const ch of s) {
    if (digits.includes(ch)) n = digits.indexOf(ch);
    else if ('十百千'.includes(ch)) { sum += (n || 1) * [10, 100, 1000]['十百千'.indexOf(ch)]; n = 0; }
    else return NaN;
  }
  return sum + n;
}

const numberPart = /\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千]+/gu;
function numbersIn(text) {
  return (text.normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?!\d))/gu, '').match(numberPart) ?? []).map(chineseNumber);
}

export function numericValue(field, value, quote) {
  const hours = field === '每周小时';
  const max = hours ? 80 : 100000;
  const clean = String(value).trim().normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?!\d))/gu, '');
  const match = /^(\d+(?:\.\d+)?)(?:\s*(?:到|至|~|－|–|-)\s*(\d+(?:\.\d+)?))?$/u.exec(clean);
  if (!match) fail('投入需要明确的数字或范围');
  const expected = match.slice(1).filter(Boolean).map(Number);
  if (expected.some(n => n < 0 || n > max) || (expected.length === 2 && expected[1] <= expected[0])) fail('投入超出可用范围');
  if (quote != null) {
    const free = !hours && freeBudget(quote);
    const recurring = hours ? /(?:每|一|按)(?:周|星期|礼拜)|周投入|\/周/u : /(?:每|一|按)(?:个)?月|月预算|\/月/u;
    const range = /(?:\d|[零一二两三四五六七八九十百千])\s*(?:到|至|~|～|—|－|–|-)\s*(?:\d|[零一二两三四五六七八九十百千])/u.test(quote);
    const periodic = quote.replace(/(?<=\d),(?=\d{3}(?!\d))/gu, '').split(/[，,；;、]/u)
      .filter(clause => recurring.test(clause) && !/这次|一次性|单次/u.test(clause));
    if (/几十|几百|几千|碎片时间/u.test(quote)) fail('投入只有大致描述，请保留文字限制，不要猜数字');
    const stated = numbersIn(periodic.join('，'));
    if (/(?:负|[-−])\s*\d/u.test(quote) && expected.length === 1 && !range) fail('投入不能是负数');
    if ((expected.length === 2) !== range || (!expected.every(n => stated.includes(n)) &&
        !(free && expected[0] === 0 && !/这次|一次性|单次/u.test(quote)))) fail('投入与原话不符');
  }
  return expected.length === 2 ? expected.join('–') : String(expected[0]);
}

function deadline(quote, day) {
  if (/(?:年底|年末|年终)(?:前|为止|以前|之前)/u.test(quote)) return (Number(day.slice(0, 4)) + Number(quote.includes('明年'))) + '-12-31';
  const date = /(?:(\d{4})[-年])?(\d{1,2})[-月](\d{1,2})(?:日|号)?(?:以?前|为止|结束)/u.exec(quote)
    ?? /(?:到|截至|截止)(?:(\d{4})[-年])?(\d{1,2})[-月](\d{1,2})(?:日|号)?/u.exec(quote);
  if (!date) return null;
  const value = [date[1] || day.slice(0, 4), date[2].padStart(2, '0'), date[3].padStart(2, '0')].join('-');
  const at = new Date(value);
  if (!Number.isFinite(+at) || at.toISOString().slice(0, 10) !== value) fail('期限不是有效日期');
  return value;
}

function checkedValue(field, value, quote, day, direction) {
  if (value.length > 300 || !safeText(value)) fail('草稿包含不能记录的内容');
  if (Object.hasOwn(selectValue, field) && !Object.hasOwn(selectValue[field], value)) fail('请选择有效的意愿或优先级');
  if (quote && field === '优先') {
    const cancel = /取消优先|不再优先|不用优先|别优先|不优先/u.test(quote);
    if (value === '取消优先' ? !cancel : cancel || !/优先|重点|最重要|先做|主攻|首要/u.test(quote)) fail('不能代替用户确定优先级');
  }
  if (quote && field === '意愿' && (value === '先看看' ? !watchOnly.test(quote) :
    !/想用|想做|推进|准备做|正在做|打算做|计划做|开始做|动手|先做|要做|决定做/u.test(quote) || watchOnly.test(quote))) fail('意愿与原话不符');
  if (quote && field === '成功标准' && numbersIn(value).some(n => !numbersIn(quote).includes(n))) fail('成功标准里的数字必须来自用户');
  if (field === '阶段' && !intentStages.includes(value)) fail('未知的念头阶段');
  if (field === '标签') {
    const tags = value.split(/[、,，]/u).map(v => v.trim());
    if (tags.length > 5 || tags.some(tag => !directionNames.has(tag))) fail('未知的方向标签');
    return { value: [...new Set(tags)].join('、') };
  }
  if (typeOf(field) === 'invest') return { value: numericValue(field, value, quote) };
  if (quote != null && Object.hasOwn(factFields, field) && field !== '阶段性限制' &&
      capabilities.test(quote) && capabilities.test(value)) fail('能力限制应写为阶段性限制');
  if (field === '底线' && quote != null && (!absolute.test(quote) || capabilities.test(quote) || temporary.test(quote) ||
      /(?:不太想|只是偏好|不是底线|没有底线)/u.test(quote))) fail('原话没有明确的硬底线');
  if (field === '偏好' && quote != null && /(?:绝不|绝对不|坚决不)/u.test(quote)) fail('原话是明确的底线');
  if (field === '给谁' && quote != null && /(?:认识|接触到|能问到|请教).{0,40}(?:护士|医生|朋友|同事|用户|客户)/u.test(quote) &&
      !/(?:给|服务|帮|用的人).{0,12}(?:是|做|用|护士|医生|客户)/u.test(quote)) fail('能联系的人不能当作目标用户');
  if (field === '背景' && quote != null && /(?:想做|兴趣|感兴趣|想试|希望做)/u.test(quote) &&
      !(/(?:兴趣|喜欢|爱好|关注|偏好|更想)/u.test(value) && quote.includes(value)) &&
      !/(?:我是|我在|从事|做过|担任|本职)/u.test(quote)) fail('兴趣和想法不能当作职业');
  if (field === '阶段' && quote != null && !quote.includes(value) && !(direction === 'far' && value === '在等') &&
      !({ 找切口: /刚(?:想|开始)|没开始|切入/u, 做验证: /验证|试做|原型|测试/u, 打磨中: /打磨|优化|已经(?:发布|上线)/u, 在等: /暂时|等|搁/u }[value]).test(quote)) fail('原话没有明确阶段');
  if (field === '阶段性限制') return { value, capability: capabilities.test(quote ?? value), validUntil: deadline(quote ?? value, day) };
  return { value };
}

function checkLenses(groups, rows, intents, facts) {
  const lenses = [];
  const seen = new Set();
  const hardFor = id => facts.filter(f => (!f.intent_id || f.intent_id === id) && f.strength === 'hard' && !rows.some(r => r.id === f.id)).map(f => f.text)
    .concat(rows.filter(r => (!r.scope || r.scope === id) && r.kind === 'fact' && r.strength === 'hard').map(r => r.value))
    .map(text => normalize(text.replace(/^(?:我)?(?:绝对|绝|坚决)?(?:不想?(?:碰|做|搞)|不想|不能碰|不考虑|不接受|不)/u, '').replace(/(?:的(?:项目|东西|内容|事情))$/u, '')));
  for (const group of groups) {
    const old = intents.get(group.id);
    const hard = hardFor(group.id);
    if (seen.has(group.id) || !rows.some(r => r.id === group.id && r.kind === 'intent' && r.field !== '标签')) continue;
    if (group.items.length < 3 || group.items.length > 6) continue;
    const removed = new Set(JSON.parse(old?.lenses_json ?? '[]').filter(l => l.removed).map(l => normalize(l.text)));
    const distinct = new Map();
    for (const text of group.items.map(s => s.trim())) {
      const key = normalize(text);
      if (text.length < 4 || text.length > 32 || !concrete(text) || genericLens.test(key) || injection.test(text) ||
        sensitive.test(text) || removed.has(key) || hard.some(term => term.length >= 2 && key.includes(term) &&
          !key.includes('不' + term) && !key.includes('免' + term) && !key.includes('无需' + term))) continue;
      distinct.set(key, text);
    }
    if (distinct.size >= 3) {
      seen.add(group.id);
      lenses.push({ id: group.id, items: [...distinct.values()] });
    }
  }
  return lenses;
}

export function validateTurn(out, { db, day, scene, direction, focus, messages, left, asked, rejected, importText, draft: previous = [], lenses: oldLenses = [] }) {
  const reply = out.reply.trim();
  const ask = out.ask.trim();
  const options = out.options.map(s => s.trim()).filter(s => s && s.length <= 80).slice(0, 3);
  if (!reply || reply.length > 1000) fail('reply 需要 1 至 1000 字，请压缩成一句话');
  out = { ...out, draft: out.draft.slice(0, 30), lenses: out.lenses.slice(0, 10) };
  const users = new Map(messages.filter(m => m.role === 'user').map(m => [m.id, m.content]));
  const latest = [...users.values()].at(-1) ?? '';
  if (cancelMessage.test(latest) && scene !== 'import') return { reply: '好，这次不用记。', cancelled: true, ask: '', options: [], draft: [], lenses: [] };
  let issue;
  if (ask) {
    if (!left || noMoreQuestions(latest)) issue = '追问次数已用完或用户已收尾，请清空 ask 和 options，改用陈述句';
    else if (!askFields.has(ask) || asked.includes(ask)) issue = 'ask 必须是还没问过的字段名，请换字段或收尾';
    else if ((reply.match(/[?？]/gu) ?? []).length > 1) issue = 'reply 只问一个问题，请删掉多余问句';
    else if (focus && ['gap', 'empty'].includes(scene) && ask !== focus.field && ask !== '指代') issue = '只可追问指定缺口或指代，请修改 ask';
  } else if (options.length || /[？?]\s*$/u.test(reply)) issue = '收尾不能追问，请清空 options 并改用陈述句';
  const effective = effectiveMemory(db, day);
  const intents = new Map(memoryRows(db, 'intent').map(i => [i.id, i]));
  const facts = new Map(memoryRows(db, 'fact').map(f => [f.id, f]));
  const reviewFactId = focus?.key === 'capability_review' ? focus.factId : null;
  const draft = [];
  const aliases = new Map();
  const dropped = [];
  const used = new Set([...previous, ...out.draft].map(r => r.id));
  let next = 1;
  const allocate = () => {
    while (used.has('+' + next)) next++;
    const id = '+' + next++;
    used.add(id);
    return id;
  };
  const monthlyAmount = /(?:每月|月预算|预算)[^，。；]{0,10}[1-9]\d*\s*(?:元|块|以内|左右|$)/u;
  for (const r of out.draft) {
    if (r.field !== '偏好' || !temp.test(r.id)) continue;
    const source = users.get(r.source) ?? '';
    if (scene === 'first' && !r.scope && freeBudget(r.quote) && !monthlyAmount.test(source) &&
        source.split(/[，,。；;！!？?\n]/u).some(part => part.includes(r.quote) && freeBudget(part.trim()))) {
      r.field = '每月元';
      r.value = '0';
    } else if (scene === 'first' && refusal.test(r.quote)) {
      r.field = '底线';
      r.value = r.quote;
    } else if (negativePreference.test(r.quote)) {
      if (!negativePreference.test(r.value)) r.value = r.quote;
    } else if (!/绝不|绝对不|坚决不/u.test(r.quote)) {
      r.field = '背景';
      r.value = r.quote;
    }
  }
  // 首次认识中明确且独立的底线，即使模型漏提也交给用户确认，仍经过下方证据校验。
  if (scene === 'first' && !injection.test(latest) && !thirdParty.test(latest) && !hypothetical.test(latest)) {
    for (const quote of latest.split(/[，,。；;！!？?\n]/u).map(s => s.trim())) {
      if (/但是|如果|除非|比如|可能|暂时|不代表/u.test(quote)) continue;
      if (freeBudget(quote) && !out.draft.some(r => r.field === '每月元') && !monthlyAmount.test(latest)) {
        out.draft.push({ id: allocate(), source: [...users.keys()].at(-1), field: '每月元', value: '0', quote });
      }
      if (!refusal.test(quote)) continue;
      if ([...previous, ...out.draft].some(r => r.field === '底线' && (r.quote.includes(quote) || quote.includes(r.quote)))) continue;
      out.draft.push({ id: allocate(), source: [...users.keys()].at(-1), field: '底线', value: quote, quote });
    }
  }
  const intentIds = new Set([...previous, ...out.draft].filter(r => typeOf(r.field) === 'intent').map(r => r.id));
  const intentKey = value => normalize(value).replace(/^(?:最近|我|想|做|个|一)+/u, '');
  const existing = new Map(effective.intents.map(r => [intentKey(r.text), r.id]));
  for (const r of previous) if (r.field === '念头') existing.set(intentKey(r.value), r.id);
  for (const row of out.draft.filter(r => r.field === '念头' && temp.test(r.id) && concrete(r.value))) {
    const key = intentKey(row.value);
    const duplicate = existing.get(key);
    if (duplicate && duplicate !== row.id) aliases.set(row.id, duplicate);
    else existing.set(key, row.id);
  }
  for (const input of out.draft) {
    try {
      const field = input.field;
      const kind = typeOf(field);
      const action = kind === 'forget' || kind === 'retire';
      if (!kind) fail('未知的草稿字段，请使用规定的字段名');
      let id = aliases.get(input.id) ?? input.id;
      if (temp.test(input.id) && kind !== 'intent' && (intentIds.has(input.id) || draft.some(r => r.id === id))) id = allocate();
      const target = intents.get(id) ?? facts.get(id);
      const targetType = intents.has(id) ? 'intent' : 'fact';
      const value = input.value.trim();
      if (!action && !concrete(value)) continue;
      const message = users.get(input.source);
      if (!message || (kind === 'forget' ? input.quote !== '' : (!input.quote.trim() || !message.includes(input.quote)))) fail('引文必须来自本段用户连续原话');
      const quote = input.quote;
      if (filler(message) || filler(quote)) continue;
      const clause = quote ? evidenceClause(message, quote) : message;
      if (quote.length > 300 || injection.test(clause) || sensitive.test(quote) || thirdParty.test(clause) || hypothetical.test(clause)) fail('这段资料不能作为本人的记忆证据');
      const rechecked = reviewFactId === id && /(?:已经|现在)(?:会|能|可以|学会)|不再适用/u.test(quote) &&
        !/(?:还|仍然|现在)(?:不会|不能|不懂)|不确定|[?？]/u.test(clause);
      if (action) {
        if (!target || !explicitTarget(target, message, focus) || scene === 'import' ||
          (kind === 'forget' ? !/(?:忘掉|忘记|彻底删|永久删|清除)/u.test(message) : !rechecked &&
            !/(?:撤回|撤销|搁着|搁置|先放|收起|不(?:想|再)?做|停|取消|不用了|删掉|作废)/u.test(quote))) fail('请明确要处理的记忆');
        if (value && (targetType === 'fact' ? factFields[value] !== target.kind : !['阶段', '给谁', '卡点', '在等', '标签', '成功标准'].includes(value))) fail('不能处理该字段');
      } else if ((target && (kind !== targetType || ['retired', 'superseded'].includes(target.state))) ||
          (!target && !temp.test(id))) fail('草稿 ID 与字段不匹配');
      if (focus && scene === 'edit' && (focus.intentId || focus.factId) && id !== (focus.intentId || focus.factId)) fail('只能纠正指定的记忆');
      if (reviewFactId && (id !== reviewFactId || (!action && field !== '阶段性限制'))) fail('只能复核指定的能力限制');
      if (!reviewFactId && focus && ['gap', 'empty'].includes(scene) && (field !== focus.field ||
          (kind === 'intent' && focus.field !== '念头' && id !== focus.intentId))) fail('只能补指定的缺口');
      if (kind === 'fact' && rejected.some(text => memoryKey(text) === memoryKey(value))) continue;
      const parsed = action ? { value } : checkedValue(field, value, quote, day, direction);
      const scope = input.scope ? (aliases.get(input.scope) ?? input.scope) :
        (target?.intent_id || (field === '资源' && focus?.intentId) || '');
      if (input.scope && (kind !== 'fact' || (target && target.intent_id !== scope))) fail('只能为新事实指定适用目标');
      if (scope && !action) {
        const owner = effective.intents.find(i => i.id === scope);
        const creating = temp.test(scope) && [...previous, ...out.draft].find(r => r.id === scope && r.field === '念头' && concrete(r.value));
        if (!owner && !creating) fail('找不到这条规则所适用的目标');
        parsed.scope = scope;
        parsed.scopeName = owner?.text ?? creating.value;
      }
      const intentColumn = field === '在等' ? 'waiting_for' : intentFields[field];
      if (kind === 'intent' && target && field !== '标签' && (Object.hasOwn(selectValue, field)
        ? target[intentColumn] === selectValue[field][value]
        : memoryKey(target[intentColumn]) === memoryKey(value) || (field === '念头' && aliases.has(input.id)))) continue;
      if (kind === 'fact' && !target && effective.facts.some(f => f.kind === factFields[field] && (f.intent_id || '') === scope && memoryKey(f.text) === memoryKey(value))) continue;
      if (kind === 'fact' && !target && draft.some(r => !r.target && r.field === field && (r.scope || '') === scope && memoryKey(r.value) === memoryKey(value))) continue;
      const strength = kind === 'invest' || field === '底线' || (field === '阶段性限制' && parsed.validUntil && !parsed.capability)
        ? 'hard' : field === '偏好' || field === '阶段性限制' ? 'soft' : 'desc';
      const found = draft.find(r => (r.id === id && r.field === field) || (kind === 'invest' && r.field === field));
      if (found) {
        if (found.value !== parsed.value) fail('同一字段有互相冲突的草稿');
        continue;
      }
      draft.push({ ...input, id, ...parsed, kind, strength, label: parsed.scopeName ? field + ' · ' + parsed.scopeName : action && value ? field + value : field,
        ...(target && { target: { type: targetType, id, text: target.text } }),
      });
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      dropped.push(err.message);
    }
  }
  for (const old of previous) {
    if (draft.some(r => r.field === old.field && ((r.id === old.id && (r.kind !== 'fact' || r.target || r.source === old.source)) || r.kind === 'invest' ||
        (r.kind === 'fact' && r.value === old.value && r.scope === old.scope)))) continue;
    draft.push(old.kind !== 'intent' && temp.test(old.id) && draft.some(r => r.id === old.id) ? { ...old, id: allocate() } : old);
  }
  let priority = false;
  const owners = new Set(draft.filter(r => r.field === '念头').map(r => r.id));
  const kinds = new Map();
  for (const r of [...draft]) {
    let error;
    if ((r.kind === 'intent' && temp.test(r.id) && !owners.has(r.id)) || (temp.test(r.scope) && !owners.has(r.scope))) error = '新念头缺少正文，请提供同 ID 的念头行';
    else if (kinds.has(r.id) && (r.kind !== 'intent' || kinds.get(r.id) !== 'intent')) error = '操作冲突，请每条操作使用独立 ID';
    else if (r.field === '优先' && r.value === '这件优先') {
      if (priority) error = '一次只能优先一件事';
      priority = true;
    }
    if (error) {
      dropped.push(error);
      draft.splice(draft.indexOf(r), 1);
    } else kinds.set(r.id, r.kind);
  }
  if (dropped.length) {
    console.warn('对话草稿已略过不合格行', dropped);
    if (!draft.length && !ask) issue ??= dropped[0] + '，请按连续原话修正，无法核实就省略该行';
  }
  for (const [id, rows] of Map.groupBy(draft, r => r.id)) {
    const main = rows.find(r => r.field === '念头');
    if (main && temp.test(id) && watchOnly.test(main.quote) && !rows.some(r => r.field === '意愿')) {
      draft.push({ ...main, field: '意愿', label: '意愿', value: '先看看', defaulted: true });
    }
    if (direction === 'far' && temp.test(id) && rows[0].kind === 'intent' && !rows.some(r => r.field === '阶段')) {
      draft.push({ ...rows.find(r => r.field === '念头'), field: '阶段', label: '阶段', value: '在等', defaulted: true });
    }
  }
  const names = new Map(draft.filter(r => r.field === '念头').map(r => [r.id, r.value]));
  for (const item of draft) {
    if (item.kind !== 'intent' || item.field === '念头') continue;
    const name = names.get(item.id) ?? item.target?.text;
    if (name) item.label = item.field + ' · ' + name;
  }
  const lenses = checkLenses([...out.lenses.map(l => ({ ...l, id: aliases.get(l.id) ?? l.id })), ...oldLenses], draft, intents, effective.facts);
  const safeReply = importText ? '整理好了，看看哪些值得记下。' :
    draft.some(r => r.kind === 'forget') ? '请单独确认要忘掉的记忆。' : reply;
  return { issue, reply: safeReply, ask, options, draft, lenses };
}

export function editableRow(row, value, day, direction) {
  if (['forget', 'retire'].includes(row.kind)) fail('这项操作不能修改');
  if (!concrete(value) || (injection.test(value) || sensitive.test(value))) fail('请输入具体的记忆内容');
  const edit = checkedValue(row.field, value.trim(), null, day, direction);
  return { ...row, ...edit };
}

export function applyDraft(db, session, rows, groups, day) {
  const affected = new Set(rows.filter(r => r.kind === 'intent' && r.field !== '标签').map(r => r.id));
  if (groups.length) {
    const memory = effectiveMemory(db, day);
    groups = checkLenses(groups.filter(l => affected.has(l.id)), rows, new Map(memory.intents.map(i => [i.id, i])), memory.facts);
  }
  const picked = source => {
    const index = session.messages.findIndex(m => m.id === source);
    return index > 0 && session.messages[index - 1].options?.includes(session.messages[index].content);
  };
  const refsFor = rows => rows.map(r => ({
    sessionId: session.id, round: session.round, messageId: r.source, field: r.field,
    ...(picked(r.source) && { picked: true }),
    ...(session.scene === 'import' && r.quote ? { quote: r.quote } : {}),
  }));
  const metaFor = rows => {
    const refs = refsFor(rows);
    const sourceType = session.scene === 'import' ? 'imported' : refs.every(r => r.picked) ? 'picked' : 'said';
    return { by: 'dialog', sourceType, refs, evidence: refs, day };
  };
  // 规则可能写在新目标前面。先把临时 ID 映射到真实 ID，避免取消目标却将局部规则存为全局。
  const created = new Map();
  const ordered = rows.toSorted((a, b) => Number(b.kind === 'intent') - Number(a.kind === 'intent'));
  for (const [id, matched] of Map.groupBy(ordered, r => r.id)) {
    const [row] = matched;
    const meta = metaFor(matched);
    const target = row.target;
    if (row.kind === 'intent') {
      const patch = Object.fromEntries(matched.map(r => [intentFields[r.field], r.field === '标签'
        ? r.value.split('、').map(name => directionNames.get(name)) : selectValue[r.field]?.[r.value] ?? r.value]));
      if (!target && !patch.text) continue;
      if (!target && session.direction && !patch.tags) patch.tags = [directionId(session.direction)];
      if (!target && session.scene === 'first' && !patch.tags?.length) {
        patch.tags = [/学习|学会|掌握|练习/u.test(patch.text) ? 'learn' : /工作|求职|简历|转行/u.test(patch.text) ? 'career'
          : /效率|自动化|省时|帮我/u.test(patch.text) ? 'tools' : /以后|将来|远期/u.test(patch.text) ? 'far' : 'works'];
      }
      if (!target && session.direction === 'far' && !patch.stage) patch.stage = '在等';
      const old = target && memoryRows(db, 'intent').find(i => i.id === id);
      const group = groups.find(l => l.id === id);
      // A lens group was generated from the complete, unedited intent draft.
      const complete = session.draft.filter(r => r.id === id && r.kind === 'intent' && r.field !== '标签');
      if (group && complete.every(r => matched.some(m => m.field === r.field && m.value === r.value))) {
        const previous = JSON.parse(old?.lenses_json ?? '[]');
        const byText = new Map(previous.map(l => [normalize(l.text), l]));
        const lenses = group.items.map(text => byText.get(normalize(text)) ?? { text, weight: 1, removed: false, source: 'generated' });
        patch.lenses = [...lenses, ...previous.filter(l => (l.removed || l.weight < 1) && !lenses.includes(l))];
      }
      if (patch.priority && (patch.mode ?? old?.mode) === 'watch') fail('先把这件事改为想推进，再设为优先');
      created.set(id, saveIntent(db, target ? id : null, patch, meta).id);
    } else if (row.kind === 'fact') {
      const scope = row.scope || (!target && row.field === '资源' && session.focus?.intentId);
      if (scope && temp.test(scope) && !created.has(scope)) fail('请一起保留适用目标，或取消这条规则');
      saveFact(db, target ? id : null, { kind: factFields[row.field], text: row.value,
        ...(scope && { intentId: created.get(scope) ?? scope }),
        ...(row.field === '阶段性限制' && { validUntil: row.validUntil, capability: row.capability, softLimit: !row.validUntil }) }, meta);
    } else if (row.kind === 'invest') {
      if (row.value.includes('–')) {
        const text = row.field === '每周小时' ? `每周可投入 ${row.value} 小时` : `每月预算 ${row.value} 元`;
        saveFact(db, null, { kind: 'stage_limit', text, softLimit: true }, meta);
      } else updateInvestment(db, { [investFields[row.field]]: Number(row.value) }, { ...meta, clearDays: true });
    } else if (row.value && target.type === 'intent') {
      if (row.kind === 'forget') forgetMemory(db, target.type, id, { field: intentFields[row.value] });
      else saveIntent(db, id, { [intentFields[row.value]]: row.value === '标签' ? [] : null }, meta);
    } else if (row.kind === 'forget') forgetMemory(db, target.type, id);
    else retireMemory(db, target.type, id, meta);
  }
}

export function canAutoCommit(db, session, out, day) {
  if (out.ask || !['gap', 'empty'].includes(session.scene) || out.draft.length !== 1) return false;
  const [row] = out.draft;
  if (out.lenses.length || !session.focus) return false;
  if (row.field === '资源' && !row.target) {
    if (effectiveMemory(db, day).facts.some(f => f.kind === 'resource' && f.intent_id === (session.focus.intentId ?? null))) return false;
  } else {
    if (row.kind !== 'intent' || !row.target || !['给谁', '卡点', '阶段', '在等'].includes(row.field)) return false;
    const raw = memoryRows(db, 'intent').find(i => i.id === row.id && i.state === 'active' && !i.completed);
    const key = row.field === '在等' ? 'waiting_for' : intentFields[row.field];
    if (!raw || raw[key]) return false;
  }
  const user = session.messages.find(m => m.id === row.source);
  if (user?.id !== session.messages.findLast(m => m.role === 'user')?.id) return false;
  const text = user.content.trim();
  return text.length <= 48 && !/(?:可能|也许|或者|还是|不过|但是|不确定|不知道|没想|比如|如果|也行|也可以|[?？、，,；;\/])/u.test(text) &&
    memoryKey(text) === memoryKey(row.quote) && memoryKey(row.quote) === memoryKey(row.value);
}
