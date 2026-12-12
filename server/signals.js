import { allowedPublicEvidence, signalItems, signalShifts, shiftEvidence, visibleItems, visibleShifts, visibleSources, saveShiftState, saveRescue } from './visibility.js';
import { randomUUID } from 'node:crypto';
import { feedback } from './feedback.js';
import { UserError } from './follow.js';
import { waitView } from './follow-views.js';
import { ShiftKind } from './pipeline/schemas.js';
import { dayOf, daysBetween, evidenceUrl, nowIso, shiftDay } from './util.js';

const PREVIEW_WINDOW = 14;
const PREVIEW_EXPIRY = 7;

function integer(value, min) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min) throw new UserError('分页参数不正确');
  return n;
}

export function signalRange(q, today) {
  const to = q.day ?? today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to) || !Number.isFinite(Date.parse(to)) || shiftDay(to, 0) !== to) throw new UserError('日期无效');
  const days = q.range === 'week' ? 7 : q.range === 'today' ? 1 : Number(q.range ?? 1);
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new UserError('请选择 1 到 30 天');
  return { from: shiftDay(to, 1 - days), to };
}

// 预告跨日补证后沿用同一 ID。每个时间窗口取其中最后一次观察，历史日仍可核查。
const evidenceDay = 'COALESCE(CASE WHEN i.public_shift_id=s.id THEN i.public_shift_day END,i.day)';
const observed = `WITH observations AS (
  SELECT id,day,stage,NULL AS snapshot FROM ${signalShifts} WHERE day BETWEEN ? AND ?
  UNION ALL SELECT h.shift_id,h.day,h.stage,h.snapshot FROM shift_history h
  JOIN ${signalShifts} s ON s.id=h.shift_id WHERE h.day BETWEEN ? AND ?
    AND (s.owner_user_id IS NOT NULL OR EXISTS (
      SELECT 1 FROM ${visibleItems} i WHERE ${allowedPublicEvidence} AND ${evidenceDay}<=h.day))
), ranked AS (
  SELECT *,ROW_NUMBER() OVER (PARTITION BY id ORDER BY day DESC) AS newest FROM observations
)`;

/** 筛选漏斗：看了多少、各种去向各多少、归并成几个变化、写成几张卡。 */
export function funnel(db, from, to) {
  const fates = Object.fromEntries(db.all(`SELECT fate, COUNT(*) AS n FROM ${signalItems} WHERE day >= ? AND day <= ? GROUP BY fate`, from, to).map((r) => [r.fate, r.n]));
  const stages = Object.fromEntries(db.all(observed + 'SELECT stage,count(*) AS n FROM ranked WHERE newest=1 GROUP BY stage', from, to, from, to).map(r => [r.stage, r.n]));
  const cards = db.get('SELECT COUNT(*) AS n FROM cards WHERE user_id = $user AND day >= ? AND day <= ?', from, to).n;
  return funnelView(from, to, fates, stages, cards);
}

export function funnelView(from, to, fates, stages, cards) {
  const scanned = Object.values(fates).reduce((a, b) => a + b, 0);
  return {
    from,
    to,
    scanned,
    dup: fates.dup || 0,
    weak: fates.weak || 0,
    offtopic: fates.offtopic || 0,
    pending: fates.new || 0,
    relevant: fates.shift || 0,
    shifts: stages.formed || 0, formed: stages.formed || 0, emerging: stages.emerging || 0,
    byFate: { shift: 0, offtopic: 0, weak: 0, dup: 0, new: 0, ...fates },
    cards,
  };
}

const FATES = new Set(['dup', 'weak', 'offtopic', 'shift', 'new']);

export function itemFilters({ from, to, fate, source, shift, q }, { fateColumn = 'i.fate', shiftColumn = 'i.shift_id' } = {}) {
  const where = ['i.day >= ?', 'i.day <= ?'];
  const args = [from, to];
  if (fate && fate !== 'all' && !FATES.has(fate)) throw new UserError('未知的条目去向');
  if (FATES.has(fate)) { where.push(`${fateColumn} = ?`); args.push(fate); }
  if (source) { where.push('i.source_id = ?'); args.push(source); }
  if (shift) { where.push(`${shiftColumn} = ?`); args.push(shift); }
  if (q) { where.push('(i.title LIKE ? OR i.summary LIKE ? OR i.author LIKE ? OR src.name LIKE ? OR i.source_id LIKE ?)'); const like = `%${q.replace(/[%_]/g, '')}%`; args.push(like, like, like, like, like); }
  return { where: where.join(' AND '), args };
}

export function itemPage({ limit = 60, offset = 0 }) {
  const start = integer(offset, 0);
  if (start > 10000) throw new UserError('最多翻到第 10000 条，请缩小日期范围');
  return [Math.min(200, integer(limit, 1)), start];
}

