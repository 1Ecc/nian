import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setImmediate as tick } from 'node:timers/promises';
import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { createFixtureLlm } from '../server/llm/index.js';
import { createOpenAiLlm } from '../server/llm/openai.js';
import { withCallLog } from '../server/llm/calls.js';
import { DailyTokenLimit, DAILY_LIMIT_NOTE, reserveUserTokens } from '../server/llm/budget.js';
import { openDb, seedDimensions } from '../server/db.js';
import { compileDecisionContext } from '../server/memory-context.js';
import { memoryRows, saveFact, saveIntent } from '../server/memory.js';
import { runDaily } from '../server/pipeline/run.js';
import { translateDay } from '../server/pipeline/translate.js';
import { saveItemState } from '../server/visibility.js';
import { dayOf, shiftDay } from '../server/util.js';
import { cardDraft, createApi, item, seedItems, setup } from './helpers.js';

const day = '2026-11-12';
const at = '2026-11-12T03:00:00.000Z';

function app(handlers = {}, overrides) {
  const { db, config } = setup(overrides);
  const llm = createFixtureLlm(handlers);
  const api = createApi({ db, config, llm, now: () => new Date(at) });
  const get = route => api('GET', `/api${route}`);
  const edit = (method, route, body = {}) => api(method, `/api${route}`, {}, body);
  const post = (route, body) => edit('POST', route, body);
  return { db, config, llm, get, edit, post };
}

test('打开旧库自动迁移一次，目标与重复近况合并方向，历史和用户归属保留', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-memory-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'test.sqlite');
  let root = openDb(file);
  let db = root.forUser('migration-test');
  seedDimensions(db);
  db.kvSet('profile', { confirmed: true, goals: ['做医疗产品', '单独做样机'], hours: 8, budget: 300,
    learned: [{ t: '偏向纯软件', e: '拍过板' }, { t: '想直播', off: true }, { t: '暂无' }] });
  db.kvSet('me_conditions', { invest: { hoursPerWeek: 8 }, have: [{ text: '会用 Claude Code' }, { text: ' 无。 ' }],
    wont: [{ text: '不碰需资质的功能' }], limits: [{ text: '我不会写代码' }, { text: '本月只能周末' }] });
  const legacy = [
    ['interest', '做医疗产品', ['做医疗产品']],
    ['finance', '做医疗产品', [' 做医疗产品。 ']],
    ['career', '有 To B 经验', ['做医疗产品']],
    ['health', '做医疗产品', []],
    ['growth', '有 To B 经验', []],
  ];
  for (const [id, about, goals] of legacy) {
    db.run('UPDATE me_dimensions SET lit=1,about=?,goals_json=?,updated_at=? WHERE user_id=$user AND id=?', about, JSON.stringify(goals), at, id);
  }
  root.close();
  root = openDb(file);
  db = root.forUser('migration-test');
  const intents = memoryRows(db, 'intent');
  assert.equal(intents.length, 2);
  assert.deepEqual(new Set(JSON.parse(intents.find(i => i.text === '做医疗产品').tags_json)), new Set(['works', 'career', 'tools']));
  const facts = memoryRows(db, 'fact');
  assert.deepEqual(new Set(facts.map(f => f.text)),
    new Set(['有 To B 经验', '会用 Claude Code', '不碰需资质的功能', '我不会写代码', '本月只能周末', '偏向纯软件']));
  assert.equal(facts.find(f => f.text === '偏向纯软件').source_type, 'inferred');
  assert.deepEqual(db.kvGet('me_conditions').invest, { hoursPerWeek: 8, budgetPerMonth: 300 });
  assert.equal(db.get("SELECT about FROM me_dimensions WHERE user_id=$user AND id='finance'").about, '做医疗产品');
  const revisions = db.all('SELECT * FROM me_revisions WHERE user_id=$user');
  assert.equal(revisions.length, intents.length + facts.length + 1);
  assert.ok(revisions.every(r => r.source_type === 'migration'));
  root.close();
  root = openDb(file);
  assert.equal(root.forUser('migration-test').get('SELECT COUNT(*) n FROM me_revisions WHERE user_id=$user').n, revisions.length);
  assert.equal(root.forUser('another-user').get('SELECT COUNT(*) n FROM me_intents WHERE user_id=$user').n, 0);
  root.close();
});

