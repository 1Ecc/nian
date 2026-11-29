// 筛：先用规则去重、去掉低分，再让模型把剩下的归并成“变化”。
// 每一条都会在当前账号留下去向和理由，信号页据此展示筛选过程。
import fs from 'node:fs';
import { visibleItems, visibleShifts, saveItemState } from '../visibility.js';
import { canonicalUrl, clip, daysBetween, normTitle, shiftDay, evidenceUrl, nowIso } from '../util.js';
import { SiftOutput } from './schemas.js';

const PROMPT = fs.readFileSync(new URL('./prompts/sift.md', import.meta.url), 'utf8');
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
const publicItem = `i.owner_user_id IS NULL AND i.source_id <> 'drop' AND EXISTS (
  SELECT 1 FROM sources s WHERE s.id=i.source_id AND s.owner_user_id IS NULL AND s.builtin=1
)`;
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

/** 规则筛选：重复的、来源评分低的、超出当天处理上限的，直接标记去向。返回要送模型的候选。 */
function planPrefilter(db, config, day, scope) {
  const fresh = db.all(
    `SELECT i.* FROM ${visibleItems} i WHERE i.day=? AND i.fate='new' AND ${itemScope[scope]}
     AND (i.rescued=1 OR NOT EXISTS (SELECT 1 FROM user_source_prefs p WHERE p.user_id=$user AND p.source_id=i.source_id AND p.enabled=0))
     AND (i.rescued=1 OR NOT EXISTS (SELECT 1 FROM sources s WHERE s.id=i.source_id AND s.owner_user_id=$user AND s.enabled=0))
     ORDER BY i.rescued DESC, COALESCE(i.score, 50) DESC, COALESCE(i.published_at, i.fetched_at) DESC, i.rowid`,
    day,
  );
  if (!fresh.length) return { candidates: [], counts: { dup: 0, weak: 0 }, fates: [] };
  const fates = [];
  const setFate = (id, fate, reason) => fates.push({ id, fate, reason });

  // 前 7 天已经看过的链接和标题
  const seenUrl = new Map();
  const seenTitle = new Map();
  for (const old of db.all(`SELECT i.url,i.title FROM ${visibleItems} i
    WHERE i.day<? AND i.day>=? AND i.fate NOT IN ('dup','new') AND ${itemScope[scope]}`, day, shiftDay(day, -7))) {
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

function saveFates(db, fates) {
  for (const { id, fate, reason } of fates) saveItemState(db, id, fate, reason);
}

export function prefilter(db, config, day, scope = 'public') {
  return db.tx(() => {
    const { candidates, counts, fates } = planPrefilter(db, config, day, scope);
    saveFates(db, fates);
    return { candidates, counts };
  });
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

/** 每个范围独立归并，私人线索和历史预告都不会进入公共请求。 */
export async function siftDay({ db, llm, config, day, scope = 'public', onComplete }) {
  const { candidates, counts, fates } = planPrefilter(db, config, day, scope);
  const stats = { ...counts, candidates: candidates.length, shifts: 0, inShifts: 0, offtopic: 0, usage: null };
  if (!candidates.length) {
    db.tx(() => {
      saveFates(db, fates);
      onComplete?.(stats);
    });
    return stats;
  }

  // 模型这一步如果没做成，候选仍是“还没筛”的状态，下次从这里接着来。
  const previews = db.all(`SELECT s.id,s.title,s.missing_evidence FROM ${visibleShifts} s
    WHERE s.stage='emerging' AND s.day BETWEEN ? AND ? AND ${previewScope[scope]}
    ORDER BY s.day DESC,s.id LIMIT 50`, shiftDay(day, -7), shiftDay(day, -1));
  const priorIds = new Set(previews.map(s => s.id));
  const result = await llm.json({
    day,
    step: 'sift',
    scope,
    model: config.llm.siftModel,
    effort: 'medium',
    system: PROMPT,
    user: `近七天可续接的预告（id、标题、缺口）：${JSON.stringify(previews)}\n今天是 ${day}。下面是今天刷到的 ${candidates.length} 条，每条一行：编号、来源、标题、摘要。\n\n${candidates.map((it, i) => line(it, i + 1)).join('\n')}`,
    schema: SiftOutput,
  });

  stats.usage = result.usage;
  stats.model = result.model;
  const used = new Set();
  db.tx(() => {
    saveFates(db, fates);
    let seq = db.get('SELECT COUNT(*) AS n FROM shifts WHERE owner_user_id=$user AND day=?', day).n;
    for (const s of result.data.shifts.slice(0, MAX_SHIFTS)) {
      const picked = [...new Set(s.items)].map((n) => candidates[n - 1]).filter((it) => it && !used.has(it.id));
      if (!picked.length) continue;
      const stage = s.stage || 'formed';
      const prior = priorIds.has(s.continues) ? db.get(`SELECT s.* FROM ${visibleShifts} s
        WHERE s.id=? AND s.stage='emerging' AND s.day<? AND ${previewScope[scope]}`, s.continues, day) : null;
      const oldItems = !prior ? [] : prior.owner_user_id === null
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
      if (resume && prior.owner_user_id === db.userId) {
        shiftId = prior.id;
        db.run('INSERT INTO shift_history VALUES (?,?,?,?)', shiftId, prior.day, prior.stage, JSON.stringify(prior));
        db.run(`UPDATE shifts SET day=?,title=?,shift=?,who=?,kind=?,item_count=?,stage=?,recipe_json=?,missing_evidence=?,days_seen=? WHERE id=? AND owner_user_id=$user`,
          ...data, prior.days_seen + daysBetween(prior.day, day), shiftId);
      } else {
        do { shiftId = `${day}-s${++seq}-${db.userId}`; } while (db.get('SELECT id FROM shifts WHERE id=?', shiftId));
        // 即使只归并公共原料，账号模型产出的变化也留在账号内。共享预告由账号副本续接。
        db.run(`INSERT INTO shifts (day,title,shift,who,kind,item_count,stage,recipe_json,missing_evidence,created_at,id,owner_user_id,sift_scope,days_seen)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,$user,?,?)`, ...data, nowIso(), shiftId, scope, resume ? prior.days_seen + daysBetween(prior.day, day) : 1);
        if (resume) {
          for (const it of oldItems) saveItemState(db, it.id, 'shift', '', shiftId);
        }
      }
      for (const it of picked) {
        used.add(it.id);
        saveItemState(db, it.id, 'shift', '', shiftId);
      }
      stats.shifts += 1;
      stats.inShifts += picked.length;
    }
    const mark = (it, reason) => {
      if (!it || used.has(it.id)) return;
      used.add(it.id);
      saveItemState(db, it.id, 'offtopic', reason);
      stats.offtopic += 1;
    };
    for (const g of result.data.ignored) for (const n of g.items) mark(candidates[n - 1], clip(g.reason, 120));
    for (const it of candidates) mark(it, '模型没有交代去向，按无关处理');
    onComplete?.(stats);
  });
  return stats;
}
