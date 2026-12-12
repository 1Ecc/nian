import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { openDb } from '../server/db.js';
import { createFixtureLlm, LlmError } from '../server/llm/index.js';
import { getRun, runDaily, seedSources } from '../server/pipeline/run.js';
import { saveProfile } from '../server/profile.js';
import { buildMorning, morningPush } from '../server/push.js';
import { startScheduler } from '../server/scheduler.js';
import { shiftDay } from '../server/util.js';
import { createApi, item, seedPrivateItems, setup } from './helpers.js';

const DAY = '2026-11-27';
const webhook = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=wecom-private-token';

function fixture(t, options) {
  const { db, config } = setup(options);
  t.after(() => {
    db.close();
    rmSync(config.dataDir, { recursive: true, force: true });
  });
  const llm = createFixtureLlm({ sift: { shifts: [], ignored: [] } });
  return { db, config, llm, day: DAY };
}

test('启用的来源全部失败时保留抓取重试，已有条目或投喂仍可继续', async t => {
  const context = fixture(t);
  const { db } = context;
  db.run("UPDATE sources SET enabled=1,owner_user_id=$user,builtin=0 WHERE id IN ('aihot', 'ph')");
  db.run("INSERT INTO sources (id, kind, name, created_at) VALUES ('x', 'x-account', '尚不可抓取', ?)", DAY);
  const fetchImpl = async () => new Response(null, { status: 503 });
  const ctx = { fetchImpl };
  const failed = await runDaily({ ...context, ctx });
  assert.equal(failed.error, '所有信号源抓取失败');
  assert.equal(failed.stage, 'failed');
  assert.equal(failed.stats.fetched, undefined);
  assert.equal(failed.stats.runnableSources, 2);
  assert.equal(failed.stats.failedSources, 2);
  assert.equal(getRun(db, DAY).stats.fetched, undefined);
  assert.equal(db.kvGet(`run_lock:${DAY}`), null);

  seedPrivateItems(db, DAY, [item(42)]);
  const retried = await runDaily({ ...context, ctx });
  assert.equal(retried.stage, 'done');
  assert.equal(retried.stats.scanned, 1);
  assert.equal(retried.stats.fetched, true);
  assert.equal(retried.error, null);

  db.run("INSERT INTO drops (user_id, id, text, created_at, status) VALUES ($user,'drop-one', '用户线索', ?, 'new')", DAY);
  const withDrop = await runDaily({ ...context, ctx, day: shiftDay(DAY, 1) });
  assert.equal(withDrop.stage, 'done');
  assert.equal(withDrop.stats.drops, 1);
  assert.equal(withDrop.stats.fetched, true);
});

test('同一 SQLite 文件的独立连接共享日租约，过期租约可接管', async t => {
  const { config, llm } = fixture(t);
  const file = path.join(config.dataDir, 'shared.db');
  const firstDb = openDb(file);
  const secondDb = openDb(file);
  try {
    seedSources(firstDb);
    firstDb.run("UPDATE sources SET enabled = id = 'aihot', owner_user_id=CASE WHEN id='aihot' THEN $user END, builtin=id<>'aihot'");
    firstDb.kvSet('profile', { confirmed: true, hours: 4, goals: ['先做小样'] });
    const key = `run_lock:${DAY}`;
    firstDb.kvSet(key, { owner: 'crashed', expiresAt: Date.now() - 1 });
    const gate = Promise.withResolvers();
    const entered = Promise.withResolvers();
    let count = 0;
    const ctx = { fetchImpl: async () => {
      count += 1;
      entered.resolve();
      await gate.promise;
      return Response.json({ items: [] });
    } };
    const options = { config, llm, day: DAY, ctx };
    const first = runDaily({ ...options, db: firstDb });
    try {
      await entered.promise;
      const lease = secondDb.kvGet(key);
      assert.notEqual(lease.owner, 'crashed');
      const remaining = lease.expiresAt - Date.now();
      assert.ok(remaining <= 20 * 60_000 && remaining > 19 * 60_000, String(remaining));
      const duplicate = runDaily({ ...options, db: firstDb });
      assert.equal(duplicate, first);
      assert.equal((await runDaily({ ...options, db: secondDb, force: true })).stage, 'fetching');
      assert.equal(count, 1);
      assert.deepEqual(secondDb.kvGet(key), lease);
    } finally {
      gate.resolve();
    }
    assert.equal((await first).stage, 'done');
    assert.equal(secondDb.kvGet(key), null);
    assert.equal((await runDaily({ ...options, db: secondDb })).stage, 'done');
    assert.equal(count, 1);
  } finally {
    firstDb.close();
    secondDb.close();
  }
});

