import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createApi as createRawApi } from '../server/api.js';
import { loadConfig } from '../server/config.js';
import { openDb } from '../server/db.js';
import { createFixtureLlm, LlmError } from '../server/llm/index.js';
import { runPublicDay as runScheduledPublicDay } from '../server/pipeline/public-sift.js';
import { getRun, runDaily, seedSources } from '../server/pipeline/run.js';
import { startScheduler } from '../server/scheduler.js';
import { readPublicLlmKey, userSecretsRoot, writeSecret } from '../server/secrets.js';
import { funnel, getShift, listItems, listShifts } from '../server/signals.js';
import { shiftDay } from '../server/util.js';
import { saveRescue } from '../server/visibility.js';
import { cardDraft, item, seedItems, setup } from './helpers.js';

const DAY = '2026-11-27';
const RANGE = { from: DAY, to: DAY };
const formed = { title: '独立工具开放测试', shift: '个人也能搭建样机', who: '独立开发者', kind: '工具', items: [1] };
const publicKeyEnv = 'NIAN_PUBLIC_LLM_KEY';

const runPublicDay = (options, time = '06:00') =>
  runScheduledPublicDay({ ...options, scheduleAt: Date.parse(`${options.day}T${time}Z`) });

function withEnv(t, name, value) {
  const old = process.env[name];
  t.after(() => {
    if (old === undefined) delete process.env[name];
    else process.env[name] = old;
  });
  process.env[name] = value;
}

function fixture(t, overrides = {}) {
  withEnv(t, publicKeyEnv, '');
  const options = setup({ tz: 'UTC', scheduler: true, ...overrides });
  t.after(() => options.db.close());
  return { ...options, day: DAY };
}

function addMember(db, id = 'member') {
  db.run(`INSERT INTO users (id,username,role,password_hash,created_at) VALUES (?,?,'member','fixture',?)`, id, id, DAY);
  const member = db.forUser({ id, username: id, role: 'member' });
  member.kvSet('profile', db.kvGet('profile'));
  return member;
}

function ownLlm() {
  return createFixtureLlm({
    sift: { shifts: [], ignored: [] },
    translate: { cards: [cardDraft('S1')], skipped: [], waitChecks: [], emptyNote: '' },
  });
}

