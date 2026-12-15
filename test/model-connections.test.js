import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createApi, setup } from './helpers.js';
import { connect, patchConnection, publicConnections, readConnections, setRouting } from '../server/llm/connections.js';
import { createSwitchableLlm, LlmPending } from '../server/llm/index.js';
import { getProvider } from '../server/llm/providers.js';
import { secretsRoot, writeSecret } from '../server/secrets.js';

const models = ['deepseek-flash', 'deepseek-v4-pro'];
const deps = { fetchImpl: async () => Response.json({ data: models }) };
const input = { providerId: 'deepseek', apiKey: 'sk-123456789abcdef' };
const emptyRouting = { default: null, write: null, sift: null, refine: null, learn: null };
const r = (connectionId, model) => ({ connectionId, model });
const file = config => path.join(secretsRoot(config), 'llm-connections.json');

test('v2 读时迁移只保留每家一个 BYOK、按活动模型还原分工，首次写入才更新磁盘', () => {
  const { config } = setup();
  const entry = (id, providerId, date, extra) => ({ id, mode: 'byok', providerId, baseUrl: getProvider(providerId).baseUrl,
    name: id, updatedAt: date, ...extra });
  const check = { at: '2026-12-05T00:00:00Z', ok: true, ms: 34 };
  const old = { version: 2, activeConnectionId: 'active', connections: [
    entry('new', 'deepseek', '2026-12-09'), entry('active', 'deepseek', '2026-12-05', { test: check,
      modelIds: { translate: 't', sift: 's', refine: 't', learn: 'l' } }),
    entry('old', 'openai', '2026-12-01'), entry('latest', 'openai', '2026-12-07'),
    entry('cli', 'anthropic', '2026-12-11', { mode: 'subscription' })],
  models: [{ id: 't', name: 'writer' }, { id: 's', name: 'sifter' }, { id: 'l', name: 'learner' }],
  credentials: { active: { apiKey: input.apiKey }, latest: { apiKey: 'latest-key' }, old: { apiKey: 'old-key' } } };
  writeSecret(file(config), old);
  const pub = publicConnections(config);
  assert.deepEqual(pub.connections.map(c => c.id), ['active', 'latest']);
  assert.deepEqual(pub.connections[0].check, check);
  assert.deepEqual(pub.routing, { default: r('active', 'writer'), write: null, sift: r('active', 'sifter'), refine: null, learn: r('active', 'learner') });
  assert.deepEqual(JSON.parse(fs.readFileSync(file(config))), old);
  patchConnection(config, 'latest', { enabled: false });
  const saved = JSON.parse(fs.readFileSync(file(config)));
  assert.equal(saved.version, 3);
  assert.deepEqual(saved.connections[0].models, []);
  assert.deepEqual(Object.keys(saved.credentials), ['active', 'latest']);
  assert.deepEqual(saved.credentials.active, old.credentials.active);
  assert.equal(fs.statSync(file(config)).mode & 0o777, 0o600);
  writeSecret(file(config), { ...old, activeConnectionId: 'cli' });
  assert.deepEqual(publicConnections(config).routing, emptyRouting);
});

test('早期 llm.json 和显式环境接入迁移为 BYOK，账号隔离，损坏文件不触发回退', () => {
  const { config } = setup();
  const legacy = path.join(secretsRoot(config), 'llm.json');
  config.llm = { provider: 'anthropic', translateModel: 'writer' };
  assert.equal(publicConnections(config).effective.write.model, 'writer');
  assert.deepEqual(publicConnections({ ...config, user: { id: 'new-user' } }).connections, []);
  writeSecret(legacy, { provider: 'openai', baseUrl: getProvider('deepseek').baseUrl, siftModel: 'sifter', apiKey: input.apiKey });
  assert.deepEqual(publicConnections(config).effective.write, r('legacy', 'sifter'));
  assert.equal(fs.existsSync(file(config)), false);
  writeSecret(legacy, { provider: 'cli' });
  assert.equal(publicConnections(config).live, false);
  fs.writeFileSync(file(config), '{broken');
  assert.throws(() => readConnections(config), /格式不正确/);
});

