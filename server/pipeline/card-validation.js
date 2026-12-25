import { clip } from '../util.js';
import { memoryKey } from '../memory.js';

const labelKey = text => memoryKey(text).replace(/\s*[·:：]\s*(?:做(?=\p{Script=Han}))?/gu, '');
const waiting = intent => intent.stage === '在等';
const advancing = intent => intent.mode !== 'watch' && !waiting(intent);

export function cardRefs(choice, memory, context, { wait, goal, drafting = false } = {}) {
  const { slot, intentId } = choice;
  const visible = memory.intents.filter(intent => context.intentIds.includes(intent.id));
  const hasPursuit = memory.intents.some(intent => intent.mode !== 'watch');
  const isMainGoal = intent => hasPursuit ? advancing(intent) : !waiting(intent);
  const mainGoals = visible.filter(isMainGoal);
  let intent;
  if (wait?.intent_id) {
    // The wait itself is the reference. An unrelated explicit ID must never replace it.
    intent = memory.intents.find(row => row.id === wait.intent_id);
    if (!intent || (intentId && intentId !== intent.id)) return null;
  } else {
    intent = visible.find(row => row.id === intentId);
    if (slot === 'main' && intentId === undefined && !choice.verification) {
      // Old responses omitted the field. A unique goal or an unambiguous old label can recover it.
      const matching = mainGoals.filter(row => goal && labelKey(row.text) === labelKey(goal));
      const eligibleCount = memory.intents.filter(isMainGoal).length;
      if (matching.length === 1) [intent] = matching;
      else if (eligibleCount === 1) [intent] = mainGoals;
      else if (drafting && eligibleCount > 1 && memory.intents.every(row => row.source_type === 'legacy')) {
        // A legacy rank pick has no label. Let writing try to identify the goal from its label.
        return { intentId: '', intentText: '', facts: [], relation: 'direct', lens: '' };
      }
    }
    if (slot === 'main' && ((intent && !mainGoals.includes(intent)) || (!intent && (intentId || memory.intents.length)))) return null;
    if (slot === 'wild' && intent && waiting(intent)) return null;
  }
  const factIds = new Set(choice.factIds ?? []);
  const facts = memory.facts.filter(row => factIds.has(row.id) && context.factIds.includes(row.id) &&
    (!row.intent_id || row.intent_id === intent?.id)).map(({ id, text }) => ({ id, text }));
  const shown = context.lensRefs?.[intent?.id] ?? [];
  const lens = intent && JSON.parse(intent.lenses_json).find(row => !row.removed && row.weight >= 0.25 &&
    shown.includes(row.text) && memoryKey(row.text) === memoryKey(choice.lens));
  const relation = slot === 'wild' ? 'cross' : slot === 'awaken' ? 'awaken' : choice.relation ?? 'direct';
  return { intentId: intent?.id ?? '', intentText: intent?.text ?? '', facts, relation, lens: lens?.text ?? '' };
}

export function prioritizeMain(entries, memory, intentId) {
  const priority = new Set(memory.intents.filter(row => row.priority === 1 && advancing(row)).map(row => row.id));
  const first = entries.filter(entry => entry.slot === 'main' && priority.has(intentId(entry)));
  const selected = new Set(first);
  return [...first, ...entries.filter(entry => !selected.has(entry))];
}

export function groundedFit(fit, refs) {
  const known = new Set([refs.intentText, ...refs.facts.map(row => row.text)].filter(Boolean).map(memoryKey));
  return [...new Set(fit.filter(text => {
    const claim = memoryKey(text);
    return known.has(claim) || known.has(claim.replace(/^你\s*/u, ''));
  }))];
}

