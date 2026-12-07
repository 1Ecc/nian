import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApi, setup } from './helpers.js';
import { saveConnection } from '../server/llm/connections.js';
import { listProviderModels } from '../server/llm/model-list.js';
import { buildProviders, loadCatalog } from '../server/llm/providers.js';
import { buildSnapshot, PROVIDER_MAP } from '../scripts/sync-model-catalog.mjs';
import { channels, sendAll } from '../server/push.js';
import { parseNotifyUrl } from '../server/push-channels.js';
import { saveSettings, getSettings } from '../server/settings.js';

const KEY = 'sk-very-secret-key-123456';

/** 本机假服务：记录请求，按 respond 返回；fetchImpl 把任何公网地址改写到它。 */
async function fake(t, respond) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body, host: req.headers['x-orig-host'] });
      const [status, payload] = respond(req, body);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const port = server.address().port;
  const fetchImpl = (input, init = {}) => {
    const u = new URL(typeof input === 'string' ? input : input.url);
    return fetch(`http://127.0.0.1:${port}${u.pathname}${u.search}`, { ...init, headers: { ...init.headers, 'x-orig-host': u.host }, redirect: 'manual' });
  };
  return { seen, fetchImpl };
}

function isolated(t) {
  const { config, db } = setup();
  config.root = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-list-'));
  config.llm = { provider: 'none', siftModel: '', translateModel: '', fallbacks: 'off' };
  t.after(() => { db.close(); fs.rmSync(config.root, { recursive: true, force: true }); });
  return { config, db };
}
const byok = (extra = {}) => ({ name: 'x', mode: 'byok', providerId: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: KEY, translateModel: 'w', siftModel: 's', ...extra });

// ---------- 目录快照 ----------

test('目录快照：已提交且覆盖各服务商；坏快照回退手写清单；buildSnapshot 过滤并排序', () => {
  const catalog = loadCatalog();
  assert.ok(catalog.syncedAt);
  for (const id of Object.keys(PROVIDER_MAP)) assert.ok(catalog.providers[id].models.length > 0, id);
  assert.ok(Object.values(catalog.providers).every((p) => p.models.length <= 40));
  const fromCatalog = buildProviders(catalog).find((p) => p.id === 'deepseek');
  assert.ok(fromCatalog.models.length > 0 && Object.keys(fromCatalog.modelInfo).length > 0);
  assert.equal(typeof Object.values(fromCatalog.modelInfo)[0].contextWindow, 'number');
  const fallback = buildProviders(null).find((p) => p.id === 'deepseek');
  assert.deepEqual(fallback.models, ['deepseek-chat', 'deepseek-reasoner', 'deepseek-flash', 'deepseek-v4-pro']);
  assert.deepEqual(fallback.modelInfo, {});
  assert.equal(loadCatalog('/nonexistent/catalog.json'), null);

  const mk = (id, date, out = ['text']) => ({ id, name: id, release_date: date, modalities: { input: ['text'], output: out }, limit: { context: 1000 }, cost: { input: 1, output: 2 }, structured_output: true });
  const snap = buildSnapshot({ deepseek: { models: { a: mk('old', '2025-01-01'), b: mk('new', '2026-01-01'), c: mk('img', '2026-02-01', ['image']), d: mk('text-embedding-3', '2026-03-01') } } }, new Date('2026-12-01'));
  assert.deepEqual(snap.providers.deepseek.models.map((m) => m.id), ['new', 'old']);
  assert.deepEqual(snap.providers.deepseek.models[0], { id: 'new', name: 'new', contextWindow: 1000, inputCostPerM: 1, outputCostPerM: 2, structuredOutput: true, toolCall: false, releaseDate: '2026-01-01' });
});

test('GET /api/model-config 保留 models 为 id 数组，并附 modelInfo', async (t) => {
  const { config, db } = isolated(t);
  const api = createApi({ config, db, llm: { name: 'none', live: false, json() {} } });
  const out = await api('GET', '/api/model-config', {}, {});
  const p = out.providers.find((x) => x.id === 'deepseek');
  assert.ok(p.models.every((m) => typeof m === 'string'));
  assert.ok(p.modelInfo[p.models[0]].releaseDate);
  assert.ok(out.catalogSyncedAt);
});

// ---------- 获取模型列表 ----------

test('获取模型列表：OpenAI 兼容成功、合并目录、带 Bearer，且不回显密钥', async (t) => {
  const { config, db } = isolated(t);
  const known = loadCatalog().providers.deepseek.models[0].id;
  const f = await fake(t, () => [200, { data: [{ id: 'zzz-custom' }, { id: known }, { id: known }, { id: 'aaa-custom' }] }]);
  const api = createApi({ config, db, llm: { name: 'none', live: false, json() {} }, ctx: { llmDeps: { fetchImpl: f.fetchImpl } } });
  const out = await api('POST', '/api/model-config/models', {}, { providerId: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: KEY });
  assert.equal(out.ok, true);
  assert.deepEqual(out.models.map((m) => m.id), [known, 'aaa-custom', 'zzz-custom']);
  assert.equal(out.models[0].inCatalog, true);
  assert.equal(typeof out.models[0].contextWindow, 'number');
  assert.equal(out.models[1].inCatalog, false);
  assert.equal(f.seen[0].method, 'GET');
  assert.equal(f.seen[0].url, '/v1/models');
  assert.equal(f.seen[0].headers.authorization, `Bearer ${KEY}`);
  assert.ok(!JSON.stringify(out).includes(KEY));
});

