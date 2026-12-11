import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { feedback } from './feedback.js';
import { UserError } from './follow.js';
import { dimNames, hoursFromDays, initializeMe, projectProfile } from './me-profile.js';
import { getProfile } from './profile.js';
import { DimensionDraft, investment } from './pipeline/schemas.js';
import { dayOf, nowIso, shiftDay } from './util.js';

export function input(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) throw new UserError(`请检查填写的内容（${result.error.issues[0].path.join('.') || '请求体'}）`);
  return result.data;
}

export function ensureMe(db, config) {
  initializeMe(db, getProfile(db, config));
}

export function dimension(db, id) {
  const r = db.get('SELECT * FROM me_dimensions WHERE user_id = $user AND id=?', id);
  if (!r) throw new UserError('没有这个维度', 404);
  const events = db.all('SELECT * FROM me_dimension_events WHERE user_id = $user AND dim_id=? AND revoked=0 ORDER BY created_at DESC,rowid DESC', id);
  return dimensionView(r, events);
}

function dimensionView(r, events) {
  return { id: r.id, name: dimNames[r.id], lit: Boolean(r.lit), updatedAt: r.updated_at, summary: r.summary, about: r.about,
    goals: JSON.parse(r.goals_json), timeline: events.map(e => ({ id: e.id, dateLabel: e.date_label, kind: e.kind,
      title: e.title, detail: e.detail, revocable: Boolean(e.revocable), createdAt: e.created_at })) };
}

export function proposalView(p) {
  return { id: p.id, targetType: p.target_type, dimId: p.dim_id, condKey: p.cond_key, addText: p.add_text,
    appendAbout: p.append_about, timelineTitle: p.timeline_title, timelineDesc: p.timeline_desc,
    text: p.text, evidence: p.evidence, status: p.status, createdAt: p.created_at };
}

export function getMe(db, config, day = dayOf(new Date(), config.tz)) {
  ensureMe(db, config);
  const rows = db.all('SELECT * FROM me_dimensions WHERE user_id = $user ORDER BY lit DESC, CASE WHEN lit=1 THEN updated_at END DESC,rowid');
  const events = Map.groupBy(db.all('SELECT * FROM me_dimension_events WHERE user_id = $user AND revoked=0 ORDER BY created_at DESC,rowid DESC'), e => e.dim_id);
  const dimensions = rows.map(row => dimensionView(row, events.get(row.id) ?? []));
  const conditions = db.kvGet('me_conditions');
  const { byText, blockedWeek } = weeklyWontHits(db, day);
  const pendingDiscoveries = db.all("SELECT * FROM learned_proposals WHERE user_id = $user AND status='pending' ORDER BY created_at DESC,rowid").map(proposalView);
  return {
    dimensions,
    conditions: { ...conditions, wont: conditions.wont.map(row => ({ ...row, blocked: byText.get(row.text.trim()) ?? 0 })) },
    pendingDiscoveries,
    portrait: portraitView(db.kvGet('me_portrait'), portraitBasis({ dimensions, conditions })),
    stats: { ...meStats(db), blockedWeek },
  };
}

function weeklyWontHits(db, day) {
  const byText = new Map();
  let blockedWeek = 0;
  for (let offset = 0; offset < 7; offset++) {
    const counts = db.kvGet(`wont_hits:${shiftDay(day, -offset)}`, {});
    for (const [text, count] of Object.entries(counts)) {
      byText.set(text, (byText.get(text) ?? 0) + count);
      blockedWeek += count;
    }
  }
  return { byText, blockedWeek };
}

/** 画像依据的指纹：点亮维度的三块内容 + 条件。变了就说明小念写的那段话过时了。 */
export function portraitBasis({ dimensions, conditions }) {
  const lit = dimensions.filter(d => d.lit).map(({ id, summary, about, goals }) => ({ id, summary, about, goals }));
  return createHash('sha256').update(JSON.stringify({ lit, conditions })).digest('hex').slice(0, 16);
}

function portraitView(saved, basis) {
  if (!saved) return null;
  const { headline, tags, lines, writtenAt } = saved;
  return { headline, tags, lines, writtenAt, stale: saved.basis !== basis };
}

