import { z } from 'zod';
import { input, updateMe } from './me.js';
import { UserError } from './follow.js';
import { activeLenses, effectiveMemory, memoryKey, saveIntent } from './memory.js';
import { latestPublicShifts, readPublicSignals } from './public-signals.js';

const key = 'memory_calibration';
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const generic = new Set(['变化', '工具', '发布', '更新', '支持', '模型', '功能', '上线', '技术', '推出', '宣布', '进展', '新增', '可以', '开始']);
const terms = s => new Set([...segmenter.segment(s.normalize('NFKC').toLowerCase())]
  .filter(p => p.isWordLike && p.segment.length >= 2 && !generic.has(p.segment)).map(p => p.segment));
const overlap = (a, b) => [...a].filter(word => b.has(word)).length;

export function calibrationSamples(db) {
  return db.kvGet(key, []);
}

export function calibrationItems({ db, day }) {
  const candidates = latestPublicShifts(db.systemDb(), day).map(s => ({ ...s, terms: terms(s.title) }));
  // 前两条尽量各验证一件不同的事，剩余名额保留探索。私人信息只在本地和公共标题比较。
  const interests = effectiveMemory(db, day).intents.slice(0, 5).map(i =>
    terms([i.text, i.blocker, i.audience, ...activeLenses(i).map(l => l.text)].filter(Boolean).join(' ')));
  const selected = [];
  for (const interest of interests) {
    let best = -1;
    let score = 0;
    for (const [idx, candidate] of candidates.entries()) {
      const count = overlap(interest, candidate.terms);
      if (count > score) { best = idx; score = count; }
    }
    if (best >= 0) selected.push(...candidates.splice(best, 1));
    if (selected.length === 2) break;
  }
  while (candidates.length && selected.length < 5) {
    const distance = candidate => selected.reduce((cost, prior) =>
      cost + (prior.kind === candidate.kind ? 2 : 0) + overlap(prior.terms, candidate.terms), 0);
    candidates.sort((a, b) => distance(a) - distance(b));
    selected.push(candidates.shift());
  }
  return selected.map(s => {
    const sourceId = s.evidence[0]?.source;
    return { shiftId: s.id, title: s.title, source: db.systemDb().get('SELECT name FROM sources WHERE id=?', sourceId)?.name ?? '' };
  });
}

const answerBody = z.strictObject({ watchSelected: z.boolean().optional(), answers: z.array(z.strictObject({ shiftId: z.string().min(1).max(100), want: z.boolean() })).max(30) });

export function saveCalibration(scope, body) {
  const { db, day } = scope;
  const { answers, watchSelected } = input(answerBody, body);
  const offered = new Map(calibrationItems(scope).map(item => [item.shiftId, item]));
  const save = () => {
    const updates = new Map();
    for (const { shiftId, want } of answers) {
      const previous = offered.get(shiftId);
      let title = previous?.title;
      if (!title) {
        // A public snapshot can roll over while the calibration is on screen.
        const { shift } = readPublicSignals({ ...scope, db: db.systemDb() }, ['shifts', 'shifts', shiftId], {});
        if (shift.day > day) throw new UserError('没有这条可校准的变化', 404);
        title = shift.title;
      }
      updates.set(shiftId, { shiftId, title, want });
    }
    db.kvSet(key, [...updates.values(), ...calibrationSamples(db).filter(sample => !updates.has(sample.shiftId))].slice(0, 30));
    if (!watchSelected) return;
    // 首次认识点「记为关注」才创建。普通校准和「不想看」都不能产生目标。
    const wanted = [...updates.values()].filter(item => item.want);
    if (!wanted.length || wanted.length > 5) throw new UserError('选一到五条想关注的变化');
    const seen = new Set(effectiveMemory(db, day).intents.map(i => memoryKey(i.text)));
    for (const item of wanted) {
      const text = item.title.slice(0, 300);
      if (seen.has(memoryKey(text))) continue;
      saveIntent(db, null, { text, mode: 'watch' }, { sourceType: 'picked', refs: [{ shiftId: item.shiftId }] });
      seen.add(memoryKey(text));
    }
  };
  if (watchSelected) updateMe(db, scope.config, save, { day });
  else db.tx(save);
}

function matchingSample(name, samples) {
  const words = terms(name);
  const text = name.normalize('NFKC').toLowerCase();
  return samples.find(({ title }) => {
    const normalized = title.normalize('NFKC').toLowerCase();
    if (normalized.includes(text)) return true;
    const other = terms(title);
    return overlap(words, other) >= 2 || [...words].some(word => word.length >= (/[a-z]/u.test(word) ? 4 : 3) && other.has(word));
  });
}

export function inferredLensFactors(facts) {
  const intents = new Map();
  for (const f of facts) {
    for (const { lens } of JSON.parse(f.source_refs_json)) {
      if (!lens) continue;
      if (!intents.has(lens.intentId)) intents.set(lens.intentId, new Map());
      const factors = intents.get(lens.intentId);
      const name = memoryKey(lens.text);
      if (!factors.has(name)) factors.set(name, { id: f.id, factor: lens.factor });
    }
  }
  return intents;
}

export function lensAdjustment(lens, inferred, samples) {
  const prior = inferred?.get(memoryKey(lens.text));
  const sample = matchingSample(lens.text, samples);
  const factor = (prior?.factor ?? 1) * (sample ? (sample.want ? 1.2 : 0.8) : 1);
  return { factor, basis: JSON.stringify([prior?.id, sample?.shiftId, factor]) };
}

export function effectiveLensWeight(lens, { factor, basis }) {
  const credit = lens.recoveryBasis === basis ? lens.recoveryCredit ?? 0 : 0;
  return Math.min(1.5, lens.weight * factor + credit);
}

export function calibrationContext(samples) {
  const titles = want => [...new Set(samples.filter(s => s.want === want).map(s => s.title.slice(0, 44)))].slice(0, 5).join('、');
  return samples.length ? `用户对这些变化的直觉：${[titles(true) && `想看 ${titles(true)}`, titles(false) && `不想看 ${titles(false)}`].filter(Boolean).join('；')}` : '';
}
