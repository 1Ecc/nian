import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { z } from 'zod';
import { maintainDb, openDb } from '../server/db.js';
import { withCallLog } from '../server/llm/calls.js';
import { connect, setRouting } from '../server/llm/connections.js';
import { createFixtureLlm, createSwitchableLlm, LlmError } from '../server/llm/index.js';
import { createOpenAiLlm } from '../server/llm/openai.js';

const req = {
  day: '2026-12-08', step: 'rank', scope: 'public', model: 'deepseek-v4-flash',
  system: '挑选信号', shared: '候选信号', user: '用户要求', schema: z.object({ ok: z.literal(true) }),
};
const valid = '{"ok":true}';
const usage = {
  prompt_tokens: 20, completion_tokens: 8, prompt_cache_hit_tokens: 11,
  prompt_tokens_details: { cached_tokens: 4, cache_write_tokens: 3 },
  completion_tokens_details: { reasoning_tokens: 2 },
};
const reply = (content, { finishReason = 'stop', model = req.model, usage } = {}) =>
  Response.json({ model, choices: [{ finish_reason: finishReason, message: { content } }], usage });
const tokens = (row) => [row.input, row.output, row.cache_read, row.cache_write, row.reasoning, row.attempts];

function scratch(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-llm-cost-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('官方 DeepSeek 对筛选、挑卡、档案对话、人设、归纳和建档草稿关闭思考', async () => {
  const bodies = [];
  const fetchImpl = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return reply(valid);
  };
  const official = createOpenAiLlm({ llm: { baseUrl: 'https://api.deepseek.com/v1/' } }, { fetchImpl });
  const other = createOpenAiLlm({ llm: { baseUrl: 'https://other.example/v1' } }, { fetchImpl });
  const steps = ['rank', 'sift', 'me-dialog', 'portrait', 'learn', 'profile-draft'];
  for (const step of steps) await official.json({ ...req, step, model: step === 'sift' ? 'deepseek-flash' : req.model });
  await official.json({ ...req, step: 'translate', scope: 'first-round', effort: 'low' });
  await official.json({ ...req, step: 'translate', effort: 'high' });
  await official.json({ ...req, step: 'refine', effort: 'low' });
  await official.json({ ...req, step: 'portrait', model: 'deepseek-reasoner' });
  await other.json(req);
  assert.deepEqual(bodies.map(body => body.thinking),
    [...steps.map(() => ({ type: 'disabled' })), { type: 'disabled' }, undefined, undefined, undefined, undefined]);
});

test('结构修正携带校验错误与前 4000 字原文，记账累加两轮用量及缓存命中', async t => {
  const db = openDb(':memory:').forUser('u1');
  t.after(() => db.close());
  const bodies = [];
  const invalid = JSON.stringify({ ok: '😀长'.repeat(2050) });
  const llm = createOpenAiLlm({ llm: { baseUrl: 'https://repair.example/v1' } }, {
    fetchImpl: async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      if (bodies.length === 1) return reply(invalid, { usage });
      return reply(valid, { usage: {
        prompt_tokens: 27, completion_tokens: 6, prompt_cache_hit_tokens: 5,
        prompt_tokens_details: { cached_tokens: 13, cache_write_tokens: 2 },
        completion_tokens_details: { reasoning_tokens: 1 },
      } });
    },
  });
  const result = await withCallLog(llm, db).json(req);
  assert.deepEqual(result.data, { ok: true });
  assert.deepEqual(result.usage, { input: 47, output: 14, cacheRead: 24, cacheWrite: 5, reasoning: 3, attempts: 2 });
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[1].messages.slice(0, 2), bodies[0].messages);
  assert.deepEqual(bodies[1].messages[2], { role: 'assistant', content: '{"ok":"' + '😀长'.repeat(1996) + '😀' });
  assert.equal(bodies[1].messages[3].role, 'user');
  assert.match(bodies[1].messages[3].content, /^上一次输出不合结构：.*ok.*。只输出修正后的完整 JSON。$/);
  assert.deepEqual(tokens(db.get('SELECT * FROM llm_calls')), [47, 14, 24, 5, 3, 2]);
});

