import assert from 'node:assert/strict';
import test from 'node:test';
import { updateMe } from '../server/me.js';
import { setReason } from '../server/follow.js';
import { createFixtureLlm, createLlm } from '../server/llm/index.js';
import { decisionContext, validateCardRefs } from '../server/memory-context.js';
import { memoryRow, saveFact, saveIntent } from '../server/memory.js';
import { runDaily } from '../server/pipeline/run.js';
import { startScheduler } from '../server/scheduler.js';
import { buildState } from '../server/state.js';
import { dayOf, shiftDay } from '../server/util.js';
import { cardDraft, createApi, item, seedPrivateItems, setup } from './helpers.js';

const day = dayOf(new Date(), 'UTC');
const at = date => date + 'T10:00:00.000Z';
const empty = { cards: [], skipped: [], waitChecks: [], emptyNote: '没有合适机会。' };
const dialogDraft = (draft = [], ask = '') => ({ reply: '我记下了。', ask, options: [], draft, lenses: [] });

function app(t, handlers = {}, overrides) {
  const { db, config } = setup({ tz: 'UTC', ...overrides });
  t.after(() => db.close());
  const llm = createFixtureLlm(handlers);
  let date = day;
  const now = () => new Date(at(date));
  const api = createApi({ db, config, llm, now });
  return {
    db, config, llm, now,
    date(value) { date = value; },
    get: (path, query) => api('GET', '/api' + path, query),
    post: (path, body) => api('POST', '/api' + path, {}, body),
    patch: (path, body) => api('PATCH', '/api' + path, {}, body),
    run: options => runDaily({ db, config, llm, day: date, log: () => {}, ...options }),
  };
}

function card(db, id, date, { slot = 'main', refs = null } = {}) {
  db.run('INSERT INTO cards (user_id,id,day,rank,body,created_at,refs_json) VALUES ($user,?,?,?,?,?,?)',
    id, date, 1, JSON.stringify({ title: '测试机会', slot, test: { days: 3 } }), at(date), refs && JSON.stringify(refs));
}

function decision(db, id, date, reason = '', slot = 'main') {
  card(db, id, date, { slot });
  db.run("INSERT INTO decisions (user_id,card_id,verdict,reason,decided_at) VALUES ($user,?,'pass',?,?)", id, reason, at(date));
}

function shifts(a, date, n = 1) {
  const rows = Array.from({ length: n }, (_, i) => item(i + 1 + (date === day ? 0 : 30)));
  seedPrivateItems(a.db, date, rows);
  return rows.map((_, i) => ({ title: `变化 ${i + 1}`, shift: '以前不行，现在行了', who: '个人', kind: '作品', items: [i + 1] }));
}

function discoveries(req) {
  const evidenceIds = ['decision:old1'];
  assert.ok(JSON.parse(req.user).evidence[evidenceIds[0]]);
  return { discoveries: [
    { tier: 'light', text: '偏爱不用录屏', preference: '偏好不用录屏', evidenceIds },
    { tier: 'heavy', text: '想试播客剪辑', change: { op: 'add_intent', text: '试播客剪辑' }, evidenceIds },
  ] };
}

test('私人写卡完才自动归纳：阈值、两级生效、同日重跑与次日新增', async t => {
  let formed;
  const a = app(t, {
    sift: () => ({ shifts: formed, ignored: [] }),
    translate: empty,
    learn: req => {
      assert.equal(a.db.get('SELECT stage FROM user_runs WHERE user_id=$user AND day=?', req.day).stage, 'done');
      return discoveries(req);
    },
  });
  const prior = shiftDay(day, -1);
  for (let i = 1; i <= 4; i++) decision(a.db, `old${i}`, prior);
  formed = shifts(a, day);
  await a.run();
  assert.equal(a.llm.calls.filter(call => call.step === 'learn').length, 0);
  decision(a.db, 'old5', prior);
  await Promise.all([a.run({ force: true }), a.run({ force: true })]);
  assert.equal(a.llm.calls.filter(call => call.step === 'learn').length, 1);
  const state = await a.get('/state');
  assert.equal(state.today.learned[0].text, '偏爱不用录屏');
  assert.equal(state.me.pendingDiscoveries[0].text, '想试播客剪辑');
  assert.ok(!state.me.memory.intents.some(i => i.text === '试播客剪辑'));
  a.date(shiftDay(day, 1));
  for (let i = 6; i <= 8; i++) decision(a.db, `old${i}`, day, '方向不对');
  await a.run();
  assert.equal(a.llm.calls.filter(call => call.step === 'learn').length, 2);
});

