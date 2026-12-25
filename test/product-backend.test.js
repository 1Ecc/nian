import { openDb } from '../server/db.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { cardDraft, createApi, createServer, item, requestInProcess, seedItems, setup } from './helpers.js';
import { modelUsage } from '../server/llm/usage.js';
import { startScheduler } from '../server/scheduler.js';
import { createFixtureLlm, LlmError } from '../server/llm/index.js';
import { firstRoundStatus } from '../server/first-round.js';

const day = '2026-12-12';
const now = () => new Date(day + 'T10:00:00Z');
const route = '/api/first-round';
function fixture(t, patch = {}) {
  const { db, config } = setup({ tz: 'UTC', webWatch: false, pushEnabled: false, ...patch });
  t.after(() => db.close());
  db.run("INSERT INTO users(id,username,role,password_hash,created_at) VALUES ('two','two','member','x',?)", day);
  const member = db.forUser({ id: 'two', role: 'member' });
  member.kvSet('profile', db.kvGet('profile'));
  db.systemDb().kvSet('public_sift:' + day, { ready: true, bySource: {} });
  db.run("UPDATE sources SET enabled=1 WHERE id='aihot'");
  db.run("INSERT INTO shifts(id,day,title,shift,sift_scope) VALUES ('shared',?,'公共变化','可以开始了','public')", day);
  seedItems(db, day, [item(1)]);
  db.run("UPDATE items SET public_shift_id='shared',public_fate='shift'");
  const publicLlm = createFixtureLlm({
    translate: { cards: [cardDraft('S1')], skipped: [], waitChecks: [], emptyNote: '' },
    sift: { shifts: [], ignored: [] },
  });
  const ctx = { publicLlm };
  const api = (account = db) => createApi({ db: account, config, now, ctx });
  return { db, config, member, ctx, api, publicLlm };
}

test('首轮只用今天现成快照，等待时不占位，两个请求只结算一次', async t => {
  const { db, api, publicLlm } = fixture(t);
  const call = api();
  const system = db.systemDb();
  const key = 'public_sift:' + day;
  system.kvDelete(key);
  assert.deepEqual(await call('GET', route), {
    eligible: true, used: false, waitingPublic: true, reason: 'waiting_public', attemptsLeft: 2,
    message: '今天的公共信号还在整理，6 点后再来',
  });
  assert.deepEqual((await call('GET', '/api/state')).firstRound,
    { eligible: true, used: false, waitingPublic: true, reason: 'waiting_public', attemptsLeft: 2 });
  await assert.rejects(call('POST', route), { status: 409, message: /还在整理/ });
  assert.equal(db.kvGet('first_round'), null);
  system.kvSet(key, { ready: true });
  db.kvSet('needs_backfill', true);
  const results = await Promise.allSettled([call('POST', route, {}, { day: '2022-01-01' }), call('POST', route)]);
  assert.equal(results[1].reason.status, 409);
  assert.equal(results[0].value.cards, 1);
  assert.equal(results[0].value.emptyNote, '');
  assert.equal(results[0].value.day, day);
  assert.equal(db.kvGet('needs_backfill'), true);
  assert.equal(db.kvGet('first_round').used, true);
  assert.deepEqual((await call('GET', '/api/state')).firstRound, { eligible: false, used: true, reason: 'used', attemptsLeft: 0 });
  await assert.rejects(call('POST', route), { status: 409 });
  assert.deepEqual(publicLlm.calls.map(c => [c.scope, c.step]), [['first-round', 'translate']]);
  assert.equal(db.get("SELECT count(*) n FROM llm_calls WHERE scope='first-round' AND user_id=$user").n, 1);
});