test('网络重试只增加请求次数，截断与二次校验失败都保留累计用量', async t => {
  const db = openDb(':memory:').forUser('u1');
  t.after(() => db.close());
  let calls = 0;
  const llm = createOpenAiLlm({ llm: { baseUrl: 'https://failure.example/v1' } }, {
    sleep: async () => {},
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return new Response(null, { status: 503 });
      if (calls === 2) return reply('{"ok":', { finishReason: 'length', usage });
      return reply('{"ok":false}', { usage });
    },
  });
  const logged = withCallLog(llm, db);
  await assert.rejects(logged.json(req), err => {
    assert.equal(err.code, 'truncated');
    assert.equal(err.meta.finishReason, 'length');
    assert.deepEqual(err.meta.usage, { input: 20, output: 8, cacheRead: 11, cacheWrite: 3, reasoning: 2, attempts: 2 });
    return true;
  });
  await assert.rejects(logged.json(req), err => {
    assert.match(err.message, /模型输出不合结构/);
    assert.deepEqual(err.meta.usage, { input: 40, output: 16, cacheRead: 22, cacheWrite: 6, reasoning: 4, attempts: 2 });
    return true;
  });
  assert.equal(calls, 4);
  assert.deepEqual(db.all('SELECT * FROM llm_calls ORDER BY id').map(tokens), [[20, 8, 11, 3, 2, 2], [40, 16, 22, 6, 4, 2]]);
});