test('获取模型列表：Anthropic 用 x-api-key；connectionId 复用已存密钥', async (t) => {
  const { config, db } = isolated(t);
  const f = await fake(t, () => [200, { data: [{ id: 'claude-x', display_name: 'Claude X' }] }]);
  const id = saveConnection(config, byok({ providerId: 'anthropic', baseUrl: 'https://api.anthropic.com' }), { id: 'u1' });
  const user = { id: 'u1' };
  const out = await listProviderModels({ ...config, user }, { connectionId: id }, { fetchImpl: f.fetchImpl });
  assert.equal(out.ok, true);
  assert.equal(out.models[0].name, 'Claude X');
  assert.equal(f.seen[0].url, '/v1/models?limit=1000');
  assert.equal(f.seen[0].headers['x-api-key'], KEY);
  assert.ok(f.seen[0].headers['anthropic-version']);
  assert.equal(f.seen[0].headers.authorization, undefined);
  assert.ok(!JSON.stringify(out).includes(KEY));
});

test('获取模型列表：错误翻译成人话，且不带上游原文或密钥', async (t) => {
  const { config } = isolated(t);
  const cases = [[401, 'invalid_key', /Key 无效/], [403, 'invalid_key', /Key 无效/], [402, 'insufficient_balance', /余额不足/],
    [404, 'bad_endpoint', /地址不对或服务不可用/], [503, 'bad_endpoint', /地址不对或服务不可用/]];
  for (const [status, code, re] of cases) {
    const f = await fake(t, () => [status, { error: `upstream says ${KEY}` }]);
    const out = await listProviderModels({ ...config, user: { id: 'u1' } }, { providerId: 'openai', apiKey: KEY }, { fetchImpl: f.fetchImpl });
    assert.equal(out.ok, false);
    assert.equal(out.code, code);
    assert.match(out.error, re);
    assert.ok(!JSON.stringify(out).includes(KEY) && !out.error.includes('upstream'));
  }
  const net = await listProviderModels({ ...config, user: { id: 'u1' } }, { providerId: 'openai', apiKey: KEY }, { fetchImpl: async () => { throw new Error(`boom ${KEY}`); } });
  assert.deepEqual([net.ok, net.code], [false, 'network']);
  assert.match(net.error, /网络不通/);
  assert.ok(!JSON.stringify(net).includes(KEY));
});

test('获取模型列表：他人的 connectionId 被拒；订阅连接不拉取；私网地址被拒', async (t) => {
  const { config } = isolated(t);
  let called = 0;
  const fetchImpl = async () => { called += 1; return new Response('{}'); };
  const id = saveConnection(config, byok(), { id: 'alice' });
  await assert.rejects(listProviderModels({ ...config, user: { id: 'bob' } }, { connectionId: id }, { fetchImpl }), /找不到这条连接/);
  assert.equal(called, 0);
  const out = await listProviderModels({ ...config, user: { id: 'alice' } }, { connectionId: id }, { fetchImpl: async () => new Response(JSON.stringify({ data: [{ id: 'm' }] })) });
  assert.equal(out.ok, true);
  await assert.rejects(listProviderModels({ ...config, user: { id: 'bob' } }, { providerId: 'custom', baseUrl: 'https://127.0.0.1/v1', apiKey: 'k' }, { fetchImpl }), /公网 HTTPS/);
  await assert.rejects(listProviderModels({ ...config, user: { id: 'bob' } }, { providerId: 'custom', baseUrl: 'http://example.com/v1', apiKey: 'k' }, { fetchImpl }), /公网 HTTPS/);
  assert.equal(called, 0);

  // 订阅连接：直接写入连接文件，免去设备配对
  const sub = { ...config, user: { id: 'carol' }, deviceModels: { owns: () => true } };
  const subId = saveConnection(sub, { name: 's', mode: 'subscription', providerId: 'anthropic', deviceId: 'dev1' }, { id: 'carol' });
  const res = await listProviderModels({ ...config, user: { id: 'carol' } }, { connectionId: subId }, { fetchImpl });
  assert.deepEqual([res.ok, res.subscription, res.models], [true, true, []]);
  assert.match(res.message, /不需要拉取/);
  assert.equal(called, 0);
});

// ---------- 通知地址 ----------

