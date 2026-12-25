import { ignoredActions } from './me-learned.js';
import { visibleItems } from './visibility.js';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { feedback } from './feedback.js';
import { UserError } from './follow.js';
import { askModel } from './me-dialog-legacy.js';
import { dimension, getMe, proposalView, storeConditions, storeDimension, updateMe } from './me.js';
import { LearnOutput, LegacyLearnOutput } from './pipeline/schemas.js';
import { hasProfileText } from './profile-values.js';
import { activeLenses, effectiveMemory, factView, forgetEpoch, intentView, memoryConditions,
  memoryKey, memoryRow, rejectInference, rejectedInferences, retireMemory, saveFact, saveIntent } from './memory.js';
import { lensInputs, refreshChangedLenses } from './memory-lenses.js';
import { inferenceHasText, numericValue } from './me-dialog-draft.js';
import { updateInvestment } from './me-profile.js';
import { clip, nowIso } from './util.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/learn.md', import.meta.url), 'utf8');
const learningCursor = 'memory_learn_cursor';

function newDecisions(db, prior) {
  const rows = db.all(`SELECT card_id,decided_at,reason FROM decisions WHERE user_id=$user
    AND decided_at>=? ORDER BY decided_at DESC,card_id`, prior?.at ?? '');
  const handled = new Set(prior?.ids ?? []);
  return rows.filter(row => row.decided_at !== prior?.at || !handled.has(row.card_id));
}

export async function learnAfterWriting(scope) {
  const { db, day, llm, log = console.warn } = scope;
  try {
    if (!llm?.live || llm.supports?.('learn') === false ||
      (llm.identity && llm.name !== 'fixture' && !llm.identity('learn'))) return;
    const key = `memory_learn_auto:${day}`;
    const claimed = db.tx(() => {
      if (db.kvGet(key)) return false;
      const prior = db.kvGet(learningCursor) ?? db.get(`SELECT day,created_at AS at FROM llm_calls
        WHERE user_id=$user AND step='learn' AND outcome='ok' AND created_at IS NOT NULL ORDER BY created_at DESC LIMIT 1`);
      if (prior?.day === day) return false;
      const rows = newDecisions(db, prior);
      if (rows.length < 5 && rows.filter(row => row.reason.trim()).length < 3) return false;
      db.kvSet(key, true);
      return true;
    });
    if (claimed) await summarize(scope);
  } catch (err) {
    log(`${day} 行为归纳失败：${err.message}`);
  }
}

function learningEvidence(db) {
  const rows = [
    ...db.all("SELECT * FROM feedback_events WHERE user_id = $user AND entity_type NOT IN ('discovery','memory') ORDER BY created_at DESC LIMIT 30")
      .filter(e => {
        const card = e.entity_type === 'trial' ? db.get('SELECT card_id FROM trials WHERE user_id=$user AND id=?', e.entity_id)?.card_id : e.entity_id;
        const action = e.event_type === 'decide' ? JSON.parse(e.payload_json).verdict
          : ({ ledger_win: 'go', ledger_stop: 'stop' })[e.event_type] ?? e.event_type;
        return !ignoredActions(db, card).includes(action);
      })
      .map(e => [`event:${e.id}`, `${e.event_type} · ${e.entity_id} · ${e.payload_json}`]),
    ...db.all('SELECT d.*,c.body FROM decisions d LEFT JOIN cards c ON c.id=d.card_id AND c.user_id=d.user_id WHERE d.user_id = $user ORDER BY decided_at DESC LIMIT 30')
      .filter(d => !ignoredActions(db, d.card_id).includes(d.verdict))
      .map(d => [`decision:${d.card_id}`, `${d.verdict}《${JSON.parse(d.body)?.title || d.card_id}》${ignoredActions(db, d.card_id).includes('reason') ? '' : d.reason}`]),
    ...db.all(`SELECT l.*,json_extract(c.refs_json,'$.intentId') AS intent FROM ledger l
      LEFT JOIN cards c ON c.id=l.card_id AND c.user_id=l.user_id
      WHERE l.user_id=$user ORDER BY l.day DESC,l.rowid DESC LIMIT 30`)
      .filter(e => !ignoredActions(db, e.card_id).includes(e.verdict === 'try' ? (e.tag === '试过，成了' ? 'go' : 'stop') : e.verdict))
      .map(e => [`ledger:${e.id}`, `${e.intent ? '[' + e.intent + '] ' : ''}《${e.title}》${e.tag} · ${e.impact || e.outcome}`]),
    ...db.all(`SELECT t.id,t.card_id,json_extract(t.notes_json,'$[0].text') AS note,json_extract(c.refs_json,'$.intentId') AS intent
      FROM trials t JOIN cards c ON c.user_id=t.user_id AND c.id=t.card_id
      WHERE t.user_id=$user AND json_extract(t.notes_json,'$[0].kind')='blocker'
      AND json_extract(c.refs_json,'$.intentId')<>'' ORDER BY json_extract(t.notes_json,'$[0].at') DESC LIMIT 5`)
      .filter(t => !ignoredActions(db, t.card_id).includes('blocker'))
      .map(t => [`blocker:${t.id}`, `[${t.intent}] 用户记录的卡点：${t.note}`]),
    ...db.all(`SELECT id,title FROM ${visibleItems} WHERE rescued=1 ORDER BY day DESC,rowid DESC LIMIT 30`)
      .map(it => [`item:${it.id}`, `捞回《${it.title}》`]),
  ];
  return Object.fromEntries(rows.map(([id, label]) => [id, clip(label, 300)]));
}