test('结果缓存使用实际步骤模型，按连接、账号与结构区分，命中用量为零', async t => {
  const config = { root: scratch(t), llm: { provider: 'none' } };
  const user = { id: 'u1', role: 'member' };
  const db = openDb(':memory:').forUser(user);
  t.after(() => db.close());
  const scoped = { ...config, user };
  const byok = { providerId: 'deepseek', apiKey: 'example-key' };
  const deps = { fetchImpl: async () => Response.json({ data: ['deepseek-flash', 'deepseek-v4-pro'] }) };
  const { connectionId } = await connect(scoped, byok, deps);
  const models = [];
  const llm = createSwitchableLlm(config, {
    fetchImpl: async (_url, init) => {
      const { model } = JSON.parse(init.body);
      models.push(model);
      return reply(valid, { model, usage });
    },
  }).forUser(user);
  const logged = withCallLog(llm, db);
  assert.deepEqual(llm.identity('rank'), { model: 'deepseek-flash', provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1' });
  assert.equal((await logged.json(req)).model, 'deepseek-flash');
  assert.deepEqual(await logged.json({ ...req, model: '另一个过时模型', day: '2026-12-09' }),
    { data: { ok: true }, usage: null, model: 'deepseek-flash', cached: true });
  await connect(scoped, { ...byok, apiKey: 'rotated-key' }, deps);
  llm.reload();
  assert.equal((await logged.json(req)).cached, true);
  assert.deepEqual(models, ['deepseek-flash']);
  const hit = db.get('SELECT * FROM llm_calls WHERE day=?', '2026-12-09');
  assert.equal(hit.outcome, 'cached');
  assert.deepEqual(tokens(hit), [0, 0, 0, 0, 0, 0]);

  assert.equal((await logged.json({ ...req, schema: z.object({ ok: z.boolean() }) })).cached, undefined);
  assert.equal((await withCallLog(llm, db.forUser('u2')).json(req)).cached, undefined);
  const routing = { default: { connectionId, model: 'deepseek-flash' }, write: null, sift: null, refine: null, learn: null };
  setRouting(scoped, { ...routing, sift: { connectionId, model: 'deepseek-v4-pro' } });
  llm.reload();
  assert.equal((await logged.json(req)).model, 'deepseek-v4-pro');
  await connect(scoped, { ...byok, baseUrl: 'https://other.example/v1' }, deps);
  setRouting(scoped, routing);
  llm.reload();
  assert.equal((await logged.json(req)).cached, undefined);
  assert.deepEqual(models, ['deepseek-flash', 'deepseek-flash', 'deepseek-flash', 'deepseek-v4-pro', 'deepseek-flash']);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM llm_cache WHERE user_id=$user').n, 4);
});

test('结果缓存跨打开数据库复用，过期重算并清理，只写已校验的适用步骤', async t => {
  const root = scratch(t);
  const file = path.join(root, 'cost.sqlite');
  const config = { root, llm: {
    provider: 'openai', baseUrl: 'https://ttl.example/v1', apiKey: 'example', siftModel: 'sifter', translateModel: 'writer',
  } };
  let now = Date.parse('2026-12-08T00:00:00Z');
  t.mock.method(Date, 'now', () => now);
  let calls = 0;
  const llm = createSwitchableLlm(config, { fetchImpl: async () => {
    calls += 1;
    return reply(calls <= 2 ? '{"ok":false}' : valid);
  } });
  let db = openDb(file);
  t.after(() => db.close());
  let logged = withCallLog(llm, db);
  await assert.rejects(logged.json(req), LlmError);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM llm_cache').n, 0);
  await logged.json(req);
  await logged.json({ ...req, step: 'sift' });
  db.close();
  db = openDb(file);
  logged = withCallLog(llm, db);
  now += 24 * 60 * 60 * 1000;
  assert.equal((await logged.json(req)).cached, true);
  assert.equal(calls, 4);
  now += 1;
  assert.equal((await logged.json(req)).cached, undefined);
  assert.deepEqual(db.all('SELECT step FROM llm_cache').map(row => row.step), ['rank']);
  await logged.json({ ...req, step: 'write' });
  await logged.json({ ...req, step: 'write' });
  const fixture = createFixtureLlm({ rank: { ok: true } });
  const loggedFixture = withCallLog(fixture, db);
  await loggedFixture.json(req);
  await loggedFixture.json(req);
  assert.equal(fixture.calls.length, 2);
  assert.equal(calls, 7);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM llm_cache').n, 1);
});

test('同一地址与密钥共享熔断，三次最终失败后快速拦截，五分钟到期恢复', async () => {
  let now = 1_000_000;
  let calls = 0;
  let waits = 0;
  let broken = true;
  const config = { llm: { baseUrl: 'https://circuit.example/v1', apiKey: 'key-one' } };
  const deps = {
    now: () => now,
    sleep: async () => { waits += 1; },
    fetchImpl: async () => {
      calls += 1;
      return broken ? new Response(null, { status: 503 }) : reply(valid);
    },
  };
  const llm = createOpenAiLlm(config, deps);
  const reloaded = createOpenAiLlm(config, deps);
  const otherKey = createOpenAiLlm({ llm: { ...config.llm, apiKey: 'key-two' } }, deps);
  const failed = err => err instanceof LlmError && err.retryable && err.meta.usage.attempts === 3;
  for (const adapter of [llm, reloaded, llm]) await assert.rejects(adapter.json(req), failed);
  assert.equal(calls, 9);
  assert.equal(waits, 6);
  now += 5 * 60_000 - 1;
  await assert.rejects(reloaded.json(req), err => {
    assert.equal(err.code, 'circuit_open');
    assert.equal(err.retryable, true);
    assert.equal(err.message, '模型接口连续失败，暂停 5 分钟后再试');
    assert.equal(err.meta.usage.attempts, 0);
    return true;
  });
  assert.equal(calls, 9);
  assert.equal(waits, 6);
  broken = false;
  await otherKey.json(req);
  now += 1;
  assert.equal((await llm.json(req)).usage.attempts, 1);
  broken = true;
  for (let i = 0; i < 2; i += 1) await assert.rejects(llm.json(req), failed);
  broken = false;
  await llm.json(req);
  broken = true;
  await assert.rejects(llm.json(req), failed);
  broken = false;
  assert.equal((await llm.json(req)).usage.attempts, 1);
});

test('SQLite 启动应用新 PRAGMA，旧用量记录保留并补列，维护函数可执行', t => {
  const file = path.join(scratch(t), 'old.sqlite');
  let db = openDb(file);
  t.after(() => db.close());
  db.exec('ALTER TABLE llm_calls DROP COLUMN reasoning; ALTER TABLE llm_calls DROP COLUMN attempts;');
  db.run('INSERT INTO llm_calls (input,output) VALUES (?,?)', 10, 5);
  db.close();
  db = openDb(file);
  assert.equal(db.get('PRAGMA synchronous').synchronous, 1);
  assert.equal(db.get('PRAGMA temp_store').temp_store, 2);
  assert.equal(db.get('PRAGMA cache_size').cache_size, -16000);
  assert.deepEqual({ ...db.get('SELECT input, output, reasoning, attempts FROM llm_calls') },
    { input: 10, output: 5, reasoning: null, attempts: null });
  maintainDb(db);
});
