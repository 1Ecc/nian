import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { loadConfig } from '../server/config.js';
import { createFixtureLlm, LlmError } from '../server/llm/index.js';
import { fetchPublicText } from '../server/pipeline/drop-page.js';
import { getRun, releaseHeldLeases, runDaily } from '../server/pipeline/run.js';
import { siftDay } from '../server/pipeline/sift.js';
import { translateDay } from '../server/pipeline/translate.js';
import { startScheduler } from '../server/scheduler.js';
import { userSecretsRoot, writeSecret } from '../server/secrets.js';
import { fetchText, shiftDay } from '../server/util.js';
import { saveItemState } from '../server/visibility.js';
import { cardDraft, item, seedItems, seedPrivateItems, setup } from './helpers.js';

const DAY = '2026-11-27';
const items = count => Array.from({ length: count }, (_, i) => item(i + 1));
const envSift = 'NIAN_SIFT_CONCURRENCY';
const envScheduler = 'NIAN_SCHEDULER_CONCURRENCY';

function fixture(t, options) {
  const { db, config } = setup({ tz: 'UTC', ...options });
  t.after(() => db.close());
  return { db, config, day: DAY };
}

function addUser(db, id, profile = {}) {
  db.run('INSERT INTO users (id,username,display_name,role,password_hash,created_at) VALUES (?,?,?,\'member\',\'fixture\',?)',
    id, id, id, DAY);
  const scoped = db.forUser({ id, username: id, role: 'member' });
  scoped.kvSet('profile', { ...db.kvGet('profile'), ...profile });
  return scoped;
}

test('并发配置使用默认值、整型环境变量和 1–8 上限', t => {
  const { config } = fixture(t);
  const old = [process.env[envSift], process.env[envScheduler]];
  t.after(() => {
    [envSift, envScheduler].forEach((key, i) => {
      if (old[i] === undefined) delete process.env[key];
      else process.env[key] = old[i];
    });
  });
  function limits(sift, scheduler) {
    process.env[envSift] = sift;
    process.env[envScheduler] = scheduler;
    const loaded = loadConfig({ root: config.root });
    return [loaded.siftConcurrency, loaded.schedulerConcurrency];
  }
  assert.deepEqual(limits('', '错误'), [3, 2]);
  assert.deepEqual(limits('4', '5'), [4, 5]);
  assert.deepEqual(limits('0', '9'), [1, 8]);
});

test('筛选并发达到设定值，按批序合并并可换并发数续跑', { timeout: 5000 }, async t => {
  async function sift(concurrency, checkpoint) {
    const context = fixture(t, { siftBatchSize: 1, siftConcurrency: concurrency });
    seedItems(context.db, DAY, items(6));
    const releaseFirst = Promise.withResolvers();
    let active = 0;
    let peak = 0;
    const progress = [];
    const llm = createFixtureLlm({ sift: async ({ user }) => {
      const n = Number(user.match(/摘要 (\d+)/)[1]);
      peak = Math.max(peak, ++active);
      try {
        if (concurrency > 1 && n === 1) await releaseFirst.promise;
        else await Promise.resolve();
        return { shifts: [{ title: item(n).title, shift: `变化 ${n}`, who: '个人', kind: '工具', items: [1] }] };
      } finally {
        active--;
      }
    } });
    const stats = await siftDay({ ...context, llm, progress: checkpoint, onProgress: snapshot => {
      progress.push(snapshot);
      if (snapshot.batches[2]) releaseFirst.resolve();
    } });
    const shifts = context.db.all('SELECT id,title,shift FROM shifts ORDER BY id');
    return { stats, shifts, peak, progress, calls: llm.calls.length };
  }

  const serial = await sift(1);
  const parallel = await sift(3);
  assert.equal(serial.peak, 1);
  assert.equal(parallel.peak, 3);
  assert.deepEqual(parallel.shifts, serial.shifts);
  assert.deepEqual(parallel.stats, serial.stats);
  assert.deepEqual(parallel.progress.map(p => p.batches.filter(Boolean).length), [1, 2, 3, 4, 5, 6]);
  assert.equal(parallel.progress[0].batches[0], null);
  assert.equal(parallel.progress[0].fingerprint, serial.progress[0].fingerprint);
  const resumed = await sift(1, parallel.progress[2]);
  assert.equal(resumed.calls, 3);
  assert.deepEqual(resumed.shifts, serial.shifts);
});