test('工作可跨连接，所有步骤覆盖调用方的旧模型，请求持有开始时的凭据', async () => {
  const { config } = setup();
  const a = (await connect(config, input, deps)).connectionId;
  const b = (await connect(config, { providerId: 'openrouter', apiKey: 'sk-or-before-1234' }, deps)).connectionId;
  const routing = { default: r(a, 'common'), write: r(b, 'writer'), learn: r(b, 'learner'), sift: null, refine: r(a, 'editor') };
  setRouting(config, routing);
  const pending = Promise.withResolvers();
  const sent = [];
  const llm = createSwitchableLlm(config, { fetchImpl: async (url, init) => {
    const model = JSON.parse(init.body).model;
    sent.push({ url, model, auth: init.headers.Authorization });
    if (sent.length === 1) await pending.promise;
    return Response.json({ model, choices: [{ message: { content: '{"ok":true}' } }] });
  } });
  const call = step => llm.json({ step, model: 'stale-model', system: '', user: '', schema: z.object({ ok: z.boolean() }) });
  const first = call('translate');
  const replace = await connect(config, { providerId: 'openrouter', apiKey: 'sk-or-after-1234' }, deps);
  assert.equal(replace.connectionId, b);
  llm.reload();
  for (const [step, model, provider] of [
    ['write', 'writer', 'openrouter'], ['profile-draft', 'writer', 'openrouter'], ['test', 'writer', 'openrouter'],
    ['rank', 'common', 'deepseek'], ['sift', 'common', 'deepseek'], ['refine', 'editor', 'deepseek'],
    ['me-dialog', 'editor', 'deepseek'], ['learn', 'learner', 'openrouter'], ['portrait', 'learner', 'openrouter'],
  ]) {
    assert.deepEqual(llm.identity(step), { provider, model, baseUrl: getProvider(provider).baseUrl });
    assert.equal((await call(step)).model, model);
    assert.equal(sent.at(-1).url, getProvider(provider).baseUrl + '/chat/completions');
    assert.equal(sent.at(-1).auth, 'Bearer ' + (provider === 'deepseek' ? input.apiKey : 'sk-or-after-1234'));
  }
  pending.resolve();
  assert.equal((await first).model, 'writer');
  assert.equal(sent[0].auth, 'Bearer sk-or-before-1234');
  patchConnection(config, b, { enabled: false });
  llm.reload();
  assert.equal((await call('test')).model, 'common');
  setRouting(config, { ...emptyRouting, refine: r(a, 'editor') });
  llm.reload();
  assert.equal(llm.live, true);
  assert.equal(llm.identity('write'), null);
  await assert.rejects(call('translate'), LlmPending);
  assert.equal((await call('me-dialog')).model, 'editor');
});

