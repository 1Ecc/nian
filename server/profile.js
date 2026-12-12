// 档案：它眼里的用户。同一个变化，对不同的档案会写出不同的卡。
import { preferences, validatePushTime } from './schedule-settings.js';
import fs from 'node:fs';
import path from 'node:path';
import { importProfile, writeProfile } from './me-profile.js';
import { clip } from './util.js';

const EMPTY = { confirmed: false, goals: [], hours: 0, budget: 0, pushTime: '08:00', have: [], wont: [], learned: [] };

const list = (v, max, len) => (Array.isArray(v) ? v : []).map((s) => clip(String(s ?? ''), len)).filter(Boolean).slice(0, max);
const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) ? Math.round(Number(v)) : lo));

/** 清洗用户或草稿给的档案字段：限长、限数量、去空。 */
export function cleanProfile(input, base = EMPTY) {
  const p = { ...base };
  if ('goals' in input) p.goals = list(input.goals, 5, 80);
  if ('have' in input) p.have = list(input.have, 20, 40);
  if ('wont' in input) p.wont = list(input.wont, 20, 60);
  if ('hours' in input) p.hours = num(input.hours, 0, 80);
  if ('budget' in input) p.budget = num(input.budget, 0, 100000);
  if ('pushTime' in input && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.pushTime))) p.pushTime = String(input.pushTime);
  if ('confirmed' in input) p.confirmed = Boolean(input.confirmed);
  if (Array.isArray(input.learned)) {
    p.learned = input.learned.slice(0, 20).map((l) => ({ t: clip(l.t, 80), e: clip(l.e, 160), off: Boolean(l.off) })).filter((l) => l.t);
  }
  return p;
}

/**
 * 读档案。库里还没有时，如果 data/profile.seed.json 存在就拿它当草稿（未确认），
 * 用户第一次打开时在建档页逐项确认。种子文件放在 data/ 下，不进 Git。
 */
export function getProfile(db, config) {
  const saved = db.kvGet('profile');
  if (saved) return { ...EMPTY, ...saved };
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

export function saveProfile(db, config, patch) {
  return db.tx(() => {
    const { fromSeed, ...current } = getProfile(db, config);
    if ('pushTime' in patch) validatePushTime(patch.pushTime, preferences(db, current, config).dailyTime);
    const next = cleanProfile(patch, current);
    // 整表回传时，避免清洗器截断 v2.2 中未被用户修改的字段。
    for (const key of ['goals', 'have', 'wont', 'hours', 'budget']) {
      if (JSON.stringify(patch[key]) === JSON.stringify(current[key])) next[key] = current[key];
    }
    if (db.kvGet('me_conditions')) importProfile(db, next, current);
    writeProfile(db, current, next);
    return next;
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