export async function summarize({ db, config, llm, day, now = () => new Date() }) {
  const me = getMe(db, config, day);
  const latest = db.all('SELECT card_id,decided_at FROM decisions WHERE user_id=$user AND decided_at=(SELECT MAX(decided_at) FROM decisions WHERE user_id=$user)');
  const evidence = learningEvidence(db);
  if (!Object.keys(evidence).length) return [];
  const epoch = forgetEpoch(db);
  const memory = effectiveMemory(db, day);
  const context = { intents: memory.intents.map(intentView), facts: memory.facts.map(f => factView(f, day)),
    invest: memory.invest, pendingDiscoveries: me.pendingDiscoveries.map(p => p.text) };
  let out;
  try {
    out = await askModel(llm, { day, step: 'learn', model: config.llm.learnModel || config.llm.translateModel,
      effort: 'low', maxTokens: 2000, system: prompt, schema: LearnOutput, parse: raw => {
        const parsed = LearnOutput.safeParse(raw);
        return parsed.success ? parsed.data : LegacyLearnOutput.parse(raw);
      }, user: JSON.stringify({ me: context, evidence, rejected: rejectedInferences(db, 10) }) });
  } catch (err) {
    if (err.status === 429) return [];
    throw err;
  }
  return updateMe(db, config, () => {
    if (forgetEpoch(db) !== epoch) return [];
    const previous = db.kvGet(learningCursor);
    const at = latest[0]?.decided_at;
    if (at && (!previous?.at || at >= previous.at)) {
      const ids = new Set([...(at === previous?.at ? previous.ids : []), ...latest.map(row => row.card_id)]);
      db.kvSet(learningCursor, { at, ids: [...ids], day });
    } else {
      db.kvSet(learningCursor, { ...previous, day });
    }
    const proposals = [];
    for (const d of out.discoveries.slice(0, 3)) {
      if (!d.evidenceIds.every(id => Object.hasOwn(evidence, id))) continue;
      const denied = rejectedInferences(db);
      if (inferenceTexts(d).some(text => !inferenceHasText(text) || denied.some(prior => memoryKey(prior) === memoryKey(text)))) continue;
      if (d.tier === 'light') {
        applyLight(db, d, day, now());
        continue;
      }
      if (d.tier === 'heavy') {
        const proposal = proposeHeavy(db, d, evidence);
        if (proposal) proposals.push(proposal);
        continue;
      }
      const text = d.targetType === 'condition' ? d.addText : d.addGoal;
      const add = hasProfileText(text) ? text : '';
      if (!add && (d.targetType === 'condition' || !hasProfileText(d.appendAbout))) continue;
      if (db.get('SELECT id FROM learned_proposals WHERE user_id = $user AND target_type=? AND dim_id IS ? AND cond_key IS ? AND add_text=? AND append_about=?',
        d.targetType, d.dimId || null, d.condKey || null, add, d.appendAbout || '')) continue;
      const id = randomUUID();
      const citations = [...new Set(d.evidenceIds)].map(key => `${evidence[key]} [${key}]`).join('\n');
      db.run(`INSERT INTO learned_proposals (user_id, id,target_type,dim_id,cond_key,add_text,append_about,timeline_title,timeline_desc,text,evidence,created_at)
        VALUES ($user,?,?,?,?,?,?,?,?,?,?,?)`, id, d.targetType, d.dimId || null, d.condKey || null, add, d.appendAbout || '',
        d.timelineTitle || d.text, citations, d.text, citations, nowIso());
      proposals.push(proposalView(db.get('SELECT * FROM learned_proposals WHERE user_id = $user AND id=?', id)));
    }
    return proposals;
  }, { day, confirm: false });
}

