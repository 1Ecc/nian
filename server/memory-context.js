import { effectiveMemory, memoryFingerprint } from './memory.js';
import { goalProgress } from './goal-progress.js';
export { cardRefs as validateCardRefs } from './pipeline/card-validation.js';
import { clip } from './util.js';
import { calibrationContext, calibrationSamples, effectiveLensWeight, inferredLensFactors, lensAdjustment } from './calibration.js';

const CACHE = 'memory_decision_context';
const budgetCost = text => Array.from(text).reduce((n, c) => n + (c.charCodeAt(0) > 127 ? 1 : 0.35), 0);
const limitLabel = fact => fact.kind === 'stage_limit'
  ? [fact.valid_until && `到期 ${fact.valid_until}`, fact.review_at && `复核 ${fact.review_at.slice(0, 10)}`].filter(Boolean).join('，') : '';

function compile(memory, samples, progress) {
  const { invest, intents } = memory;
  const active = new Set(intents.map(i => i.id));
  const facts = memory.facts.filter(f => !f.intent_id || active.has(f.intent_id));
  const inferred = inferredLensFactors(facts);
  const stake = [
    invest.hoursPerWeek != null ? `每周能投入 ${invest.hoursPerWeek} 小时` : '每周能投入的时间未知',
    invest.budgetPerMonth != null ? `每月愿意花 ¥${invest.budgetPerMonth}` : '每月预算未知',
  ].join('；');
  const sections = { 念头: [], 可用条件: [], '必须满足（硬限制）': [], '倾向（软限制）': [] };
  const factIds = [];
  const intentIds = [];
  const lensRefs = {};
  const row = f => `${f.id} ${f.text}${limitLabel(f) ? `（${limitLabel(f)}）` : ''}${f.intent_id ? ` [仅用于 ${f.intent_id}]` : ''}`;
  const calibration = calibrationContext(samples);
  let remaining = 1130 - budgetCost(stake) - budgetCost(calibration);
  for (const f of facts.filter(f => f.strength === 'hard')) {
    const line = row(f);
    sections['必须满足（硬限制）'].push(line);
    factIds.push(f.id);
    remaining -= budgetCost(line) + 3;
  }
  // 主念头先进入上下文，再用剩余预算容纳条件和其他念头。
  const formatIntent = (intent, compact = false) => {
    const latest = progress.get(intent.id);
    const fields = [
      ['用途', intent.mode === 'watch' && '先关注'], ['重点', intent.priority === 1 && '用户指定优先'],
      ['阶段', intent.stage], ['给谁', intent.audience], ['卡点', intent.blocker], ['成功标准', intent.success],
      ['在等', intent.stage === '在等' && (intent.waiting_for || '条件待明确，不叫醒')],
      [latest?.kind === 'pass' ? '近期反馈（只影响相关做法）' : '最近进展', latest?.kind !== 'wait' && latest?.text],
    ];
    const detail = fields.filter(([, text]) => text).map(([label, text]) => `${label}：${clip(text, compact ? 36 : 100)}`);
    const selected = JSON.parse(intent.lenses_json).filter(l => !l.removed && l.weight >= 0.25)
      .map(l => ({ text: l.text, weight: effectiveLensWeight(l, lensAdjustment(l, inferred.get(intent.id), samples)) }))
      .filter(l => l.weight >= 0.25).sort((a, b) => b.weight - a.weight).slice(0, compact ? 3 : 6);
    const lenses = selected.map(l => l.weight !== 1 ? `${l.text}（权重 ${Math.round(l.weight * 100) / 100}）` : l.text);
    const line = [`念头 ${intent.id}：${clip(intent.text, compact ? 70 : 140)}`, ...detail, ...(lenses.length ? [`镜头：${lenses.join('、')}`] : [])].join('\n');
    return { line, selected };
  };
  for (const intent of intents) {
    const full = formatIntent(intent);
    const { line, selected } = remaining > budgetCost(full.line) + 130 ? full : formatIntent(intent, true);
    const cost = budgetCost(line) + 3;
    if (intentIds.length && (remaining < cost + 110 || intentIds.length >= 5)) continue;
    sections.念头.push(line);
    intentIds.push(intent.id);
    lensRefs[intent.id] = selected.map(lens => lens.text);
    remaining -= cost;
  }
  const knownIntents = new Set(intentIds);
  for (const f of facts.filter(f => f.strength !== 'hard')) {
    if (f.intent_id && !knownIntents.has(f.intent_id)) continue;
    const line = row(f);
    const cost = budgetCost(line) + 3;
    if (cost > remaining) continue;
    sections[f.strength === 'soft' ? '倾向（软限制）' : '可用条件'].push(line);
    factIds.push(f.id);
    remaining -= cost;
  }
  if (!sections['必须满足（硬限制）'].length) sections['必须满足（硬限制）'].push('（暂无记录）');
  const text = ['## 决策上下文', ...Object.entries(sections).filter(([, lines]) => lines.length)
    .map(([heading, lines]) => `### ${heading}\n${lines.join('\n')}`), `### 投入\n${stake}`, calibration].filter(Boolean).join('\n\n');
  return { text, intentIds, factIds, lensRefs };
}

export function decisionContext(db, day) {
  const memory = effectiveMemory(db, day);
  const samples = calibrationSamples(db);
  const progress = goalProgress(db, day);
  const fingerprint = memoryFingerprint({ version: 2, ...memory, samples,
    progress: memory.intents.map(i => progress.get(i.id) ?? null) });
  const saved = db.kvGet(CACHE);
  if (saved?.fingerprint === fingerprint && saved.lensRefs) return saved;
  const context = { fingerprint, ...compile(memory, samples, progress) };
  db.kvSet(CACHE, context);
  return context;
}

export function compileDecisionContext(db, day) {
  return decisionContext(db, day).text;
}

export function cardWhy(refs, slot) {
  const relation = slot === 'wild' ? 'cross' : slot === 'awaken' ? 'awaken' : 'direct';
  return refs ? JSON.parse(refs) : { intentId: '', intentText: '', facts: [], relation, lens: '' };
}
