// 筛：先用规则去重、去掉低分，再让模型把剩下的归并成“变化”。
// 每一条都会在当前账号留下去向和理由，信号页据此展示筛选过程。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { DailyTokenLimit } from '../llm/budget.js';
import { LlmError, LlmPending } from '../llm/index.js';
import { publicEvidence, publicItem, visibleItems, visibleShifts, saveItemState } from '../visibility.js';
import { canonicalUrl, clip, daysBetween, normTitle, shiftDay, evidenceUrl, nowIso, mapConcurrent } from '../util.js';
import { parseSiftLenient, SiftWireOutput } from './schemas.js';

const PROMPT = fs.readFileSync(new URL('./prompts/sift.md', import.meta.url), 'utf8');
const PROMPT_HASH = createHash('sha256').update(PROMPT).digest('hex').slice(0, 8);
const MAX_SHIFTS = 25;
const PER_SOURCE = 25; // 每个来源在送模型的候选里至少保有的名额

const NEAR_DUP = 0.6; // 标题二元组的重合度达到这个数，就当成同一件事

/** 标题拆成相邻两个字符的集合，用来比相似度。 */
export function grams(normalized) {
  const set = new Set();
  for (let i = 0; i < normalized.length - 1; i += 1) set.add(normalized.slice(i, i + 2));
  return set;
}

/** 两个集合的重合度（Jaccard）。太短的标题不比。 */
export function similar(a, b) {
  if (!a || !b || a.size < 6 || b.size < 6) return 0;
  let both = 0;
  for (const g of a) if (b.has(g)) both += 1;
  return both / (a.size + b.size - both);
}

// 来源已获准共享，且这次没有被当前账号捞回，才进入公共归并。
const itemScope = {
  public: `(${publicItem} AND i.rescued=0)`,
  private: `NOT (${publicItem} AND i.rescued=0)`,
};
// 账号生成的预告按写入时的范围归类。旧公共预告必须有完整的公共证据。
const sharedPreviewEvidence = `i.shared_shift_id=s.id AND (i.shift_id IS NULL OR i.shift_id=s.id)`;
const previewScope = {
  public: `((s.owner_user_id=$user AND s.sift_scope='public')
    OR (s.owner_user_id IS NULL
      AND EXISTS (SELECT 1 FROM ${visibleItems} i WHERE ${sharedPreviewEvidence} AND ${itemScope.public})
      AND NOT EXISTS (SELECT 1 FROM items i WHERE i.shift_id=s.id AND NOT (${publicItem} AND i.rescued=0))))`,
  private: `s.owner_user_id=$user AND COALESCE(s.sift_scope,'private')='private'`,
};
const platformItems = `(SELECT i.rowid,i.*,i.shift_id AS legacy_shift_id,0 AS rescued FROM items i WHERE ${publicItem})`;
const platformPreview = `s.owner_user_id IS NULL
  AND EXISTS (SELECT 1 FROM ${platformItems} i WHERE ${publicEvidence})
  AND (s.sift_scope='public' OR (s.sift_scope IS NULL
    AND NOT EXISTS (SELECT 1 FROM items i WHERE i.shift_id=s.id AND NOT (${publicItem}))))`;