test('平台配置有独立默认值与环境变量，0600 文件优先于环境密钥', t => {
  const { config, db } = fixture(t);
  assert.equal(config.publicAt, '06:00');
  assert.deepEqual(config.publicLlm, { baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', dailyTokens: 400000 });
  for (const [name, value] of [
    ['NIAN_PUBLIC_AT', '07:10'], ['NIAN_PUBLIC_LLM_BASE', 'http://localhost:8000/v1'],
    ['NIAN_PUBLIC_LLM_MODEL', 'self-hosted'], ['NIAN_PUBLIC_LLM_DAILY_TOKENS', '0'],
  ]) withEnv(t, name, value);
  const loaded = loadConfig({ root: config.root });
  assert.equal(loaded.publicAt, '07:10');
  assert.deepEqual(loaded.publicLlm, { baseUrl: 'http://localhost:8000/v1', model: 'self-hosted', dailyTokens: 0 });
  writeSecret(path.join(userSecretsRoot(config, db.userId), 'llm.json'), { apiKey: 'personal-key' });
  assert.equal(readPublicLlmKey({ ...loaded, user: db.user }), '');
  process.env[publicKeyEnv] = 'platform-env-key';
  assert.equal(readPublicLlmKey(loaded), 'platform-env-key');
  const file = path.join(loaded.root, '.secrets', 'public-llm.json');
  writeSecret(file, { apiKey: 'platform-file-key' });
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(readPublicLlmKey({ ...loaded, user: db.user }), 'platform-file-key');
});

test('两个账号共用一次公共归并，各自写卡。停用来源、捞回和强制重跑都按账号隔离', async t => {
  const options = fixture(t);
  const { db, config } = options;
  const member = addMember(db);
  seedItems(db, DAY, [item(1, { score: 99 }), item(3, { score: 90 }), item(4, { score: 12 })]);
  seedItems(db, DAY, [item(2, { score: 95 }), item(5, { score: 89, url: item(1).url })], 'hn');
  seedItems(db, DAY, [item(6, { summary: '仅管理员可读的投递' })], 'drop');
  db.run("UPDATE items SET owner_user_id=$user WHERE source_id='drop'");
  db.run(`INSERT INTO sources (id,kind,name,owner_user_id,enabled,created_at) VALUES ('custom','rss','私人源',?,0,?)`, member.userId, DAY);
  seedItems(db, DAY, [item(7, { summary: '仅成员可读的来源' })], 'custom');
  db.run("UPDATE items SET owner_user_id=? WHERE source_id='custom'", member.userId);
  db.run("UPDATE items SET fate='offtopic', fate_reason='遗留单机状态' WHERE id='aihot:e1'");
  db.run("INSERT INTO user_item_states (user_id,item_id,fate) VALUES ($user,'aihot:e1','weak')");
  db.run("INSERT INTO user_source_prefs VALUES ($user,'aihot',0,?)", DAY);
  saveRescue(db, 'aihot:e4', true, DAY);
  let request;
  const publicLlm = createFixtureLlm({ sift: req => {
    request = req;
    return { shifts: [{ ...formed, items: [1] }, { ...formed, title: '联机抄录器', items: [2, 3] }], ignored: [] };
  } });
  const ctx = { publicLlm };
  const ownerLlm = ownLlm();
  const memberLlm = ownLlm();
  await runPublicDay({ ...options, ctx });
  const [ownerRun, memberRun] = await Promise.all([
    runDaily({ ...options, ctx, llm: ownerLlm }),
    runDaily({ db: member, config, day: DAY, ctx, llm: memberLlm }),
  ]);
  assert.equal(ownerRun.stage, 'done', ownerRun.error);
  assert.equal(memberRun.stage, 'done', memberRun.error);
  assert.equal(publicLlm.calls.length, 1);
  assert.equal(request.scope, 'public');
  assert.doesNotMatch(request.user, /仅管理员|仅成员|摘要 4/);
  assert.equal(ownerRun.stats.sift.shared, true);
  assert.equal(ownerRun.stats.sift.usage, null);
  assert.equal(ownerRun.stats.sift.candidates, 3);
  assert.equal(ownerRun.stats.sift.shifts, 2);
  const shared = db.all("SELECT * FROM shifts WHERE owner_user_id IS NULL AND sift_scope='public' ORDER BY id");
  assert.equal(shared.length, 2);
  const [oneSource, mixed] = shared;
  assert.equal(listShifts(db, RANGE).length, 1);
  assert.equal(listShifts(member, RANGE).length, 2);
  assert.throws(() => getShift(db, oneSource.id, DAY), { status: 404 });
  assert.deepEqual(getShift(db, mixed.id, DAY).evidence.map(it => it.id), ['hn:e2']);
  assert.equal(getShift(member, mixed.id, DAY).count, 2);
  assert.equal(db.get('SELECT shift_id FROM cards WHERE user_id=$user').shift_id, mixed.id);
  assert.equal(member.get('SELECT shift_id FROM cards WHERE user_id=$user').shift_id, oneSource.id);
  assert.doesNotMatch(ownerLlm.calls.find(req => req.step === 'translate').shared, /独立工具开放测试|摘要 [13]/);
  assert.match(ownerLlm.calls.find(req => req.scope === 'private').user, /摘要 4/);
  assert.ok([...ownerLlm.calls, ...memberLlm.calls].every(req => req.scope !== 'public'));
  assert.deepEqual({ ...funnel(member, DAY, DAY).byFate }, { shift: 3, weak: 1, dup: 1, offtopic: 0, new: 1 });
  assert.deepEqual({ ...db.get("SELECT fate,public_fate FROM items WHERE id='aihot:e1'") }, { fate: 'offtopic', public_fate: 'shift' });
  assert.equal(listItems(member, RANGE).items.find(it => it.id === 'aihot:e1').shiftId, oneSource.id);
  assert.match(listItems(member, RANGE).items.find(it => it.id === 'hn:e5').reason, /同一条/);
  assert.ok(!listItems(db, RANGE).items.some(it => ['aihot:e1', 'custom:e7'].includes(it.id)));
  assert.ok(!listItems(member, RANGE).items.some(it => it.id === 'drop:e6'));
  const otherStates = member.all('SELECT * FROM user_shift_states WHERE user_id=$user ORDER BY shift_id');
  const otherCards = member.all('SELECT * FROM cards WHERE user_id=$user');
  const forced = await runDaily({ ...options, ctx, llm: ownerLlm, force: true });
  assert.equal(forced.stage, 'done', forced.error);
  assert.equal(publicLlm.calls.length, 1);
  assert.deepEqual(db.all("SELECT * FROM shifts WHERE owner_user_id IS NULL AND sift_scope='public' ORDER BY id"), shared);
  assert.deepEqual(member.all('SELECT * FROM user_shift_states WHERE user_id=$user ORDER BY shift_id'), otherStates);
  assert.deepEqual(member.all('SELECT * FROM cards WHERE user_id=$user'), otherCards);
  assert.equal(db.systemDb().get("SELECT count(*) AS n FROM llm_calls WHERE user_id=$user AND day=? AND scope='public'", DAY).n, 1);
});

test('未配置平台密钥时公共条目待筛，各账号只筛自己的私人条目', async t => {
  const options = fixture(t);
  const member = addMember(options.db);
  seedItems(options.db, DAY, [item(1)]);
  const llm = ownLlm();
  for (const db of [options.db, member]) {
    const run = await runDaily({ ...options, db, llm });
    assert.equal(run.stage, 'done', run.error);
    assert.equal(run.stats.sift.publicPending, true);
  }
  assert.deepEqual(llm.calls, []);
  assert.equal(funnel(options.db, DAY, DAY).pending, 1);
  assert.equal(options.db.systemDb().kvGet(`public_sift:${DAY}`), null);
});

test('补上平台 Key 后，定时筛选会带上无 Key 时采集的公共条目', async t => {
  const { db, config } = fixture(t);
  seedItems(db, DAY, [item(1)]);
  const now = () => new Date(DAY + 'T06:00Z');
  const scheduler = startScheduler({ db, config, llm: ownLlm(), now, ctx: { fetchImpl: async () => assert.fail('信源已禁用') } });
  t.after(scheduler.stop);
  await scheduler.tick();
  assert.equal(funnel(db, DAY, DAY).pending, 1);
  const publicLlm = createFixtureLlm({ sift: { shifts: [formed] } });
  const tomorrow = shiftDay(DAY, 1);
  const withKey = startScheduler({ db, config, llm: ownLlm(), ctx: { publicLlm },
    now: () => new Date(tomorrow + 'T06:00Z') });
  t.after(withKey.stop);
  await withKey.tick();
  assert.equal(publicLlm.calls.length, 1);
  assert.equal(funnel(db, DAY, DAY).pending, 0);
});

test('平台接口使用站点密钥与模型，预算耗尽只保留规则去向，次日补筛', async t => {
  const options = fixture(t, { siftBatchSize: 1, publicLlm: { baseUrl: 'https://platform.example/v1', model: 'platform-model', dailyTokens: 30000 } });
  process.env[publicKeyEnv] = 'platform-key';
  const { db, config } = options;
  seedItems(db, DAY, [item(1), item(2), item(3, { score: 10 })]);
  const calls = [];
  const ctx = { publicLlmDeps: { fetchImpl: async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body.messages[1].content);
    assert.equal(url, 'https://platform.example/v1/chat/completions');
    assert.equal(init.headers.Authorization, 'Bearer platform-key');
    assert.equal(init.redirect, 'error');
    assert.equal(body.model, 'platform-model');
    return Response.json({ choices: [{ message: { content: '{"shifts":[],"ignored":[]}' } }],
      usage: { prompt_tokens: 10000, completion_tokens: 4000 } });
  } } };
  const personal = ownLlm();
  await runPublicDay({ ...options, ctx });
  const run = await runDaily({ ...options, ctx, llm: personal });
  assert.equal(run.stage, 'done', run.error);
  assert.equal(run.stats.sift.unsifted, 1);
  assert.match(run.stats.sift.reason, /预算/);
  const before = funnel(db, DAY, DAY);
  assert.deepEqual([before.weak, before.offtopic, before.pending], [1, 1, 1]);
  assert.equal(calls.length, 1);
  assert.equal(personal.calls.length, 0);
  assert.deepEqual({ ...db.systemDb().get('SELECT input,output,scope FROM llm_calls WHERE user_id=$user AND day=?', DAY) },
    { input: 10000, output: 4000, scope: 'public' });
  const result = await runPublicDay({ db, config, ctx, day: shiftDay(DAY, 1) });
  assert.equal(result.ready, true);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /摘要 2/);
  assert.equal(funnel(db, DAY, DAY).pending, 0);
});

