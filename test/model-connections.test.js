import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { createApi, setup } from './helpers.js';
import { activeRuntime, activateConnection, prepareConnection, publicConnections, readConnections, removeConnection, saveConnection } from '../server/llm/connections.js';
import { PROVIDERS } from '../server/llm/providers.js';
import { createSwitchableLlm } from '../server/llm/index.js';
import { createSubscriptionLlm } from '../server/llm/subscription-cli.js';
import { loadConfig } from '../server/config.js';

function isolated(t) {
  const { config, db } = setup();
  config.root = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-connections-'));
  config.llm = { provider: 'none', siftModel: '', translateModel: '', fallbacks: 'off' };
  t.after(() => { db.close(); fs.rmSync(config.root, { recursive: true, force: true }); fs.rmSync(config.dataDir, { recursive: true, force: true }); });
  return { config, db };
}
const byok = (extra = {}) => ({ name: '我的模型', mode: 'byok', providerId: 'deepseek', baseUrl: 'https://api.deepseek.com/v1/', apiKey: 'secret-user-key', translateModel: 'writer', siftModel: 'sifter', ...extra });
const schema = z.object({ ok: z.literal(true) });

test('连接独立持久化：保存不启用，暂停不回退，删除清理引用与密钥', (t) => {
  const { config } = isolated(t);
  const id = saveConnection(config, byok());
  let state = readConnections(config);
  assert.equal(state.activeConnectionId, null);
  assert.equal(activeRuntime(config).provider, 'none');
  assert.equal(state.models.length, 2);
  assert.equal(state.connections[0].modelIds.translate, state.models[1].id);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(path.join(config.root, '.secrets', 'llm-connections.json')).mode & 0o777, 0o600);
  }
  assert.ok(!JSON.stringify(publicConnections(config)).includes('secret-user-key'));
  activateConnection(config, id);
  assert.equal(activeRuntime(config).apiKey, 'secret-user-key');
  assert.throws(() => removeConnection(config, id), /正在使用/);
  activateConnection(config, null);
  assert.equal(activeRuntime(config).provider, 'none');
  assert.equal(activeRuntime(config).apiKey, '');
  removeConnection(config, id);
  state = readConnections(config);
  assert.deepEqual([state.connections.length, state.models.length, state.subscriptions.length, Object.keys(state.credentials).length], [0, 0, 0, 0]);
});

test('密钥仅在同一连接、服务商与规范化地址下保留；输入与订阅能力严格校验', (t) => {
  const { config } = isolated(t);
  const id = saveConnection(config, byok());
  saveConnection(config, byok({ id, apiKey: '', baseUrl: 'https://api.deepseek.com/v1' }));
  assert.equal(readConnections(config).credentials[id].apiKey, 'secret-user-key');
  assert.throws(() => saveConnection(config, byok({ id, apiKey: '', baseUrl: 'https://other.example/v1' })), /密钥/);
  assert.throws(() => saveConnection(config, byok({ id, apiKey: '', providerId: 'custom' })), /密钥/);
  assert.throws(() => saveConnection(config, byok({ baseUrl: 'https://user:pass@example.com/v1' })), /账号/);
  assert.throws(() => saveConnection(config, byok({ translateModel: '' })), /模型名称/);
  assert.throws(() => saveConnection(config, { mode: 'subscription', providerId: 'deepseek' }), /暂未支持/);
  assert.throws(() => saveConnection(config, byok({ id: 'missing' })), /找不到/);
  assert.throws(() => activateConnection(config, 'missing'), /找不到/);
});

