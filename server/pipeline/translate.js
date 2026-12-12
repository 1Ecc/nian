import { visibleItems, visibleShifts, signalShifts, shiftEvidence, saveShiftState } from '../visibility.js';
// 译：对照用户档案，把当天的变化写成主卡、叫醒卡和野卡。
// 卡上的依据（来源、链接、时间）由代码从库里取，不让模型自己写，保证“依据可查”。
import fs from 'node:fs';
import { clip, evidenceUrl, daysBetween, nowIso, shiftDay, mapConcurrent } from '../util.js';
import { getProfile } from '../profile.js';
import { trialSlots } from '../follow-state.js';
import { LlmError, LlmPending } from '../llm/index.js';
import { RankOutput, RankedTranslateOutput, TranslateOutput, parseRankLenient } from './schemas.js';
import { addUsage } from './sift.js';

const PROMPT = fs.readFileSync(new URL('./prompts/translate.md', import.meta.url), 'utf8');
const RANK_PROMPT = fs.readFileSync(new URL('./prompts/rank.md', import.meta.url), 'utf8');
const RANK_THRESHOLD = 8;
const VERDICT = { try: '试一下', wait: '再等等', pass: '不做' };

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

function userBlock(db, day, profile, summary = false) {
  const out = ['## 用户档案'];
  const conditions = db.kvGet('me_conditions');
  out.push(`目标（按优先级）：${profile.goals.map((g, i) => `${i + 1}. ${g}`).join('；') || '（还没填）'}`);
  out.push(`每周能投入 ${profile.hours} 小时；每月愿意花 ¥${profile.budget}`);
  if (!summary) out.push(`已有的：${profile.have.join('、') || '（还没填）'}`);
  const wont = conditions?.wont?.map(row => row.text.trim()) ?? profile.wont;
  out.push(`不做的：${wont.length ? JSON.stringify(wont) : '（没有写）'}`);
  if (!summary) {
    for (const dim of db.all('SELECT id, about, goals_json FROM me_dimensions WHERE user_id = $user AND lit = 1 ORDER BY updated_at DESC')) {
      out.push(`${dim.id}：${dim.about} · ${JSON.parse(dim.goals_json).join('、')}`);
    }
    const limits = conditions?.limits || [];
    if (limits.length) out.push(`限制：${limits.map(v => v.text).join('、')}`);
    const learned = (profile.learned || []).filter((l) => !l.off);
    if (learned.length) out.push(`之前的推断（用户没有否认）：${learned.map((l) => l.t).join('；')}`);
  }

  const trying = db.all('SELECT title, total_days, start_day, weekly_hours FROM trials WHERE user_id = $user AND result IS NULL');
  const { usedSlots, maxSlots, usedWeeklyHours, weeklyBudgetHours, remainingWeeklyHours, isFull, allowOverCap } = trialSlots(db, profile, trying);
  out.push(`在试占用：${usedSlots}/${maxSlots} 个槽位，每周已占 ${usedWeeklyHours}/${weeklyBudgetHours} 小时，剩余 ${remainingWeeklyHours} 小时`);
  if (allowOverCap) out.push('用户允许超出上限开新的在试');
  else if (isFull) out.push('在试已满：照常挑卡写卡；建议试一下的卡在成本里提醒用户先收口一件在试或加时间');
  if (!summary) {
    out.push('', '## 正在试', ...(trying.length ? trying.map((t) => `- 《${t.title}》第 ${Math.min(t.total_days, daysBetween(t.start_day, day) + 1)} 天，共 ${t.total_days} 天`) : ['（没有）']));
  }

  const waiting = db.all('SELECT id, title, wait_for, ready_items_json, missing_items_json FROM waits WHERE user_id = $user AND closed_at IS NULL');
  out.push('', '## 正在等', ...(waiting.length ? waiting.map((w) => {
    const condition = `- waitId=${w.id}：《${w.title}》，等的是：${w.wait_for}`;
    return summary ? condition : `${condition}；已具备：${w.ready_items_json}；仍缺：${w.missing_items_json}`;
  }) : ['（没有）']));

  const recent = db.all(
    `SELECT c.day, c.body, d.verdict, d.reason FROM cards c LEFT JOIN decisions d ON d.card_id = c.id AND d.user_id=c.user_id
     WHERE c.user_id = $user AND c.day >= ? AND c.day < ? ORDER BY c.day DESC, c.rank`,
    shiftDay(day, -14), day,
  );
  if (summary) {
    const decisions = recent.filter(r => r.verdict).map(r => `- 《${JSON.parse(r.body).title}》${VERDICT[r.verdict]}`);
    out.push('', '## 最近 14 天的拍板', ...(decisions.length ? decisions : ['（没有）']));
    return out.join('\n');
  }
  out.push('', '## 最近 14 天出过的卡和拍板', ...(recent.length
    ? recent.map((r) => `- ${r.day.slice(5)} 《${JSON.parse(r.body).title}》${r.verdict ? `拍板：${VERDICT[r.verdict]}${r.reason ? `，理由：${r.reason}` : ''}` : '还没拍板'}`)
    : ['（没有）']));

  const reopen = db.all(`SELECT title FROM ledger WHERE user_id = $user AND reopened_at IS NOT NULL AND reopened_at >= ?`, shiftDay(day, -3));
  if (reopen.length) out.push('', '## 用户想重新考虑的', ...reopen.map((r) => `- 《${r.title}》`));
  return out.join('\n');
}