export function reportedRuleHits(hits, memory, keys, pickedIntents) {
  const hard = memory.facts.filter(fact => fact.strength === 'hard');
  const active = new Set(memory.intents.map(intent => intent.id));
  const blocked = new Map();
  for (const { shiftKey, wont, factId, intentId } of hits ?? []) {
    if (!keys.has(shiftKey) || blocked.has(shiftKey)) continue;
    const fact = hard.find(row => factId ? row.id === factId && (!wont || row.text === wont.trim()) : row.text === wont?.trim());
    const target = pickedIntents.get(shiftKey) ?? intentId;
    if (fact && (!fact.intent_id || (fact.intent_id === target && active.has(target)))) blocked.set(shiftKey, fact);
  }
  return blocked;
}

const protectedAction = /^(?:(?:本周|最近|暂时|这次|这件事|我|请|以后|任何情况都)\s*)*(?:绝对?不|一律不|不能|不得|别|不准|不想?(?:碰|做|搞)|不接受|不考虑|禁止|不)\s*/u;
const activity = /^(?:做|搞|进行|开展|尝试|从事)\s*/u;
const deniedUse = /^(?:使用|采用|依赖|用)\s*/u;

function prohibitedTerms(fact) {
  const parts = memoryKey(fact.text).split(/[，,、;；。]/u);
  return parts.flatMap(part => {
    const action = part.replace(protectedAction, '').trim();
    if (action === part && (fact.kind !== 'bottom_line' || /^(?:仅|只|必须|需要|希望|尽量|避免|不能|不|也|可|最)/u.test(part))) return [];
    const denied = action.replace(activity, '');
    const tool = deniedUse.test(denied);
    const term = denied.replace(deniedUse, '');
    return term.length >= 2 && term.length <= 22 ? [{ term, tool }] : [];
  });
}

function usesTerm(text, { term, tool }, prerequisite) {
  return memoryKey(text).split(/[，,、；;。！？!?\n]/u).some(clause => {
    const index = clause.indexOf(term);
    if (index < 0) return false;
    const before = clause.slice(0, index);
    const after = clause.slice(index + term.length);
    if (/(?:不|别|免|无须|无需|避免|拒绝|无需让你)[^。]{0,8}$/u.test(before) ||
      /^(?:也不用|可避免|非必需|不必|无需|并非必须|不是必需)/u.test(after)) return false;
    if (tool && !prerequisite && !/(?:用|借助|依赖|整理|上传|收集|提供|制作|生成|准备|提交|处理|启动|实测)[^。]{0,10}$/u.test(before) &&
      !/^(?:来|做|生成|转写|整理|文件|样本|原件)/u.test(after)) return false;
    // A topic or an audience named in a plan need not be something the user will do.
    return !/(?:研究|旁听|调研|回看|观看|复盘|分析|面向|供|给)(?:已发布的|已有的|一场)?$/u.test(before) &&
      !/^(?:行业|从业者|创作者|卖家|观众|用户|案例|资料|后的记录)/u.test(after);
  });
}

export function explicitRuleHit(card, refs, memory) {
  const actions = [card.title, card.yours, ...card.test.steps];
  return memory.facts.find(fact => fact.strength === 'hard' && (!fact.intent_id || fact.intent_id === refs.intentId) &&
    prohibitedTerms(fact).some(term => (card.verification?.prerequisites ?? []).some(text => usesTerm(text, term, true)) ||
      actions.some(text => usesTerm(text, term, false))));
}

const amount = '(?:\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百千]+|半)';
const range = `(?:\\s*[-~～至到—–]\\s*(${amount}))?`;
const hourPattern = new RegExp(`(${amount})${range}\\s*(?:个\\s*)?(小时|钟头|hours?\\b|hrs?\\b|h\\b|分钟|min(?:ute)?s?\\b)`, 'giu');
const yuanPattern = new RegExp(`(?:¥\\s*(${amount})(?:\\s*[-~～至到—–]\\s*¥?\\s*(${amount}))?\\s*([万千])?|(${amount})${range}\\s*(万元|千元|元|块钱|RMB\\b|CNY\\b))`, 'giu');
const digits = '〇一二三四五六七八九';
const estimate = value => Number.isFinite(value) && value >= 0 ? value : null;

