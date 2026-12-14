import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { feedback } from './feedback.js';
import { UserError } from './follow.js';
import { askModel } from './me-dialog-legacy.js';
import { ensureMe, getMe } from './me.js';
import { effectiveMemory, factView, intentView, portraitFingerprint } from './memory.js';
import { PortraitOutput } from './pipeline/schemas.js';
import { nowIso } from './util.js';

const prompt = fs.readFileSync(new URL('./pipeline/prompts/portrait.md', import.meta.url), 'utf8');

export function notePortraitCorrection(db, { portraitId, index }, ref) {
  db.tx(() => {
    const portrait = db.kvGet('me_portrait');
    if (portrait?.id !== portraitId || !ref || portrait.lines[index]?.ref !== ref) {
      throw new UserError('人设卡已更新，请重新打开', 409);
    }
    const eventId = `${portraitId}:${index}`;
    if (!db.get("SELECT 1 FROM feedback_events WHERE user_id=$user AND event_type='memory_portrait_incorrect' AND entity_id=?", eventId)) {
      feedback(db, 'memory_portrait_incorrect', 'memory', eventId);
    }
  });
}

export async function writePortrait({ db, config, llm, day }) {
  ensureMe(db, config, day);
  const memory = effectiveMemory(db, day);
  if (!memory.intents.length && !memory.facts.length) throw new UserError('先和小念聊一个方向，它才有东西可写', 409);
  const basis = portraitFingerprint(memory);
  const allowed = new Set([...memory.intents, ...memory.facts].map(row => row.id));
  const out = await askModel(llm, { day, step: 'portrait', model: config.llm.learnModel || config.llm.translateModel,
    effort: 'low', maxTokens: 1600, system: prompt, schema: PortraitOutput,
    user: JSON.stringify({ intents: memory.intents.map(intentView).map(({ id, text, mode, stage, audience, blocker, success, waitingFor }) =>
      ({ id, text, mode, stage, audience, blocker, success, waitingFor })), facts: memory.facts.map(row => factView(row, day)) }) });
  if (portraitFingerprint(effectiveMemory(db, day)) !== basis) throw new UserError('记忆已更新，请重新写人设卡', 409);
  const lines = out.lines.filter(line => allowed.has(line.ref));
  if (!lines.length) throw new UserError('模型暂时没有给出可用的结果，请重试', 502);
  db.tx(() => {
    const id = randomUUID();
    db.kvSet('me_portrait', { id, headline: out.headline, tags: out.tags, lines, basis, inputRefs: [...allowed], writtenAt: nowIso() });
    feedback(db, 'memory_portrait_written', 'memory', id, { day, lines: lines.length });
  });
  return getMe(db, config, day).portrait;
}

export async function refreshPortraitAfterWriting({ db, config, llm, day, log = console.warn }) {
  try {
    const key = `me_portrait_auto:${day}`;
    if (db.kvGet(key)) return;
    const saved = db.kvGet('me_portrait');
    if (saved && Date.now() - Date.parse(saved.writtenAt) <= 48 * 3600 * 1000) return;
    const memory = effectiveMemory(db, day);
    if (saved?.basis === portraitFingerprint(memory) || (!memory.intents.length && !memory.facts.length)) return;
    db.kvSet(key, true);
    await writePortrait({ db, config, llm, day });
  } catch (err) {
    if (err.status !== 429) log(`${day} 人设卡自动生成失败：${err.message}`);
  }
}