test('连接、检查、暂停、删除和路由遵守 v3 响应，失败不替换 Key，模型列表失败降级', async () => {
  const { config, db } = setup();
  let status = 200;
  const fetchImpl = async () => {
    if (!status) throw new Error(input.apiKey);
    return Response.json(status === 200 ? { data: models } : { error: 'upstream ' + input.apiKey }, { status });
  };
  const api = createApi({ config, db, ctx: { llmDeps: { fetchImpl } } });
  const send = (method, suffix, body) => api(method, '/api/model-config' + suffix, {}, body);
  const cfg = await send('GET', '');
  assert.equal(cfg.version, 3);
  assert.ok(cfg.catalogSyncedAt);
  for (const p of cfg.providers.filter(p => p.id !== 'custom')) {
    assert.ok(p.keyUrl.startsWith('https://') && p.blurb);
    for (const pick of Object.values(p.picks)) assert.ok(getProvider(p.id).modelInfo[pick]);
  }
  assert.deepEqual(cfg.routing, emptyRouting);
  for (const baseUrl of ['http://localhost:8000', 'https://127.0.0.1', 'https://user:pass@example.com', 'https://example.com?q=secret']) {
    assert.equal((await send('POST', '/connect', { ...input, baseUrl })).code, 'bad_endpoint');
  }
  assert.equal((await send('POST', '/connect', { providerId: 'custom', apiKey: input.apiKey })).code, 'bad_endpoint');
  for (const [http, code] of [[401, 'invalid_key'], [402, 'insufficient_balance'], [403, 'invalid_key'], [429, 'rate_limited'],
    [503, 'bad_endpoint'], [0, 'network'], [418, 'unknown']]) {
    status = http;
    const failed = await send('POST', '/connect', input);
    assert.deepEqual(Object.keys(failed).sort(), ['code', 'ok', 'tip', 'title']);
    assert.equal(failed.code, code);
    assert.doesNotMatch(JSON.stringify(failed), /upstream|123456789abcdef/);
  }
  assert.equal(fs.existsSync(file({ ...config, user: db.user })), false);
  status = 200;
  const added = await send('POST', '/connect', input);
  const id = added.connectionId;
  const path = '/connections/' + id;
  assert.equal(added.replaced, false);
  assert.deepEqual(added.config.routing.default, r(id, models[0]));
  assert.deepEqual(added.config.effective.write, r(id, models[1]));
  assert.equal(added.config.connections[0].keyHint, 'sk-••••cdef');
  assert.doesNotMatch(JSON.stringify(added), /123456789abcdef/);
  status = 401;
  await send('POST', '/connect', { ...input, apiKey: 'wrong' });
  const failed = await send('POST', path + '/check');
  assert.equal(failed.code, 'invalid_key');
  assert.equal(failed.config.live, false);
  assert.equal(failed.config.connections[0].check.ok, false);
  assert.equal(failed.config.connections[0].keyHint, 'sk-••••cdef');
  status = 404;
  const fallback = await send('POST', path + '/check');
  assert.equal(fallback.ok, true);
  assert.equal(fallback.config.connections[0].check.message, '服务商没给模型列表，先用目录里的常用模型');
  assert.ok(fallback.config.connections[0].models.length);
  const paused = await send('PATCH', path, { enabled: false, name: '便宜的' });
  assert.equal(paused.state.llm.live, false);
  status = 200;
  const replaced = await send('POST', '/connect', { ...input, apiKey: 'short' });
  assert.equal(replaced.replaced, true);
  assert.equal(replaced.connectionId, id);
  assert.equal(replaced.config.connections[0].enabled, true);
  assert.equal(replaced.config.connections[0].keyHint, '••••');
  assert.deepEqual(replaced.config.routing, added.config.routing);
  const routing = { ...emptyRouting, refine: r(id, 'outside') };
  assert.equal((await send('PUT', '/routing', routing)).state.llm.live, true);
  for (const model of ['', 'a'.repeat(161), 'bad\n']) {
    await assert.rejects(send('PUT', '/routing', { ...routing, write: r(id, model) }), { status: 400 });
  }
  await assert.rejects(send('PUT', '/routing', { ...routing, write: r('missing', 'm') }), { status: 404 });
  await assert.rejects(api('PUT', '/api/llm', {}, { provider: 'none' }), { status: 409 });
  const removed = await send('DELETE', path);
  assert.deepEqual(removed.config.routing, emptyRouting);
  assert.equal(removed.state.llm.live, false);
  assert.deepEqual(readConnections({ ...config, user: db.user }).credentials, {});
  for (const [method, suffix] of [['POST', '/models'], ['POST', '/test'], ['PUT', '/connections'], ['PUT', '/active']]) {
    await assert.rejects(send(method, suffix), { status: 404 });
  }
});

