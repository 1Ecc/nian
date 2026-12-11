import { visibleItems } from './visibility.js';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { feedback } from './feedback.js';
import { UserError } from './follow.js';
import { askModel } from './me-dialog.js';
import { dimension, getMe, proposalView, storeConditions, storeDimension, updateMe } from './me.js';
import { LearnOutput } from './pipeline/schemas.js';
import { clip, nowIso } from './util.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/learn.md', import.meta.url), 'utf8');

function learningEvidence(db) {
  const rows = [
    ...db.all('SELECT * FROM feedback_events WHERE user_id = $user ORDER BY created_at DESC LIMIT 30')
      .map(e => [`event:${e.id}`, `${e.event_type} · ${e.entity_id} · ${e.payload_json}`]),
    ...db.all('SELECT d.*,c.body FROM decisions d LEFT JOIN cards c ON c.id=d.card_id AND c.user_id=d.user_id WHERE d.user_id = $user ORDER BY decided_at DESC LIMIT 30')
      .map(d => [`decision:${d.card_id}`, `${d.verdict}《${JSON.parse(d.body)?.title || d.card_id}》${d.reason}`]),
    ...db.all('SELECT * FROM ledger WHERE user_id = $user ORDER BY day DESC,rowid DESC LIMIT 30')
      .map(e => [`ledger:${e.id}`, `《${e.title}》${e.tag} · ${e.outcome}`]),
    ...db.all(`SELECT id,title FROM ${visibleItems} WHERE rescued=1 ORDER BY day DESC,rowid DESC LIMIT 30`)
      .map(it => [`item:${it.id}`, `捞回《${it.title}》`]),
  ];
  return Object.fromEntries(rows.map(([id, label]) => [id, clip(label, 300)]));
}

export async function summarize({ db, config, llm, day }) {
  const me = getMe(db, config, day);
  const evidence = learningEvidence(db);
  if (!Object.keys(evidence).length) return [];
  const context = { dimensions: me.dimensions.filter(d => d.lit).map(({ id, summary, about, goals }) => ({ id, summary, about, goals })),
    conditions: db.kvGet('me_conditions'), pendingDiscoveries: me.pendingDiscoveries.map(p => p.text) };
  const out = await askModel(llm, { day, step: 'learn', model: config.llm.learnModel || config.llm.translateModel,
    effort: 'low', system: prompt, schema: LearnOutput, user: JSON.stringify({ me: context, evidence }) });
  return db.tx(() => {
    const proposals = [];
    for (const d of out.discoveries.slice(0, 3)) {
      if (!d.evidenceIds.every(id => Object.hasOwn(evidence, id))) continue;
      if (d.targetType === 'dimension' && !d.appendAbout && !d.addGoal) continue;
      const add = d.addText || d.addGoal || '';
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
  });
}

export function resolveDiscovery({ db, config, day }, id, action) {
  const p = db.get('SELECT * FROM learned_proposals WHERE user_id = $user AND id=?', id);
  if (!p) throw new UserError('没有这条新发现', 404);
  const status = action === 'confirm' ? 'confirmed' : 'dismissed';
  if (p.status === status) return;
  if (p.status !== 'pending') throw new UserError('这条发现已经处理过了', 409);
  const resolve = () => {
    db.run('UPDATE learned_proposals SET status=?,resolved_at=? WHERE user_id = $user AND id=?', status, nowIso(), id);
    feedback(db, action, 'discovery', id, { text: p.text });
  };
  if (action === 'dismiss') return db.tx(resolve);
  updateMe(db, config, () => {
    if (p.target_type === 'condition') {
      const list = db.kvGet('me_conditions')[p.cond_key];
      if (!list.some(v => v.text === p.add_text)) storeConditions(db, { [p.cond_key]: [...list, { text: p.add_text, fromAuto: true }] });
    } else {
      const dim = dimension(db, p.dim_id);
      const addedAbout = dim.about.includes(p.append_about) ? '' : p.append_about;
      const addedGoal = dim.goals.includes(p.add_text) ? '' : p.add_text;
      storeDimension(db, dim.id, { about: [dim.about, addedAbout].filter(Boolean).join('\n'),
        summary: dim.summary || p.text, goals: addedGoal ? [...dim.goals, addedGoal] : dim.goals },
      { day, kind: 'auto', title: p.timeline_title, detail: p.evidence, addedAbout, addedGoal, addedSummary: dim.summary ? '' : p.text });
    }
    resolve();
  });
}