export function resolveDiscovery({ db, config, day, llm }, id, action) {
  const p = db.get('SELECT * FROM learned_proposals WHERE user_id = $user AND id=?', id);
  if (!p) throw new UserError('没有这条新发现', 404);
  const status = action === 'confirm' ? 'confirmed' : 'dismissed';
  if (p.status === status) return;
  if (p.status !== 'pending') throw new UserError('这条发现已经处理过了', 409);
  const pending = () => db.get('SELECT status FROM learned_proposals WHERE user_id=$user AND id=?', id)?.status === 'pending';
  const resolve = () => {
    db.run('UPDATE learned_proposals SET status=?,resolved_at=? WHERE user_id = $user AND id=?', status, nowIso(), id);
    feedback(db, action, 'discovery', id, { text: p.text });
  };
  if (action === 'dismiss') return db.tx(() => {
    if (!pending()) return;
    const change = JSON.parse(p.change_json ?? 'null');
    for (const text of new Set([p.text, p.add_text, change?.text].filter(hasProfileText))) rejectInference(db, text);
    resolve();
  });
  const before = lensInputs(db);
  const refs = [{ proposalId: id }];
  updateMe(db, config, () => {
    if (!pending()) return;
    if (p.change_json) applyHeavy(db, JSON.parse(p.change_json), refs);
    else if (p.target_type === 'condition') {
      const list = memoryConditions(effectiveMemory(db, day))[p.cond_key];
      if (!list.some(v => v.text === p.add_text)) storeConditions(db, { [p.cond_key]: [...list, { text: p.add_text, fromAuto: true }] }, { by: 'inferred', sourceType: 'inferred', refs, evidence: refs });
    } else {
      const dim = dimension(db, p.dim_id, day);
      const addedAbout = dim.about.includes(p.append_about) ? '' : p.append_about;
      const addedGoal = dim.goals.includes(p.add_text) ? '' : p.add_text;
      storeDimension(db, dim.id, { about: [dim.about, addedAbout].filter(Boolean).join('\n'),
        summary: dim.summary || p.text, goals: addedGoal ? [...dim.goals, addedGoal] : dim.goals },
      { day, kind: 'auto', title: p.timeline_title, detail: p.evidence, addedAbout, addedGoal, addedSummary: dim.summary ? '' : p.text, refs });
    }
    resolve();
  }, { day });
  refreshChangedLenses({ db, config, day, llm }, before);
}

function inferenceTexts(d) {
  return [d.text, d.preference, d.change?.text, d.addText, d.addGoal, d.appendAbout].filter(hasProfileText);
}

function applyLight(db, d, day, at) {
  const { intents, facts } = effectiveMemory(db, day);
  const value = d.preference ?? d.text;
  if (!hasProfileText(value) || facts.some(f => f.kind === 'preference' && memoryKey(f.text) === memoryKey(value))) return;
  if (d.lens) {
    const intent = intents.find(i => i.id === d.lens.intentId);
    if (!intent || !activeLenses(intent).some(l => memoryKey(l.text) === memoryKey(d.lens.text))) return;
    if (facts.some(f => JSON.parse(f.source_refs_json).some(ref => ref.lens?.intentId === d.lens.intentId &&
      memoryKey(ref.lens.text) === memoryKey(d.lens.text) && ref.lens.factor === d.lens.factor))) return;
  }
  const evidenceIds = [...new Set(d.evidenceIds)];
  const ref = { lightInference: d.text, preference: value, day, evidenceIds, ...(d.lens && { lens: d.lens }) };
  saveFact(db, null, { kind: 'preference', text: value, ...(d.lens && { intentId: d.lens.intentId }),
    confirmAt: new Date(+at + 7 * 86400000).toISOString() },
  { by: 'inferred', sourceType: 'inferred', updatedAt: at.toISOString(), refs: [ref], evidence: [ref] });
}