test('旧配置迁移保留当前连接，订阅单独建模，原文件不改写', (t) => {
  const { config } = isolated(t);
  const legacy = { provider: 'cli', cliCommand: '/local/claude', siftModel: '', translateModel: '' };
  fs.mkdirSync(path.join(config.root, '.secrets'));
  const file = path.join(config.root, '.secrets', 'llm.json');
  fs.writeFileSync(file, JSON.stringify(legacy));
  assert.equal(publicConnections(config).activeConnectionId, 'legacy');
  assert.equal(activeRuntime(config).credentialSource, 'subscription');
  assert.equal(readConnections(config).subscriptions[0].adapterId, 'claude-cli');
  assert.ok(!fs.existsSync(path.join(config.root, '.secrets', 'llm-connections.json')));
  saveConnection(config, byok());
  assert.equal(readConnections(config).connections.length, 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), legacy);
  const other = { ...config, root: path.join(config.root, 'old-api') };
  fs.mkdirSync(path.join(other.root, '.secrets'), { recursive: true });
  fs.writeFileSync(path.join(other.root, '.secrets', 'llm.json'), JSON.stringify({ provider: 'openai', baseUrl: 'https://example.com/v1', apiKey: 'old-key', siftModel: 'only-model' }));
  assert.equal(activeRuntime(other).translateModel, 'only-model', '迁移保留旧版只填归并模型时的回填行为');
  assert.equal(activeRuntime(other).siftModel, 'only-model');
});

test('损坏的连接配置明确失败，不悄悄回退到环境中的付费模型', (t) => {
  const oldKey = process.env.ANTHROPIC_API_KEY;
  const oldProvider = process.env.NIAN_LLM;
  try {
    process.env.ANTHROPIC_API_KEY = 'host-development-key';
    delete process.env.NIAN_LLM;
    assert.equal(loadConfig().llm.provider, 'none', '宿主机开发密钥不能自动变成用户的默认模型');
  } finally {
    if (oldKey === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = oldKey;
    if (oldProvider === undefined) delete process.env.NIAN_LLM; else process.env.NIAN_LLM = oldProvider;
  }
  const { config } = isolated(t);
  fs.mkdirSync(path.join(config.root, '.secrets'));
  fs.writeFileSync(path.join(config.root, '.secrets', 'llm-connections.json'), '{broken');
  config.llm.provider = 'anthropic';
  assert.throws(() => activeRuntime(config));
});

test('运行中切换：请求捕获自己的密钥与模型，草稿测试不改活动连接', async (t) => {
  const { config } = isolated(t);
  const first = saveConnection(config, byok());
  const second = saveConnection(config, byok({ name: '另一个', apiKey: 'second-key', translateModel: 'other-writer', siftModel: '' }));
  activateConnection(config, first);
  const sent = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const llm = createSwitchableLlm(config, { fetchImpl: async (url, init) => {
    sent.push({ key: init.headers.Authorization, model: JSON.parse(init.body).model });
    if (sent.length === 1) await gate;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }));
  } });
  const inflight = llm.json({ step: 'sift', model: 'stale-model', system: '', user: '', schema });
  await llm.json({ step: 'rank', model: 'stale-model', system: '', user: '', schema });
  activateConnection(config, second); llm.reload();
  await llm.json({ step: 'translate', model: 'stale-model', system: '', user: '', schema });
  release(); await inflight;
  assert.deepEqual(sent, [{ key: 'Bearer secret-user-key', model: 'sifter' }, { key: 'Bearer secret-user-key', model: 'sifter' },
    { key: 'Bearer second-key', model: 'other-writer' }]);
  prepareConnection(config, byok({ id: first, apiKey: '' }));
  assert.equal(readConnections(config).activeConnectionId, second);
  activateConnection(config, null); llm.reload();
  assert.equal(llm.live, false);
  await assert.rejects(llm.json({ step: 'sift' }), /还没接模型/);
});

