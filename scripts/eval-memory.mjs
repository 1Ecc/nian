import { readFileSync } from 'node:fs';
import { openDb } from '../server/db.js';
import { createFixtureLlm, createPublicLlm } from '../server/llm/index.js';
import { compileDecisionContext } from '../server/memory-context.js';
import { recordInvest, saveFact, saveIntent } from '../server/memory.js';
import { requestRank } from '../server/pipeline/translate.js';

const { day, profiles, changes } = JSON.parse(readFileSync(new URL('../test/fixtures/memory-replay.json', import.meta.url), 'utf8'));
const candidates = changes.map(([id, title, shift, who, keywords], index) => ({
  id, title, shift, who, keywords, key: `S${index + 1}`, kind: '工具', item_count: 1,
}));
const byKey = new Map(candidates.map(candidate => [candidate.key, candidate]));
const { NIAN_EVAL_KEY: apiKey, NIAN_EVAL_BASE: baseUrl = 'https://api.deepseek.com', NIAN_EVAL_MODEL: model = 'deepseek-flash' } = process.env;
const llm = apiKey ? createPublicLlm({ baseUrl, model, apiKey }) : createFixtureLlm({
  rank: ({ user }) => {
    const picks = candidates.map(candidate => ({ ...candidate, score: candidate.keywords.filter(word => user.includes(word)).length }))
      .filter(candidate => candidate.score > 0).sort((a, b) => b.score - a.score).slice(0, 3)
      .map(({ key }) => ({ shiftKey: key, slot: 'main', why: '固定关键词命中（假模型）', waitId: '' }));
    return { picks, waitChecks: [], wontHits: [], skipped: [], emptyNote: '' };
  },
});

const output = [];
for (const [index, profile] of profiles.entries()) {
  const root = openDb(':memory:');
  const db = root.forUser(`eval-${index}`);
  try {
    const legacy = `## 旧档案\n${JSON.stringify(profile.legacy)}`;
    let intentId;
    db.tx(() => {
      intentId = saveIntent(db, null, profile.intent).id;
      for (const value of profile.facts) saveFact(db, null, value, { sourceType: index === 3 ? 'imported' : 'said' });
      for (const [key, kind] of [['have', 'card'], ['wont', 'bottom_line']]) {
        for (const text of profile.legacy[key] ?? []) saveFact(db, null, { kind, text });
      }
      const { hours, budget } = profile.legacy;
      recordInvest(db, { ...(hours != null && { hoursPerWeek: hours }), ...(budget != null && { budgetPerMonth: budget }) });
    });
    const noLenses = compileDecisionContext(db, day);
    db.tx(() => saveIntent(db, intentId, { lenses: profile.lenses.map(text => ({ text, weight: 1, removed: false })) }));
    for (const [group, user] of [['旧档案', legacy], ['新记忆无镜头', noLenses], ['新记忆 + 镜头', compileDecisionContext(db, day)]]) {
      const { data, usage } = await requestRank({ llm, day, model, candidates, user });
      const keys = new Set();
      const counts = { main: 0, awaken: 0, wild: 0 };
      for (const pick of data.picks) {
        if (!byKey.has(pick.shiftKey) || keys.has(pick.shiftKey) || counts[pick.slot] >= { main: 3, awaken: 2, wild: 1 }[pick.slot]) continue;
        keys.add(pick.shiftKey);
        counts[pick.slot]++;
      }
      const picks = [...keys].map(key => byKey.get(key));
      output.push({ profile: profile.name, group, picks: picks.map(({ id, title }) => ({ id, title })),
        expectedHits: picks.filter(({ id }) => profile.expected.includes(id)).length,
        hardViolations: picks.filter(({ id }) => profile.blocked.includes(id)).length, usage });
    }
  } finally {
    root.close();
  }
}

console.log(JSON.stringify({ mode: apiKey ? model : '假模型，仅验证流程', profiles: profiles.length, changes: changes.length, runs: output }, null, 2));