/** 规则筛选：重复的、来源评分低的、超出当天处理上限的，直接标记去向。返回要送模型的候选。 */
function planPrefilter(db, config, day, scope, platform, carryIds = []) {
  const order = 'COALESCE(i.score, 50) DESC, COALESCE(i.published_at, i.fetched_at) DESC, i.rowid';
  const fresh = platform ? db.all(
    `SELECT i.* FROM ${platformItems} i WHERE i.public_fate IS NULL
    AND (i.day=? OR (i.day<? AND i.id IN (SELECT value FROM json_each(?)))) ORDER BY i.day, ${order}`,
    day, day, JSON.stringify(carryIds),
  ) : db.all(
    `SELECT i.* FROM ${visibleItems} i WHERE i.day=? AND i.fate='new' AND ${itemScope[scope]}
     AND (i.rescued=1 OR NOT EXISTS (SELECT 1 FROM user_source_prefs p WHERE p.user_id=$user AND p.source_id=i.source_id AND p.enabled=0))
     AND (i.rescued=1 OR NOT EXISTS (SELECT 1 FROM sources s WHERE s.id=i.source_id AND s.owner_user_id=$user AND s.enabled=0))
     ORDER BY i.rescued DESC, ${order}`,
    day,
  );
  if (!fresh.length) return { candidates: [], counts: { dup: 0, weak: 0 }, fates: [] };
  const fates = [];
  const setFate = (id, fate, reason) => fates.push({ id, fate, reason });

  // 前 7 天已经看过的链接和标题
  const seenUrl = new Map();
  const seenTitle = new Map();
  const seen = platform ? `SELECT i.url,i.title FROM ${platformItems} i
    WHERE i.day<? AND i.day>=? AND i.public_fate NOT IN ('dup','new')`
    : `SELECT i.url,i.title FROM ${visibleItems} i
    WHERE i.day<? AND i.day>=? AND i.fate NOT IN ('dup','new') AND ${itemScope[scope]}`;
  for (const old of db.all(seen, day, shiftDay(day, -7))) {
    const u = canonicalUrl(old.url);
    if (u) seenUrl.set(u, '前几天已经看过');
    const t = normTitle(old.title);
    if (t.length >= 8) seenTitle.set(t, '前几天已经看过');
  }

  const pool = [];
  const counts = { dup: 0, weak: 0 };
  for (const it of fresh) {
    const u = canonicalUrl(it.url);
    const t = normTitle(it.title);
    const hit = (u && seenUrl.get(u)) || (t.length >= 8 && seenTitle.get(t));
    if (hit && !it.rescued) {
      setFate(it.id, 'dup', hit);
      counts.dup += 1;
      continue;
    }
    if (u) seenUrl.set(u, `和《${clip(it.title, 30)}》是同一条`);
    if (t.length >= 8) seenTitle.set(t, `和《${clip(it.title, 30)}》是同一条`);
    // 标题高度相似的，算同一件事：只留排在前面的那条，并记下有多少来源在说它。
    const titleGrams = grams(t);
    const twin = it.rescued ? null : pool.find((p) => similar(p._grams, titleGrams) >= NEAR_DUP);
    if (twin) {
      twin.echo = (twin.echo || 0) + 1;
      setFate(it.id, 'dup', `和《${clip(twin.title, 30)}》讲的是同一件事`);
      counts.dup += 1;
      continue;
    }
    it._grams = titleGrams;
    if (!it.rescued && it.score != null && it.score < config.weakScore) {
      setFate(it.id, 'weak', `来源评分 ${Math.round(it.score)}，低于 ${config.weakScore}`);
      counts.weak += 1;
      continue;
    }
    pool.push(it);
  }

  // 名额有限时，先保证每个来源都有份，再按评分补满。
  // 否则自带评分的来源会把名额占光，GitHub、Hacker News 这类不带评分的来源整个被挤掉。
  const taken = new Set();
  const perSource = new Map();
  const sourceCount = new Set(pool.map((it) => it.source_id)).size || 1;
  const quota = Math.max(1, Math.min(PER_SOURCE, Math.floor(config.siftLimit / sourceCount)));
  for (const it of pool) {
    if (taken.size >= config.siftLimit) break;
    const n = perSource.get(it.source_id) || 0;
    if (it.rescued || n < quota) {
      taken.add(it.id);
      perSource.set(it.source_id, n + 1);
    }
  }
  for (const it of pool) {
    if (taken.size >= config.siftLimit) break;
    taken.add(it.id);
  }
  for (const it of pool) {
    if (taken.has(it.id)) continue;
    setFate(it.id, 'weak', `超出当天处理上限（${config.siftLimit} 条），排在后面的没有送去归并`);
    counts.weak += 1;
  }
  const candidates = pool.filter((it) => taken.has(it.id));
  return { candidates, counts, fates };
}

function saveFates(writeFate, fates) {
  for (const { id, fate, reason } of fates) writeFate(id, fate, reason);
}

export function prefilter(db, config, day, scope = 'public') {
  return db.tx(() => {
    const { candidates, counts, fates } = planPrefilter(db, config, day, scope);
    saveFates((...args) => saveItemState(db, ...args), fates);
    return { candidates, counts };
  });
}

export function pendingSiftScopes(db, day, ids) {
  const rows = db.all(`SELECT i.id, CASE WHEN ${itemScope.public} THEN 'public' ELSE 'private' END AS scope
    FROM json_each(?) r JOIN ${visibleItems} i ON i.id=r.value WHERE i.day=? AND i.fate='new'`, JSON.stringify(ids), day);
  return new Map(rows.map(({ id, scope }) => [id, scope]));
}