test('新接口校验身份和类型，按阶段补缺口，条件、方向和旧档案仍能双向读写', async () => {
  const { db, edit, post, get } = app();
  await edit('PUT', '/profile', { goals: [], have: [], hours: 0, confirmed: false });
  let me = await get('/me');
  assert.deepEqual(me.memory.directions.map(d => [d.id, d.name]), [
    ['works', '作品与副业'], ['career', '本职破局'], ['tools', '效率与工具'], ['learn', '学新本事'], ['far', '远一点的念头'],
  ]);
  assert.ok(me.memory.directions.every(d => d.options.length === 3 && d.opening));
  assert.equal(me.memory.know.gap.key, 'intent');
  await assert.rejects(post('/me/intents', { text: '无', tags: ['works'] }), { status: 400 });
  await assert.rejects(post('/me/intents', { text: '小工具', tags: ['interest'] }), { status: 400 });
  let out = await post('/me/intents', { text: '想做个医疗产品', tags: ['works', 'career'] });
  const id = out.me.memory.intents.find(i => i.state === 'active').id;
  assert.equal(out.me.memory.know.gap.intentId, id);
  assert.equal(out.me.memory.know.gap.key, 'audience');
  assert.equal(out.me.memory.intents[0].sourceType, 'said');
  assert.deepEqual(out.state.profile.goals, ['想做个医疗产品']);
  assert.deepEqual(out.state.me, out.me);
  const intent = `/me/intents/${id}`;
  out = await edit('PATCH', intent, { audience: '诊所前台' });
  assert.equal(out.me.memory.know.gap.key, 'blocker');
  out = await edit('PATCH', intent, { blocker: '缺场景', waitingFor: '测试版开放' });
  assert.equal(out.me.memory.know.gap.key, 'stage');
  out = await edit('PATCH', intent, { stage: '找切口' });
  assert.equal(out.me.memory.know.gap.key, 'bottom_line', '明确填过 0 小时也是已知');
  const noLine = await post('/me/facts', { kind: 'bottom_line', text: '没有底线' });
  assert.equal(noLine.me.memory.know.gap, null);
  assert.deepEqual(noLine.me.conditions.wont, []);
  const restoreGap = await post(`/me/revisions/${noLine.me.memory.revisions[0].id}/undo`);
  assert.equal(restoreGap.me.memory.know.gap.key, 'bottom_line');
  out = await edit('PUT', '/me/conditions', { invest: { hoursPerWeek: 8 }, have: ['会用 Claude Code'] });
  assert.deepEqual(out.me.memory.know.known, ['想做个医疗产品', '会用 Claude Code', '每周有 8 小时']);
  const scoped = await post('/me/facts', { kind: 'resource', text: '可联系前台', intentId: id });
  assert.equal(scoped.me.memory.facts[0].intentId, id);
  await assert.rejects(post('/me/facts', { kind: 'resource', text: '前台', intentId: 'i123' }), { status: 404 });
  await assert.rejects(post('/me/facts', { kind: 'resource', text: '前台', strength: 'hard' }), { status: 400 });
  await edit('PUT', '/me/dimensions/finance', { about: '', goals: ['做点自己的工具'], summary: '做工具' });
  assert.ok((await get('/me/dimensions/interest')).dimension.goals.includes('做点自己的工具'));
  assert.equal(db.get("SELECT COUNT(*) n FROM me_dimensions WHERE user_id=$user AND lit=1").n, 0);
});