test('筛选截断后左右半批同时执行并按原顺序合并', { timeout: 5000 }, async t => {
  const context = fixture(t, { siftConcurrency: 1 });
  seedItems(context.db, DAY, items(4));
  const bothStarted = Promise.withResolvers();
  let halves = 0;
  const llm = createFixtureLlm({ sift: async ({ user }) => {
    if (user.includes('刷到的 4 条')) throw new LlmError('截断', { code: 'truncated' });
    const left = user.includes('摘要 1');
    if (++halves === 2) bothStarted.resolve();
    await bothStarted.promise;
    return { shifts: [{ title: left ? '独立游戏正式上架' : '遥感数据免费开放', shift: '有变化', who: '个人', kind: '工具', items: [1] }] };
  } });
  const stats = await siftDay({ ...context, llm });
  assert.equal(halves, 2);
  assert.equal(stats.splits, 1);
  assert.deepEqual(context.db.all('SELECT title FROM shifts ORDER BY id').map(row => row.title), ['独立游戏正式上架', '遥感数据免费开放']);
});

test('写卡截断后逐张兜底的并发为 2，完成顺序不影响卡片顺序', { timeout: 5000 }, async t => {
  const context = fixture(t);
  const { db } = context;
  seedItems(db, DAY, items(9));
  for (let i = 1; i <= 9; i++) {
    db.run('INSERT INTO shifts (id,day,title,shift,owner_user_id) VALUES (?,?,?,?, $user)', `shift-${i}`, DAY, `变化 ${i}`, '有变化');
    saveItemState(db, `aihot:e${i}`, 'shift', '', `shift-${i}`);
  }
  const keys = ['S3', 'S1', 'S2'];
  const releaseFirst = Promise.withResolvers();
  let active = 0;
  let peak = 0;
  const finished = [];
  const llm = createFixtureLlm({
    rank: { picks: keys.map(shiftKey => ({ shiftKey, slot: 'main', waitId: '', why: '可以验证' })), skipped: [], waitChecks: [], emptyNote: '' },
    translate: async ({ shared }) => {
      const matches = [...shared.matchAll(/^(S\d+) /gm)];
      if (matches.length > 1) throw new LlmError('截断', { code: 'truncated' });
      const [, key] = matches[0];
      peak = Math.max(peak, ++active);
      if (key === keys[0]) await releaseFirst.promise;
      finished.push(key);
      active--;
      if (key === keys[1]) releaseFirst.resolve();
      return { cards: [cardDraft(key)], emptyNote: '' };
    },
  });
  const stats = await translateDay({ ...context, llm });
  assert.equal(peak, 2);
  assert.equal(finished[0], 'S1');
  assert.equal(stats.cards, 3);
  assert.deepEqual(db.all('SELECT shift_id FROM cards ORDER BY rank').map(row => row.shift_id), ['shift-3', 'shift-1', 'shift-2']);
});

test('日批租约被占时返回 locked，调度不计次数或等待间隔', async t => {
  const context = fixture(t);
  const { db } = context;
  const llm = createFixtureLlm({ sift: { shifts: [] } });
  const key = `run_lock:${DAY}`;
  db.kvSet(key, { owner: 'other-process', expiresAt: Date.now() + 60000 });
  assert.equal((await runDaily({ ...context, llm })).locked, true);
  assert.equal(getRun(db, DAY), null);

  const logs = [];
  db.kvSet('settings', { autoDaily: true });
  let now = new Date(`${DAY}T07:00:00Z`);
  const scheduler = startScheduler({ ...context, llm, now: () => now, log: message => logs.push(message) });
  t.after(scheduler.stop);
  await scheduler.tick();
  for (let i = 0; i < 4; i++) {
    now = new Date(+now + 11 * 60000);
    await scheduler.tick();
    assert.equal(getRun(db, DAY), null);
  }
  db.kvDelete(key);
  await scheduler.tick();
  assert.equal(getRun(db, DAY).stage, 'done');
  assert.deepEqual(logs.filter(message => message.startsWith('开始刷')), [`开始刷 ${DAY}（第 1 次）`]);
});