test('模型 API：测试四种用途并按模型去重，草稿不落盘、不切换，密钥不回显', async (t) => {
  const { config, db } = isolated(t);
  const models = [];
  const llm = createSwitchableLlm(config);
  const api = createApi({ config, db, llm, ctx: { llmDeps: { fetchImpl: async (_url, init) => {
    models.push(JSON.parse(init.body).model);
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }));
  } } } });
  const out = await api('POST', '/api/model-config/test', {}, byok({ refineModel: 'editor', learnModel: 'sifter' }));
  assert.equal(out.ok, true);
  assert.deepEqual(models, ['writer', 'sifter', 'editor']);
  assert.equal(out.checks[1].purpose, '归并与归纳');
  models.length = 0;
  await api('POST', '/api/model-config/test', {}, byok({ refineModel: 'editor', learnModel: 'learner' }));
  assert.deepEqual(models, ['writer', 'sifter', 'editor', 'learner']);
  assert.equal(fs.existsSync(path.join(config.root, '.secrets')), false);
  assert.equal(llm.name, 'none');
  const saved = await api('PUT', '/api/model-config/connections', {}, byok());
  assert.equal(saved.activeConnectionId, null);
  assert.ok(!JSON.stringify(saved).includes('secret-user-key'));
  const active = await api('PUT', '/api/model-config/active', {}, { id: saved.savedId });
  assert.equal(active.state.llm.live, true);
  await assert.rejects(api('PUT', '/api/llm', {}, { provider: 'none' }), /新版/);
});

test('订阅执行使用个人订阅认证、隔离目录与环境；Codex 结构化结果被校验并清理', async (t) => {
  const { config } = isolated(t);
  config.llm = { provider: 'codex', credentialSource: 'subscription' };
  let workDir;
  const runImpl = async (_cmd, args, _input, _timeout, options) => {
    workDir = options.cwd;
    assert.equal(options.env.OPENAI_API_KEY, undefined);
    assert.equal(options.env.ANTHROPIC_API_KEY, undefined);
    if (args[0] === 'login') return { code: 0, out: '', err: 'Logged in using ChatGPT' };
    assert.ok(args.includes('--ignore-user-config'));
    assert.ok(args.includes('features.shell_tool=false'));
    fs.writeFileSync(args[args.indexOf('--output-last-message') + 1], '{"ok":true}');
    return { code: 0, out: '', err: '' };
  };
  const out = await createSubscriptionLlm(config, { runImpl }).json({ step: 'test', system: '', user: '', schema });
  assert.equal(out.data.ok, true);
  assert.equal(fs.existsSync(workDir), false);
  await assert.rejects(createSubscriptionLlm(config, { runImpl: async () => ({ code: 0, out: '', err: 'Logged in using an API key' }) }).json({ schema }), /API 密钥登录不能/);
  const claudeConfig = { ...config, llm: { provider: 'cli', credentialSource: 'subscription' } };
  const claude = createSubscriptionLlm(claudeConfig, { runImpl: async (_cmd, args, _input, _timeout, options) => {
    if (args[0] === 'auth') return { code: 0, out: '{"authMethod":"claude.ai"}', err: '' };
    assert.ok(args.includes('--strict-mcp-config'));
    assert.ok(args.includes('--no-session-persistence'));
    assert.equal(options.env.ANTHROPIC_AUTH_TOKEN, undefined);
    return { code: 0, out: '{"structured_output":{"ok":true}}', err: '' };
  } });
  assert.equal((await claude.json({ schema })).data.ok, true);
});

test('保存与测试接口拒绝自定义 CLI，旧接口同时拒绝带凭据、查询和片段的地址', async t => {
  const { db, config } = isolated(t);
  const llm = createSwitchableLlm(config);
  const api = createApi({ db, config, llm });
  const draft = { mode: 'subscription', providerId: 'anthropic', cliCommand: '/request/provided/command' };
  await assert.rejects(api('PUT', '/api/model-config/connections', {}, draft), /不支持自定义可执行路径/);
  await assert.rejects(api('POST', '/api/model-config/test', {}, draft), /不支持自定义可执行路径/);
  await assert.rejects(api('PUT', '/api/llm', {}, { provider: 'cli', cliCommand: draft.cliCommand }), /不支持自定义可执行路径/);
  for (const baseUrl of ['https://user:pw@example.org/v1', 'https://example.org/v1?secret=value', 'https://example.org/#secret', 'https://example.org/?']) {
    await assert.rejects(api('PUT', '/api/llm', {}, { provider: 'openai', baseUrl }), { status: 400 });
  }
  assert.equal(fs.existsSync(path.join(config.root, '.secrets')), false);
  config.llm.baseUrl = 'https://user:password@example.org/v1?secret=value';
  assert.equal((await api('GET', '/api/llm')).baseUrl, '');
});