export function itemView(r) {
  return {
    id: r.id, title: r.title, url: evidenceUrl(r.url), from: r.author, source: r.source_id, at: r.published_at, day: r.day, score: r.score, summary: r.summary,
    fate: r.fate, reason: r.fate_reason, rescued: Boolean(r.rescued),
    sourceName: r.source_name || (r.source_id === 'drop' ? '你丢的' : r.source_id), shiftId: r.shift_id, shiftTitle: r.shift_title,
    shift: r.shift_id ? { id: r.shift_id, stage: r.stage, kind: r.kind, title: r.shift_title, fate: r.shift_fate, reason: r.shift_reason } : null,
  };
}

/** 信号页的明细：某个范围内刷到的条目，按去向、来源、关键词筛。 */
export function listItems(db, query) {
  const { where, args } = itemFilters(query);
  const sql = `FROM ${signalItems} i LEFT JOIN ${visibleSources} src ON src.id = i.source_id LEFT JOIN ${signalShifts} s ON s.id = i.shift_id WHERE ${where}`;
  const total = db.get(`SELECT COUNT(*) AS n ${sql}`, ...args).n;
  const rows = db.all(
    `SELECT i.id, i.title, i.url, i.author, i.source_id, i.published_at, i.day, i.score, i.fate, i.fate_reason, i.rescued, i.summary,
            s.id AS shift_id, src.name AS source_name, s.stage, s.kind, s.title AS shift_title, s.fate AS shift_fate, s.fate_reason AS shift_reason
     ${sql} ORDER BY i.day DESC, i.rescued DESC, COALESCE(i.score, 50) DESC, i.id LIMIT ? OFFSET ?`,
    ...args, ...itemPage(query),
  );
  return {
    total,
    items: rows.map(itemView),
  };
}

const shiftSelect = `SELECT s.*, c.body FROM ${signalShifts} s LEFT JOIN cards c ON c.id=s.card_id AND c.user_id=$user`;

function previewExpiry(db, current, day) {
  const expired = current.stage === 'emerging' && !current.sent_to_wait_id && daysBetween(current.day, day) > PREVIEW_EXPIRY
    // 旧公共预告由账号副本续接，原记录保留给其他账号。
    && (current.owner_user_id !== null || !db.get(`SELECT 1 FROM items i
      JOIN user_item_states t ON t.item_id=i.id AND t.user_id=$user
      JOIN shifts successor ON successor.id=t.shift_id AND successor.owner_user_id=$user
      WHERE i.shift_id=? AND successor.days_seen>1 AND successor.day>? AND successor.day<=? LIMIT 1`, current.id, current.day, day));
  return { expired, expiredNote: expired ? '7 天内没等到关键证据' : '' };
}

function shiftView(db, s, { current = s, day, through = null }) {
  const evidence = db.all(`SELECT i.id,i.title,i.url,i.author AS "from",i.source_id AS source,COALESCE(i.published_at,i.fetched_at) AS at
    FROM ${visibleItems} i JOIN ${visibleShifts} s ON s.id=?
    WHERE ${shiftEvidence} AND (? IS NULL OR ${evidenceDay}<=?)
    ORDER BY i.rescued DESC,i.id`, s.id, through, through).map(it => ({ ...it, url: evidenceUrl(it.url) }));
  const recipe = JSON.parse(s.recipe_json);
  return { id: s.id, day: s.day, stage: s.stage, kind: s.kind, title: s.title, shift: s.shift, contrast: s.shift,
    who: s.who, count: s.owner_user_id === null ? evidence.length : s.item_count, fate: s.fate, reason: s.fate_reason, prioritized: Boolean(s.prioritized),
    cardId: s.card_id, cardTitle: s.body ? JSON.parse(s.body).title : '', missingEvidence: s.missing_evidence,
    daysSeen: s.days_seen, sentToWaitId: s.sent_to_wait_id,
    ...(s.stage === 'emerging' && previewExpiry(db, current, day)),
    recipe: { tools: recipe.tools || [], effort: recipe.effort || '', cost: recipe.cost || '',
      references: evidence.filter(e => e.url).map(({ title, url }) => ({ title, url })) }, evidence };
}

export function getShift(db, id, day = dayOf(undefined, process.env.NIAN_TZ || undefined)) {
  const row = db.get(shiftSelect + ' WHERE s.id=?', id);
  if (!row) throw new UserError('没有这条变化', 404);
  return shiftView(db, row, { day });
}