test('释放本进程的租约，保留其他 owner 接管的租约', { timeout: 5000 }, async t => {
  const context = fixture(t);
  const { db } = context;
  const other = addUser(db, 'member-lease');
  const key = `run_lock:${DAY}`;
  const foreign = { owner: 'new-owner', expiresAt: Date.now() + 60000 };
  const bothStarted = Promise.withResolvers();
  const finish = Promise.withResolvers();
  let started = 0;
  for (const account of [db, other]) seedPrivateItems(account, DAY, items(1));
  const llm = createFixtureLlm({ sift: async () => {
    if (++started === 2) bothStarted.resolve();
    await finish.promise;
    return { shifts: [] };
  } });
  const runs = [db, other].map(db => runDaily({ ...context, db, llm, shared: {} }));
  try {
    await bothStarted.promise;
    assert.ok(db.kvGet(key).owner);
    assert.ok(other.kvGet(key).owner);
    other.kvSet(key, foreign);
    releaseHeldLeases();
    assert.equal(db.kvGet(key), null);
    assert.deepEqual(other.kvGet(key), foreign);
  } finally {
    finish.resolve();
    await Promise.all(runs);
  }
  assert.deepEqual(other.kvGet(key), foreign);
});

test('日批账号并发池默认为 2，其他账号的到期推送不等待日批且不重复', { timeout: 5000 }, async t => {
  const context = fixture(t, { pushEnabled: true });
  const { db, config } = context;
  db.kvSet('profile', { ...db.kvGet('profile'), pushTime: '09:00' });
  const runner1 = addUser(db, 'member-run1');
  const runner2 = addUser(db, 'member-run2');
  for (const account of [db, runner1, runner2]) account.kvSet('settings', { autoDaily: true, dailyTime: '08:20' });
  const recipient = addUser(db, 'member-push', { confirmed: false });
  const webhook = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=fixture';
  writeSecret(path.join(userSecretsRoot(config, recipient.userId), 'push.json'), { wecomWebhook: webhook });
  recipient.run("INSERT INTO trials (user_id,id,title,steps,total_days,start_day) VALUES ($user,'due','做样机','[]',7,?)", shiftDay(DAY, -6));
  for (const account of [db, runner1, runner2]) seedPrivateItems(account, DAY, items(1));

  const twoRunning = Promise.withResolvers();
  const finishRuns = Promise.withResolvers();
  let active = 0;
  let peak = 0;
  let starts = 0;
  const llm = createFixtureLlm({ sift: async () => {
    peak = Math.max(peak, ++active);
    if (++starts === 2) twoRunning.resolve();
    await finishRuns.promise;
    active--;
    return { shifts: [] };
  } });
  const pushStarted = Promise.withResolvers();
  const finishPush = Promise.withResolvers();
  let pushes = 0;
  let now = new Date(`${DAY}T07:00:00Z`);
  const scheduler = startScheduler({ ...context, llm, now: () => now, ctx: { fetchImpl: async url => {
    assert.equal(url, webhook);
    pushes++;
    pushStarted.resolve();
    await finishPush.promise;
    return Response.json({ errcode: 0 });
  } } });
  t.after(scheduler.stop);
  await scheduler.tick();
  now = new Date(`${DAY}T08:20:00Z`);
  // 三个账号到写卡时间，一个账号随后到推送时间。
  recipient.kvSet('settings', { pushTime: '08:21' });
  const daily = scheduler.tick();
  const pushTicks = [];
  try {
    await twoRunning.promise;
    assert.equal(starts, 2);
    now = new Date(`${DAY}T08:21:00Z`);
    pushTicks.push(scheduler.tick());
    await pushStarted.promise;
    pushTicks.push(scheduler.tick());
    finishPush.resolve();
    await Promise.all(pushTicks);
    assert.equal(active, 2);
    assert.equal(starts, 2);
    assert.equal(pushes, 1);
    assert.equal(recipient.get("SELECT COUNT(*) AS n FROM pushes WHERE user_id=$user AND ok=1 AND channel='wecom'").n, 1);
  } finally {
    finishPush.resolve();
    finishRuns.resolve();
    await Promise.all([daily, ...pushTicks]);
  }
  assert.equal(peak, 2);
  assert.equal(starts, 3);
});

test('两种抓取在流超过 5 MB 时取消，恰好 5 MB 可读', async () => {
  const max = 5 * 1024 * 1024;
  const body = new Uint8Array(max).fill(97);
  for (const read of [fetchText, fetchPublicText]) {
    const url = 'https://example.org/text';
    let canceled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(body);
        controller.enqueue(Uint8Array.of(97));
      },
      cancel() { canceled = true; },
    });
    await assert.rejects(read(url, { fetchImpl: async () => new Response(stream) }), /页面过大.*5 MB/);
    assert.equal(canceled, true);
    assert.equal((await read(url, { fetchImpl: async () => new Response(body) })).length, max);
  }
});
