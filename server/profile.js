// 档案：它眼里的用户。同一个变化，对不同的档案会写出不同的卡。
import { preferences, validatePushTime } from './schedule-settings.js';
import fs from 'node:fs';
import path from 'node:path';
import { replaceCondition, replaceLegacyGoals, replaceLegacyLearned, updateInvestment, writeProfile } from './me-profile.js';
import { effectiveMemory, invalidateMemory, memoryFingerprint, migrateMemory, projectMemory } from './memory.js';
import { hasProfileText } from './profile-values.js';
import { clip, dayOf } from './util.js';

const EMPTY = { confirmed: false, goals: [], hours: 0, budget: 0, pushTime: '08:00', have: [], wont: [], learned: [] };

const list = (v, max, len) => (Array.isArray(v) ? v : []).filter(hasProfileText).map(s => clip(String(s), len)).slice(0, max);
const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) ? Math.round(Number(v)) : lo));

/** 清洗用户或草稿给的档案字段：限长、限数量、去空。 */
export function cleanProfile(input, base = EMPTY) {
  const p = { ...base };
  if ('goals' in input) p.goals = list(input.goals, 5, 80);
  if ('have' in input) p.have = list(input.have, 20, 40);
  if ('wont' in input) p.wont = list(input.wont, 20, 60);
  if (input.hours != null) p.hours = num(input.hours, 0, 80);
  if (input.budget != null) p.budget = num(input.budget, 0, 100000);
  if ('pushTime' in input && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.pushTime))) p.pushTime = String(input.pushTime);
  if ('confirmed' in input) p.confirmed = Boolean(input.confirmed);
  if (Array.isArray(input.learned)) {
    p.learned = input.learned.filter(l => hasProfileText(l?.t)).slice(0, 20)
      .map(l => ({ t: clip(l.t, 80), e: clip(l.e, 160), off: Boolean(l.off) }));
  }
  return p;
}

/**
 * 读档案。库里还没有时，如果 data/profile.seed.json 存在就拿它当草稿（未确认），
 * 用户第一次打开时在建档页逐项确认。种子文件放在 data/ 下，不进 Git。
 */
export function getProfile(db, config, day = dayOf(new Date(), config.tz)) {
  const saved = db.kvGet('profile');
  if (saved) {
    const p = { ...EMPTY, ...saved };
    for (const key of ['goals', 'have', 'wont']) p[key] = (Array.isArray(p[key]) ? p[key] : []).filter(hasProfileText);
    p.learned = (Array.isArray(p.learned) ? p.learned : []).filter(l => hasProfileText(l?.t));
    if (db.kvGet('memory_migrated')) {
      const { intents, facts, invest } = effectiveMemory(db, day);
      p.goals = [...new Set(intents.map(i => i.text))];
      p.have = facts.filter(f => f.kind === 'card' && !f.intent_id).toReversed().map(f => f.text);
      p.wont = facts.filter(f => f.kind === 'bottom_line' && !f.intent_id).toReversed().map(f => f.text);
      p.meHasContext = facts.some(f => f.kind === 'background');
      p.hours = invest.hoursPerWeek ?? 0;
      p.budget = invest.budgetPerMonth ?? 0;
    }
    return p;
  }
  if (db.user?.role === 'member') return { ...EMPTY };
  const seedFile = path.join(config.dataDir, 'profile.seed.json');
  if (fs.existsSync(seedFile)) {
    try {
      const seed = cleanProfile(JSON.parse(fs.readFileSync(seedFile, 'utf8')));
      return { ...seed, confirmed: false, fromSeed: true };
    } catch { /* 种子文件坏了就当没有 */ }
  }
  return { ...EMPTY };
}

export function saveProfile(db, config, patch, day = dayOf(new Date(), config.tz)) {
  return db.tx(() => {
    migrateMemory(db, getProfile(db, config, day), day);
    const before = memoryFingerprint(effectiveMemory(db, day));
    const { fromSeed, ...current } = getProfile(db, config, day);
    if ('pushTime' in patch) validatePushTime(patch.pushTime, preferences(db, current, config).dailyTime);
    const next = cleanProfile(patch, current);
    // 整表回传时，避免清洗器截断 v2.2 中未被用户修改的字段。
    for (const key of ['goals', 'have', 'wont', 'hours', 'budget']) {
      if (JSON.stringify(patch[key]) === JSON.stringify(current[key])) next[key] = current[key];
    }
    if ('goals' in patch) replaceLegacyGoals(db, next.goals, current.goals);
    for (const key of ['have', 'wont']) {
      if (key in patch) {
        const values = key === 'wont' && Array.isArray(patch.wont)
          ? [...next.wont, ...patch.wont.filter(value => !hasProfileText(value) && typeof value === 'string')] : next[key];
        replaceCondition(db, key, values);
      }
    }
    if (Array.isArray(patch.learned)) replaceLegacyLearned(db, next.learned);
    const invest = {};
    if (patch.hours != null) invest.hoursPerWeek = next.hours;
    if (patch.budget != null) invest.budgetPerMonth = next.budget;
    if (Object.keys(invest).length) updateInvestment(db, invest);
    writeProfile(db, current, next);
    projectMemory(db, day);
    if (before !== memoryFingerprint(effectiveMemory(db, day))) invalidateMemory(db);
    return getProfile(db, config, day);
  });
}

/** 档案够不够写卡：至少要有一个目标，并且知道能投入多少时间。 */
export const profileReady = (p) => profileMissing(p).length === 0;

/** 档案还缺什么：direction（方向/背景）、hours（每周投入时间）、confirm（尚未确认）。就绪规则不变，仅供前端从缺口处续填。 */
export const profileMissing = (p) => [
  ...((p.goals.length || p.meHasContext) ? [] : ['direction']),
  ...(p.hours > 0 ? [] : ['hours']),
  ...(p.confirmed ? [] : ['confirm']),
];