test('强度由种类与能力限制决定，到期和待确认内容不能进入决策上下文', async () => {
  const { db, post, edit } = app();
  for (const [kind, text, validUntil] of [
    ['preference', '希望周末做'], ['bottom_line', '绝不披露客户名单'], ['stage_limit', '我没做过视频'],
    ['stage_limit', '只能周末做', shiftDay(day, 1)], ['stage_limit', '明天前不接线下', shiftDay(day, -1)],
    ['background', '做过产品经理'],
  ]) await post('/me/facts', { kind, text, ...(validUntil && { validUntil }) });
  const byText = new Map(memoryRows(db, 'fact').map(f => [f.text, f]));
  assert.equal(byText.get('希望周末做').strength, 'soft');
  assert.equal(byText.get('绝不披露客户名单').strength, 'hard');
  assert.equal(byText.get('只能周末做').strength, 'hard');
  assert.equal(byText.get('做过产品经理').strength, 'desc');
  const capability = byText.get('我没做过视频');
  assert.equal(capability.strength, 'soft');
  assert.equal(capability.capability, 1);
  assert.ok(Math.abs(Date.parse(capability.review_at) - Date.now() - 90 * 86400000) < 10000);
  await edit('PATCH', `/me/facts/${capability.id}`, { text: '只接成都的项目' });
  assert.equal(memoryRows(db, 'fact').find(f => f.id === capability.id).capability, 0);
  db.tx(() => saveFact(db, null, { kind: 'preference', text: '待确认的一句话', state: 'pending' }));
  const text = compileDecisionContext(db, day);
  assert.match(text, new RegExp(`只能周末做（到期 ${shiftDay(day, 1)}）`));
  assert.doesNotMatch(text, /明天前不接线下|待确认的一句话/);
  assert.doesNotMatch(compileDecisionContext(db, shiftDay(day, 2)), /只能周末做/);
});

test('修订支持反向撤回，后续改动冲突，投入和投影在同一事务恢复', async () => {
  const { db, post, edit, get } = app();
  const add = await post('/me/intents', { text: '做个小工具' });
  const created = add.me.memory.revisions[0];
  const route = `/me/intents/${created.objectId}`;
  const { me } = await edit('PATCH', route, { text: '做个开源工具' });
  await assert.rejects(post(`/me/revisions/${created.id}/undo`), { status: 409 });
  const reverted = await post(`/me/revisions/${me.memory.revisions[0].id}/undo`);
  assert.equal(reverted.me.memory.revisions[0].op, 'undo');
  assert.ok(reverted.state.profile.goals.includes('做个小工具'));
  const retired = await post(route + '/retire');
  assert.equal(retired.me.memory.intents.find(i => i.id === created.objectId).state, 'retired');
  assert.ok(!retired.state.profile.goals.includes('做个小工具'));
  const invest = await edit('PUT', '/me/conditions', { invest: { hoursPerWeek: 12 } });
  const rev = invest.me.memory.revisions[0];
  assert.equal(rev.objectType, 'invest');
  await post(`/me/revisions/${rev.id}/undo`);
  assert.equal((await get('/state')).profile.hours, 6);
  assert.equal(db.kvGet('me_conditions').invest.hoursPerWeek, 6);
});

