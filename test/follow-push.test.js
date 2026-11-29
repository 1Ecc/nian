import assert from 'node:assert/strict';
import test from 'node:test';
import * as follow from '../server/follow.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { createAnthropicLlm } from '../server/llm/anthropic.js';
import { runDaily } from '../server/pipeline/run.js';
import { SiftOutput } from '../server/pipeline/schemas.js';
import { buildMorning, morningPush } from '../server/push.js';
import { minusMinutes } from '../server/scheduler.js';
import { buildState } from '../server/state.js';
import { createServer, cardDraft, item, requestInProcess, seedItems, setup, TEST_USER } from './helpers.js';

const DAY = '2026-11-12';
const cardId = rank => `${DAY}-c${rank}-${TEST_USER.id}`;

async function withCards(extraConfig = {}) {
  const { db, config } = setup(extraConfig);
  seedItems(db, DAY, [item(1), item(2), item(3)]);
  const llm = createFixtureLlm({
    sift: { shifts: [1, 2, 3].map((n) => ({ title: `变化 ${n}`, shift: '变了', who: '个人', kind: '作品', items: [n] })), ignored: [] },
    translate: { cards: [cardDraft('S1'), cardDraft('S2'), cardDraft('S3')], skipped: [], waitChecks: [], emptyNote: '' },
  });
  await runDaily({ db, config, llm, day: DAY });
  return { db, config, llm };
}

test('三种拍板各有去向，改主意会清干净', async () => {
  const { db, config, llm } = await withCards();
  follow.decide(db, cardId(1), 'try', DAY);
  follow.decide(db, cardId(2), 'wait', DAY);
  follow.decide(db, cardId(3), 'pass', DAY);
  follow.setReason(db, cardId(1), '投入小');
  let s = buildState({ db, config, llm, day: DAY });
  assert.equal(s.trying.length, 1);
  assert.equal(s.trying[0].steps.length, 3);
  assert.equal(s.waiting[0].waitFor, '出现更多案例');
  assert.equal(s.ledger.entries[0].tag, '待对账');
  assert.equal(s.cards[0].decision.reason, '投入小');

  follow.decide(db, cardId(1), 'pass', DAY); // 改拍
  follow.undo(db, cardId(2));
  s = buildState({ db, config, llm, day: DAY });
  assert.equal(s.trying.length, 0);
  assert.equal(s.waiting.length, 0);
  assert.equal(s.cards[1].decision, null);
  assert.throws(() => follow.decide(db, cardId(1), 'maybe', DAY), /三个选项/);
});

test('试做到期会来问结果，结果记进对账；前几天没拍的卡留三天', async () => {
  const { db, config, llm } = await withCards();
  follow.decide(db, cardId(1), 'try', DAY);
  let s = buildState({ db, config, llm, day: '2026-11-18' });
  assert.equal(s.trying[0].due, true, '第 7 天到期');
  assert.equal(s.backlog.length, 0, '过了三天的旧卡不再出现');
  s = buildState({ db, config, llm, day: '2026-11-13' });
  assert.equal(s.backlog.filter((c) => !c.decision).length, 2);
  follow.setTrialResult(db, `t-${cardId(1)}`, 'stop', '2026-11-18');
  s = buildState({ db, config, llm, day: '2026-11-18' });
  assert.equal(s.ledger.entries[0].tag, '试过，停了');
  assert.equal(s.trying[0].due, false);
});