test('平台失败不消耗机会，连续两次失败后仍可重试', async t => {
  const { db, member, api, ctx, publicLlm } = fixture(t);
  ctx.publicLlm = { async json() { throw new Error('platform failed'); } };
  const call = api();
  assert.equal((await call('POST', route)).emptyReason, 'run_failed');
  assert.equal(db.kvGet('first_round').used, false);
  assert.equal((await call('GET', route)).eligible, true);
  const second = api(member);
  for (let i = 0; i < 2; i++) assert.equal((await second('POST', route)).retryable, true);
  assert.equal(member.kvGet('first_round').used, false);
  assert.equal((await second('GET', route)).attemptsLeft, 2);
  ctx.publicLlm = publicLlm;
  assert.equal((await call('POST', route)).cards, 1);
});

test('首轮空卡带说明并留下重试机会，同一天重新挑选已落选的变化并绕过原结果缓存', async t => {
  const { db, config, ctx, api } = fixture(t);
  const emptyNote = '今天没有找到适合你现在尝试的事。';
  let attempt = 0;
  const waiting = Promise.withResolvers();
  const adapter = createFixtureLlm({
    async translate() {
      if (++attempt === 1) await waiting.promise;
      return { cards: attempt === 1 ? [] : [cardDraft('S1')], skipped: [], waitChecks: [], emptyNote: '未命中任何在等条件' };
    },
  });
  ctx.publicLlm = { ...adapter, identity: () => ({ provider: 'fixture', baseUrl: 'fixture', model: 'fixture' }) };
  const call = api();
  assert.equal((await call('GET', route)).reason, 'ok');
  const pending = call('POST', route);
  try {
    assert.equal((await call('GET', route)).reason, 'running');
  } finally {
    waiting.resolve();
  }
  const first = await pending;
  assert.deepEqual({ used: first.used, cards: first.cards, emptyNote: first.emptyNote, attempts: first.attempts },
    { used: false, cards: 0, emptyNote, attempts: 1 });
  assert.equal(first.emptyReason, 'no_match');
  assert.equal(db.kvGet(`empty:${day}`), emptyNote);
  assert.deepEqual((await call('GET', '/api/state')).firstRound, { eligible: true, used: false, reason: 'ok', attemptsLeft: 1 });
  const second = await call('POST', route);
  assert.deepEqual({ used: second.used, cards: second.cards, emptyNote: second.emptyNote, attempts: second.attempts },
    { used: true, cards: 1, emptyNote: '', attempts: 2 });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM cards WHERE day=? AND user_id=$user', day).n, 1);
  assert.equal(db.systemDb().kvGet(`first_round:attempts:${day}`), 1);
  assert.equal(adapter.calls.length, 2);
  assert.equal((await call('GET', route)).attemptsLeft, 0);
});

test('失败不占尝试额度，正常挑过两次空卡结清', async t => {
  const { db, member, ctx, api } = fixture(t);
  const empty = createFixtureLlm({ translate: { cards: [], skipped: [], waitChecks: [], emptyNote: '今天没有合适的变化。' } });
  ctx.publicLlm = empty;
  assert.equal((await api()('POST', route)).used, false);
  const second = await api()('POST', route);
  assert.deepEqual([second.used, second.cards, second.emptyNote, second.attempts], [true, 0, '今天没有找到适合你现在尝试的事。', 2]);
  assert.equal(db.kvGet('first_round').used, true);
  assert.equal((await api()('GET', route)).reason, 'used');
  assert.equal(empty.calls.length, 2);

  ctx.publicLlm = { async json() { throw new Error('platform failed'); } };
  const call = api(member);
  assert.equal((await call('POST', route)).retryable, true);
  ctx.publicLlm = empty;
  const last = await call('POST', route);
  assert.deepEqual([last.used, last.cards, last.attempts], [false, 0, 1]);
  assert.equal((await call('GET', route)).reason, 'ok');
});

