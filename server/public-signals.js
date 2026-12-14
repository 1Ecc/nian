import { UserError } from './follow.js';
import { ShiftKind } from './pipeline/schemas.js';
import { sourceRunnable, sourceWebsite } from './pipeline/sources.js';
import { funnelView, itemFilters, itemPage, itemView, signalRange } from './signals.js';
import { dayOf, evidenceUrl, shiftDay } from './util.js';

const publicSource = 'src.owner_user_id IS NULL AND src.builtin = 1';
const publicItem = "i.owner_user_id IS NULL AND i.source_id <> 'drop'";
const itemSource = 'JOIN sources src ON src.id = i.source_id';
const allowedItem = `${publicItem} AND ${publicSource} AND src.enabled = 1`;
const publicFate = "COALESCE(i.public_fate, 'new')";
const formedShift = "s.owner_user_id IS NULL AND s.stage = 'formed'";
// 旧公共变化仍可使用迁移前保存的依据关联。
const evidenceLink = '(i.public_shift_id = s.id OR (s.sift_scope IS NULL AND i.shift_id = s.id))';
const evidenceDay = 'COALESCE(CASE WHEN i.public_shift_id = s.id THEN i.public_shift_day END, i.day)';
const hasEvidence = `EXISTS (SELECT 1 FROM items i ${itemSource} WHERE ${evidenceLink} AND ${allowedItem})`;

// 窗口内每个变化只取最后一次已成形观察。历史观察只使用当时已有的公共依据。
const observed = `WITH observations AS (
  SELECT s.id, s.day, NULL AS snapshot FROM shifts s
  WHERE s.day BETWEEN ? AND ? AND ${formedShift} AND ${hasEvidence}
  UNION ALL
  SELECT s.id, h.day, h.snapshot FROM shift_history h JOIN shifts s ON s.id = h.shift_id
  WHERE h.day BETWEEN ? AND ? AND h.stage = 'formed' AND ${formedShift}
    AND EXISTS (SELECT 1 FROM items i ${itemSource}
      WHERE ${evidenceLink} AND ${allowedItem} AND ${evidenceDay} <= h.day)
), ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY id ORDER BY day DESC, snapshot IS NULL DESC) AS newest
  FROM observations
)`;

function publicFunnel(db, from, to) {
  const fates = Object.fromEntries(db.all(`SELECT ${publicFate} AS fate, COUNT(*) AS n
    FROM items i ${itemSource} WHERE ${allowedItem} AND i.day BETWEEN ? AND ?
    GROUP BY ${publicFate}`, from, to).map(r => [r.fate, r.n]));
  const { n: formed } = db.get(observed + 'SELECT COUNT(*) AS n FROM ranked WHERE newest = 1', from, to, from, to);
  return funnelView(from, to, fates, { formed }, 0);
}

function summary(db, config, day) {
  const weekFrom = shiftDay(day, -6);
  const sources = db.all(`SELECT src.*, (SELECT COUNT(*) FROM items i
    WHERE i.source_id = src.id AND ${publicItem} AND i.day BETWEEN ? AND ?) AS scanned
    FROM sources src WHERE ${publicSource} ORDER BY src.created_at`, weekFrom, day).map(s => {
    const cfg = JSON.parse(s.config);
    return {
      id: s.id, kind: s.kind, name: s.name, desc: s.descr, on: Boolean(s.enabled), builtin: true,
      runnable: sourceRunnable({ ...s, config: cfg }, config),
      scanned: s.scanned, picked: 0, ratio: null,
      lastSuccessAt: s.last_ok_at, lastErrorAt: s.last_error_at, consecutiveFailures: s.consecutive_failures || 0,
      error: s.last_error, websiteUrl: sourceWebsite(s, cfg),
    };
  });
  return {
    brand: 'nian', day,
    funnel: { today: publicFunnel(db, day, day), week: publicFunnel(db, weekFrom, day) },
    sources, run: { partial: false, note: '' },
  };
}