test('中断后用系统指纹续跑，失败批次修复时不重复已完成的批次', async t => {
  const { db, config } = fixture(t, { siftBatchSize: 1, siftConcurrency: 1 });
  seedItems(db, DAY, [item(1), item(2), item(3)]);
  let stage = 'interrupted';
  const publicLlm = createFixtureLlm({ sift: ({ user }) => {
    if (user.includes('摘要 2')) {
      if (stage === 'interrupted') throw new Error('模拟进程中断');
      if (stage === 'partial') throw new LlmError('单批暂时失效');
    }
    return { shifts: [], ignored: [] };
  } });
  const options = { db, config, day: DAY, ctx: { publicLlm } };
  await assert.rejects(runPublicDay(options), /模拟进程中断/);
  const key = `public_sift:${DAY}`;
  const system = db.systemDb();
  assert.match(system.kvGet(key).progress.fingerprint, /^[a-f\d]{16}$/);
  assert.equal(db.kvGet(key), null);
  stage = 'partial';
  const partial = await runPublicDay(options, '06:10');
  assert.equal(partial.ready, false);
  assert.deepEqual(partial.retry.failedIds, ['aihot:e2']);
  assert.equal(partial.stats.offtopic, 2);
  stage = 'ready';
  const complete = await runPublicDay(options, '06:20');
  assert.equal(complete.ready, true);
  assert.equal(complete.stats.offtopic, 3);
  assert.equal(complete.stats.candidates, 3);
  assert.deepEqual(publicLlm.calls.map(({ user }) => Number(user.match(/摘要 (\d+)/)[1])), [1, 2, 2, 3, 2]);
});