test('降级快照禁止首轮代付，也不扣次数或调用模型', async t => {
  const { db, api, publicLlm } = fixture(t);
  db.systemDb().kvSet('public_sift:' + day, { ready: true, degraded: true });
  const call = api();
  assert.deepEqual((await call('GET', '/api/state')).firstRound,
    { eligible: false, used: false, reason: 'degraded_public', attemptsLeft: 2 });
  await assert.rejects(call('POST', route), { status: 409, message: /没有整理完整/ });
  assert.equal(db.kvGet('first_round'), null);
  assert.equal(db.systemDb().kvGet(`first_round:attempts:${day}`), null);
  assert.equal(publicLlm.calls.length, 0);
});

test('首轮原因区分游客、缺档案、缺平台 Key、当天已跑和全站名额', async t => {
  const { db, config, api, ctx } = fixture(t);
  const noModel = { live: false };
  assert.equal(firstRoundStatus({ db: db.systemDb(), config, llm: noModel, day }).reason, 'guest');
  const profile = db.kvGet('profile');
  db.kvSet('profile', { ...profile, confirmed: false });
  const call = api();
  assert.equal((await call('GET', route)).reason, 'profile_missing');
  await assert.rejects(call('POST', route), { status: 409, message: '请先完善并确认「我」里的方向和时间' });
  db.kvSet('profile', profile);
  assert.equal(firstRoundStatus({ db, config, llm: noModel, day }).reason, 'no_platform_key');
  db.run("INSERT INTO user_runs(user_id,day,stage,started_at) VALUES ($user,?,'done',?)", day, now().toISOString());
  assert.equal((await call('GET', route)).reason, 'already_ran_today');
  db.systemDb().kvSet(`first_round:attempts:${day}`, config.firstRoundDaily);
  assert.equal(firstRoundStatus({ db, config, llm: noModel, day, ctx }).reason, 'daily_cap');
});

test('首轮私人筛选耗尽预算后不再调用写卡模型，全站同时占最后一个名额', async t => {
  const { db, api, member, ctx, publicLlm } = fixture(t, { firstRoundTokens: 10, firstRoundDaily: 1 });
  seedItems(db, day, [item(2)]);
  db.run("UPDATE items SET owner_user_id=$user WHERE id='aihot:e2'");
  ctx.publicLlm = { async json(req) {
    return { ...await publicLlm.json(req), usage: { input: 8, output: 2 } };
  } };
  const pending = api()('POST', route);
  await assert.rejects(api(member)('POST', route), { status: 409, message: /名额/ });
  const result = await pending;
  assert.deepEqual(publicLlm.calls.map(c => c.step), ['sift']);
  assert.equal(result.limited, true);
  assert.equal(result.tokens, 10);
  assert.equal(result.used, false);
  assert.equal(result.emptyReason, 'daily_token_limit');
  assert.equal(result.retryable, false);
  assert.equal((await api(member)('GET', route)).eligible, true);
  assert.equal(member.kvGet('first_round'), null);
});

test('推送默认下线，设置与档案入口校验时间，远程成员始终定时写卡', async t => {
  const { db, config, api, member, ctx } = fixture(t, { allowRemote: true });
  const call = api(member);
  const save = body => call('PUT', '/api/settings', {}, body);
  const gone = { status: 410, message: '推送通知已下线' };
  for (const key of ['serverchanKey', 'wecomWebhook', 'notifyUrls', 'addNotifyUrl', 'removeNotifyUrl']) {
    await assert.rejects(save({ [key]: '' }), gone);
  }
  await assert.rejects(call('POST', '/api/push/test'), gone);
  const settings = await call('GET', '/api/settings');
  assert.equal(settings.autoDaily, true);
  assert.ok(!('pushChannels' in settings || 'pushLogs' in settings));
  await assert.rejects(save({ autoDaily: false }), { status: 400 });
  await assert.rejects(save({ dailyTime: '05:59' }), { status: 400 });
  await save({ dailyTime: '06:00' });
  const adjusted = await save({ dailyTime: '08:00' });
  assert.equal(adjusted.pushTimeAdjusted, true);
  assert.equal(adjusted.settings.pushTime, '08:30');
  assert.equal(member.kvGet('profile').pushTime, '08:30');
  await assert.rejects(save({ pushTime: '08:00' }), { status: 400 });
  await assert.rejects(call('PUT', '/api/profile', {}, { pushTime: '07:59' }), { status: 400 });
  await assert.rejects(save({ dailyTime: '23:40' }), { status: 400 });
  await api()('PUT', '/api/settings', {}, { autoDaily: false });
  const scheduler = startScheduler({ db, config, now, ctx });
  t.after(scheduler.stop);
  await scheduler.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(db.get('SELECT count(*) n FROM pushes').n, 0);
  assert.equal(member.get('SELECT stage FROM user_runs WHERE user_id=$user').stage, 'wait_model');
  config.allowRemote = false;
  assert.equal((await save({ autoDaily: false })).settings.autoDaily, false);
});