test('晨间推送：有卡才推，没有够格的事不推，一天只推一次', async () => {
  const { db, config } = await withCards();
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) });
    return Response.json({ errcode: 0, errmsg: 'ok' });
  };
  const cfg = { ...config, publicUrl: 'https://paiban.example', push: { serverchanKey: '', wecomWebhook: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=TESTKEY' } };

  assert.match(buildMorning(db, cfg, DAY).message.body, /值得你拍板的有 3 件/);
  const first = await morningPush({ db, config: cfg, day: DAY, fetchImpl });
  assert.equal(first.results[0].ok, true);
  assert.equal(sent[0].body.msgtype, 'markdown');
  assert.match(sent[0].body.markdown.content, /paiban\.example\/#\/today/);
  await morningPush({ db, config: cfg, day: DAY, fetchImpl });
  assert.equal(sent.length, 1, '同一天不重复推');
  assert.ok(!JSON.stringify(db.all('SELECT * FROM pushes')).includes('TESTKEY'), '推送记录里不能出现密钥');

  // 没有卡、也没有到期的事：不推，并记下原因
  const empty = setup();
  empty.db.run(`INSERT INTO user_runs (user_id, day, stage, started_at, stats) VALUES ($user,?, 'done', ?, ?)`, DAY, 'x', JSON.stringify({ scanned: 120 }));
  const skipped = await morningPush({ db: empty.db, config: cfg, day: DAY, fetchImpl });
  assert.match(skipped.skipped, /没有够格的事/);
  assert.equal(sent.length, 1);
});

test('推送失败会如实记录', async () => {
  const { db, config } = await withCards();
  const cfg = { ...config, push: { serverchanKey: 'SCTtestkey', wecomWebhook: '' } };
  const out = await morningPush({ db, config: cfg, day: DAY, fetchImpl: async () => new Response(JSON.stringify({ code: 40001, message: 'bad key' }), { status: 400 }) });
  assert.equal(out.results[0].ok, false);
  assert.equal(out.results[0].error, 'Server酱返回 400');
  assert.equal(minusMinutes('08:00', 40), '07:20');
  assert.equal(minusMinutes('00:10', 40), '00:00');
});

test('Claude 接入：请求带模型、强度和输出结构；拒答和截断会报错', async () => {
  const good = { shifts: [{ title: 't', shift: 's', who: 'w', kind: '作品', items: [1] }], ignored: [] };
  let mode = 'ok';
  const seen = [];
  const fetchImpl = async (url, init) => {
    const req = new Request(url, init);
    seen.push({ url: req.url, headers: Object.fromEntries(req.headers), body: await req.json() });
    return Response.json({
      id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
      content: mode === 'refusal' ? [] : [{ type: 'text', text: mode === 'bad' ? '{"shifts": 1}' : JSON.stringify(good) }],
      stop_reason: mode === 'refusal' ? 'refusal' : mode === 'cut' ? 'max_tokens' : 'end_turn', stop_sequence: null,
      usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    });
  };
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: 'test-key', baseURL: 'https://claude.example', maxRetries: 0, fetch: fetchImpl });
  const { config } = setup();
  const llm = createAnthropicLlm({ ...config, llm: { ...config.llm, fallbacks: 'default' } }, { anthropicClient: client });
  const req = { step: 'sift', model: 'claude-opus-5-5', effort: 'medium', system: '系统提示', shared: '共用部分', user: '用户部分', schema: SiftOutput };

  const out = await llm.json(req);
  assert.deepEqual(out.data, good);
  assert.equal(out.usage.input, 1200);
  const sent = seen[0];
  assert.match(sent.url, /\/v1\/messages/);
  assert.equal(sent.body.model, 'claude-opus-5-5');
  assert.equal(sent.body.output_config.effort, 'medium');
  assert.equal(sent.body.output_config.format.type, 'json_schema');
  assert.equal(sent.body.fallbacks, 'default');
  assert.match(String(sent.headers['anthropic-beta']), /server-side-fallback-2026-07-01/);
  assert.equal(sent.body.messages[0].content.length, 2);
  assert.equal(sent.body.thinking, undefined, '这些模型的思考不能显式关闭，也不该带预算');

  await llm.json({ ...req, model: 'claude-haiku-5-5' });
  assert.equal(seen[1].body.fallbacks, undefined, 'Haiku 不支持服务端换模型重跑');

  mode = 'refusal';
  await assert.rejects(llm.json(req), /拒绝/);
  mode = 'cut';
  await assert.rejects(llm.json(req), /截断/);
  mode = 'bad';
  await assert.rejects(llm.json(req), /不合结构/);
});