function heavyIsValid(db, change) {
  if (['retire_intent', 'update_blocker'].includes(change.op)) {
    const intent = memoryRow(db, 'intent', change.id);
    if (intent?.state !== 'active' || intent.completed) return false;
    return change.op === 'retire_intent' || (hasProfileText(change.text) && intent.mode === 'pursue' &&
      intent.blocker === change.previous && memoryKey(change.text) !== memoryKey(intent.blocker));
  }
  if (change.op === 'investment') {
    try {
      numericValue(change.key === 'hoursPerWeek' ? '每周小时' : '每月元', change.value);
      return true;
    } catch { return false; }
  }
  return hasProfileText(change.text);
}

function proposeHeavy(db, d, evidence) {
  const change = { ...d.change };
  if (change.op === 'update_blocker') {
    if (!d.evidenceIds.some(key => /^(blocker|ledger):/.test(key) && evidence[key].startsWith('[' + change.id + '] '))) return;
    const intent = memoryRow(db, 'intent', change.id);
    if (!intent) return;
    change.previous = intent.blocker;
    d.text = `把「${clip(intent.text, 40)}」的当前卡点改为「${change.text}」`;
  }
  if (!heavyIsValid(db, change)) return;
  const encoded = JSON.stringify(change);
  if (db.get('SELECT 1 FROM learned_proposals WHERE user_id=$user AND (change_json=? OR text=?)', encoded, d.text)) return;
  const id = randomUUID();
  const citations = [...new Set(d.evidenceIds)].map(key => `${evidence[key]} [${key}]`).join('\n');
  db.run(`INSERT INTO learned_proposals (user_id,id,target_type,dim_id,cond_key,add_text,text,evidence,
    timeline_title,timeline_desc,created_at,change_json) VALUES ($user,?,?,?,?,?,?,?,?,?,?,?)`,
  id, 'memory', change.direction ?? null, change.key ?? null, change.text ?? '', d.text, citations, d.text, citations, nowIso(), encoded);
  return proposalView(db.get('SELECT * FROM learned_proposals WHERE user_id=$user AND id=?', id));
}

function applyHeavy(db, change, refs) {
  if (!heavyIsValid(db, change)) throw new UserError('这条认识已过时，请重新整理', 409);
  const meta = { by: 'inferred', sourceType: 'inferred', refs, evidence: refs };
  if (change.op === 'retire_intent') retireMemory(db, 'intent', change.id, meta);
  if (change.op === 'update_blocker') saveIntent(db, change.id, { blocker: change.text }, meta);
  if (change.op === 'add_intent') saveIntent(db, null, { text: change.text, tags: change.direction ? [change.direction] : [] }, meta);
  if (change.op === 'bottom_line') saveFact(db, null, { kind: 'bottom_line', text: change.text }, meta);
  if (change.op === 'investment') updateInvestment(db, { [change.key]: change.value }, { ...meta, clearDays: true });
}

export function learnedToday(db, day) {
  return db.all(`SELECT r.id AS revisionId, json_extract(r.evidence_json,'$[0].lightInference') AS text
    FROM me_revisions r JOIN me_facts f ON f.id=r.object_id AND f.user_id=r.user_id
    WHERE r.user_id=$user AND r.object_type='fact' AND r.op='add' AND r.undone_by IS NULL
      AND f.state='active' AND f.source_type='inferred' AND f.confirm_at IS NOT NULL
      AND json_extract(r.evidence_json,'$[0].day')=? AND json_type(r.evidence_json,'$[0].lightInference')='text'
    ORDER BY r.rowid DESC`, day);
}