test('慢检查遇到换 Key 或删除时只影响原连接，其他账号用量与公共调用排除', async () => {
  const { config, db } = setup({ tz: 'Asia/Shanghai' });
  const now = () => new Date('2026-12-10T16:05Z');
  let gate;
  const api = createApi({ config, db, now, ctx: { llmDeps: { fetchImpl: async () => {
    if (gate) { const p = gate.promise; gate = null; await p; }
    return Response.json({ data: models });
  } } } });
  const send = (method, suffix, body) => api(method, '/api/model-config' + suffix, {}, body);
  const { connectionId } = await send('POST', '/connect', input);
  const path = '/connections/' + connectionId;
  for (const remove of [false, true]) {
    const pending = gate = Promise.withResolvers();
    const checking = send('POST', path + '/check');
    if (remove) await send('DELETE', path);
    else await send('POST', '/connect', { ...input, apiKey: 'new-key' });
    pending.resolve();
    await assert.rejects(checking, { status: remove ? 404 : 409 });
  }
  const add = (at, model, scope, user = db.userId, cache = 0) => db.run(`INSERT INTO llm_calls
    (user_id,day,created_at,model,input,output,scope,cache_read) VALUES (?,'2020-01-01',?,?,1000000,1000000,?,?)`, user, at, model, scope, cache);
  add('2026-12-04T16:00:00Z', models[0], null);
  add('2026-12-04T15:59:59Z', models[0], null);
  add('2026-12-10T16:00:00Z', models[0], 'public');
  add('2026-12-10T16:00:00Z', models[0], 'private', 'another-user');
  const usage = await send('GET', '/usage');
  assert.equal(usage.days.length, 7);
  assert.equal(usage.days[6].day, '2026-12-11');
  assert.deepEqual(usage.days[0], { day: '2026-12-05', calls: 1, cost: 0.75 });
  assert.deepEqual([usage.calls, usage.cost, usage.partial], [1, 0.75, false]);
  add('2026-12-10T16:00:00Z', 'unlisted', 'private');
  add('2026-12-10T16:00:00Z', models[0], 'private', db.userId, 10);
  const partial = await send('GET', '/usage');
  // 目录给了缓存价时，缓存命中那行也计价；unlisted 模型让结果标为不完整。
  assert.deepEqual([partial.calls, Math.round(partial.cost * 100) / 100, partial.partial], [3, 1.5, true]);
});

test('换接口地址清掉旧 Key，保留分工到新 Key 检查通过', async () => {
  const { config, db } = setup();
  const scoped = { ...config, user: db.user };
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push([url, new Headers(init.headers).get('authorization')]);
    if (url.endsWith('/models')) return Response.json({ data: models });
    return Response.json({ choices: [{ message: { content: '{"ok":true}' } }] });
  };
  const llm = createSwitchableLlm(scoped, { fetchImpl });
  const api = createApi({ config: scoped, db, llm, ctx: { llmDeps: { fetchImpl } } });
  const send = (method, suffix, body) => api(method, '/api/model-config' + suffix, {}, body);
  const added = await send('POST', '/connect', input);
  const { connectionId: id } = added;
  const suffix = '/connections/' + id;
  const call = () => llm.json({ step: 'write', system: '', user: '', schema: z.object({ ok: z.boolean() }) });
  await call();
  await assert.rejects(send('PATCH', suffix, { baseUrl: 'https://127.0.0.1' }), { status: 400 });
  assert.equal(readConnections(scoped).credentials[id].apiKey, input.apiKey);
  const changed = await send('PATCH', suffix, { baseUrl: 'https://first.example/v1' });
  const [pending] = changed.config.connections;
  assert.equal(pending.needsKey, true);
  assert.equal(pending.needsCheck, true);
  assert.equal(pending.check, null);
  assert.deepEqual(pending.models, []);
  assert.deepEqual(changed.config.routing, added.config.routing);
  assert.equal(changed.config.effective.write, null);
  assert.equal(Object.hasOwn(readConnections(scoped).credentials, id), false);
  assert.equal((await send('POST', suffix + '/check')).code, 'missing_key');
  await assert.rejects(call(), LlmPending);
  assert.equal(sent.length, 2);

  const baseUrl = 'https://second.example/v1';
  const apiKey = 'sk-replacement-1234';
  const replaced = await send('PATCH', suffix, { baseUrl, apiKey });
  assert.equal(replaced.config.connections[0].needsKey, false);
  assert.equal(replaced.config.connections[0].needsCheck, true);
  await assert.rejects(call(), LlmPending);
  const checked = await send('POST', suffix + '/check');
  assert.equal(checked.config.connections[0].needsCheck, false);
  await call();
  assert.deepEqual(sent.slice(2), [
    [baseUrl + '/models', 'Bearer ' + apiKey], [baseUrl + '/chat/completions', 'Bearer ' + apiKey],
  ]);
});