const strs = (arr, max, len) => arr.map((s) => clip(s, len)).filter(Boolean).slice(0, max);

async function rankShifts({ db, llm, config, day, profile, candidates, limits, stats }) {
  const result = await llm.json({
    day,
    step: 'rank',
    model: config.llm.siftModel,
    effort: 'medium',
    system: RANK_PROMPT,
    shared: [`今天是 ${day}。候选变化如下：`, ...candidates.map(s =>
      `${s.key} 〔${s.kind}〕${clip(s.title, 60)} | 变化：${clip(s.shift, 120)} | 对谁有用：${clip(s.who, 40)} | 依据：${s.item_count} 条 | 用户优先：${s.prioritized ? '是' : '否'}`,
    )].join('\n'),
    user: userBlock(db, day, profile, true),
    schema: RankOutput,
    parse: parseRankLenient,
  });
  stats.rankUsage = result.usage ?? null;
  stats.usage = addUsage(null, stats.rankUsage);
  stats.model = result.model;

  const keys = new Set(candidates.map(s => s.key));
  const picks = new Map();
  const counts = { main: 0, awaken: 0, wild: 0 };
  for (const pick of result.data.picks) {
    if (!keys.has(pick.shiftKey) || picks.has(pick.shiftKey) || counts[pick.slot] >= limits[pick.slot]) continue;
    picks.set(pick.shiftKey, { ...pick, waitId: pick.slot === 'awaken' ? pick.waitId : '' });
    counts[pick.slot] += 1;
  }
  const skipped = new Map();
  for (const { shiftKey, reason } of result.data.skipped) {
    if (skipped.size >= 10) break;
    if (keys.has(shiftKey) && !picks.has(shiftKey) && !skipped.has(shiftKey)) skipped.set(shiftKey, clip(reason, 25));
  }
  const wontEntries = db.kvGet('me_conditions')?.wont;
  if (wontEntries?.length) {
    const texts = new Set(wontEntries.map(row => row.text.trim()));
    const seen = new Set();
    const hits = new Map();
    for (const { shiftKey, wont } of result.data.wontHits) {
      const text = wont.trim();
      if (!keys.has(shiftKey) || picks.has(shiftKey) || seen.has(shiftKey) || !texts.has(text)) continue;
      seen.add(shiftKey);
      hits.set(text, (hits.get(text) ?? 0) + 1);
    }
    db.kvSet(`wont_hits:${day}`, Object.fromEntries(hits));
  }
  return { picks, skipped, waitChecks: result.data.waitChecks, emptyNote: result.data.emptyNote };
}