test('两个订阅适配器只使用服务端命令与允许的环境变量', async t => {
  const { config } = isolated(t);
  const env = {
    NIAN_CODEX_CLI: '/controlled/codex',
    NIAN_CLAUDE_CLI: '/controlled/claude',
    AWS_SECRET_ACCESS_KEY: 'host-aws-secret',
    CUSTOM_SERVICE_CREDENTIAL: 'host-service-secret',
    CLAUDE_CODE_OAUTH_TOKEN: 'host-oauth-secret',
    LANG: 'zh_CN.UTF-8',
  };
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const allowed = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR', 'TERM', 'SHELL',
    'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP'];
  const expected = Object.fromEntries(allowed.filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
  for (const [provider, command] of [['codex', env.NIAN_CODEX_CLI], ['cli', env.NIAN_CLAUDE_CLI]]) {
    const calls = [];
    const adapter = createSubscriptionLlm({ ...config, llm: { provider, cliCommand: '/untrusted/path' } }, {
      runImpl: async (cmd, args, _input, _timeout, options) => {
        assert.equal(cmd, command);
        assert.deepEqual(options.env, expected);
        calls.push(args[0]);
        if (args[0] === 'login') return { code: 0, out: 'Logged in using ChatGPT', err: '' };
        if (args[0] === 'auth') return { code: 0, out: '{"authMethod":"claude.ai"}', err: '' };
        if (args[0] === 'exec') fs.writeFileSync(args[args.indexOf('--output-last-message') + 1], '{"ok":true}');
        return { code: 0, out: '{"structured_output":{"ok":true}}', err: '' };
      },
    });
    assert.deepEqual((await adapter.json({ step: 'test', system: '', user: '', schema })).data, { ok: true });
    assert.deepEqual(calls, provider === 'codex' ? ['login', 'exec'] : ['auth', '-p']);
  }
});

test('旧版迁移连接（legacy）支持直接测试、保留原密钥编辑以及暂停后删除', (t) => {
  const { config } = isolated(t);
  fs.mkdirSync(path.join(config.root, '.secrets'));
  fs.writeFileSync(path.join(config.root, '.secrets', 'llm.json'), JSON.stringify({
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'legacy-secret-key',
    translateModel: 'deepseek-v4-pro',
    siftModel: 'deepseek-flash',
  }));
  const tested = prepareConnection(config, {
    id: 'legacy',
    name: '原有模型连接',
    mode: 'byok',
    providerId: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    translateModel: 'deepseek-v4-pro',
    siftModel: 'deepseek-flash',
  });
  assert.equal(tested.apiKey, 'legacy-secret-key');
  saveConnection(config, {
    id: 'legacy',
    name: '改名后的原有连接',
    mode: 'byok',
    providerId: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    translateModel: 'deepseek-v4-pro',
    siftModel: 'deepseek-flash',
  });
  assert.equal(readConnections(config).connections[0].name, '改名后的原有连接');
  assert.equal(activeRuntime(config).apiKey, 'legacy-secret-key');
  activateConnection(config, null);
  removeConnection(config, 'legacy');
  assert.equal(readConnections(config).connections.length, 0);
});

test('服务商目录为明确服务商提供常用模型列表，旧迁移默认名称不含“原有模型连接”', (t) => {
  for (const p of PROVIDERS) {
    assert.ok(Array.isArray(p.models), p.id);
    if (p.id !== 'custom') assert.ok(p.models.length > 0, p.id);
  }
  const { config } = isolated(t);
  fs.mkdirSync(path.join(config.root, '.secrets'));
  fs.writeFileSync(path.join(config.root, '.secrets', 'llm.json'), JSON.stringify({
    provider: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'k',
    translateModel: 'deepseek-chat',
  }));
  const pub = publicConnections(config);
  assert.equal(pub.connections[0].name, 'DeepSeek · 默认连接');
});