/** 「关于你」卡底部的几个数：认识多久、聊过几次、看过几次拍板。 */
function meStats(db) {
  const since = db.get(`SELECT MIN(t) AS t FROM (
    SELECT MIN(created_at) AS t FROM me_dimension_events WHERE user_id = $user
    UNION ALL SELECT MIN(decided_at) FROM decisions WHERE user_id = $user
    UNION ALL SELECT created_at FROM users WHERE id = $user)`)?.t ?? null;
  const talks = db.get("SELECT COUNT(*) AS n FROM me_dimension_events WHERE user_id = $user AND kind='dialog'").n;
  const decisions = db.get('SELECT COUNT(*) AS n FROM decisions WHERE user_id = $user').n;
  return { since, talks, decisions };
}

export function storeDimension(db, id, draft, { day, kind, title, detail = '', addedAbout = '', addedGoal = '', addedSummary = '' }) {
  dimension(db, id);
  const { about, goals, summary } = input(DimensionDraft, draft);
  const at = nowIso();
  db.run('UPDATE me_dimensions SET about=?,goals_json=?,summary=?,lit=1,updated_at=? WHERE user_id = $user AND id=?',
    about, JSON.stringify(goals), summary, at, id);
  db.run(`INSERT INTO me_dimension_events (user_id, id,dim_id,date_label,kind,title,detail,revocable,added_about,added_goal,added_summary,created_at)
    VALUES ($user,?,?,?,?,?,?,?,?,?,?,?)`, randomUUID(), id, day, kind, title, detail, Number(kind === 'auto'), addedAbout, addedGoal, addedSummary, at);
}

export function resetDimension(db, id) {
  dimension(db, id);
  db.run("UPDATE me_dimensions SET lit=0,summary='',about='',goals_json='[]',updated_at=NULL WHERE user_id = $user AND id=?", id);
  db.run('UPDATE me_dimension_events SET revoked=1 WHERE user_id = $user AND dim_id=?', id);
  db.run('DELETE FROM me_dialog_sessions WHERE user_id = $user AND dim_id=?', id);
}

export function revokeEvent(db, id, eventId) {
  const dim = dimension(db, id);
  const e = db.get('SELECT * FROM me_dimension_events WHERE user_id = $user AND id=? AND dim_id=?', eventId, id);
  if (!e) throw new UserError('没有这条动态', 404);
  if (!e.revocable) throw new UserError('只能撤回自动补充的动态', 409);
  if (e.revoked) return;
  const about = dim.about.split('\n').filter(line => !e.added_about || line !== e.added_about).join('\n');
  const goals = dim.goals.filter(g => g !== e.added_goal);
  const summary = dim.summary === e.added_summary ? (goals[0] || about.slice(0, 240)) : dim.summary;
  const lit = Boolean(about || goals.length || summary || dim.timeline.some(row => row.id !== eventId));
  db.run('UPDATE me_dimensions SET about=?,goals_json=?,summary=?,lit=?,updated_at=? WHERE user_id = $user AND id=?',
    about, JSON.stringify(goals), summary, Number(lit), nowIso(), id);
  db.run('UPDATE me_dimension_events SET revoked=1 WHERE user_id = $user AND id=?', eventId);
  feedback(db, 'revoke', 'dimension_event', eventId, { dimId: id });
}

const entry = z.string().trim().min(1).max(200);
const entries = z.array(z.union([entry, z.strictObject({ text: entry, fromAuto: z.boolean().optional() })])).max(40);
const patch = z.strictObject({ invest: z.strictObject({
  ...investment, days: z.array(z.number().min(0).max(24)).length(7).optional(), allowOverCap: z.boolean().optional(),
}).optional(),
  have: entries.optional(), wont: entries.optional(), limits: entries.optional() });
export function storeConditions(db, body) {
  const edit = input(patch, body);
  if (!Object.keys(edit).length || (edit.invest && !Object.keys(edit.invest).length)) throw new UserError('请选择要更新的条件');
  const c = db.kvGet('me_conditions');
  if (edit.invest) {
    const { days, hoursPerWeek } = edit.invest;
    Object.assign(c.invest, edit.invest);
    if (days) c.invest.hoursPerWeek = hoursFromDays(days);
    else if (hoursPerWeek !== undefined) delete c.invest.days;
  }
  for (const key of ['have', 'wont', 'limits']) {
    if (edit[key]) c[key] = edit[key].map(v => typeof v === 'string' ? c[key].find(row => row.text === v) || { text: v } : v);
  }
  db.kvSet('me_conditions', c);
}

export function updateMe(db, config, fn) {
  ensureMe(db, config);
  db.tx(() => {
    fn();
    projectProfile(db, getProfile(db, config));
  });
}