test('忘掉清理文本版本、会话、待确认、卡片引用与缓存，只保留无原文修订并隔离其他用户', async () => {
  const { db, post, edit, get } = app();
  const original = '门诊内部约定';
  const revised = '门诊机密约定';
  const consumer = db.forUser('other-account');
  const first = await post('/me/facts', { kind: 'card', text: original });
  const id = first.me.memory.revisions[0].objectId;
  const updated = await edit('PATCH', `/me/facts/${id}`, { text: revised });
  const editId = updated.me.memory.revisions[0].id;
  db.run(`INSERT INTO me_dialog_sessions (user_id,id,mode,messages_json,draft_json,updated_at)
    VALUES ($user,'forget-me','conditions',?,?,?), ($user,'keep-me','conditions','[]',NULL,?)`, JSON.stringify([{ content: original }]), JSON.stringify({ details: revised }), at, at);
  db.run("INSERT INTO learned_proposals (user_id,id,target_type,text,created_at) VALUES ($user,'proposal','condition',?,?)", revised, at);
  consumer.run("INSERT INTO learned_proposals (user_id,id,target_type,text,created_at) VALUES ($user,'other','condition',?,?)", revised, at);
  db.kvSet('me_portrait', { lines: [{ ref: id, text: '没有重复原话的转述' }, { ref: 'i1', text: '另一个念头' }] });
  db.run("INSERT INTO llm_cache (user_id,k,step,model,data,created_at) VALUES ($user,'memo','rank','m',?,?)", JSON.stringify({ original }), at);
  db.run("INSERT INTO cards (user_id,id,day,rank,body,refs_json,created_at) VALUES ($user,'c-forget',?,1,?,?,?)",
    day, JSON.stringify({ ...cardDraft('S1'), fit: ['有现成入口'] }),
    JSON.stringify({ intentId: 'i1', intentText: '副业：做内容', facts: [{ id, text: original }], relation: 'direct', lens: '' }), at);
  seedDimensions(db);
  db.run("UPDATE me_dimensions SET about=?,summary=? WHERE user_id=$user", original, revised);
  compileDecisionContext(db, day);
  const out = await post(`/me/facts/${id}/forget`);
  assert.ok(!out.me.memory.facts.some(f => f.id === id));
  assert.equal(out.me.portrait, null);
  assert.deepEqual(out.state.today.cards[0].why.facts, []);
  assert.deepEqual(out.state.today.cards[0].fit, []);
  const revisions = db.all("SELECT * FROM me_revisions WHERE user_id=$user AND object_type='fact' AND object_id=?", id);
  assert.ok(revisions.every(r => !r.before_json && !r.after_json && r.evidence_json === '[]'));
  assert.deepEqual(db.all('SELECT id FROM me_dialog_sessions WHERE user_id=$user').map(s => s.id), ['keep-me']);
  assert.equal(db.get("SELECT count(*) n FROM learned_proposals WHERE user_id=$user").n, 0);
  assert.equal(consumer.get("SELECT text FROM learned_proposals WHERE user_id=$user AND id='other'").text, revised);
  assert.equal(db.kvGet('memory_decision_context'), null);
  assert.equal(db.get("SELECT count(*) n FROM me_dimensions WHERE user_id=$user AND (about<>'' OR summary<>'')").n, 0);
  assert.equal(db.get('SELECT count(*) n FROM llm_cache WHERE user_id=$user').n, 0);
  assert.doesNotMatch(JSON.stringify(await get('/state')), new RegExp(`${original}|${revised}`));
  await post(`/me/facts/${id}/forget`);
  assert.equal(db.get("SELECT count(*) n FROM me_revisions WHERE user_id=$user AND op='forget'").n, 1);
  await assert.rejects(post(`/me/revisions/${editId}/undo`), { status: 409 });
});

test('决策上下文按有效记忆复用，空改动继续命中缓存，记忆变化与自然过期重新编译', async () => {
  const { db, post, edit } = app();
  await post('/me/facts', { kind: 'stage_limit', text: '本周只看异步方案', validUntil: day });
  const key = 'memory_decision_context';
  const first = compileDecisionContext(db, day);
  assert.match(first, /本周只看异步方案/);
  db.kvSet(key, { ...db.kvGet(key), marker: 'cache-hit' });
  assert.equal(compileDecisionContext(db, day), first);
  await edit('PUT', '/profile', { pushTime: '09:00' });
  assert.equal(db.kvGet(key).marker, 'cache-hit');
  const next = compileDecisionContext(db, shiftDay(day, 1));
  assert.doesNotMatch(next, /本周只看异步方案/);
  assert.equal(db.kvGet(key).marker, undefined);
  await post('/me/facts', { kind: 'resource', text: '可以用测试账号' });
  assert.equal(db.kvGet(key), null);
  assert.match(compileDecisionContext(db, day), /可以用测试账号/);
});