const line = (it, n) => `[${n}] ${it.author || it.source_id} | ${clip(it.title, 90)} | ${clip(it.summary, 180)}${it.echo ? `（另有 ${it.echo} 个来源在说同一件事）` : ''}`;

function recipeFrom(raw, items) {
  const facts = items.map(it => it.title + ' ' + it.summary).join('\n').toLowerCase();
  const extract = (v, length) => v?.trim() && facts.includes(v.trim().toLowerCase()) ? clip(v, length) : '';
  return {
    tools: (raw?.tools || []).map(t => ({ name: extract(t.name, 80), role: extract(t.role, 120) })).filter(t => t.name).slice(0, 20),
    effort: extract(raw?.effort, 120), cost: extract(raw?.cost, 120),
    references: items.filter(it => evidenceUrl(it.url)).map(it => ({ title: it.title, url: it.url })),
  };
}

function chunkCandidates(candidates, batchSize = 50, batchChars = 16000) {
  const batches = [];
  let current = [];
  let chars = 0;
  for (const it of candidates) {
    const len = line(it, current.length + 1).length + 1;
    if (current.length >= batchSize || (current.length > 0 && chars + len > batchChars)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(it);
    chars += line(it, current.length).length + 1;
  }
  if (current.length) batches.push(current);
  return batches;
}

export function addUsage(total, next) {
  if (!next) return total;
  const base = total || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  return {
    input: base.input + (next.input ?? 0),
    output: base.output + (next.output ?? 0),
    cacheRead: base.cacheRead + (next.cacheRead ?? 0),
    cacheWrite: base.cacheWrite + (next.cacheWrite ?? 0),
  };
}

function mergeRecipe(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const seen = new Set();
  const tools = [...(a.tools || []), ...(b.tools || [])].filter((t) => {
    const key = String(t?.name || '').trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    tools,
    effort: a.effort || b.effort || '',
    cost: a.cost || b.cost || '',
  };
}

async function siftBatch({ llm, day, scope, model, batch, previews, priorById, platform, depth = 0 }) {
  const user = `近七天可续接的预告（id、标题、缺口）：${JSON.stringify(previews)}\n今天是 ${day}。下面是今天刷到的 ${batch.length} 条，每条一行：编号、来源、标题、摘要。\n\n${batch.map((it, i) => line(it, i + 1)).join('\n')}`;
  let result;
  try {
    result = await llm.json({
      day,
      step: 'sift',
      scope,
      model,
      effort: 'medium',
      ...(scope === 'private' && !platform && { maxTokens: 6500 }),
      system: PROMPT,
      user,
      schema: SiftWireOutput,
      parse: parseSiftLenient,
    });
  } catch (err) {
    if (err instanceof LlmError && err.code === 'truncated' && batch.length >= 4 && depth < 4) {
      const mid = Math.ceil(batch.length / 2);
      const [left, right] = await mapConcurrent([batch.slice(0, mid), batch.slice(mid)], 2, async part => {
        try {
          return await siftBatch({ llm, day, scope, model, batch: part, previews, priorById, platform, depth: depth + 1 });
        } catch (error) {
          if (!platform || !(error instanceof LlmError)) throw error;
          return { proposals: [], ignored: [], overflowIgnored: [], splits: 0, dropped: 0,
            failedIds: part.map(it => it.id), error: { message: error.message, code: error.code } };
        }
      });
      return {
        proposals: [...left.proposals, ...right.proposals],
        ignored: [...left.ignored, ...right.ignored],
        overflowIgnored: [...left.overflowIgnored, ...right.overflowIgnored],
        usage: addUsage(left.usage, right.usage),
        model: right.model || left.model,
        splits: 1 + left.splits + right.splits,
        dropped: left.dropped + right.dropped,
        ...(platform && { failedIds: [...(left.failedIds ?? []), ...(right.failedIds ?? [])], error: left.error ?? right.error }),
      };
    }
    throw err;
  }

  // 本机适配器可直接返回按 schema 校验后的结构。
  const { data, dropped } = result.data?.dropped === undefined ? parseSiftLenient(result.data) : result.data;
  const seenIds = new Set();
  const proposals = [];
  const overflowIgnored = [];
  for (const s of data.shifts) {
    const picked = s.items.map((n) => batch[n - 1]).filter((it) => it && !seenIds.has(it.id));
    if (!picked.length) continue;
    const stage = s.stage === 'emerging' ? 'emerging' : 'formed';
    const continues = priorById.has(s.continues) ? s.continues : '';
    let kept = picked;
    if (stage === 'emerging' && kept.length > 2) {
      for (const extra of kept.slice(2)) {
        overflowIgnored.push({ id: extra.id, reason: '同类弱线索已记录两条，其余暂略' });
      }
      kept = kept.slice(0, 2);
    }
    for (const it of kept) seenIds.add(it.id);
    const missingEvidence = stage === 'emerging'
      ? ((s.missingEvidence || '').trim() || (continues ? priorById.get(continues)?.missing_evidence : '') || '还缺可核实的一手实测样本或关键证据')
      : '';
    proposals.push({
      title: clip(s.title, 28),
      shift: clip(s.shift, 400),
      who: clip(s.who, 80),
      kind: s.kind,
      stage,
      continues,
      missingEvidence: stage === 'emerging' ? clip(missingEvidence, 300) : '',
      recipe: s.recipe || null,
      itemIds: kept.map((it) => it.id),
      hasRescued: kept.some((it) => Boolean(it.rescued)),
    });
  }
  const ignored = [];
  for (const g of data.ignored) {
    for (const n of g.items) {
      const it = batch[n - 1];
      if (!it || seenIds.has(it.id)) continue;
      seenIds.add(it.id);
      ignored.push({ id: it.id, reason: clip(g.reason, 120) });
    }
  }
  return {
    proposals,
    ignored,
    overflowIgnored,
    usage: result.usage || null,
    model: result.model || '',
    splits: 0,
    dropped,
  };
}

function mergeProposals(allProposals) {
  const merged = [];
  const overflowIgnored = [];
  for (const p of allProposals) {
    const pGrams = grams(normTitle(p.title));
    const target = merged.find((m) => (p.continues && m.continues === p.continues)
      || (m.kind === p.kind && similar(m._grams, pGrams) >= NEAR_DUP));
    if (!target) {
      merged.push({ ...p, itemIds: [...p.itemIds], _grams: pGrams });
      continue;
    }
    target.itemIds = [...new Set([...target.itemIds, ...p.itemIds])];
    target.hasRescued = target.hasRescued || p.hasRescued;
    target.recipe = mergeRecipe(target.recipe, p.recipe);
    if (target.stage === 'formed' || p.stage === 'formed') {
      target.stage = 'formed';
      target.missingEvidence = '';
    } else {
      if (target.itemIds.length > 2) {
        for (const extraId of target.itemIds.slice(2)) {
          overflowIgnored.push({ id: extraId, reason: '同类弱线索已记录两条，其余暂略' });
        }
        target.itemIds = target.itemIds.slice(0, 2);
      }
      target.missingEvidence = target.missingEvidence || p.missingEvidence || '还缺可核实的一手实测样本或关键证据';
    }
  }
  if (merged.length <= MAX_SHIFTS) return { kept: merged, overflowIgnored };
  const ranked = merged.map((p, idx) => ({ p, idx })).sort((a, b) =>
    (b.p.stage === 'formed' ? 1 : 0) - (a.p.stage === 'formed' ? 1 : 0)
    || Number(b.p.hasRescued) - Number(a.p.hasRescued)
    || b.p.itemIds.length - a.p.itemIds.length
    || a.idx - b.idx);
  const keepSet = new Set(ranked.slice(0, MAX_SHIFTS).map((x) => x.idx));
  const kept = [];
  merged.forEach((p, idx) => {
    if (keepSet.has(idx)) kept.push(p);
    else for (const id of p.itemIds) overflowIgnored.push({ id, reason: `超出当天归并上限（${MAX_SHIFTS} 个变化）` });
  });
  return { kept, overflowIgnored };
}

/** 每个范围独立归并，私人线索和历史预告都不会进入公共请求。 */
export async function siftDay({ db, llm, config, day, scope = 'public', platform = false, carryIds, progress = null, retryIds, onProgress, onComplete, onAllFailed }) {
  const writeFate = platform
    ? (id, fate, reason, shiftId = null) => db.run(`UPDATE items AS i
      SET public_fate=?,public_fate_reason=?,public_shift_id=?,public_shift_day=? WHERE i.id=? AND ${publicItem}`,
    fate, reason, shiftId, shiftId ? day : null, id)
    : (...args) => saveItemState(db, ...args);
  const { candidates, counts, fates } = retryIds ? {
    candidates: db.all(platform ? `SELECT i.* FROM json_each(?) r JOIN ${platformItems} i ON i.id=r.value
      WHERE i.day<=? AND i.public_fate IS NULL ORDER BY r.key` : `SELECT i.* FROM json_each(?) r JOIN ${visibleItems} i ON i.id=r.value
      WHERE i.day=? AND i.fate='new' AND ${itemScope[scope]} ORDER BY r.key`, JSON.stringify(retryIds), day),
    counts: { dup: 0, weak: 0 },
    fates: [],
  } : planPrefilter(db, config, day, scope, platform, carryIds);
  const stats = { ...counts, candidates: candidates.length, shifts: 0, inShifts: 0, offtopic: 0, batches: 0, splits: 0, dropped: 0, unsifted: 0, usage: null };
  if (!candidates.length) {
    db.tx(() => {
      saveFates(writeFate, fates);
      onComplete?.(stats);
    });
    return stats;
  }

  // 模型这一步如果没做成，候选仍是“还没筛”的状态，下次从这里接着来。
  const previewsFrom = platform ? 'shifts' : visibleShifts;
  const previewFilter = platform ? platformPreview : previewScope[scope];
  const prior = db.all(`SELECT s.id,s.title,s.missing_evidence FROM ${previewsFrom} s
    WHERE s.stage='emerging' AND s.day BETWEEN ? AND ? AND ${previewFilter}
    ORDER BY s.day DESC,s.id LIMIT 20`, shiftDay(day, -7), shiftDay(day, -1));
  const priorById = new Map(prior.map((s) => [s.id, s]));
  const previews = prior.map(({ id, title, missing_evidence }) => ({ id, title, missing_evidence: clip(missing_evidence, 60) }));
  const candidateById = new Map(candidates.map((it) => [it.id, it]));
  const batchSize = Math.max(1, config.siftBatchSize || 50);
  const batchChars = Math.max(500, config.siftBatchChars || 16000);
  const batches = chunkCandidates(candidates, batchSize, batchChars);
  const fingerprint = createHash('sha256').update(JSON.stringify({
    candidates: candidates.map((it, i) => platform ? [it.id, line(it, i + 1)] : it.id),
    previews,
    prompt: PROMPT_HASH,
    batchSize,
    batchChars,
    ...(platform && { model: config.llm.siftModel }),
  })).digest('hex').slice(0, 16);

  const canResume = progress?.fingerprint === fingerprint && Array.isArray(progress.batches) && progress.batches.length === batches.length;
  const batchResults = canResume ? progress.batches.map((b) => (b && Array.isArray(b.proposals) ? b : null)) : Array(batches.length).fill(null);
  if (platform && !canResume) onProgress?.({ fingerprint, batches: [...batchResults] });

  const batchErrors = [];
  await mapConcurrent(batches, config.siftConcurrency ?? 3, async (batch, i) => {
    if (batchResults[i]) return;
    try {
      batchResults[i] = await siftBatch({
        llm, day, scope, model: config.llm.siftModel, batch, previews, priorById, platform,
      });
    } catch (err) {
      if (err instanceof LlmPending || (!(err instanceof LlmError) && !(err instanceof DailyTokenLimit))) throw err;
      batchErrors[i] = err;
      batchResults[i] = { failed: true, error: err.message };
    }
    onProgress?.({ fingerprint, batches: [...batchResults] });
  });
  const failedIds = new Set(batches.flatMap((batch, i) => batchErrors[i] ? batch.map(it => it.id) : batchResults[i]?.failedIds ?? []));
  stats.batches = batches.length;
  stats.unsifted = failedIds.size;
  const retry = failedIds.size ? { fingerprint, failedIds: [...failedIds] } : null;
  if (failedIds.size === candidates.length) {
    onAllFailed?.(() => db.tx(() => {
      saveFates(writeFate, fates);
      onComplete?.(stats, retry);
    }));
    const splitError = batchResults.find(result => result?.error?.message)?.error;
    throw batchErrors.find(Boolean) ?? new LlmError(splitError.message, { code: splitError.code });
  }

  let totalUsage = null;
  let lastModel = '';
  let totalSplits = 0;
  const allProposals = [];
  const allIgnored = [];
  const batchOverflow = [];
  for (const res of batchResults) {
    if (res.failed) continue;
    totalUsage = addUsage(totalUsage, res.usage);
    if (res.model) lastModel = res.model;
    totalSplits += res.splits || 0;
    stats.dropped += res.dropped || 0;
    allProposals.push(...res.proposals);
    allIgnored.push(...res.ignored);
    if (res.overflowIgnored?.length) batchOverflow.push(...res.overflowIgnored);
  }
  const { kept, overflowIgnored } = mergeProposals(allProposals);

  stats.usage = totalUsage;
  stats.model = lastModel;
  stats.splits = totalSplits;
  const used = new Set();
  db.tx(() => {
    saveFates(writeFate, fates);
    const owner = platform ? null : db.userId;
    let seq = db.get('SELECT COUNT(*) AS n FROM shifts WHERE owner_user_id IS ? AND day=?', owner, day).n;
    for (const s of kept) {
      const picked = s.itemIds.map((id) => candidateById.get(id)).filter((it) => it && !used.has(it.id));
      if (!picked.length) continue;
      const stage = s.stage || 'formed';
      const prior = priorById.has(s.continues) ? db.get(`SELECT s.* FROM ${previewsFrom} s
        WHERE s.id=? AND s.stage='emerging' AND s.day<? AND ${previewFilter}`, s.continues, day) : null;
      const oldItems = !prior ? [] : platform
        ? db.all(`SELECT i.* FROM ${platformItems} i JOIN shifts s ON s.id=? WHERE ${publicEvidence}`, prior.id)
        : prior.owner_user_id === null
        ? db.all(`SELECT i.* FROM ${visibleItems} i WHERE i.shared_shift_id=? AND (i.shift_id IS NULL OR i.shift_id=i.shared_shift_id)
            AND ${itemScope.public}`, prior.id)
        : db.all(`SELECT i.* FROM ${visibleItems} i WHERE i.shift_id=?`, prior.id);
      const linked = [...oldItems, ...picked];
      // 同一弱预告最多两条线索；更多未补齐缺口的观察作为独立快照。
      const resume = prior && (stage === 'formed' || linked.length <= 2);
      const items = resume ? linked : picked;
      const data = [day, clip(s.title, 28), clip(s.shift, 400), clip(s.who, 80), s.kind, items.length, stage,
        JSON.stringify(recipeFrom(s.recipe, items)), stage === 'emerging' ? clip(s.missingEvidence, 300) : ''];
      let shiftId;
      if (resume && prior.owner_user_id === owner && (!platform || prior.sift_scope === 'public')) {
        shiftId = prior.id;
        db.run('INSERT INTO shift_history VALUES (?,?,?,?)', shiftId, prior.day, prior.stage, JSON.stringify(prior));
        db.run(`UPDATE shifts SET day=?,title=?,shift=?,who=?,kind=?,item_count=?,stage=?,recipe_json=?,missing_evidence=?,days_seen=? WHERE id=? AND owner_user_id IS ?`,
          ...data, prior.days_seen + daysBetween(prior.day, day), shiftId, owner);
      } else {
        do { shiftId = `${day}-s${++seq}-${owner ?? 'public'}`; } while (db.get('SELECT id FROM shifts WHERE id=?', shiftId));
        // 账号从共享预告另建副本，平台从旧单机预告另建共享变化。
        db.run(`INSERT INTO shifts (day,title,shift,who,kind,item_count,stage,recipe_json,missing_evidence,created_at,id,owner_user_id,sift_scope,days_seen)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...data, nowIso(), shiftId, owner, scope, resume ? prior.days_seen + daysBetween(prior.day, day) : 1);
        if (resume) {
          for (const it of oldItems) writeFate(it.id, 'shift', '', shiftId);
        }
      }
      for (const it of picked) {
        used.add(it.id);
        writeFate(it.id, 'shift', '', shiftId);
      }
      stats.shifts += 1;
      stats.inShifts += picked.length;
    }
    const mark = (it, reason) => {
      if (!it || used.has(it.id)) return;
      used.add(it.id);
      writeFate(it.id, 'offtopic', reason);
      stats.offtopic += 1;
    };
    for (const g of allIgnored) mark(candidateById.get(g.id), g.reason);
    for (const o of [...overflowIgnored, ...batchOverflow]) mark(candidateById.get(o.id), o.reason);
    for (const it of candidates) {
      if (!failedIds.has(it.id)) mark(it, '和个人能做的事关系不大');
    }
    onComplete?.(stats, retry);
  });
  return stats;
}