test('公共版本随写入失效、回滚不失效，支持 ETag、HEAD 与分页上限', async t => {
  const { db, config } = fixture(t);
  const server = createServer({ db, config, now });
  const path = '/api/public/signals/items';
  const get = (query = '', options) => requestInProcess(server, path + query, options);
  const first = await get();
  const etag = first.headers.get('etag');
  assert.ok(etag);
  const headers = { 'if-none-match': 'W/' + etag };
  assert.throws(() => db.tx(() => { db.run("DELETE FROM items"); throw new Error('rollback'); }));
  assert.equal((await get('', { headers })).status, 304);
  assert.equal((await get('?limit=1', { headers })).status, 200);
  assert.equal((await get('?offset=10001')).status, 400);
  db.raw.exec("UPDATE items SET title='已修改'");
  const fresh = await get('', { headers });
  assert.equal(fresh.status, 200);
  assert.notEqual(fresh.headers.get('etag'), etag);
  assert.equal((await fresh.json()).items[0].title, '已修改');
  const head = await get('', { method: 'HEAD' });
  assert.equal(head.headers.get('etag'), fresh.headers.get('etag'));
  assert.equal(await head.text(), '');
});

test('成员列表和工作台统计按账号隔离，偏好写入即失效', async t => {
  const { api, member } = fixture(t);
  const owner = api();
  const other = api(member);
  const items = call => call('GET', '/api/signals/items', {});
  assert.equal((await items(owner)).total, 1);
  assert.equal((await items(other)).total, 1);
  assert.equal((await other('GET', '/api/state')).funnel.today.formed, 1);
  member.run("INSERT INTO user_source_prefs VALUES ($user,'aihot',0,?)", day);
  assert.equal((await items(owner)).total, 1);
  assert.equal((await items(other)).total, 0);
  assert.equal((await other('GET', '/api/state')).funnel.today.formed, 0);
  assert.equal((await owner('GET', '/api/state')).funnel.today.formed, 1);
});

test('平台适配器使用平台模型和凭据，限制纠错轮并从个人用量中排除', async t => {
  const { db, api, ctx, config } = fixture(t);
  const original = process.env.NIAN_PUBLIC_LLM_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.NIAN_PUBLIC_LLM_KEY;
    else process.env.NIAN_PUBLIC_LLM_KEY = original;
  });
  delete process.env.NIAN_PUBLIC_LLM_KEY;
  delete ctx.publicLlm;
  const call = api();
  assert.equal((await call('GET', route)).eligible, false);
  assert.equal((await call('GET', route)).reason, 'no_platform_key');
  process.env.NIAN_PUBLIC_LLM_KEY = 'platform-fixture';
  const profile = db.kvGet('profile');
  db.kvSet('profile', { ...profile, confirmed: false });
  assert.equal((await call('GET', route)).eligible, false);
  db.kvSet('profile', profile);
  assert.equal((await call('GET', route)).eligible, true);
  config.publicLlm.model = 'platform-model';
  let calls = 0;
  ctx.publicLlmDeps = { fetchImpl: async (_url, options) => {
    calls++;
    const body = JSON.parse(options.body);
    assert.equal(options.headers.Authorization, 'Bearer platform-fixture');
    assert.equal(body.model, 'platform-model');
    assert.ok(body.max_tokens <= config.firstRoundTokens - Buffer.byteLength(JSON.stringify(body.messages)));
    return Response.json({ choices: [{ message: { content: 'invalid' } }],
      usage: { prompt_tokens: 59000, completion_tokens: 100 } });
  } };
  const result = await call('POST', route);
  assert.equal(result.limited, true);
  assert.equal(calls, 1);
  assert.equal(result.tokens, 59100);
  assert.equal(db.get("SELECT input FROM llm_calls WHERE scope='first-round'").input, 59000);
  db.run("UPDATE llm_calls SET created_at=? WHERE user_id=$user", now().toISOString());
  assert.equal(modelUsage(db, day, 'UTC').calls, 0);
});

