import { ignoredActions } from '../me-learned.js';
import { DailyTokenLimit } from '../llm/budget.js';
import { visibleItems, visibleShifts, signalShifts, shiftEvidence, saveShiftState } from '../visibility.js';
// 译：对照用户档案，把当天的变化写成主卡、叫醒卡和野卡。
// 卡上的依据（来源、链接、时间）由代码从库里取，不让模型自己写，保证“依据可查”。
import fs from 'node:fs';
import { clip, evidenceUrl, daysBetween, nowIso, shiftDay, mapConcurrent } from '../util.js';
import { getProfile } from '../profile.js';
import { ensureMe } from '../me.js';
import { effectiveMemory, forgetEpoch, memoryKey, syncMemoryWaits } from '../memory.js';
import { feedbackInEffect } from '../goal-progress.js';
import { decisionContext } from '../memory-context.js';
import { trialSlots } from '../follow-state.js';
import { LlmError, LlmPending } from '../llm/index.js';
import { RankOutput, RankedTranslateOutput, TranslateOutput, parseRankLenient } from './schemas.js';
import { addUsage } from './sift.js';
import { cardRefs, explicitRuleHit, groundedFit, prioritizeMain, reportedRuleHits, verificationCost, verificationCostText } from './card-validation.js';

const PROMPT = fs.readFileSync(new URL('./prompts/translate.md', import.meta.url), 'utf8');
const RANK_PROMPT = fs.readFileSync(new URL('./prompts/rank.md', import.meta.url), 'utf8');
const RANK_THRESHOLD = 8;
const VERDICT = { try: '试一下', wait: '再等等', pass: '不做' };
const VERIFY_FAILURE = { over_budget_time: '最小验证超过每周总时间', over_budget_money: '最小验证超过每月预算', cost_unknown: '还不能确认可以零费用验证' };