function listItems(db, query) {
  const { where, args } = itemFilters(query, { fateColumn: publicFate, shiftColumn: 's.id' });
  const page = itemPage(query);
  const sql = `FROM items i ${itemSource}
    LEFT JOIN shifts s ON s.id = COALESCE(i.public_shift_id, i.shift_id) AND ${evidenceLink} AND ${formedShift}
    WHERE ${allowedItem} AND ${where}`;
  const { n: total } = db.get(`SELECT COUNT(*) AS n ${sql}`, ...args);
  const rows = db.all(`SELECT i.id, i.title, i.url, i.author, i.source_id, i.published_at, i.day, i.score, i.summary,
    ${publicFate} AS fate, COALESCE(i.public_fate_reason, '') AS fate_reason, 0 AS rescued,
    s.id AS shift_id, src.name AS source_name, s.stage, s.kind, s.title AS shift_title, 'pool' AS shift_fate, '' AS shift_reason
    ${sql} ORDER BY i.day DESC, COALESCE(i.score, 50) DESC, i.id LIMIT ? OFFSET ?`, ...args, ...page);
  return { total, items: rows.map(itemView) };
}

const shiftColumns = 's.id, s.day, s.kind, s.title, s.shift, s.who, s.recipe_json, s.days_seen';

function shiftView(db, row, through = null) {
  const evidence = db.all(`SELECT i.id, i.title, i.url, i.author AS "from", i.source_id AS source,
    COALESCE(i.published_at, i.fetched_at) AS at
    FROM shifts s JOIN items i ON ${evidenceLink} ${itemSource}
    WHERE s.id = ? AND ${allowedItem} AND (? IS NULL OR ${evidenceDay} <= ?)
    ORDER BY i.id`, row.id, through, through).map(it => ({ ...it, url: evidenceUrl(it.url) }));
  const recipe = JSON.parse(row.recipe_json);
  return {
    id: row.id, day: row.day, stage: 'formed', kind: row.kind, title: row.title, shift: row.shift, contrast: row.shift,
    who: row.who, count: evidence.length, fate: 'pool', reason: '', prioritized: false,
    cardId: null, cardTitle: '', missingEvidence: '', daysSeen: row.days_seen, sentToWaitId: null,
    recipe: { tools: recipe.tools || [], effort: recipe.effort || '', cost: recipe.cost || '',
      references: evidence.filter(it => it.url).map(({ title, url }) => ({ title, url })) },
    evidence,
  };
}

function listShifts(db, { from, to, stage, kind }) {
  if (stage !== undefined && stage !== 'formed') throw new UserError('未登录仅支持查看已成形变化');
  if (kind && !ShiftKind.safeParse(kind).success) throw new UserError('未知的变化类型');
  const rows = db.all(observed + `SELECT ${shiftColumns}, r.day AS observed_day, r.snapshot
    FROM ranked r JOIN shifts s ON s.id = r.id
    WHERE r.newest = 1 AND (? = '' OR COALESCE(json_extract(r.snapshot, '$.kind'), s.kind) = ?)
    ORDER BY r.day DESC, s.id`, from, to, from, to, kind || '', kind || '');
  return rows.map(row => {
    if (!row.snapshot) return shiftView(db, row);
    const { kind, title, shift, who, recipe_json, days_seen } = JSON.parse(row.snapshot);
    return shiftView(db, { id: row.id, day: row.observed_day, kind, title, shift, who, recipe_json, days_seen }, row.observed_day);
  }).sort((a, b) => b.day.localeCompare(a.day) || b.count - a.count);
}

export function latestPublicShifts(db, day) {
  const { day: latest } = db.get(observed + `SELECT MAX(o.day) AS day FROM observations o
    LEFT JOIN kv p ON p.k='public_sift:' || o.day
    WHERE p.k IS NULL OR (json_extract(p.v,'$.ready') AND NOT COALESCE(json_extract(p.v,'$.degraded'),0))`,
  '0000-00-00', day, '0000-00-00', day);
  return latest ? listShifts(db, { from: latest, to: latest }) : [];
}

function getShift(db, id) {
  const row = db.get(`SELECT ${shiftColumns} FROM shifts s WHERE s.id = ? AND ${formedShift} AND ${hasEvidence}`, id);
  if (!row) throw new UserError('没有这条变化', 404);
  return shiftView(db, row);
}

export function readPublicSignals({ db, config, now = () => new Date() }, [, route, id], query) {
  if (id) return { shift: getShift(db, id) };
  const today = () => dayOf(now(), config.tz);
  if (route === 'summary') return summary(db, config, today());
  const options = { ...query, ...signalRange(query, today) };
  if (route === 'items') return listItems(db, options);
  return { shifts: listShifts(db, options) };
}