test('已有个人写卡模型时拒绝代付，名额不受影响', async t => {
  const { db, config, ctx } = fixture(t);
  const call = createApi({ db, config, ctx, now, llm: createFixtureLlm({}) });
  assert.equal((await call('GET', route)).eligible, false);
  assert.equal((await call('GET', route)).reason, 'has_model');
  await assert.rejects(call('POST', route), { status: 409 });
  assert.equal(db.kvGet('first_round'), null);
});

test('公共缓存命中不重复查列表，容量淘汰和过期均重新读库', async t => {
  const { db, config } = fixture(t, { signalCacheSize: 1, signalCacheTtlMs: 1000 });
  let reads = 0;
  const counted = { ...db, all(sql, ...args) { reads++; return db.all(sql, ...args); } };
  const server = createServer({ db: counted, config, now });
  const get = q => requestInProcess(server, '/api/public/signals/items?q=' + q);
  t.mock.timers.enable({ apis: ['Date'], now: +now() });
  await get('a');
  await get('a');
  assert.equal(reads, 1);
  await get('b');
  await get('a');
  assert.equal(reads, 3);
  t.mock.timers.tick(1001);
  await get('a');
  assert.equal(reads, 4);
});

test('跨连接写入改变公共版本，私人写入只失效成员缓存', t => {
  const { config } = fixture(t);
  const file = config.root + '/version-test.db';
  const reader = openDb(file);
  const writer = openDb(file);
  t.after(() => { reader.close(); writer.close(); });
  const version = () => reader.get('SELECT shared,member FROM signal_versions WHERE id=1');
  const before = version();
  seedItems(writer, day, [item(1)]);
  const publicVersion = version();
  assert.ok(publicVersion.shared > before.shared);
  writer.run("INSERT INTO sources(id,kind,name,owner_user_id,created_at) VALUES ('personal','rss','个人源','two',?)", day);
  assert.equal(version().shared, publicVersion.shared);
  assert.ok(version().member > publicVersion.member);
  writer.run("UPDATE items SET owner_user_id='two'");
  assert.ok(version().shared > publicVersion.shared);
});

test('关闭推送后渠道和日志不可见，重新启用仍能读到原先的配置', async t => {
  const { db, api, config } = fixture(t, { pushEnabled: true });
  const call = api();
  await call('PUT', '/api/settings', {}, { serverchanKey: 'SCTfixtureonly123' });
  db.run("INSERT INTO pushes(user_id,day,channel,title,body,sent_at,ok) VALUES ($user,?,'serverchan','小念','历史消息',?,1)", day, day);
  config.pushEnabled = false;
  const state = await call('GET', '/api/state');
  assert.deepEqual(state.push, { channels: [], last: null });
  assert.equal(state.settings.pushLogs, undefined);
  await assert.rejects(call('PUT', '/api/settings', {}, { serverchanKey: '' }), { status: 410 });
  config.pushEnabled = true;
  const settings = await call('GET', '/api/settings');
  assert.equal(settings.pushChannels.serverchanConfigured, true);
  assert.equal(settings.pushLogs.length, 1);
});