test('接口：读状态、拍板、挡跨站请求、不许读 web 目录之外的文件', async () => {
  const { db, config, llm } = await withCards();
  const server = createServer({ config, db, llm, now: () => new Date(`${DAY}T02:00:00Z`) });
  const request = (path, init) => requestInProcess(server, path, init);
  const post = (path, body, headers = {}) => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

  const state = await (await request('/api/state')).json();
  assert.equal(state.cards.length, 3);
  assert.equal(state.maxCards, 3);
  const after = await (await post(`/api/cards/${cardId(1)}/decide`, { v: 'try' })).json();
  assert.equal(after.cards[0].decision.v, 'try');
  assert.equal((await post(`/api/cards/${cardId(1)}/decide`, { v: 'try' }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('/api/cards/nope/decide', { v: 'try' })).status, 404);
  assert.equal((await request('/..%2Fpackage.json')).status, 404);
  assert.equal((await request('/')).status, 200);
  const items = await (await request(`/api/signals/items?day=${DAY}&fate=shift`)).json();
  assert.equal(items.total, 3);
  assert.equal(items.items[0].shift.fate, 'card');
  const drop = await (await post('/api/drops', { text: '一条我刷到的东西 https://example.com/x' })).json();
  assert.equal(drop.drops.length, 1);
});

test('模型配置：密钥只写不读；OpenAI 兼容接口能解析并在不合结构时重试；订阅命令行的错误说得清', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { applySettings, publicSettings, saveSettings } = await import('../server/llm/settings.js');
  const { createOpenAiLlm } = await import('../server/llm/openai.js');
  const { createCliLlm } = await import('../server/llm/cli.js');
  const { config } = setup();
  const cfg = { ...config, root: fs.mkdtempSync(path.join(os.tmpdir(), 'paiban-llm-')), llm: { ...config.llm } };

  saveSettings(cfg, { provider: 'openai', baseUrl: 'https://api.example.com/v1/', apiKey: 'sk-secret-123', translateModel: 'some-model' });
  applySettings(cfg);
  assert.equal(cfg.llm.siftModel, 'some-model', '归并模型留空时和写卡相同');
  const pub = publicSettings(cfg);
  assert.equal(pub.hasKey, true);
  assert.ok(!JSON.stringify(pub).includes('sk-secret-123'), '密钥不能回到页面');
  // Windows uses ACLs instead of POSIX owner/group permission bits.
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(path.join(cfg.root, '.secrets', 'llm.json')).mode & 0o777, 0o600);
  }
  saveSettings(cfg, { provider: 'openai', baseUrl: 'https://api.example.com/v1/', translateModel: 'm2' });
  assert.equal(applySettings(cfg).llm.apiKey, 'sk-secret-123', '密钥留空表示不改');
  saveSettings(cfg, { provider: 'openai', baseUrl: 'https://other.example.com/v1', translateModel: 'm2' });
  assert.equal(applySettings(cfg).llm.apiKey, '', '换了接口地址就不沿用旧密钥');
  assert.throws(() => saveSettings(cfg, { provider: 'openai', baseUrl: 'ftp://x' }), /http/);

  const good = { shifts: [], ignored: [] };
  const replies = ['好的，这是结果：{"shifts": 1}', '```json\n' + JSON.stringify(good) + '\n```'];
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ model: 'm2', choices: [{ message: { content: replies[sent.length - 1] }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  };
  const llm = createOpenAiLlm({ ...cfg, llm: { ...cfg.llm, baseUrl: 'https://api.example.com/v1/', apiKey: 'k' } }, { fetchImpl });
  const out = await llm.json({ step: 'sift', model: 'm2', system: 's', user: 'u', schema: SiftOutput });
  assert.deepEqual(out.data, good);
  assert.equal(sent.length, 2, '第一次不合结构，重试了一次');
  assert.equal(sent[0].url, 'https://api.example.com/v1/chat/completions');
  assert.equal(sent[0].headers.Authorization, 'Bearer k');
  assert.match(sent[0].body.messages[0].content, /JSON Schema/);
  assert.equal(sent[0].body.thinking, undefined, '不向通用接口发送 DeepSeek 专用参数');

  const cli = (reply) => createCliLlm(cfg, { runImpl: async (cmd, args, input) => { assert.ok(args.includes('--json-schema')); assert.equal(input, 'u'); return reply; } });
  const req = { step: 'sift', model: '', system: 's', user: 'u', schema: SiftOutput };
  assert.deepEqual((await cli({ code: 0, out: JSON.stringify({ is_error: false, structured_output: good }), err: '' }).json(req)).data, good);
  assert.deepEqual((await cli({ code: 0, out: JSON.stringify({ is_error: false, result: JSON.stringify(good) }), err: '' }).json(req)).data, good);
  await assert.rejects(cli({ code: 1, out: JSON.stringify({ is_error: true, result: 'Not logged in · Please run /login' }), err: '' }).json(req), /还没登录/);
  await assert.rejects(createCliLlm({ ...cfg, llm: { ...cfg.llm, cliCommand: 'paiban-no-such-command' } }).json(req), /找不到命令/);
});

test('DeepSeek 归并把输出额度留给 JSON，写卡保留默认思考模式', async () => {
  const { createOpenAiLlm } = await import('../server/llm/openai.js');
  const llm = createOpenAiLlm({ llm: { baseUrl: 'https://api.deepseek.com/v1' } }, {
    fetchImpl: async (_url, { body }) => {
      const thinking = JSON.parse(body).thinking;
      const choice = thinking?.type === 'disabled'
        ? { finish_reason: 'stop', message: { content: '{"shifts":[],"ignored":[]}' } }
        : { finish_reason: 'length' };
      return Response.json({ choices: [choice] });
    },
  });
  const request = { model: 'deepseek-flash', system: 's', user: 'u', schema: SiftOutput };
  assert.deepEqual((await llm.json({ ...request, step: 'sift' })).data, { shifts: [], ignored: [] });
  await assert.rejects(llm.json({ ...request, step: 'translate' }), /输出被截断/);
});
