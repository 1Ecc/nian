import assert from 'node:assert/strict';
import test from 'node:test';
import { openDb } from '../server/db.js';
import { createAnthropicLlm } from '../server/llm/anthropic.js';
import { withCallLog } from '../server/llm/calls.js';
import { LlmError, LlmPending } from '../server/llm/index.js';
import { createOpenAiLlm } from '../server/llm/openai.js';
import { parseSiftLenient, SiftWireOutput } from '../server/pipeline/schemas.js';

const config = { llm: { baseUrl: 'https://models.example.com/v1' } };
const req = { day: '2026-12-08', step: 'sift', scope: 'public', model: 'test-model', system: '', user: '', schema: SiftWireOutput };
const reply = (raw = { shifts: [] }) => Response.json({ choices: [{ message: { content: JSON.stringify(raw) } }] });

function openAi(fetchImpl) {
  const waits = [];
  const llm = createOpenAiLlm(config, { fetchImpl, sleep: async ms => { waits.push(ms); } });
  return { llm, waits };
}

test('OpenAI 限流后重试成功，按 Retry-After 秒数和日期等待，最多等待 60 秒', async t => {
  const now = Date.parse('2026-12-08T00:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const cases = [['3', 3000], [new Date(now + 5000).toUTCString(), 5000], ['100', 60000]];
  for (const [header, expected] of cases) {
    let calls = 0;
    const { llm, waits } = openAi(async () => ++calls === 1
      ? new Response(null, { status: 429, headers: { 'Retry-After': header } }) : reply());
    assert.deepEqual((await llm.json(req)).data, { shifts: [] });
    assert.equal(calls, 2);
    assert.deepEqual(waits, [expected]);
  }
});

test('OpenAI 5xx 最多尝试三次，并按指数退避加抖动', async () => {
  let calls = 0;
  const { llm, waits } = openAi(async () => {
    calls += 1;
    return new Response(null, { status: 503 });
  });
  await assert.rejects(llm.json(req), err => err instanceof LlmError && err.retryable && /503/.test(err.message));
  assert.equal(calls, 3);
  assert.equal(waits.length, 2);
  assert.ok(waits[0] >= 1000 && waits[0] <= 2000);
  assert.ok(waits[1] >= 2000 && waits[1] <= 4000);
});

test('OpenAI 网络错误与结构错误分别计数，HTTP 接口仍收到严格 schema', async () => {
  const bodies = [];
  const { llm, waits } = openAi(async (_url, { body }) => {
    bodies.push(JSON.parse(body));
    if (bodies.length <= 2) throw new TypeError('连接中断');
    if (bodies.length === 3) return reply({ shifts: 3 });
    return reply({ shifts: [{ title: '一项变化', shift: '原有门槛下降', kind: '工具/能力', items: ['1'] }] });
  });
  const out = await llm.json({ ...req, parse: parseSiftLenient });
  assert.equal(bodies.length, 4);
  assert.equal(waits.length, 2);
  assert.deepEqual(out.data.data.shifts[0].items, [1]);
  assert.equal(out.data.data.shifts[0].kind, '工具');
  assert.match(bodies[0].messages[0].content, /"items":\{"type":"array","items":\{"type":"integer"/);

  let invalidCalls = 0;
  const invalid = openAi(async () => { invalidCalls += 1; return reply(null); });
  await assert.rejects(invalid.llm.json({ ...req, parse: parseSiftLenient }), err => err.code === 'invalid');
  assert.equal(invalidCalls, 2);
  assert.deepEqual(invalid.waits, []);
});

test('OpenAI 和 Anthropic 的步骤超时一致，允许请求覆盖', async t => {
  const openAiTimeouts = [];
  const anthropicTimeouts = [];
  t.mock.method(AbortSignal, 'timeout', ms => {
    openAiTimeouts.push(ms);
    return new AbortController().signal;
  });
  const create = async (_params, options) => {
    anthropicTimeouts.push(options.timeout);
    return { model: req.model, content: [{ type: 'text', text: '{"shifts":[]}' }] };
  };
  const anthropic = createAnthropicLlm(config, { anthropicClient: { messages: { create }, beta: { messages: { create } } } });
  const openai = openAi(async () => reply()).llm;
  const requests = [
    req, { ...req, step: 'translate' }, { ...req, step: 'rank' }, { ...req, step: 'write' },
    { ...req, step: 'refine' }, { ...req, model: 'claude-opus-5-5', timeoutMs: 77 },
  ];
  for (const request of requests) {
    await openai.json(request);
    const result = await anthropic.json({ ...request, parse: parseSiftLenient });
    assert.deepEqual(result.data, { data: { shifts: [], ignored: [] }, dropped: 0 });
  }
  assert.deepEqual(openAiTimeouts, [180000, 300000, 300000, 300000, 120000, 77]);
  assert.deepEqual(anthropicTimeouts, openAiTimeouts);
});

test('筛选宽容解析修复字段，按条丢弃无效变化和 ignored 组', () => {
  const raw = {
    shifts: [
      { title: '中文标题', shift: '现在能本地运行', kind: '工具/能力', items: ['1', 1, '2', 2.5, null, false, ''],
        stage: '未知', recipe: { tools: '格式错误' } },
      { title: '另一个标题', shift: '现在更便宜', kind: '新类型', items: [3], stage: 'emerging' },
      { shift: '缺少标题', items: [4] }, { title: '缺少变化', items: [5] }, null,
    ],
    ignored: [{ reason: '只有热度', items: ['6', '6'] }, { items: [7] }, null, { reason: '坏编号', items: ['abc'] }],
  };
  const { data, dropped } = parseSiftLenient(raw);
  assert.equal(dropped, 3);
  assert.deepEqual(data.shifts.map(({ kind, stage, items }) => ({ kind, stage, items })), [
    { kind: '工具', stage: 'formed', items: [1, 2] }, { kind: '工具', stage: 'emerging', items: [3] },
  ]);
  assert.equal(Object.hasOwn(data.shifts[0], 'recipe'), false);
  assert.deepEqual(data.ignored, [{ reason: '只有热度', items: [6] }]);
  assert.deepEqual(parseSiftLenient({ shifts: [] }), { data: { shifts: [], ignored: [] }, dropped: 0 });
  for (const invalid of [null, [], { shifts: {} }]) {
    assert.throws(() => parseSiftLenient(invalid), err => err instanceof LlmError && err.code === 'invalid');
  }
});

test('llm_calls 保存账号、模型、用量和调用结果，记账故障不改变返回或错误', async t => {
  const db = openDb(':memory:').forUser('test-account');
  t.after(() => db.close());
  const output = { data: {}, model: 'responding-model', usage: { input: 14, output: 7, cacheRead: 3, cacheWrite: 2 } };
  const error = new LlmError('请求失败', { code: 'invalid' });
  const pending = new LlmPending('等待返回');
  const llm = {
    async json({ step }) {
      if (step === 'write') throw error;
      if (step === 'rank') throw pending;
      return output;
    },
  };
  const logged = withCallLog(llm, db);
  assert.equal(await logged.json(req), output);
  await assert.rejects(logged.json({ ...req, step: 'write' }), err => err === error);
  await assert.rejects(logged.json({ ...req, step: 'rank' }), err => err === pending);
  const rows = db.all('SELECT * FROM llm_calls WHERE user_id=$user AND day=? ORDER BY id', req.day);
  assert.deepEqual(rows.map(r => [r.step, r.scope, r.model, r.input, r.output, r.cache_read, r.cache_write, r.outcome, r.error_code]), [
    ['sift', 'public', 'responding-model', 14, 7, 3, 2, 'ok', null],
    ['write', 'public', req.model, null, null, null, null, 'error', 'invalid'],
    ['rank', 'public', req.model, null, null, null, null, 'pending', null],
  ]);
  assert.ok(rows.every(({ ms, created_at }) => Number.isInteger(ms) && ms >= 0 && Number.isFinite(Date.parse(created_at))));
  assert.deepEqual(db.all('PRAGMA index_info(llm_calls_user_day)').map(col => col.name), ['user_id', 'day']);
  db.run('DROP TABLE llm_calls');
  assert.equal(await logged.json(req), output);
  await assert.rejects(logged.json({ ...req, step: 'write' }), err => err === error);
});
