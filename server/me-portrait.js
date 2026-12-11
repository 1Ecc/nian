// 「小念眼里的你」：按当前档案请模型写一张人设卡，存进 kv('me_portrait')，并记下依据的指纹；档案变了，卡就标成过时。
import fs from 'node:fs';
import { UserError } from './follow.js';
import { askModel } from './me-dialog.js';
import { getMe, portraitBasis } from './me.js';
import { PortraitOutput } from './pipeline/schemas.js';
import { nowIso } from './util.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/portrait.md', import.meta.url), 'utf8');
const CONDITION_REFS = ['have', 'wont', 'limits', 'invest'];

export async function writePortrait({ db, config, llm, day }) {
  const me = getMe(db, config, day);
  const lit = me.dimensions.filter(d => d.lit);
  const conditions = db.kvGet('me_conditions');
  const { invest, ...lists } = conditions;
  const filled = Object.entries(lists).filter(([, list]) => list.length).map(([key]) => key);
  if (Number(invest?.hoursPerWeek) > 0 || Number(invest?.budgetPerMonth) > 0) filled.push('invest');
  if (!lit.length) throw new UserError('先和小念聊一个方向，它才有东西可写', 409);
  const allowed = new Set([...lit.map(d => d.id), ...filled]);
  const out = await askModel(llm, { day, step: 'portrait', model: config.llm.learnModel || config.llm.translateModel,
    effort: 'low', system: prompt, schema: PortraitOutput,
    user: JSON.stringify({ dimensions: lit.map(({ id, name, summary, about, goals }) => ({ id, name, summary, about, goals })),
      conditions: Object.fromEntries([...CONDITION_REFS].filter(k => filled.includes(k)).map(k => [k, conditions[k]])) }) });
  const lines = out.lines.filter(line => allowed.has(line.ref));
  if (!lines.length) throw new UserError('模型暂时没有给出可用的结果，请重试', 502);
  const saved = { headline: out.headline, tags: out.tags, lines, basis: portraitBasis({ dimensions: me.dimensions, conditions }), writtenAt: nowIso() };
  db.kvSet('me_portrait', saved);
  return getMe(db, config, day).portrait;
}