async function writeRanked(picks, write, stats) {
  const writePicks = async (group) => {
    const { cards, emptyNote } = await write(group.map(p => p.shiftKey), [
      '## 已选定的变化与槽位',
      ...group.map(p => `- ${p.shiftKey} · ${p.slot} · waitId=${JSON.stringify(p.waitId)} · 入选理由：${clip(p.why, 160)}`),
      '只为以上变化按指定槽位写卡，原样填写 waitId。挑选阶段已检查在等清单，这次只输出 cards 和 emptyNote。',
    ].join('\n'));
    const drafts = new Map();
    for (const c of cards) {
      if (!drafts.has(c.shiftKey)) drafts.set(c.shiftKey, c);
    }
    const selected = group.flatMap(({ shiftKey, slot, waitId }) => {
      const c = drafts.get(shiftKey);
      return c ? [{ ...c, slot, waitId }] : [];
    });
    return { cards: selected, emptyNote, invalid: cards.length - selected.length };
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
    if ('error' in result && (!failure || result.error instanceof LlmPending)) failure = result.error;
  }
  const cards = results.flatMap(result => result.cards);
  if (!cards.length) throw failure;
  return { cards, emptyNote: '' };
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

export async function translateDay({ db, llm, config, day, includePublic = true }) {
  const stats = { cards: 0, skipped: 0, invalid: 0, waitHits: 0, usage: null, ranked: false, rankUsage: null };
  const shifts = db.all(`SELECT * FROM ${signalShifts} WHERE (day = ? OR (prioritized = 1 AND day < ?))
    AND stage = 'formed' AND fate = 'pool'
    ${includePublic ? '' : "AND owner_user_id=$user AND COALESCE(sift_scope,'private')='private'"}
    ORDER BY prioritized DESC, day DESC, id`, day, day).map((s, i) => ({
    ...s,
    item_count: s.visible_item_count,
    key: `S${i + 1}`,
  }));
  if (!shifts.length) {
    db.kvSet(`empty:${day}`, '今天刷到的内容里，没有归并出和“你能做什么”有关的变化。');
    return stats;
  }

  const profile = getProfile(db, config);
  const limits = { main: Math.min(3, config.maxCards), awaken: 2, wild: 1 };
  stats.ranked = shifts.length > RANK_THRESHOLD;
  const ranked = stats.ranked ? await rankShifts({ db, llm, config, day, profile, candidates: shifts, limits, stats }) : null;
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

  let out = { cards: [], emptyNote: '' };
  if (byKey.size) {
    const user = userBlock(db, day, profile);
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
    out = ranked ? await writeRanked([...ranked.picks.values()], write, stats) : await write([...byKey.keys()]);
  }
  const waitChecks = ranked ? ranked.waitChecks : out.waitChecks;
  const hitWaitIds = new Set(waitChecks.filter((w) => w.hit).map((w) => w.waitId));
  const carded = new Set();

  db.tx(() => {
    const counts = { main: 0, awaken: 0, wild: 0 };
    const awakened = new Set();
    let rank = 0;
    for (const row of db.all('SELECT rank, shift_id, body FROM cards WHERE user_id = $user AND day = ? ORDER BY rank', day)) {
      const { slot = 'main', waitId } = JSON.parse(row.body);
      counts[slot] += 1;
      if (slot === 'awaken' && waitId) awakened.add(waitId);
      carded.add(row.shift_id);
      rank = row.rank;
    }
    for (const c of out.cards) {
      const s = byKey.get(c.shiftKey);
      const wait = c.slot === 'awaken' && hitWaitIds.has(c.waitId)
        ? db.get(`SELECT w.id, w.start_day, w.wait_for, c.id AS pending_card
          FROM waits w LEFT JOIN cards c ON c.id = w.awakened_card_id AND c.user_id=w.user_id
          AND NOT EXISTS (SELECT 1 FROM decisions d WHERE d.card_id = c.id AND d.user_id=c.user_id)
          WHERE w.user_id = $user AND w.id = ? AND w.closed_at IS NULL`, c.waitId)
        : null;
      const slot = c.slot === 'awaken' && !wait ? 'main' : c.slot;
      if (!s || carded.has(s.id) || counts[slot] >= limits[slot] ||
        (ranked && c.slot === 'awaken' && !wait) || (wait && (awakened.has(wait.id) || wait.pending_card))) {
        stats.invalid += 1;
        continue;
      }
      const own = new Map(s.items.map((it) => [it.id, it]));
      let evidence = [...new Set(c.signals)].map((n) => own.get(byNumber.get(n))).filter(Boolean).slice(0, 4);
      if (!evidence.length) evidence = s.items.slice(0, 3);
      const signals = evidence.map((it) => ({ src: shortSrc(it.author), from: it.author, text: clip(it.title, 120), url: evidenceUrl(it.url), at: it.published_at || it.fetched_at }));
      if (!signals.some((it) => Boolean(it.url))) {
        stats.invalid += 1;
        continue;
      }
      rank += 1;
      counts[slot] += 1;
      const { tools = [], effort = '', cost = '' } = JSON.parse(s.recipe_json);
      const cardId = `${day}-c${rank}-${db.userId}`;
      const body = {
        slot,
        ambitionType: slot === 'wild' ? 'wildcard' : c.ambitionType,
        cheaper: clip(c.cheaper, 200),
        recipe: { tools, effort, cost, references: signals.filter((it) => it.url).slice(0, 3).map(({ text, url }) => ({ title: text, url })) },
        goal: clip(c.goal, 30),
        flag: clip(c.flag, 16),
        title: clip(c.title, 60),
        hook: clip(c.hook, 240),
        cost: clip(c.cost, 60),
        suggest: c.suggest,
        suggestWhy: clip(c.suggestWhy, 100),
        signals,
        shift: clip(c.shift, 400),
        yoursTitle: clip(c.yoursTitle, 20) || '你的版本',
        yours: clip(c.yours, 500),
        fitTitle: clip(c.fitTitle, 24) || '为什么是你',
        fit: strs(c.fit, 4, 120),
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
      db.run('INSERT INTO cards (user_id, id, day, rank, shift_id, body, created_at) VALUES ($user,?, ?, ?, ?, ?, ?)', cardId, day, rank, s.id, JSON.stringify(body), nowIso());
      saveShiftState(db, s.id, { fate: 'card', fate_reason: '', card_id: cardId }, nowIso());
      if (wait) {
        db.run('UPDATE waits SET awakened_card_id = ? WHERE user_id = $user AND id = ?', cardId, wait.id);
        awakened.add(wait.id);
      }
      carded.add(s.id);
      stats.cards += 1;
    }

    const reasons = ranked ? ranked.skipped : new Map(out.skipped.map((k) => [k.shiftKey, clip(k.reason, 160)]));
    for (const s of shifts) {
      if (carded.has(s.id)) continue;
      let fallback = '今天没有排进前 3';
      if (ranked) fallback = ranked.picks.has(s.key) ? '今天没能写成卡' : '今天没排进前 6';
      const reason = reasons.get(s.key) || fallback;
      saveShiftState(db, s.id, { fate: 'skipped', fate_reason: reason }, nowIso());
      stats.skipped += 1;
    }

    for (const w of waitChecks) {
      const changed = db.run('UPDATE waits SET status = ?, status_day = ?, last_checked_at = ?, hit = ? WHERE user_id = $user AND id = ? AND closed_at IS NULL', clip(w.note, 160), day, nowIso(), w.hit ? 1 : 0, w.waitId);
      if (changed.changes && w.hit) stats.waitHits += 1;
    }
  });

  if (!stats.cards) db.kvSet(`empty:${day}`, clip(out.emptyNote, 200) || clip(ranked?.emptyNote, 200) || '今天没有够格的事。');
  return stats;
}