export function listShifts(db, { from, to, day, stage = 'formed', kind }) {
  if (!['all', 'emerging', 'formed'].includes(stage)) throw new UserError('未知的变化阶段');
  if (kind && !ShiftKind.safeParse(kind).success) throw new UserError('未知的变化类型');
  // 预告需要跨日观察。明确指定某一天时仍可查该天的历史快照。
  const previewFrom = shiftDay(to, 1 - PREVIEW_WINDOW);
  const start = stage === 'emerging' && (!day || from !== to) && from > previewFrom ? previewFrom : from;
  const rows = db.all(observed + `SELECT s.*,c.body,r.snapshot FROM ranked r JOIN ${signalShifts} s ON s.id=r.id
    LEFT JOIN cards c ON c.id=s.card_id AND c.user_id=$user WHERE r.newest=1 AND (?='all' OR r.stage=?)
    AND (?='' OR COALESCE(json_extract(r.snapshot,'$.kind'),s.kind)=?)
    ORDER BY r.day DESC,s.prioritized DESC,CASE s.fate WHEN 'card' THEN 0 WHEN 'pool' THEN 1 ELSE 2 END,
      COALESCE(json_extract(r.snapshot,'$.item_count'),s.item_count) DESC,s.id`, start, to, start, to, stage, stage, kind || '', kind || '');
  return rows.map(row => {
    if (!row.snapshot) return shiftView(db, row, { day: to });
    const { day, stage, kind, title, shift, who, item_count, recipe_json, missing_evidence, days_seen } = JSON.parse(row.snapshot);
    return shiftView(db, { ...row, day, stage, kind, title, shift, who, item_count, recipe_json, missing_evidence, days_seen },
      { current: row, day: to, through: day });
  }).sort((a, b) => Number(Boolean(a.expired)) - Number(Boolean(b.expired)));
}

export function listCards(db, { from, to }) {
  return db.all(`SELECT c.*,s.title AS shift_title,d.verdict,d.reason,d.decided_at FROM cards c
    LEFT JOIN ${visibleShifts} s ON c.shift_id=s.id LEFT JOIN decisions d ON c.id=d.card_id AND d.user_id=c.user_id
    WHERE c.user_id = $user AND c.day BETWEEN ? AND ? ORDER BY c.day DESC,c.rank`, from, to).map(c => {
    const { goal, title, suggest, suggestWhy, cost, slot } = JSON.parse(c.body);
    return { id: c.id, day: c.day, goal, title, shiftId: c.shift_id, shiftTitle: c.shift_title, suggest, suggestWhy, cost, slot: slot || 'main',
      decision: c.verdict ? { v: c.verdict, reason: c.reason, at: c.decided_at } : null };
  });
}

export function prioritize(db, id, value) {
  if (value !== undefined && typeof value !== 'boolean') throw new UserError('优先标记需要布尔值');
  db.tx(() => {
    const s = getShift(db, id);
    if (s.stage !== 'formed' || s.fate === 'card') throw new UserError('只能优先考虑尚未成卡的变化', 409);
    const next = value ?? !s.prioritized;
    if (next === s.prioritized) return;
    // 保留原略过理由，取消尚未消费的优先标记时恢复原去向。
    const fate = next ? 'pool' : (s.reason ? 'skipped' : s.fate);
    saveShiftState(db, id, { prioritized: Number(next), fate }, nowIso());
    feedback(db, 'prioritize', 'shift', id, { prioritized: next, title: s.title });
  });
  return getShift(db, id);
}

export function promote(db, id, day) {
  return db.tx(() => {
    const s = getShift(db, id, day);
    if (!s.sentToWaitId && s.stage !== 'emerging') throw new UserError('只能把预告放进在等', 409);
    const waitId = s.sentToWaitId || randomUUID();
    if (!s.sentToWaitId) {
      db.run(`INSERT INTO waits (user_id, id,title,wait_for,start_day,origin,ready_items_json,missing_items_json,status)
        VALUES ($user,?,?,?,?,'wish',?,?,'今天开始盯')`, waitId, s.title, s.missingEvidence, day,
      JSON.stringify(s.evidence.map(it => it.title)), JSON.stringify([s.missingEvidence]));
      saveShiftState(db, id, { sent_to_wait_id: waitId }, nowIso());
      feedback(db, 'add_wish', 'shift', id, { waitId, title: s.title });
    }
    return { wait: waitView(db.get('SELECT * FROM waits WHERE user_id = $user AND id=?', waitId)), shift: getShift(db, id, day) };
  });
}

export function rescue(db, rawId, body) {
  let id;
  try { id = decodeURIComponent(rawId); } catch { throw new UserError('条目编号无效'); }
  if (body.rescued !== undefined && typeof body.rescued !== 'boolean' || body.toggle !== undefined && typeof body.toggle !== 'boolean') throw new UserError('捞回标记需要布尔值');
  db.tx(() => {
    const it = db.get(`SELECT * FROM ${visibleItems} WHERE id=?`, id);
    if (!it) throw new UserError('没有这一条', 404);
    const next = body.rescued ?? (body.toggle ? !it.rescued : true);
    if (next === Boolean(it.rescued)) return;
    saveRescue(db, id, next, nowIso());
    if (next) {
      db.run(`INSERT INTO drops (user_id, id,text,created_at,rescue_item_id,status) VALUES ($user,?,?,?,?,'new')`, randomUUID(), [it.title, evidenceUrl(it.url)].filter(Boolean).join(' '), nowIso(), id);
    } else {
      db.run("DELETE FROM drops WHERE user_id = $user AND rescue_item_id=? AND status='new'", id);
    }
    feedback(db, 'rescue', 'item', id, { rescued: next, title: it.title });
  });
}