test('通知地址解析：各协议校验、掩码、拒绝非法与私网目标', () => {
  assert.equal(parseNotifyUrl('schan://SCT123abcDEF456').kind, 'schan');
  assert.ok(!parseNotifyUrl('schan://SCT123abcDEF456').display.includes('123abcDEF'));
  assert.equal(parseNotifyUrl('ntfy://my-topic').host, 'ntfy.sh');
  assert.equal(parseNotifyUrl('ntfys://ntfy.example.com/my-topic').host, 'ntfy.example.com');
  assert.equal(parseNotifyUrl('bark://api.day.app/abcDEF123456').kind, 'bark');
  assert.equal(parseNotifyUrl('barks://bark.example.com/abcdef').host, 'bark.example.com');
  assert.equal(parseNotifyUrl('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc').kind, 'wecom');
  for (const bad of ['http://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=a', 'https://evil.example.com/hook', 'ftp://x/y', 'javascript://x', '',
    'ntfys://127.0.0.1/topic', 'ntfy://localhost/topic', 'bark://192.168.1.2/key', 'barks://10.0.0.1/key', 'ntfys://[::1]/t',
    'schan://', 'schan://bad key!', 'ntfy://', 'ntfys://a.example.com/b/c', 'bark://user:pw@host.com/key']) {
    assert.throws(() => parseNotifyUrl(bad), /./, bad);
  }
});

test('推送：旧 SendKey/企业微信配置照旧；notifyUrls 经 ntfy 与 Bark 假服务发送并记日志', async (t) => {
  const f = await fake(t, (req) => [200, req.url === '/push' ? { code: 200 } : { id: 'x' }]);
  const { db, config } = setup({ push: { serverchanKey: 'SCTlegacy1234567', wecomWebhook: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=w',
    notifyUrls: ['ntfys://ntfy.example.com/nian-topic', 'barks://bark.example.com/devicekey99', 'ntfy://127.0.0.1/evil'] } });
  const list = channels(config);
  assert.deepEqual(list.map((c) => c.id).slice(0, 2), ['serverchan', 'wecom']);
  assert.equal(list.length, 4);
  const message = { title: '小念', body: '早。有 2 件事', url: 'http://localhost/#/today' };
  const results = await sendAll({ db, config, day: '2026-12-07', message, fetchImpl: f.fetchImpl });
  assert.ok(results.every((r) => r.ok), JSON.stringify(results));
  const ntfy = f.seen.find((s) => s.host === 'ntfy.example.com');
  assert.deepEqual(JSON.parse(ntfy.body), { topic: 'nian-topic', title: '小念', message: '早。有 2 件事', click: message.url });
  const bark = f.seen.find((s) => s.host === 'bark.example.com');
  assert.equal(bark.url, '/push');
  assert.deepEqual(JSON.parse(bark.body), { device_key: 'devicekey99', title: '小念', body: '早。有 2 件事', url: message.url });
  assert.equal(db.all('SELECT * FROM pushes').length, 4);
  // 失败映射为安全文案
  const bad = await fake(t, () => [500, { detail: 'devicekey99' }]);
  const failed = await sendAll({ db, config, day: '2026-12-07', message, fetchImpl: bad.fetchImpl, selected: list.slice(2) });
  assert.deepEqual(failed.map((r) => [r.ok, r.error]), [[false, 'ntfy返回 500'], [false, 'Bark返回 500']]);
});

test('设置：通知地址只写不读，返回掩码；可追加、去重、删除，并随 push.json 持久化', async (t) => {
  const { db, config } = setup();
  config.root = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-notify-'));
  t.after(() => fs.rmSync(config.root, { recursive: true, force: true }));
  saveSettings(db, config, { addNotifyUrl: 'ntfy://private-topic-xyz' });
  saveSettings(db, config, { addNotifyUrl: 'ntfy://private-topic-xyz' });
  saveSettings(db, config, { addNotifyUrl: 'barks://bark.example.com/superdevicekey' });
  const shown = getSettings(db, config).pushChannels;
  assert.equal(shown.notifyUrls.length, 2);
  assert.ok(!JSON.stringify(getSettings(db, config)).includes('private-topic-xyz'));
  assert.ok(!JSON.stringify(shown).includes('superdevicekey'));
  const stored = JSON.parse(fs.readFileSync(path.join(config.root, '.secrets', 'push.json'), 'utf8'));
  assert.deepEqual(stored.notifyUrls, ['ntfy://private-topic-xyz', 'barks://bark.example.com/superdevicekey']);
  assert.throws(() => saveSettings(db, config, { addNotifyUrl: 'https://evil.example.com/x' }), /./);
  assert.throws(() => saveSettings(db, config, { addNotifyUrl: 'ntfys://10.0.0.5/topic' }), /公网/);
  saveSettings(db, config, { removeNotifyUrl: shown.notifyUrls[0].id });
  assert.equal(getSettings(db, config).pushChannels.notifyUrls.length, 1);
  // 旧字段不受影响
  saveSettings(db, config, { serverchanKey: 'SCTabcdef123456' });
  assert.equal(getSettings(db, config).pushChannels.serverchanConfigured, true);
  assert.equal(getSettings(db, config).pushChannels.notifyUrls.length, 1);
});