function quantity(text) {
  if (/^\d/u.test(text)) return Number(text);
  if (text === '半') return 0.5;
  let value = 0;
  let digit = 0;
  for (const char of text) {
    const multiplier = { 十: 10, 百: 100, 千: 1000 }[char];
    if (multiplier) {
      value += (digit || 1) * multiplier;
      digit = 0;
    } else {
      digit = Math.max(0, digits.indexOf(char === '两' ? '二' : char));
    }
  }
  return value + digit;
}

function statedCosts(text) {
  const clean = text.normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?:\D|$))/gu, '');
  const amounts = (pattern, read) => [...clean.matchAll(pattern)].flatMap(match => {
    const prefix = clean.slice(0, match.index);
    // The optional upgrade or the case study's price can differ from this verification.
    if (/(?:可选|升级|正式做|参照案例|原价|正式版|后续|最多|至多|上限|不超过)[^。；，;,:：]{0,12}$/u.test(prefix)) return [];
    return [read(match)];
  });
  return {
    hours: amounts(hourPattern, ([, from, to = from, unit]) => Math.min(quantity(from), quantity(to)) /
      (/^(?:分钟|min)/iu.test(unit) ? 60 : 1)),
    yuan: amounts(yuanPattern, ([, yuanFrom, yuanTo, symbolUnit, unitFrom, unitTo, unit]) => {
      const from = yuanFrom ?? unitFrom;
      const multiplier = { 万: 10000, 万元: 10000, 千: 1000, 千元: 1000 }[symbolUnit ?? unit] ?? 1;
      return Math.min(quantity(from), quantity(yuanTo ?? unitTo ?? from)) * multiplier;
    }),
  };
}

export function verificationCost(card, { hoursPerWeek, budgetPerMonth }) {
  // A reference case's price isn't the price of the proposed test. Wait cards need no action now.
  if (card.suggest !== 'try') return null;
  const stated = statedCosts(card.cost);
  const hours = estimate(card.verification?.hours);
  const yuan = estimate(card.verification?.yuan);
  const free = /(?:^|[，,。；;：:\s])(?:完全免费|全程免费|免费|零费用|无需付费)(?:$|[，,。；;\s])/u.test(card.cost);
  if (hoursPerWeek != null && (hours > hoursPerWeek || stated.hours.some(value => value > hoursPerWeek))) return 'over_budget_time';
  if (budgetPerMonth != null && (yuan > budgetPerMonth || stated.yuan.some(value => value > budgetPerMonth))) return 'over_budget_money';
  if (hoursPerWeek === 0 && hours == null && (card.verification || !stated.hours.includes(0))) return 'over_budget_time';
  if (budgetPerMonth === 0 && yuan == null && (card.verification || (!stated.yuan.includes(0) && !free))) return 'cost_unknown';
  return null;
}

export function verificationCostText(card, capNote, budget) {
  const withBudget = text => {
    if (budget == null || (text.includes('预算') && [...text.matchAll(/(?:¥|￥)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元/gu)]
      .some(match => Number(match[1] ?? match[2]) === budget))) return text;
    return [text.replace(/[\s。；，,.;]+$/u, ''), '每月预算 ¥' + budget].filter(Boolean).join('，');
  };
  if (!card.verification || card.suggest !== 'try') {
    if (!/\$|美元|USD/iu.test(card.cost)) return withBudget(clip(card.cost, 160));
    const yuan = estimate(card.verification?.yuan);
    return withBudget(yuan == null ? '人民币费用待核实' : '约 ¥' + yuan);
  }
  const hours = estimate(card.verification.hours);
  const yuan = estimate(card.verification.yuan);
  return withBudget([hours == null ? '时间待核实' : `约 ${hours} 小时`,
    yuan == null ? '费用待核实' : yuan ? `约 ¥${yuan}` : '¥0', capNote].filter(Boolean).join('，'));
}