test('跨日恢复已保存的批次，仅把未完成条目交给次日模型', async t => {
  const { db, config } = fixture(t, { siftBatchSize: 1, siftConcurrency: 1 });
  seedItems(db, DAY, [item(1), item(2), item(3)]);
  const tomorrow = shiftDay(DAY, 1);
  const publicLlm = createFixtureLlm({ sift: ({ day, user }) => {
    if (day === DAY && user.includes('摘要 2')) throw new Error('模拟进程中断');
    return { shifts: [{ ...formed, title: user.includes('摘要 1') ? '已经保存的样机' : formed.title }] };
  } });
  const options = { db, config, ctx: { publicLlm } };
  await assert.rejects(runPublicDay({ ...options, day: DAY }), /模拟进程中断/);
  assert.equal((await runPublicDay({ ...options, day: tomorrow })).ready, true);
  assert.deepEqual(publicLlm.calls.filter(req => req.day === tomorrow).map(({ user }) => Number(user.match(/摘要 (\d+)/)[1])), [2, 3]);
  assert.deepEqual(listShifts(db, RANGE).map(shift => shift.title), ['已经保存的样机']);
  assert.equal(funnel(db, DAY, DAY).pending, 0);
});

test('公共预告跨日续接原 ID，历史证据按观察日和账号来源过滤', async t => {
  const { db, config } = fixture(t);
  const firstDay = shiftDay(DAY, -1);
  seedItems(db, firstDay, [item(1)]);
  seedItems(db, DAY, [item(2)], 'hn');
  db.run(`INSERT INTO shifts (id,day,title,shift,stage,owner_user_id,sift_scope)
    VALUES ('account-preview',?,'账号独有预告','变化','emerging',$user,'public')`, firstDay);
  let continued;
  const publicLlm = createFixtureLlm({ sift: ({ day, user }) => {
    assert.doesNotMatch(user, /账号独有预告/);
    if (day === firstDay) return { shifts: [{ ...formed, stage: 'emerging', missingEvidence: '等待样机实测' }] };
    assert.match(user, new RegExp(continued));
    return { shifts: [{ ...formed, continues: continued }] };
  } });
  const shared = { db, config, ctx: { publicLlm } };
  await runPublicDay({ ...shared, day: firstDay });
  continued = listShifts(db, { from: firstDay, to: firstDay, stage: 'emerging', day: firstDay })
    .find(s => s.id !== 'account-preview').id;
  await runPublicDay({ ...shared, day: DAY });
  assert.deepEqual(getShift(db, continued, DAY).evidence.map(it => it.id), ['aihot:e1', 'hn:e2']);
  const historical = { from: firstDay, to: firstDay, day: firstDay, stage: 'emerging' };
  assert.equal(listShifts(db, historical).find(s => s.id === continued).count, 1);
  db.run("INSERT INTO user_source_prefs VALUES ($user,'aihot',0,?)", DAY);
  assert.ok(!listShifts(db, historical).some(s => s.id === continued));
  assert.deepEqual(getShift(db, continued, DAY).evidence.map(it => it.id), ['hn:e2']);
});