test('自动归纳共用私人预算，跳过时保留证据，首轮代付不触发', async t => {
  const a = app(t, { learn: discoveries }, { userDailyTokens: 100 });
  for (let i = 1; i <= 3; i++) decision(a.db, `old${i}`, shiftDay(day, -1), '还缺依据');
  await a.run({ publicSnapshot: { ready: true } });
  assert.equal(a.llm.calls.length, 0);
  assert.equal(a.db.kvGet(`memory_learn_auto:${day}`), null);
  a.date(shiftDay(day, 1));
  assert.equal((await a.run()).stage, 'done');
  assert.equal(a.llm.calls.length, 0);
  assert.equal(a.db.get("SELECT outcome FROM llm_calls WHERE user_id=$user AND step='learn'").outcome, 'skipped');
  assert.equal(a.db.kvGet('memory_learn_cursor'), null);
  a.config.userDailyTokens = 45000;
  await a.run({ force: true });
  assert.equal(a.llm.calls.length, 0);
  a.date(shiftDay(day, 2));
  await a.run();
  assert.deepEqual(a.llm.calls.map(call => call.step), ['learn']);
});

test('记忆等待进入挑卡，叫醒后可试、撤销，撤回或忘掉关闭并隔离旧叫醒卡', async t => {
  let formed;
  let waitId;
  const a = app(t, {
    sift: () => ({ shifts: formed, ignored: [] }),
    translate: req => {
      assert.ok(req.user.includes(`waitId=${waitId}`));
      return { ...empty, cards: [cardDraft('S1', { slot: 'awaken', waitId })],
        waitChecks: [{ waitId, hit: true, note: '离线识别可用了' }] };
    },
  });
  const request = { text: '做诊室录音工具', stage: '在等', waitingFor: '离线语音识别达到要求' };
  const created = await a.post('/me/intents', request);
  const intent = created.me.memory.intents.find(i => i.text === request.text);
  waitId = intent.waitId;
  assert.deepEqual(created.state.follow.waits.map(w => [w.id, w.origin, w.intentId]), [[waitId, 'memory', intent.id]]);
  assert.equal((await a.patch('/me/intents/' + intent.id, { audience: '诊所' })).state.waiting[0].id, waitId);
  formed = shifts(a, day);
  const run = await a.run();
  assert.equal(run.stats.translate.waitHits, 1);
  const [awaken] = (await a.get('/state')).today.cards;
  assert.equal(awaken.slot, 'awaken');
  assert.equal(awaken.waitId, waitId);
  assert.equal(awaken.why.intentId, intent.id);
  const tried = await a.post('/cards/' + awaken.id + '/decide', { v: 'try' });
  assert.equal(tried.me.memory.intents.find(i => i.id === intent.id).stage, '做验证');
  assert.equal(tried.me.memory.revisions[0].objectId, intent.id);
  assert.deepEqual(tried.waiting, []);
  assert.equal((await a.post('/cards/' + awaken.id + '/undo')).waiting[0].id, waitId);
  const retired = await a.post('/me/intents/' + intent.id + '/retire');
  assert.deepEqual(retired.state.waiting, []);
  assert.deepEqual((await a.post('/cards/' + awaken.id + '/decide', { v: 'wait' })).waiting, []);
  await a.patch('/me/intents/' + intent.id, { state: 'active' });
  const fresh = (await a.get('/state')).waiting[0];
  assert.notEqual(fresh.id, waitId);
  const forgotten = await a.post('/me/intents/' + intent.id + '/forget');
  assert.deepEqual(forgotten.state.waiting, []);
  assert.ok(!JSON.stringify(a.db.all('SELECT * FROM waits')).includes(request.waitingFor));
});