test('成员首轮 HTTP 断开后仍能轮询读取、挑选、写卡和完成状态', { timeout: 5000 }, async t => {
  const { db, config, ctx } = fixture(t);
  db.run("UPDATE users SET role='member' WHERE id=$user");
  for (let i = 2; i <= 9; i++) {
    seedItems(db, day, [item(i)]);
    db.run("INSERT INTO shifts(id,day,title,shift,sift_scope) VALUES (?,?,?,?,'public')", 'shared' + i, day, '变化' + i, '有新变化');
    db.run("UPDATE items SET public_shift_id=?,public_fate='shift' WHERE id=?", 'shared' + i, 'aihot:e' + i);
  }
  seedItems(db, day, [item(10)], 'aihot', db.userId);
  const steps = ['sift', 'rank', 'translate'];
  const gates = steps.map(() => Promise.withResolvers());
  const starts = steps.map(() => Promise.withResolvers());
  ctx.publicLlm = createFixtureLlm(Object.fromEntries(steps.map((step, i) => [step, async req => {
    starts[i].resolve();
    await gates[i].promise;
    if (!i) return { shifts: [], ignored: [] };
    if (i === 1) return { picks: [{ shiftKey: 'S1', slot: 'main', waitId: '', why: '值得验证' }], skipped: [], waitChecks: [], emptyNote: '' };
    return { cards: [cardDraft('S1')], emptyNote: '' };
  }])));
  const server = createServer({ db, config, ctx, now });
  const read = async () => (await requestInProcess(server, '/api/state')).json();
  let response;
  server.prependOnceListener('request', (_req, res) => { response = res; });
  void requestInProcess(server, route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  for (const [i, stage] of ['reading', 'ranking', 'writing'].entries()) {
    await starts[i].promise;
    if (!i) response.destroy();
    const state = await read();
    assert.equal(state.run.stage, stage);
    assert.equal(state.firstRound.reason, 'running');
    gates[i].resolve();
  }
  await new Promise(resolve => setImmediate(resolve));
  const state = await read();
  assert.equal(state.run.stage, 'done');
  assert.ok(state.run.finishedAt);
  assert.equal(state.today.cards.length, 1);
  assert.equal(state.firstRound.used, true);
});

test('首次代付截断后缩短输出重试，预算失败不锁定当天重试', async t => {
  const { api, ctx, publicLlm, member } = fixture(t);
  const requests = [];
  ctx.publicLlm = { async json(req) {
    requests.push(req);
    if (requests.length === 1) throw new LlmError('截断', { code: 'truncated', meta: { usage: { input: 500, output: 6000 } } });
    if (requests.length === 3) throw new LlmError('超限', { code: 'token_budget' });
    return publicLlm.json(req);
  } };
  const first = await api()('POST', route);
  assert.equal(first.cards, 1);
  assert.equal(first.tokens, 6500);
  assert.equal(requests[0].effort, 'low');
  assert.ok(requests[0].maxTokens <= 6000);
  assert.match(requests[1].user, /只写最合适的一张/);
  const call = api(member);
  const empty = await call('POST', route);
  assert.deepEqual([empty.emptyReason, empty.used, empty.retryable, empty.attempts], ['daily_token_limit', false, true, 0]);
  const state = await call('GET', '/api/state');
  assert.equal(state.today.emptyReason, empty.emptyReason);
  assert.equal(state.today.emptyNote, empty.emptyNote);
  assert.equal((await call('POST', route)).cards, 1);
});

test('公共池没有候选时保留首次机会', async t => {
  const { api, db } = fixture(t);
  db.run('DELETE FROM shifts');
  for (let i = 0; i < 2; i++) {
    const result = await api()('POST', route);
    assert.deepEqual([result.emptyReason, result.used, result.attempts], ['no_shifts', false, 0]);
  }
});