test('首次确认标记七天回溯，失败保留标记，同日成功后恢复普通抓取', async t => {
  const context = fixture(t);
  const { db, config } = context;
  db.kvSet('profile', { ...db.kvGet('profile'), confirmed: false });
  db.run("UPDATE sources SET enabled=1,owner_user_id=$user,builtin=0 WHERE id IN ('aihot', 'ph')");
  const windows = [];
  let fail = true;
  const ctx = { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.hostname === 'aihot.news') {
      windows.push(url.searchParams.get('window'));
      return fail ? new Response(null, { status: 503 }) : Response.json({ items: [] });
    }
    if (fail) return new Response(null, { status: 503 });
    const published = days => new Date(Date.now() - days * 86400000).toUTCString();
    return new Response(`<rss><channel>
      <item><guid>five</guid><title>第五天的线索</title><link>https://example.org/five</link><pubDate>${published(5)}</pubDate></item>
      <item><guid>eight</guid><title>第八天的线索</title><link>https://example.org/eight</link><pubDate>${published(8)}</pubDate></item>
    </channel></rss>`);
  } };
  saveProfile(db, config, { confirmed: true });
  assert.equal(db.kvGet('needs_backfill'), true);
  const failed = await runDaily({ ...context, ctx });
  assert.equal(failed.stage, 'failed');
  assert.equal(db.kvGet('needs_backfill'), true);
  fail = false;
  const filled = await runDaily({ ...context, ctx });
  assert.equal(filled.stage, 'done');
  assert.equal(filled.stats.backfill, true);
  assert.deepEqual(db.all('SELECT id FROM items').map(row => row.id), ['ph:five']);
  const windowAge = Date.now() - Date.parse(filled.stats.since);
  assert.ok(windowAge >= 7 * 86400000 && windowAge < 7 * 86400000 + 5000);
  assert.equal(db.kvGet('needs_backfill'), null);
  saveProfile(db, config, { confirmed: true });
  assert.equal(db.kvGet('needs_backfill'), null);
  await runDaily({ ...context, ctx, day: shiftDay(DAY, 1) });
  await runDaily({ ...context, ctx, day: shiftDay(DAY, 1), backfill: true });
  assert.deepEqual(windows, ['7d', '7d', '24h', '7d']);
});

test('等待模型前已抓过当天时，通过「我」首次确认后仍能同日补抓', async t => {
  const context = fixture(t);
  const { db, config, llm } = context;
  db.kvSet('profile', { ...db.kvGet('profile'), confirmed: false });
  db.run("UPDATE sources SET enabled=1,owner_user_id=$user,builtin=0 WHERE id='aihot'");
  const windows = [];
  const ctx = { fetchImpl: async raw => {
    windows.push(new URL(raw).searchParams.get('window'));
    return Response.json({ items: [] });
  } };
  const pending = await runDaily({ ...context, ctx });
  assert.equal(pending.stage, 'awaiting-llm');
  assert.equal(pending.stats.fetched, true);
  const api = createApi({ db, config, llm });
  await api('PUT', '/api/me/conditions', {}, { invest: { hoursPerWeek: 8 } });
  assert.equal(db.kvGet('needs_backfill'), true);
  assert.equal((await runDaily({ ...context, ctx })).stage, 'done');
  assert.deepEqual(windows, ['24h', '7d']);
  assert.equal(db.kvGet('needs_backfill'), null);
});

function dueTrial(db, day) {
  db.run("INSERT INTO trials (user_id, id, title, steps, total_days, start_day) VALUES ($user,'due', '做样机', '[]', 7, ?)", shiftDay(day, -6));
}
const setStage = (db, stage) => db.run('INSERT OR REPLACE INTO user_runs (user_id, day, stage, started_at) VALUES ($user,?, ?, ?)', DAY, stage, DAY);

test('到期提醒独立于未运行、等模型和失败的日批，进行中仍等待', t => {
  const { db, config } = fixture(t);
  dueTrial(db, DAY);
  assert.deepEqual(buildMorning(db, config, DAY).message, { title: '小念', body: '早。有 1 件试做到期了，等你说结果。', url: `${config.publicUrl}/#/today` });
  for (const stage of ['awaiting-llm', 'failed']) {
    setStage(db, stage);
    assert.match(buildMorning(db, config, DAY).message.body, /1 件试做到期/);
  }
  for (const stage of ['fetching', 'sifting', 'translating']) {
    setStage(db, stage);
    assert.equal(buildMorning(db, config, DAY).message, null);
  }
});