test('镜头后台生成，保留删除标记及反馈降权，同时防止忘掉后写回', async () => {
  const gate = Promise.withResolvers();
  const response = { lenses: ['语音转写成病历', '诊所预约改期', '离线表单能力'] };
  const { db, get, post, edit, llm } = app({ lenses: () => gate.promise });
  const inserted = await post('/me/intents', { text: '试做诊所产品', audience: '前台' });
  const id = inserted.me.memory.intents[0].id;
  const base = `/me/intents/${id}`;
  assert.deepEqual(inserted.me.memory.intents[0].lenses, []);
  assert.equal(llm.calls[0].step, 'lenses');
  gate.resolve(response);
  await tick();
  let intent = (await get('/me')).memory.intents.find(i => i.id === id);
  assert.equal(intent.lenses.length, 3);
  await post(base + '/lenses/remove', { text: response.lenses[0] });
  await edit('PATCH', base, { blocker: '还没找到测试入口' });
  await tick();
  intent = (await get('/me')).memory.intents.find(i => i.id === id);
  assert.ok(!intent.lenses.some(l => l.text === response.lenses[0]));
  const lens = response.lenses[1];
  for (let n = 1; n <= 3; n++) {
    const cardId = `feedback-${n}`;
    db.run('INSERT INTO cards (user_id,id,day,rank,body,refs_json,created_at) VALUES ($user,?,?,?,?,?,?)',
      cardId, day, n, JSON.stringify(cardDraft('S1')), JSON.stringify({ intentId: id, lens }), at);
    await post(`/cards/${cardId}/decide`, { v: 'pass' });
    await post(`/cards/${cardId}/reason`, { reason: '方向不对路' });
    await post(`/cards/${cardId}/reason`, { reason: '方向不对路' });
  }
  const raw = JSON.parse(db.get("SELECT lenses_json FROM me_intents WHERE user_id=$user AND id=?", id).lenses_json);
  assert.equal(raw.find(l => l.text === lens).weight, 0.125);
  assert.ok(!(await get('/me')).memory.intents.find(i => i.id === id).lenses.some(l => l.text === lens));

  const [learned] = (await get('/me')).learned;
  await post('/me/revisions/' + learned.revisionId + '/undo');
  const restored = JSON.parse(db.get("SELECT lenses_json FROM me_intents WHERE user_id=$user AND id=?", id).lenses_json);
  assert.equal(restored.find(l => l.text === lens).weight, 0.25);
  const wait = Promise.withResolvers();
  const racing = app({ lenses: () => wait.promise });
  const added = await racing.post('/me/intents', { text: '不想留下的事' });
  const forgotten = added.me.memory.intents[0].id;
  await racing.post(`/me/intents/${forgotten}/forget`);
  wait.resolve(response);
  await tick();
  assert.ok(!(await racing.get('/me')).memory.intents.some(i => i.id === forgotten));
});

function seedShifts(db, count) {
  for (let n = 1; n <= count; n++) {
    const key = `shift-${String(n).padStart(2, '0')}`;
    db.run("INSERT INTO shifts (id,day,title,shift,owner_user_id,sift_scope) VALUES (?,?,?,?,?,'private')", key, day, key, '有新变化', db.userId);
    seedItems(db, day, [item(n)], 'private', db.userId);
    saveItemState(db, `private:e${n}`, 'shift', '', key);
  }
}

test('挑卡和写卡共用上下文，未知引用清空，短链路也写可核验引用', async () => {
  const { db, config, post, get } = app();
  const add = await post('/me/intents', { text: '诊所前台工具' });
  const intentId = add.me.memory.intents[0].id;
  const fact = await post('/me/facts', { kind: 'resource', text: '能接触诊所前台', intentId });
  const factId = fact.me.memory.facts[0].id;
  const hard = await post('/me/facts', { kind: 'bottom_line', text: '禁止真实病历上传' });
  const hardId = hard.me.memory.facts[0].id;
  db.tx(() => saveIntent(db, intentId, { lenses: [{ text: '诊所预约改期', weight: 1, removed: false }] }));
  seedShifts(db, 9);
  const results = { picks: [
    { shiftKey: 'S1', intentId, factIds: [factId, 'f404'], relation: 'lens', lens: '诊所预约改期', why: '命中镜头', slot: 'main', waitId: '' },
    { shiftKey: 'S2', intentId: 'i999', factIds: [factId], lens: '无关镜头', relation: 'cross', why: '跨界', slot: 'wild', waitId: '' },
    { shiftKey: 'S3', intentId, relation: 'direct', why: '命中', slot: 'main', waitId: '' },
  ], waitChecks: [], skipped: [], wontHits: [{ shiftKey: 'S3', factId: hardId }], emptyNote: '' };
  const llm = createFixtureLlm({
    rank: results,
    translate: { cards: [cardDraft('S1'), cardDraft('S2'), cardDraft('S3')], emptyNote: '' },
  });
  assert.equal((await translateDay({ db, config, llm, day })).cards, 2);
  assert.equal(llm.calls[0].user.split('在试占用：')[0], llm.calls[1].user.split('在试占用：')[0]);
  assert.match(llm.calls[1].user, /已校验引用/);
  const today = (await get('/state')).today.cards;
  assert.deepEqual(today[0].why, { intentId, intentText: '诊所前台工具', facts: [{ id: factId, text: '能接触诊所前台' }],
    relation: 'lens', lens: '诊所预约改期' });
  assert.deepEqual(today[1].why, { intentId: '', intentText: '', facts: [], relation: 'cross', lens: '' });
  const small = app();
  const { me } = await small.post('/me/intents', { text: '做一个新工具' });
  const smallId = me.memory.intents[0].id;
  seedShifts(small.db, 1);
  const direct = createFixtureLlm({ translate: { cards: [cardDraft('S1', { intentId: smallId, relation: 'unblock' })],
    emptyNote: '', skipped: [], waitChecks: [] } });
  await translateDay({ ...small, llm: direct, day });
  assert.equal((await small.get('/state')).today.cards[0].why.intentId, smallId);
});