test('空卡原因来自候选、运行阶段和预算，保留原 emptyNote', async t => {
  for (const reason of ['not_yet', 'no_model', 'no_shifts', 'no_match', 'blocked_by_bottom_line', 'over_budget_time', 'daily_token_limit', 'run_failed']) {
    await t.test(reason, async t => {
      let formed;
      const ranked = reason === 'over_budget_time';
      const a = app(t, {
        sift: () => ({ shifts: formed, ignored: [] }),
        rank: () => ({ picks: [], emptyNote: empty.emptyNote, wontHits: [], waitChecks: [], skipped: formed.map((_, i) =>
          ({ shiftKey: 'S' + (i + 1), reason: '超过每周总时间', reasonCode: 'over_budget_time' })) }),
        translate: () => {
          if (reason === 'run_failed') throw new Error('模型输出错误');
          return { ...empty, ...(reason === 'blocked_by_bottom_line' && { wontHits: [{ shiftKey: 'S1', wont: '不露脸' }] }) };
        },
      }, reason === 'daily_token_limit' ? { userDailyTokens: 100 } : {});
      if (reason === 'blocked_by_bottom_line') await a.post('/me/facts', { kind: 'bottom_line', text: '不露脸' });
      const llm = reason === 'no_model' ? createLlm({ ...a.config, llm: { provider: 'none' } }) : a.llm;
      if (!['not_yet', 'no_model', 'no_shifts'].includes(reason)) formed = shifts(a, day, ranked ? 9 : 1);
      if (reason !== 'not_yet') await a.run({ llm });
      const { today } = buildState({ ...a, llm, day });
      assert.equal(today.emptyReason, reason);
      if (['no_match', 'blocked_by_bottom_line', 'over_budget_time'].includes(reason)) assert.equal(today.emptyNote, empty.emptyNote);
    });
  }
});

test('方向不对每张卡只降一次，校准后的实际权重够低即不编入上下文，沉寂后每天恢复', async t => {
  const a = app(t);
  const old = shiftDay(day, -15);
  const lens = '语音转写';
  const intent = updateMe(a.db, a.config, () => saveIntent(a.db, null, { text: '做字幕工具',
    lenses: [{ text: lens, weight: 0.6 }, { text: '团队部署', weight: 0.2 }, { text: '移除镜头', weight: 0.2, removed: true }] },
  { day: old, updatedAt: at(old) }), { day: old });
  decision(a.db, 'hit', old);
  const refs = { intentId: intent.id, lens };
  a.db.run("UPDATE cards SET refs_json=? WHERE id='hit'", JSON.stringify(refs));
  setReason(a.db, 'hit', '方向不对', old);
  setReason(a.db, 'hit', '方向不对', old);
  const readLenses = () => JSON.parse(memoryRow(a.db, 'intent', intent.id).lenses_json);
  assert.equal(readLenses()[0].weight, 0.3);
  a.db.kvSet('memory_calibration', [{ shiftId: 'sample', title: '语音转写更便宜', want: false }]);
  const context = decisionContext(a.db, day);
  assert.ok(!context.lensRefs[intent.id].includes(lens));
  assert.equal(validateCardRefs(refs, { intents: [memoryRow(a.db, 'intent', intent.id)], facts: [] }, context).lens, '');
  decision(a.db, 'recent', shiftDay(day, -2));
  a.db.run("UPDATE cards SET refs_json=? WHERE id='recent'", JSON.stringify({ intentId: intent.id, lens: '团队部署' }));
  const scheduler = startScheduler({ ...a, ctx: { fetchImpl: async () => assert.fail('不需要信源请求') } });
  t.after(() => scheduler.stop());
  await scheduler.tick();
  assert.deepEqual(readLenses().map(l => l.weight), [0.35, 0.2, 0.2]);
  assert.match(decisionContext(a.db, day).text, /语音转写（权重 0.28）/);
  await scheduler.tick();
  assert.equal(readLenses()[0].weight, 0.35);
  a.date(shiftDay(day, 1));
  await scheduler.tick();
  assert.equal(readLenses()[0].weight, 0.4);
  for (let offset = 2; offset <= 17; offset += 1) {
    a.date(shiftDay(day, offset));
    await scheduler.tick();
  }
  assert.equal(readLenses()[0].weight, 1);
  assert.match(decisionContext(a.db, shiftDay(day, 17)).text, /镜头：语音转写(?:、|\n)/);
  a.db.kvSet('memory_calibration', [{ shiftId: 'new-sample', title: '语音转写研究更新', want: false }]);
  assert.match(decisionContext(a.db, shiftDay(day, 17)).text, /语音转写（权重 0.8）/);
});