test('旧 PUT /api/llm 在用户首次写入时创建 v3 文件，GET 仍可读取', async () => {
  const { config, db } = setup();
  const api = createApi({ config, db });
  const saved = await api('PUT', '/api/llm', {}, { provider: 'openai', baseUrl: getProvider('deepseek').baseUrl,
    apiKey: input.apiKey, siftModel: 'sifter', translateModel: 'writer' });
  assert.equal(saved.hasKey, true);
  assert.ok(!JSON.stringify(saved).includes(input.apiKey));
  assert.equal((await api('GET', '/api/llm')).siftModel, 'sifter');
  const cfg = await api('GET', '/api/model-config');
  assert.equal(cfg.version, 3);
  assert.equal(cfg.connections[0].providerId, 'deepseek');
  assert.equal(cfg.effective.write.model, 'writer');
  assert.equal(cfg.effective.sift.model, 'sifter');
});

test('演示后端和客户端支持 v3 连接、检查、分工、暂停、删除与七天用量', async () => {
  const { client, setTransport } = await import('../web/core/api.js');
  const { createDemoBackend } = await import('../web/dev/demo-api.js');
  setTransport(createDemoBackend({}));
  try {
    const cfg = await client.getModelConfig();
    assert.equal(cfg.version, 3);
    const bad = await client.connectModel({ ...input, apiKey: 'bad-key' });
    assert.equal(bad.code, 'invalid_key');
    const added = await client.connectModel(input);
    assert.equal(added.replaced, true);
    const id = added.connectionId;
    assert.ok(!JSON.stringify(added).includes(input.apiKey));
    const checked = await client.checkModelConnection(id);
    assert.equal(checked.config.connections.find(c => c.id === id).check.ok, true);
    const routing = { ...emptyRouting, default: r(id, models[0]) };
    assert.equal((await client.putModelRouting(routing)).config.effective.learn.model, models[0]);
    assert.equal((await client.patchModelConnection(id, { enabled: false })).state.llm.live, false);
    assert.equal((await client.deleteModelConnection(id)).config.routing.default, null);
    assert.equal((await client.getModelUsage()).days.length, 7);
  } finally { setTransport(null); }
});

test('同一账号在 Anthropic 写卡与 OpenAI 兼容归并之间切换，单条检查失败只回退对应工作', async () => {
  const { config, db } = setup();
  const scoped = { ...config, user: db.user };
  const a = (await connect(scoped, input, deps)).connectionId;
  const b = (await connect(scoped, { providerId: 'anthropic', apiKey: 'sk-ant-test-1234' },
    { fetchImpl: async () => Response.json({ data: ['writer'] }) })).connectionId;
  setRouting(scoped, { ...emptyRouting, default: r(a, models[0]), write: r(b, 'writer') });
  let used;
  const llm = createSwitchableLlm(scoped, { fetchImpl: async (url, init) => {
    if (String(url).endsWith('/v1/messages')) {
      const h = new Headers(init.headers);
      // 新版 SDK 把 Key 放在 Authorization: Bearer 里，旧版用 x-api-key。
      used = h.get('x-api-key') || h.get('authorization')?.replace(/^Bearer /, '');
      return Response.json({ content: [{ type: 'text', text: '{"ok":true}' }], model: 'writer', usage: {} });
    }
    used = new Headers(init.headers).get('authorization');
    return Response.json({ model: JSON.parse(init.body).model, choices: [{ message: { content: '{"ok":true}' } }] });
  } });
  const call = step => llm.json({ step, system: 's', user: 'u', model: 'ignored', schema: z.object({ ok: z.boolean() }) });
  assert.equal((await call('translate')).model, 'writer');
  assert.equal(used, 'sk-ant-test-1234');
  assert.equal((await call('sift')).model, models[0]);
  assert.equal(used, 'Bearer ' + input.apiKey);
  const api = createApi({ config: scoped, db, llm, ctx: { llmDeps: { fetchImpl: async () => new Response('', { status: 401 }) } } });
  const out = await api('POST', '/api/model-config/connections/' + b + '/check');
  assert.equal(out.config.effective.write.connectionId, a);
  assert.equal((await call('translate')).model, models[0]);
});