test('用户每日预算并发预留和结算，优先保留写卡，平台调用不占用额度', async () => {
  const { db, config } = setup({ userDailyTokens: 1000 });
  const pending = Promise.withResolvers();
  let calls = 0;
  const lm = withCallLog({ live: true, name: 'metered-fixture', async json() {
    calls++;
    return pending.promise;
  } }, db, config);
  const request = { day, step: 'translate', system: 'prompt', user: 'request', schema: z.object({}), maxTokens: 600 };
  const writing = lm.json(request);
  await assert.rejects(lm.json(request), DailyTokenLimit);
  await assert.rejects(lm.json({ ...request, step: 'lenses', maxTokens: 100 }), error => error.optional);
  assert.equal(calls, 1);
  pending.resolve({ data: {}, usage: { input: 100, output: 20 } });
  await writing;
  await assert.rejects(lm.json({ ...request, step: 'portrait', maxTokens: 200 }), error => error.optional);
  assert.equal((await lm.json(request)).usage.output, 20);
  await lm.json({ ...request, scope: 'first-round', maxTokens: 9999 });
  assert.equal(calls, 3);
  assert.equal(db.all("SELECT budget_tokens FROM llm_calls WHERE user_id=$user AND scope='budget'").reduce((n, r) => n + r.budget_tokens, 0), 240);
});

test('真实适配器的纠错轮再次预留，写卡超额写入当天说明且跳过自动刷新', async () => {
  const { db, config } = setup({ userDailyTokens: 1550 });
  const req = { day, step: 'translate', model: 'm', system: 's', user: 'u', schema: z.object({ text: z.string() }), maxTokens: 900 };
  let requests = 0;
  const llm = withCallLog(createOpenAiLlm({ llm: { baseUrl: 'https://model.example' } }, {
    fetchImpl: async () => {
      requests++;
      return Response.json({ choices: [{ message: { content: 'bad output' } }], usage: { prompt_tokens: 400, completion_tokens: 250 } });
    },
  }), db, config);
  await assert.rejects(llm.json(req), DailyTokenLimit);
  assert.equal(requests, 1);
  assert.equal(db.get("SELECT budget_tokens FROM llm_calls WHERE user_id=$user AND scope='budget'").budget_tokens, 650);
  const tomorrow = new Date(Date.now() + 86400000);
  reserveUserTokens(db, config, req, 1500, tomorrow)(1500);

  seedShifts(db, 1);
  const fixture = createFixtureLlm({ translate: { cards: [], skipped: [], waitChecks: [], emptyNote: '' } });
  const run = await runDaily({ db, config: { ...config, userDailyTokens: 100 }, llm: fixture, day });
  assert.equal(run.stage, 'done');
  assert.equal(run.note, DAILY_LIMIT_NOTE);
  assert.equal(db.kvGet(`empty:${day}`), DAILY_LIMIT_NOTE);
  assert.equal(fixture.calls.length, 0);
  assert.equal(dayOf(tomorrow, config.tz), db.get("SELECT day FROM llm_calls WHERE budget_tokens=1500").day);
});

test('离线脚手架对五个画像执行三组挑卡', () => {
  const env = { ...process.env };
  delete env.NIAN_EVAL_KEY;
  const output = JSON.parse(execFileSync(process.execPath, ['scripts/eval-memory.mjs'], { env, encoding: 'utf8' }));
  assert.equal(output.profiles, 5);
  assert.equal(output.runs.length, 15);
  assert.equal(new Set(output.runs.map(run => run.group)).size, 3);
  assert.ok(output.runs.some(run => run.group === '新记忆 + 镜头' && run.picks.some(pick => pick.id === 'voice')));
});