test('晨间通道独立重试，测试推送不占名额，错误和日志没有凭据', async t => {
  const { db, config, llm } = fixture(t, { pushEnabled: true, push: { serverchanKey: 'SCT_Private_Key_123', wecomWebhook: webhook } });
  dueTrial(db, DAY);
  let allowServerchan = false;
  const calls = [];
  const fetchImpl = async (url, options) => {
    assert.equal(options.redirect, 'error');
    const serverchan = new URL(url).hostname === 'sctapi.ftqq.com';
    calls.push(serverchan ? 'serverchan' : 'wecom');
    if (serverchan) {
      assert.equal(JSON.parse(options.body).title, '小念');
      return allowServerchan ? Response.json({ code: 0 }) : Response.json({ code: 40001, message: `${url} SCTunrelatedSecret012` }, { status: 401 });
    }
    return Response.json({ errcode: 0 });
  };
  const api = createApi({ db, config, llm, ctx: { fetchImpl }, now: () => new Date(DAY + 'T00:00:00Z') });
  await api('POST', '/api/push/test');
  const props = { db, config, day: DAY, fetchImpl };
  const first = await morningPush(props);
  assert.equal(first.done, false);
  assert.deepEqual(first.results.map(({ channel, ok, error }) => [channel, ok, error]),
    [['serverchan', false, 'Server酱返回 401'], ['wecom', true, null]]);
  allowServerchan = true;
  const retried = await morningPush(props);
  assert.equal(retried.done, true);
  assert.deepEqual(retried.results.map(r => r.channel), ['serverchan']);
  assert.deepEqual(await morningPush(props), { done: true });
  assert.deepEqual(calls, ['serverchan', 'wecom', 'serverchan', 'wecom', 'serverchan']);
  assert.doesNotMatch(JSON.stringify(db.all('SELECT * FROM pushes')), /Private_Key|unrelatedSecret|private-token|qyapi/);

  const failing = await morningPush({ ...props, day: shiftDay(DAY, 1), fetchImpl: async url => {
    if (url.includes('weixin')) throw new Error(`请求失败 ${url} key=wecom-private-token`);
    return Response.json({ code: 0 });
  } });
  assert.equal(failing.results[1].error, '推送失败，请检查通道配置');
  assert.doesNotMatch(JSON.stringify(db.all('SELECT * FROM pushes')), /private-token|qyapi/);
});

test('定时器到点时在启动缺失批次前发出到期提醒，无事项只记一次跳过', async t => {
  const { db, config, llm } = fixture(t, { tz: 'UTC', pushEnabled: true, push: { serverchanKey: '', wecomWebhook: webhook } });
  dueTrial(db, DAY);
  db.kvSet('settings', { autoDaily: true });
  db.run("UPDATE sources SET enabled=1,owner_user_id=$user,builtin=0 WHERE id='aihot'");
  const calls = [];
  const finished = Promise.withResolvers();
  const scheduler = startScheduler({
    db, config, llm, now: () => new Date(DAY + 'T08:00:00Z'),
    log: message => { if (message.startsWith(DAY + '：done')) finished.resolve(); },
    ctx: { fetchImpl: async url => {
      calls.push(new URL(url).hostname);
      return url === webhook ? Response.json({ errcode: 0 }) : Response.json({ items: [] });
    } },
  });
  t.after(scheduler.stop);
  await finished.promise;
  assert.deepEqual(calls, ['qyapi.weixin.qq.com', 'aihot.news']);
  assert.equal(db.get("SELECT COUNT(*) AS n FROM pushes WHERE channel = 'wecom' AND ok = 1").n, 1);
  db.run('DELETE FROM trials');
  const tomorrow = shiftDay(DAY, 1);
  db.run("INSERT INTO user_runs (user_id, day, stage, started_at) VALUES ($user,?, 'done', ?)", tomorrow, tomorrow);
  for (let i = 0; i < 2; i++) await morningPush({ db, config, day: tomorrow });
  assert.equal(db.get("SELECT COUNT(*) AS n FROM pushes WHERE day = ? AND channel = 'skip'", tomorrow).n, 1);
});

test('定时器会补筛当天已完成但仍有失败批的日批', { timeout: 3000 }, async t => {
  const { db, config } = fixture(t, { tz: 'UTC', siftBatchSize: 1 });
  seedPrivateItems(db, DAY, [item(1), item(2)]);
  db.kvSet('settings', { autoDaily: true });
  let retrying = false;
  const llm = createFixtureLlm({
    sift: req => {
      if (!retrying && req.user.includes('摘要 2')) throw new LlmError('暂时失败');
      return { shifts: [] };
    },
  });
  const first = await runDaily({ db, config, llm, day: DAY });
  assert.equal(first.stats.partial, true);
  retrying = true;
  const completed = Promise.withResolvers();
  const scheduler = startScheduler({
    db, config, llm, now: () => new Date(DAY + 'T07:30:00Z'),
    log: message => { if (message.startsWith(DAY + '：done，已补筛')) completed.resolve(); },
  });
  t.after(scheduler.stop);
  await completed.promise;
  assert.equal(getRun(db, DAY).stats.partial, undefined);
  assert.equal(llm.calls.length, 3);
  assert.match(llm.calls.at(-1).user, /摘要 2/);
});