test('另一 SQLite 连接持有公共租约时，手动写卡只走私人流程且稍后复用结果', async t => {
  const { config } = fixture(t);
  const file = path.join(config.root, 'lease.db');
  const first = openDb(file);
  const second = openDb(file);
  t.after(() => { first.close(); second.close(); });
  seedSources(first);
  first.run('UPDATE sources SET enabled=0');
  seedItems(first, DAY, [item(1)]);
  first.kvSet('profile', { confirmed: true, hours: 3, goals: ['做样机'] });
  const account = addMember(second);
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const publicLlm = createFixtureLlm({ sift: async () => {
    entered.resolve();
    await release.promise;
    return { shifts: [formed] };
  } });
  const options = { config, day: DAY, ctx: { publicLlm } };
  const pending = runPublicDay({ ...options, db: first });
  try {
    await entered.promise;
    const waiting = await runDaily({ ...options, db: account, llm: ownLlm() });
    assert.equal(waiting.stage, 'done');
    assert.equal(waiting.stats.sift.publicPending, true);
    assert.equal(publicLlm.calls.length, 1);
  } finally {
    release.resolve();
    await pending;
  }
  const next = await runDaily({ ...options, db: account, llm: ownLlm() });
  assert.equal(next.stage, 'done', next.error);
  assert.equal(next.stats.translate.cards, 1);
  assert.equal(publicLlm.calls.length, 1);
});

test('调度到 06:00 只跑一次公共处理，个人按开关与 dailyTime 写卡', async t => {
  const options = fixture(t);
  const { db } = options;
  const member = addMember(db);
  const unconfirmed = addMember(db, 'unconfirmed');
  member.kvSet('settings', { autoDaily: true, dailyTime: '06:45' });
  unconfirmed.kvSet('settings', { autoDaily: true, dailyTime: '06:30' });
  unconfirmed.kvSet('profile', { ...unconfirmed.kvGet('profile'), confirmed: false });
  db.run("UPDATE sources SET enabled=1 WHERE id='aihot'");
  seedItems(db, DAY, [item(1)]);
  let grabs = 0;
  const publicLlm = createFixtureLlm({ sift: { shifts: [formed] } });
  const ctx = { publicLlm, fetchImpl: async () => { grabs++; return Response.json({ items: [] }); } };
  let time = '05:59';
  const now = () => new Date(`${DAY}T${time}:00Z`);
  const scheduler = startScheduler({ ...options, ctx, llm: ownLlm(), now });
  t.after(scheduler.stop);
  await scheduler.tick();
  assert.equal(grabs, 0);
  assert.equal(publicLlm.calls.length, 0);
  time = '06:00';
  await scheduler.tick();
  time = '06:44';
  await scheduler.tick();
  assert.equal(grabs, 1);
  assert.equal(publicLlm.calls.length, 1);
  assert.equal(getRun(member, DAY), null);
  time = '06:45';
  await scheduler.tick();
  assert.equal(getRun(member, DAY).stage, 'done');
  assert.equal(getRun(db, DAY), null);
  assert.equal(getRun(unconfirmed, DAY), null);
  assert.equal(publicLlm.calls.length, 1);
});