test('调度写修订，日期当天有效，能力复核低优先且开聊一次后消失，light 到期确认', async t => {
  let facts;
  const a = app(t, { 'me-dialog': () => dialogDraft([
    { id: facts[2].id, field: '撤回', value: '', quote: '已经会写代码了', source: 'u1' },
  ]) });
  const ctx = { fetchImpl: async () => assert.fail('不需要信源请求') };
  let i;
  updateMe(a.db, a.config, () => {
    const prior = a.db.get('SELECT id FROM me_intents WHERE user_id=$user');
    i = saveIntent(a.db, prior.id, { audience: '上班族', stage: '做验证' });
    facts = [
      saveFact(a.db, null, { kind: 'stage_limit', text: '昨天前只能周末做', validUntil: shiftDay(day, -1) }),
      saveFact(a.db, null, { kind: 'stage_limit', text: '今天只能周末做', validUntil: day }),
      saveFact(a.db, null, { kind: 'stage_limit', text: '我不会写代码' }),
      saveFact(a.db, null, { kind: 'preference', text: '偏向小工具', confirmAt: at(day) }, { by: 'inferred', sourceType: 'inferred', evidence: [{ lightInference: '偏向小工具', day }] }),
      saveFact(a.db, null, { kind: 'bottom_line', text: '不露脸' }),
    ];
    a.db.run('UPDATE me_facts SET review_at=? WHERE user_id=$user AND id=?', at(day), facts[2].id);
  }, { day });
  const scheduler = startScheduler({ ...a, ctx });
  t.after(() => scheduler.stop());
  await scheduler.tick();
  const state = await a.get('/state');
  assert.equal(state.me.memory.know.gap.key, 'blocker');
  assert.equal(memoryRow(a.db, 'fact', facts[0].id).state, 'expired');
  assert.equal(memoryRow(a.db, 'fact', facts[1].id).state, 'active');
  assert.equal(state.me.memory.facts.find(f => f.id === facts[3].id).confirmedAt, at(day));
  assert.deepEqual(state.today.learned, []);
  assert.deepEqual(state.me.memory.revisions.filter(r => r.sourceType === 'system').map(r => r.objectId).sort(),
    [facts[0].id, facts[2].id, facts[3].id].sort());
  await a.patch('/me/intents/' + i.id, { blocker: '还没有样品' });
  const gap = (await a.get('/me')).memory.know.gap;
  assert.deepEqual(gap, { key: 'capability_review', intentId: null, factId: facts[2].id, question: '你之前说不会写代码，现在还是这样吗？' });
  const opened = await a.post('/me/dialog', { scene: 'gap', focus: { key: gap.key } });
  assert.equal(opened.session.messages[0].content, gap.question);
  assert.equal(opened.me.memory.know.gap, null);
  const answered = await a.post('/me/dialog', { sessionId: opened.session.id, message: '我已经会写代码了' });
  assert.equal(answered.session.draft[0].target.id, facts[2].id);
  await a.post('/me/dialog/commit', { sessionId: answered.session.id, accept: answered.session.draft.map(row => row.row) });
  assert.equal(memoryRow(a.db, 'fact', facts[2].id).state, 'retired');
  a.date(shiftDay(day, 1));
  await scheduler.tick();
  assert.equal((await a.get('/me')).memory.know.gap, null);
  assert.equal(memoryRow(a.db, 'fact', facts[1].id).state, 'expired');
});