/** 来源的短标签，显示在卡片的依据里。 */
export function shortSrc(author) {
  const a = String(author || '');
  if (a.startsWith('X：')) return 'X';
  if (a.startsWith('公众号：')) return '公众号';
  if (a === '你丢的') return '你丢的';
  return clip(a.split(/[：:（(]/)[0], 14) || '来源';
}

function sharedBlock(day, shifts, numbered) {
  const lines = [`今天是 ${day}。今天归并出 ${shifts.length} 个变化，依据条目统一编号。`];
  for (const s of shifts) {
    lines.push('', `${s.key} ${s.prioritized ? '【用户优先】' : ''}〔${s.kind}〕${s.title}`, `  变化：${s.shift}`, `  对谁有用：${s.who}`);
    const recipe = JSON.parse(s.recipe_json);
    if (recipe.tools?.length || recipe.effort || recipe.cost) lines.push(`  客观配方：${JSON.stringify({ tools: recipe.tools, effort: recipe.effort, cost: recipe.cost })}`);
    lines.push('  依据：');
    for (const it of s.items) {
      const when = (it.published_at || it.fetched_at || '').slice(0, 10);
      const excerpt = it.source_id === 'drop' ? clip(it.drop_text || it.summary, 4000) : clip(it.summary, 260);
      lines.push(`  [${numbered.get(it.id)}] ${it.author} · ${when} | ${clip(it.title, 90)} | ${excerpt}`);
    }
  }
  return lines.join('\n');
}

function waitEvidenceMatches(card, shift, byNumber) {
  if (!card.waitEvidence) return !card.verification && card.intentId === undefined; // Old drafts had no quoted proof.
  return card.waitEvidence.length > 0 && card.waitEvidence.length <= 4 && card.waitEvidence.every(({ signal, quote }) => {
    const item = shift.items.find(row => row.id === byNumber.get(signal));
    const citation = memoryKey(quote);
    return item && citation && evidenceUrl(item.url) && [item.title, item.drop_text, item.summary]
      .some(value => memoryKey(value).includes(citation));
  });
}

function openWaits(db) {
  return db.all(`SELECT w.id,w.title,w.wait_for,w.start_day,w.origin,w.ready_items_json,w.missing_items_json,
      COALESCE(w.intent_id,json_extract(c.refs_json,'$.intentId')) AS intent_id
    FROM waits w LEFT JOIN cards c ON c.id=w.card_id AND c.user_id=w.user_id
    WHERE w.user_id=$user AND w.closed_at IS NULL AND w.wait_for<>''`);
}

function userBlock(db, day, profile, context, invest, waiting, summary = false) {
  const out = [context.text];
  const trying = db.all('SELECT title, total_days, start_day, weekly_hours FROM trials WHERE user_id = $user AND result IS NULL');
  const { usedSlots, maxSlots, usedWeeklyHours, isFull, allowOverCap } = trialSlots(db, profile, trying);
  const hours = invest.hoursPerWeek;
  const time = hours == null ? `${usedWeeklyHours} 小时，总时间未知` :
    `${usedWeeklyHours}/${hours} 小时，剩余 ${Math.max(0, +(hours - usedWeeklyHours).toFixed(1))} 小时`;
  out.push(`在试占用：${usedSlots}/${maxSlots} 个槽位，每周已占 ${time}`);
  if (allowOverCap) out.push('用户允许超出上限开新的在试');
  else if (isFull) out.push('在试已满：照常挑卡写卡；建议试一下的卡在成本里提醒用户先收口一件在试或加时间');
  if (!summary) {
    out.push('', '## 正在试', ...(trying.length ? trying.map((t) => `- 《${t.title}》第 ${Math.min(t.total_days, daysBetween(t.start_day, day) + 1)} 天，共 ${t.total_days} 天`) : ['（没有）']));
  }

  out.push('', '## 正在等', ...(waiting.length ? waiting.map((w) => {
    const condition = `- waitId=${w.id}：《${w.title}》，等的是：${w.wait_for}${w.intent_id ? ` [${w.intent_id}]` : ''}`;
    return summary ? condition : `${condition}；已具备：${w.ready_items_json}；仍缺：${w.missing_items_json}`;
  }) : ['（没有）']));

  const recent = db.all(
    `SELECT COALESCE(l.day,c.day) AS day, c.id, c.shift_id, json_extract(c.body,'$.title') AS title, d.verdict, d.reason
     FROM cards c LEFT JOIN decisions d ON d.card_id = c.id AND d.user_id=c.user_id
     LEFT JOIN ledger l ON l.id='l-'||c.id AND l.user_id=c.user_id
     WHERE c.user_id = $user AND c.day >= ? AND c.day < ? ORDER BY c.day DESC, c.rank LIMIT 84`,
    shiftDay(day, -14), day,
  );
  const seen = new Set();
  const lines = [];
  for (const row of recent) {
    const ignored = ignoredActions(db, row.id);
    if (ignored.includes(row.verdict)) continue;
    if (ignored.includes('reason')) row.reason = '';
    if (summary && !row.verdict) continue;
    const key = memoryKey(row.title);
    if (seen.has(key) || (row.shift_id && seen.has(row.shift_id))) continue;
    seen.add(key);
    if (row.shift_id) seen.add(row.shift_id);
    const verdict = row.verdict ? VERDICT[row.verdict] : '还没拍板';
    const reason = !summary && row.reason && feedbackInEffect(row.reason, row.day, day) ? `，理由：${clip(row.reason, 48)}` : '';
    lines.push(`- 《${clip(row.title, 36)}》${verdict}${reason}`);
    if (lines.length >= (summary ? 5 : 8)) break;
  }
  if (lines.length) out.push('', summary ? '## 近期拍板' : '## 近期出卡与拍板', ...lines);
  if (summary) return out.join('\n');

  const reopen = db.all(`SELECT DISTINCT title FROM ledger WHERE user_id=$user AND reopened_at>=? ORDER BY reopened_at DESC LIMIT 3`, shiftDay(day, -3));
  if (reopen.length) out.push('', '## 用户想重新考虑的', ...reopen.map((r) => `- 《${r.title}》`));
  return out.join('\n');
}

const strs = (arr, max, len) => arr.map((s) => clip(s, len)).filter(Boolean).slice(0, max);

export function requestRank({ llm, day, model, candidates, user }) {
  return llm.json({
    day,
    step: 'rank',
    model,
    effort: 'medium',
    maxTokens: 3400,
    system: RANK_PROMPT,
    shared: [`今天是 ${day}。候选变化如下：`, ...candidates.map(s =>
      `${s.key} 〔${s.kind}〕${clip(s.title, 60)} | 变化：${clip(s.shift, 120)} | 对谁有用：${clip(s.who, 40)} | 依据：${s.item_count} 条 | 用户优先：${s.prioritized ? '是' : '否'}`,
    )].join('\n'),
    user,
    schema: RankOutput,
    parse: parseRankLenient,
  });
}

const checked = (checks, waitId, shiftKey) => {
  const check = checks.get(waitId);
  return check?.hit && (!check.shiftKey || check.shiftKey === shiftKey);
};

// 同一发布经常被不同来源拆成多个变化。保留版本号，避免误合并不同代产品。
function eventKey(shift, card) {
  const title = memoryKey(shift.title);
  const text = [title, shift.shift, card?.title, card?.hook].join(' ').normalize('NFKC').toLowerCase();
  const version = text.match(/\b[a-z]{2,}(?:[- ](?:opus|sonnet|haiku|pro|flash))?[- ]?v?\d+(?:\.\d+)*(?:[- ]?(?:flash|pro|mini|max))?\b/u);
  if (version) return version[0].replace(/[- ]/gu, '');
  const product = title.match(/(?:发布|推出|开源|上线)\s*([a-z][a-z-]{2,})\b|\b([a-z][a-z-]{2,})\s*(?:正式|新版本)?(?:发布|推出|开源|上线)/u);
  return product?.[1] ?? product?.[2] ?? title;
}

function plainLanguage(memory) {
  const background = memory.facts.filter(f => f.kind === 'background' || f.kind === 'card').map(f => f.text).join(' ');
  if (/开发者|工程师|程序员|会写代码|软件开发/u.test(background) && !/不会写代码|没写过代码/u.test(background)) return text => text;
  const words = { api: '软件接口', glb: '三维模型文件', pbr: '真实材质渲染', sdk: '开发工具包', llm: '大语言模型' };
  return text => text.replace(/\b(api|glb|pbr|sdk|llm)\b/giu, term => words[term.toLowerCase()]);
}

async function rankShifts({ db, llm, config, day, profile, context, memory, waits, candidates, limits, stats }) {
  const result = await requestRank({ llm, day, model: config.llm.siftModel, candidates,
    user: userBlock(db, day, profile, context, memory.invest, waits, true) });
  stats.rankUsage = result.usage ?? null;
  stats.usage = addUsage(null, stats.rankUsage);
  stats.model = result.model;

  const keys = new Set(candidates.map(s => s.key));
  const waitChecks = new Map(result.data.waitChecks.map(check => [check.waitId, check]));
  const valid = result.data.picks.flatMap(pick => {
    if (!keys.has(pick.shiftKey)) return [];
    const wait = pick.slot === 'awaken' ? waits.find(w => w.id === pick.waitId && checked(waitChecks, w.id, pick.shiftKey)) : null;
    if (pick.slot === 'awaken' && !wait) return [];
    const refs = cardRefs(pick, memory, context, { wait, drafting: true });
    return refs ? [{ ...pick, refs, waitId: wait?.id ?? '' }] : [];
  });
  const ordered = prioritizeMain(valid, memory, entry => entry.refs.intentId);
  const pickedIntents = new Map();
  for (const pick of ordered) if (!pickedIntents.has(pick.shiftKey)) pickedIntents.set(pick.shiftKey, pick.refs.intentId);
  const blocked = reportedRuleHits(result.data.wontHits, memory, keys, pickedIntents);
  const picks = new Map();
  const events = new Set();
  const shifts = new Map(candidates.map(s => [s.key, s]));
  const counts = { main: 0, awaken: 0, wild: 0 };
  for (const pick of ordered) {
    if (blocked.has(pick.shiftKey) || picks.has(pick.shiftKey) || counts[pick.slot] >= limits[pick.slot]) continue;
    if (pick.slot === 'main') {
      const event = eventKey(shifts.get(pick.shiftKey));
      if (events.has(event)) continue;
      events.add(event);
    }
    picks.set(pick.shiftKey, pick);
    counts[pick.slot] += 1;
  }
  const skipped = new Map();
  for (const { shiftKey, reason } of result.data.skipped) {
    if (skipped.size >= 10) break;
    if (keys.has(shiftKey) && !picks.has(shiftKey) && !skipped.has(shiftKey)) skipped.set(shiftKey, clip(reason, 25));
  }
  for (const [key, fact] of blocked) skipped.set(key, clip(fact.text, 25));
  return { picks, skipped, wontHits: result.data.wontHits, pickedIntents, waitChecks, emptyNote: result.data.emptyNote,
    timeRejected: result.data.skipped.filter(s => s.reasonCode === 'over_budget_time' && skipped.has(s.shiftKey)).map(s => s.shiftKey) };
}

async function writeRanked(picks, write, stats) {
  const writePicks = async (group) => {
    const { cards, emptyNote, wontHits } = await write(group.map(p => p.shiftKey), [
      '## 已选定的变化与槽位',
      ...group.map(p => `- ${p.shiftKey} · ${p.slot} · waitId=${JSON.stringify(p.waitId)} · 入选理由：${clip(p.why, 160)} · 已校验引用：${JSON.stringify(p.refs)}`),
      '只为以上变化按指定槽位写卡，原样填写 waitId。仍须用完整依据核验等待条件与限制；输出 cards、emptyNote 和发现的 wontHits。',
    ].join('\n'));
    const drafts = new Map();
    for (const c of cards) {
      if (!drafts.has(c.shiftKey)) drafts.set(c.shiftKey, c);
    }
    const selected = group.flatMap(({ shiftKey, slot, waitId }) => {
      const c = drafts.get(shiftKey);
      return c ? [{ ...c, slot, waitId }] : [];
    });
    return { cards: selected, emptyNote, wontHits, invalid: cards.length - selected.length };
  };
  try {
    const result = await writePicks(picks);
    stats.invalid += result.invalid;
    return result;
  } catch (err) {
    if (!(err instanceof LlmError) || err.code !== 'truncated' || picks.length <= 1) throw err;
  }

  const results = await mapConcurrent(picks, 2, async pick => {
    try {
      const result = await writePicks([pick]);
      if (!result.cards.length) throw new LlmError(`模型没有写出 ${pick.shiftKey} 的卡片`, { code: 'invalid' });
      return result;
    } catch (err) {
      return { cards: [], invalid: 1, error: err };
    }
  });
  let failure;
  for (const result of results) {
    stats.invalid += result.invalid;
    if ('error' in result && (!failure || result.error instanceof DailyTokenLimit ||
      (result.error instanceof LlmPending && !(failure instanceof DailyTokenLimit)))) failure = result.error;
  }
  const cards = results.flatMap(result => result.cards);
  if (!cards.length) throw failure;
  return { cards, emptyNote: '', wontHits: results.flatMap(result => result.wontHits ?? []),
    budgetError: results.find(result => result.error instanceof DailyTokenLimit)?.error };
}

function failedUsage(err) {
  const u = err?.meta?.usage;
  if (!u) return null;
  return {
    input: u.input ?? u.input_tokens ?? u.prompt_tokens,
    output: u.output ?? u.output_tokens ?? u.completion_tokens,
    cacheRead: u.cacheRead ?? u.cache_read_input_tokens ?? u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens,
    cacheWrite: u.cacheWrite ?? u.cache_creation_input_tokens ?? u.prompt_tokens_details?.cache_write_tokens,
  };
}

const lowValue = /价值很?低|(?:没有|无)(?:直接|实际|新增|额外)?价值|(?:没有|无|缺乏)(?:可|能)(?:直接|实际)?落地的?(?:动作|行动|步骤|做法)|(?:不(?:会|能)?|无法|很难)(?:直接)?(?:带来|增加|产生|提升)[^，。；！？]{0,20}(?:收入|收益|价值)|不值得(?:做|试|投入)|只是复刻|照搬官方教程|增量有限/u;

// 只清理模型写的文案，保留关联键、证据链接和用户原话。
function cleanCardCopy(card) {
  const clean = text => text.replace(/(?<![A-Za-z0-9_])S\d+(?![A-Za-z0-9_])/gu, '这条变化');
  for (const key of ['cheaper', 'goal', 'flag', 'title', 'hook', 'cost', 'suggestWhy', 'shift', 'yoursTitle', 'yours', 'fitTitle', 'waitFor']) {
    card[key] = clean(card[key]);
  }
  for (const key of ['title', 'pass', 'stop']) card.test[key] = clean(card.test[key]);
  card.test.steps = card.test.steps.map(clean);
  card.against = card.against.map(clean);
  card.fit = card.fit.map(clean);
}

export async function translateDay({ db, llm, config, day, includePublic = true, retryEmpty = false, onStage }) {
  const stats = { cards: 0, skipped: 0, invalid: 0, waitHits: 0, usage: null, ranked: false, rankUsage: null };
  const shifts = db.all(`SELECT * FROM ${signalShifts} WHERE (day = ? OR (prioritized = 1 AND day < ?))
    AND stage = 'formed' AND ${retryEmpty ? "fate IN ('pool', 'skipped')" : "fate = 'pool'"}
    ${includePublic ? '' : "AND owner_user_id=$user AND COALESCE(sift_scope,'private')='private'"}
    ORDER BY prioritized DESC, day DESC, id`, day, day).map((s, i) => ({
    ...s,
    item_count: s.visible_item_count,
    key: `S${i + 1}`,
  }));
  if (!shifts.length) {
    db.kvSet(`empty:${day}`, '今天刷到的内容里，没有归并出和“你能做什么”有关的变化。');
    stats.emptyReason = 'no_shifts';
    return stats;
  }

  ensureMe(db, config, day);
  db.tx(() => syncMemoryWaits(db, day));
  const epoch = forgetEpoch(db);
  const profile = getProfile(db, config, day);
  const context = decisionContext(db, day);
  const memory = effectiveMemory(db, day);
  const waits = openWaits(db);
  const limits = { main: Math.min(3, config.maxCards), awaken: 2, wild: 1 };
  stats.ranked = shifts.length > RANK_THRESHOLD;
  if (stats.ranked) onStage?.('ranking');
  const ranked = stats.ranked ? await rankShifts({ db, llm, config, day, profile, context, memory, waits, candidates: shifts, limits, stats }) : null;
  if (forgetEpoch(db) !== epoch) throw new LlmPending('记忆已更新，稍后再写卡');
  const byKey = new Map();
  const numbered = new Map();
  for (const s of shifts) {
    if (ranked && !ranked.picks.has(s.key)) continue;
    const items = db.all(`SELECT i.*, CASE WHEN json_valid(d.article) THEN json_extract(d.article, '$.text') END AS drop_text
      FROM ${visibleItems} i JOIN ${visibleShifts} s ON s.id=?
      LEFT JOIN drops d ON i.source_id='drop' AND d.item_id=i.id AND d.user_id=$user
      WHERE ${shiftEvidence} ORDER BY i.rescued DESC, (CASE WHEN i.url LIKE 'http%' THEN 1 ELSE 0 END) DESC,
      COALESCE(i.score, 50) DESC LIMIT ${ranked ? 8 : 6}`, s.id);
    for (const it of items) {
      if (!numbered.has(it.id)) numbered.set(it.id, numbered.size + 1);
    }
    byKey.set(s.key, { ...s, items });
  }
  const byNumber = new Map([...numbered].map(([id, n]) => [n, id]));

  let out = { cards: [], emptyNote: '', skipped: [], waitChecks: [] };
  if (byKey.size) {
    onStage?.('writing');
    const user = userBlock(db, day, profile, context, memory.invest, waits);
    let writeCount = 0;
    let latestModelCall = 0;
    const write = async (keys, selection) => {
      const call = ++writeCount;
      try {
        const result = await llm.json({
          day,
          step: 'translate',
          model: config.llm.translateModel,
          effort: 'high',
          maxTokens: 7500,
          system: PROMPT,
          shared: sharedBlock(day, keys.map(key => byKey.get(key)), numbered),
          user: selection ? `${user}\n\n${selection}` : user,
          schema: ranked ? RankedTranslateOutput : TranslateOutput,
        });
        stats.usage = addUsage(stats.usage, result.usage);
        if (call > latestModelCall) {
          latestModelCall = call;
          stats.model = result.model;
        }
        return result.data;
      } catch (err) {
        stats.usage = addUsage(stats.usage, failedUsage(err));
        throw err;
      }
    };
    if (ranked) out = await writeRanked([...ranked.picks.values()], write, stats);
    else {
      try { out = await write([...byKey.keys()]); }
      catch (err) {
        if (llm.name !== 'first-round' || err.code !== 'truncated' || llm.limited) throw err;
        out = await write([...byKey.keys()], '上次输出过长，只写最合适的一张卡，保留完整 JSON 结构。');
      }
    }
  }
  const waitChecks = ranked?.waitChecks ?? new Map(out.waitChecks.map(check => [check.waitId, check]));
  const carded = new Set();

  db.tx(() => {
    if (forgetEpoch(db) !== epoch) throw new LlmPending('记忆已更新，稍后再写卡');
    const current = effectiveMemory(db, day);
    const { isFull, allowOverCap } = trialSlots(db, profile, db.all('SELECT weekly_hours FROM trials WHERE user_id=$user AND result IS NULL'));
    const capNote = isFull && !allowOverCap ? '先收口一件在试或加时间' : '';
    const keys = new Set(shifts.map(shift => shift.key));
    const blocked = reportedRuleHits(ranked?.wontHits, current, keys, ranked?.pickedIntents ?? new Map());
    const pickedIntents = new Map(ranked?.pickedIntents);
    const failedWaitEvidence = new Set();
    const vetted = out.cards.flatMap(c => {
      const s = byKey.get(c.shiftKey);
      if (!s) { stats.invalid += 1; return []; }
      const record = c.slot === 'awaken' ? db.get(`SELECT w.id,w.start_day,w.wait_for,w.origin,w.closed_at,
          COALESCE(w.intent_id,json_extract(orig.refs_json,'$.intentId')) AS intent_id, open.id AS pending_card
        FROM waits w LEFT JOIN cards orig ON orig.id=w.card_id AND orig.user_id=w.user_id
        LEFT JOIN cards open ON open.id=w.awakened_card_id AND open.user_id=w.user_id
          AND NOT EXISTS (SELECT 1 FROM decisions d WHERE d.card_id=open.id AND d.user_id=open.user_id)
        WHERE w.user_id=$user AND w.id=?`, c.waitId) : null;
      const wasOpen = waits.find(w => w.id === c.waitId);
      const wait = record && !record.closed_at && record.wait_for && wasOpen?.wait_for === record.wait_for && checked(waitChecks, c.waitId, c.shiftKey) ? record : null;
      const pick = ranked?.picks.get(c.shiftKey);
      // Only an old, unscoped suggestion could have meant a regular card when its wait was missing.
      if (c.slot === 'awaken' && !wait && (pick || record?.intent_id || c.intentId !== undefined || c.verification || c.waitEvidence)) {
        stats.invalid += 1;
        return [];
      }
      if (wait && !waitEvidenceMatches(c, s, byNumber)) {
        failedWaitEvidence.add(wait.id);
        stats.invalid += 1;
        return [];
      }
      const slot = c.slot === 'awaken' && !wait ? 'main' : c.slot;
      const chosenId = pick?.refs.intentId || pick?.intentId;
      const mismatched = c.intentId && chosenId !== undefined && c.intentId !== chosenId;
      const refs = !mismatched && cardRefs({ ...(pick ?? c), slot, intentId: chosenId ?? c.intentId }, current, context, { wait, goal: c.goal });
      if (!refs) { stats.invalid += 1; return []; }
      pickedIntents.set(c.shiftKey, refs.intentId);
      return [{ c, s, slot, wait, refs }];
    });
    for (const [key, fact] of reportedRuleHits(out.wontHits, current, new Set(byKey.keys()), pickedIntents)) blocked.set(key, fact);
    const verificationFailures = new Map();
    const counts = { main: 0, awaken: 0, wild: 0 };
    const awakened = new Set();
    const events = new Set();
    const plain = plainLanguage(current);
    let rank = 0;
    for (const row of db.all('SELECT rank, shift_id, body FROM cards WHERE user_id = $user AND day = ? ORDER BY rank', day)) {
      const body = JSON.parse(row.body);
      const { slot = 'main', waitId } = body;
      if (slot === 'main') events.add(eventKey(db.get('SELECT title,shift FROM shifts WHERE id=?', row.shift_id) ?? body, body));
      counts[slot] += 1;
      if (slot === 'awaken' && waitId) awakened.add(waitId);
      carded.add(row.shift_id);
      rank = row.rank;
    }
    for (const { c, s, slot, wait, refs } of prioritizeMain(vetted, current, entry => entry.refs.intentId)) {
      cleanCardCopy(c);
      const event = eventKey(s, c);
      if (slot === 'main' && events.has(event)) continue;
      if (c.suggest === 'try' && [...c.against, c.suggestWhy].some(line => lowValue.test(line))) {
        c.suggest = 'pass';
        c.suggestWhy = '能带来的新收益有限，先把时间留给更有用的事。';
      }
      const result = blocked.get(c.shiftKey);
      const blockedForGoal = result && (!result.intent_id || result.intent_id === refs.intentId);
      if (blockedForGoal || carded.has(s.id) || counts[slot] >= limits[slot] || (wait && (awakened.has(wait.id) || wait.pending_card))) {
        stats.invalid += 1;
        continue;
      }
      const hard = explicitRuleHit(c, refs, current);
      const costFailure = verificationCost(c, current.invest);
      if (hard || costFailure) {
        if (hard) blocked.set(c.shiftKey, hard);
        else verificationFailures.set(c.shiftKey, costFailure);
        stats.invalid += 1;
        continue;
      }
      const own = new Map(s.items.map((it) => [it.id, it]));
      const cited = wait && c.waitEvidence ? [...c.waitEvidence.map(row => row.signal), ...c.signals] : c.signals;
      let evidence = [...new Set(cited)].map((n) => own.get(byNumber.get(n))).filter(Boolean).slice(0, 4);
      if (!evidence.length) evidence = s.items.slice(0, 3);
      const signals = evidence.map((it) => ({ src: shortSrc(it.author), from: it.author, text: clip(plain(it.title), 120), url: evidenceUrl(it.url), at: it.published_at || it.fetched_at }));
      if (!signals.some((it) => Boolean(it.url))) {
        stats.invalid += 1;
        continue;
      }
      if (slot === 'main') events.add(event);
      rank += 1;
      counts[slot] += 1;
      const { tools = [], effort = '', cost = '' } = JSON.parse(s.recipe_json);
      const cardId = `${day}-c${rank}-${db.userId}`;
      const body = {
        slot,
        ambitionType: slot === 'wild' ? 'wildcard' : c.ambitionType,
        cheaper: clip(c.cheaper, 200),
        recipe: { tools, effort, cost, references: signals.filter((it) => it.url).slice(0, 3).map(({ text, url }) => ({ title: text, url })) },
        goal: slot === 'main' && !refs.intentId ? '探索' : clip(c.goal, 30),
        flag: clip(c.flag, 16),
        title: clip(plain(c.title), 60),
        hook: clip(plain(c.hook), 240),
        cost: verificationCostText(c, capNote, current.invest.budgetPerMonth),
        suggest: c.suggest,
        suggestWhy: clip(c.suggestWhy, 100),
        signals,
        shift: clip(plain(c.shift), 400),
        yoursTitle: clip(c.yoursTitle, 20) || '你的版本',
        yours: clip(c.yours, 500),
        fitTitle: clip(c.fitTitle, 24) || '为什么是你',
        fit: strs(groundedFit(c.fit, refs), 4, 120),
        test: {
          title: clip(c.test.title, 24) || '最便宜的验证',
          days: Math.min(60, Math.max(1, c.test.days || 7)),
          steps: strs(c.test.steps, 5, 120),
          pass: clip(c.test.pass, 160),
          stop: clip(c.test.stop, 160),
        },
        against: strs(c.against, 3, 200),
        waitFor: wait ? wait.wait_for : clip(c.waitFor, 160),
        ...(wait && { waitId: wait.id, waitedDays: daysBetween(wait.start_day, day) }),
      };
      db.run('INSERT INTO cards (user_id,id,day,rank,shift_id,body,created_at,refs_json) VALUES ($user,?,?,?,?,?,?,?)',
        cardId, day, rank, s.id, JSON.stringify(body), nowIso(), JSON.stringify(refs));
      saveShiftState(db, s.id, { fate: 'card', fate_reason: '', card_id: cardId }, nowIso());
      if (wait) {
        db.run('UPDATE waits SET awakened_card_id = ? WHERE user_id = $user AND id = ?', cardId, wait.id);
        awakened.add(wait.id);
      }
      carded.add(s.id);
      stats.cards += 1;
    }

    const reasons = ranked ? ranked.skipped : new Map(out.skipped.map((k) => [k.shiftKey, clip(k.reason, 160)]));
    const hits = new Map();
    for (const [key, fact] of blocked) {
      if (carded.has(byKey.get(key)?.id)) continue;
      reasons.set(key, clip(fact.text, 25));
      if (fact.kind === 'bottom_line') hits.set(fact.text, (hits.get(fact.text) ?? 0) + 1);
    }
    if (blocked.size || (ranked && current.facts.some(f => f.kind === 'bottom_line'))) db.kvSet(`wont_hits:${day}`, Object.fromEntries(hits));
    for (const [key, code] of verificationFailures) reasons.set(key, VERIFY_FAILURE[code]);
    if (ranked) {
      const byKey = new Map(shifts.map(s => [s.key, s]));
      db.kvSet(`near:${day}`, [...ranked.skipped].slice(0, 3).map(([key, reason]) => {
        const { id: shiftId, title } = byKey.get(key);
        return { shiftId, title, reason };
      }));
    }
    for (const s of shifts) {
      if (carded.has(s.id)) continue;
      let fallback = '今天没有排进前 3';
      if (ranked) fallback = ranked.picks.has(s.key) ? '今天没能写成卡' : '今天没排进前 6';
      const reason = reasons.get(s.key) || blocked.get(s.key)?.text || fallback;
      saveShiftState(db, s.id, { fate: 'skipped', fate_reason: reason }, nowIso());
      stats.skipped += 1;
    }

    for (const w of waitChecks.values()) {
      const hit = w.hit && (!w.shiftKey || keys.has(w.shiftKey)) && (!failedWaitEvidence.has(w.waitId) || awakened.has(w.waitId));
      const note = w.hit && !hit ? '还缺能核对的依据' : w.note;
      const changed = db.run('UPDATE waits SET status = ?, status_day = ?, last_checked_at = ?, hit = ? WHERE user_id = $user AND id = ? AND closed_at IS NULL', clip(note, 160), day, nowIso(), hit ? 1 : 0, w.waitId);
      if (changed.changes && hit) stats.waitHits += 1;
    }
    if (!carded.size) {
      const timeRejected = new Set(ranked?.timeRejected ?? out.skipped.filter(s => s.reasonCode === 'over_budget_time').map(s => s.shiftKey));
      for (const [key, code] of verificationFailures) if (code === 'over_budget_time') timeRejected.add(key);
      stats.emptyReason = shifts.every(s => blocked.has(s.key)) ? 'blocked_by_bottom_line'
        : shifts.every(s => blocked.has(s.key) || timeRejected.has(s.key)) ? 'over_budget_time' : 'no_match';
      db.kvSet(`empty:${day}`, clip(out.emptyNote, 200) || clip(ranked?.emptyNote, 200) || '今天没有够格的事。');
    }
  });

  if (out.budgetError) throw out.budgetError;
  return stats;
}