test('公共调度跨定时器实例遵守租约、10 分钟间隔和三次上限，关闭时不运行', async t => {
  const { db, config } = fixture(t);
  seedItems(db, DAY, [item(1)]);
  const publicLlm = createFixtureLlm({ sift: () => { throw new LlmError('返回失败'); } });
  const system = db.systemDb();
  let time = '06:00';
  let today = DAY;
  const options = { db, config, ctx: { publicLlm }, llm: ownLlm(), now: () => new Date(`${today}T${time}:00Z`) };
  const disabled = startScheduler({ ...options, config: { ...config, scheduler: false } });
  await disabled.tick();
  assert.equal(publicLlm.calls.length, 0);
  const lock = `public:${DAY}`;
  system.kvSet(lock, { owner: 'other', expiresAt: Date.now() + 60_000 });
  const first = startScheduler(options);
  t.after(first.stop);
  await first.tick();
  assert.equal(system.kvGet(`public_sift:${DAY}`), null);
  system.kvDelete(lock);
  await first.tick();
  time = '06:09';
  await first.tick();
  assert.equal(publicLlm.calls.length, 1);
  time = '06:10';
  const second = startScheduler(options);
  t.after(second.stop);
  await second.tick();
  time = '06:20';
  await first.tick();
  time = '06:30';
  await second.tick();
  assert.equal(publicLlm.calls.length, 3);
  assert.equal(system.kvGet(`public_sift:${DAY}`).attempts, 3);
  today = shiftDay(DAY, 1);
  time = '23:00';
  await first.tick();
  assert.equal(publicLlm.calls.length, 3);
  assert.equal(system.kvGet(`public_sift:${today}`), null);
});

test('公共筛选三次定时重试都失败后降级：账号照常写私人信号，公共条目次日续筛', async t => {
  const { db, config } = fixture(t);
  seedItems(db, DAY, [item(1)]);
  let broken = true;
  const publicLlm = createFixtureLlm({ sift: () => {
    if (broken) throw new LlmError('返回失败');
    return { shifts: [], ignored: [] };
  } });
  db.kvSet('settings', { autoDaily: true, dailyTime: '06:30' });
  let time = '06:00';
  let today = DAY;
  const llm = ownLlm();
  const scheduler = startScheduler({ db, config, ctx: { publicLlm }, llm, now: () => new Date(`${today}T${time}:00Z`) });
  t.after(scheduler.stop);
  for (const at of ['06:00', '06:10', '06:20']) {
    time = at;
    await scheduler.tick();
  }
  assert.equal(publicLlm.calls.length, 3);
  assert.equal(getRun(db, DAY), null);
  time = '06:40';
  await scheduler.tick();
  const state = db.systemDb().kvGet(`public_sift:${DAY}`);
  assert.equal(state.ready, true);
  assert.equal(state.degraded, true);
  const run = getRun(db, DAY);
  assert.equal(run.stage, 'done', run.error);
  assert.match(run.stats.sift.reason ?? run.note ?? '', /私人信号/);
  assert.equal(publicLlm.calls.length, 3);
  assert.equal(funnel(db, DAY, DAY).pending, 1);
  broken = false;
  today = shiftDay(DAY, 1);
  const next = await runPublicDay({ db, config, ctx: { publicLlm }, day: today });
  assert.equal(next.ready, true);
  assert.equal(funnel(db, DAY, DAY).pending, 0);
});