test('管理员按日汇总七组记忆指标，支持用户隔离、分句纠正去重与无样本分母', async t => {
  let turns = 0;
  const a = app(t, {
    learn: discoveries,
    'me-dialog': () => ++turns === 1 ? dialogDraft([], '给谁') :
      dialogDraft([{ id: '+1', field: '念头', value: '做独立字幕工具', quote: '做独立字幕工具', source: 'u1' }]),
    portrait: { headline: '一个爱动手的人', tags: [], lines: [
      { text: '你想做内容。', ref: 'i1' }, { text: '你想做字幕工具。', ref: 'i2' },
    ] },
  });
  const prior = shiftDay(day, -1);
  const earlier = shiftDay(day, -3);
  a.db.run('UPDATE users SET created_at=? WHERE id=$user', at(prior));
  const member = { id: 'member', role: 'member', username: 'member' };
  a.db.run("INSERT INTO users (id,username,role,password_hash,created_at) VALUES (?,?,?,'unused',?)",
    member.id, member.username, member.role, at(day));
  const memberApi = createApi({ ...a, db: a.db.forUser(member) });
  await assert.rejects(memberApi('GET', '/api/admin/metrics/memory'), { status: 403 });
  await memberApi('POST', '/api/me/dialog', {}, { scene: 'first' });

  a.date(earlier);
  await a.get('/me');
  a.date(day);
  await a.patch('/me/intents/i1', { audience: '独立创作者' });
  decision(a.db, 'old1', day, '方向不对');
  decision(a.db, 'wild1', day, '方向不对', 'wild');
  const learned = await a.post('/me/discoveries/summarize');
  await a.post('/me/revisions/' + learned.state.today.learned[0].revisionId + '/undo');
  await a.post('/me/discoveries/' + learned.proposals[0].id + '/dismiss');

  const first = await a.post('/me/dialog', { scene: 'first', message: '做独立字幕工具' });
  const drafted = await a.post('/me/dialog', { sessionId: first.session.id, message: '先帮做播客的朋友' });
  const committed = await a.post('/me/dialog/commit', { sessionId: drafted.session.id, accept: drafted.session.draft.map(row => row.row) });
  const portrait = committed.me.portrait;
  assert.equal(portrait.lines.length, 2);
  const edit = { scene: 'edit', focus: { key: 'intent', intentId: 'i1' } };
  await a.post('/me/dialog', edit);
  const correction = { ...edit, portraitLine: { portraitId: portrait.id, index: 0 } };
  await a.post('/me/dialog', correction);
  await a.post('/me/dialog', correction);
  await assert.rejects(a.post('/me/dialog', { ...correction, portraitLine: { portraitId: portrait.id, index: 1 } }), { status: 409 });

  const metrics = await a.get('/admin/metrics/memory', { from: prior, to: day });
  const [before, row] = metrics.days;
  const ratio = (numerator, denominator) => ({ numerator, denominator, rate: denominator ? numerator / denominator : null });
  assert.equal(metrics.userId, null);
  assert.equal(metrics.timezone, 'UTC');
  assert.equal(before.day, prior);
  assert.deepEqual(before.portraitIncorrect, ratio(0, 0));
  assert.deepEqual(before.firstWeekNonempty, ratio(0, 1));
  assert.deepEqual(row, {
    day,
    portraitIncorrect: ratio(1, 2),
    lightWithdrawn: ratio(1, 1),
    heavyRejected: ratio(1, 1),
    mainWrongDirection: ratio(1, 1),
    firstWeekNonempty: ratio(1, 2),
    gapFillDays: { count: 1, median: 3 },
    firstMeetCompletion: ratio(1, 2),
    firstMeetFollowups: { count: 1, average: 1 },
  });
  const own = await a.get('/admin/metrics/memory', { from: day, to: day, userId: a.db.userId });
  assert.deepEqual(own.days[0].firstWeekNonempty, ratio(1, 1));
  assert.deepEqual(own.days[0].firstMeetCompletion, ratio(1, 1));
  assert.ok(!JSON.stringify(a.db.all("SELECT * FROM feedback_events WHERE entity_type='memory'")).includes('独立字幕工具'));
  await assert.rejects(a.get('/admin/metrics/memory', { from: '2026-02-31' }), { status: 400 });
});