test('远程成员不能手动写卡，站长与本机只使用已完成的公共快照', async t => {
  const { db, config } = fixture(t, { allowRemote: true });
  const member = addMember(db);
  seedItems(db, DAY, [item(1)]);
  db.run("UPDATE sources SET enabled=1 WHERE id='aihot'");
  db.run("INSERT INTO drops (user_id,id,text,created_at,status) VALUES ($user,'private','站长私人线索',?,'new')", DAY);
  const publicLlm = createFixtureLlm({ sift: { shifts: [formed] } });
  const personal = createFixtureLlm({
    sift: { shifts: [{ ...formed, title: '私人样机' }] },
    translate: { cards: [], skipped: [], waitChecks: [], emptyNote: '' },
  });
  let grabs = 0;
  const ctx = { publicLlm, fetchImpl: async () => { grabs++; return Response.json({ items: [] }); } };
  let now = () => new Date(DAY + 'T05:59Z');
  const options = { db, config, llm: personal, ctx, now: () => now() };
  assert.equal(await runScheduledPublicDay({ ...options, day: DAY }), null);
  assert.equal(await runPublicDay({ ...options, day: DAY }, '05:59'), null);
  const api = createRawApi(options);
  const run = (handler, user) => handler('POST', '/api/run', {}, {}, { user });
  await assert.rejects(run(api, member.user), { status: 403, message: '今天的卡会在你设定的写卡时间自动生成' });
  assert.equal(getRun(member, DAY), null);
  const manual = await run(api, db.user);
  assert.equal(manual.run.stage, 'done');
  assert.match(manual.notice, /先处理你的私人信号/);
  assert.equal(publicLlm.calls.length, 0);
  assert.equal(grabs, 0);
  assert.match(personal.calls[0].user, /站长私人线索/);
  assert.doesNotMatch(personal.calls[0].user, /摘要 1/);
  const local = createRawApi({ ...options, config: { ...config, allowRemote: false } });
  assert.equal((await run(local, member.user)).run.stage, 'done');
  assert.equal(funnel(db, DAY, DAY).pending, 1);

  const scheduler = startScheduler(options);
  t.after(scheduler.stop);
  await scheduler.tick();
  assert.equal(publicLlm.calls.length, 0);
  now = () => new Date(DAY + 'T06:00Z');
  await scheduler.tick();
  const after = await run(api, db.user);
  assert.equal(after.notice, undefined);
  assert.equal(publicLlm.calls.length, 1);
  assert.equal(grabs, 1);
});

test('预算不足以发送单批时零请求，自动重试也必须逐次预留预算', async t => {
  const { db, config } = fixture(t);
  seedItems(db, DAY, [item(1), item(2, { score: 10 })]);
  process.env[publicKeyEnv] = 'retry-budget-test-key';
  let calls = 0;
  const ctx = { publicLlmDeps: { sleep: async () => {}, fetchImpl: async () => {
    calls += 1;
    return new Response('', { status: 503 });
  } } };
  const run = (day, dailyTokens) => runPublicDay({ db, day, ctx,
    config: { ...config, publicLlm: { ...config.publicLlm, dailyTokens } } });
  const tiny = await run(DAY, 3);
  assert.equal(tiny.ready, true);
  assert.match(tiny.reason, /预算/);
  assert.equal(tiny.stats.weak, 1);
  assert.equal(tiny.stats.unsifted, 1);
  assert.equal(calls, 0);

  const tomorrow = shiftDay(DAY, 1);
  const constrained = await run(tomorrow, 30000);
  assert.equal(constrained.ready, true);
  assert.match(constrained.reason, /预算/);
  assert.equal(calls, 1);
  assert.equal(db.systemDb().get("SELECT attempts FROM llm_calls WHERE user_id=$user AND day=?", tomorrow).attempts, 1);
  const charged = db.systemDb().kvGet(`public_budget:${tomorrow}`);
  assert.ok(charged > 16000 && charged <= 30000);
});
