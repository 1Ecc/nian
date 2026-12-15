import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createApi, setup } from './helpers.js';
import { applyCatalog, catalogSyncedAt, getProvider, initCatalog, loadCatalog, runtimeCatalogFile } from '../server/llm/providers.js';
import { resetCatalogRefresh } from '../server/llm/catalog-refresh.js';

const KEY = 'sk-catalog-refresh-1234';
const bundled = loadCatalog();
const T0 = Date.parse(bundled.syncedAt);
const at = ms => () => new Date(T0 + ms);
const HOUR = 3600 * 1000;

// models.dev 的最小响应：deepseek-flash 换了名字，另加一个新模型。
const modelsDev = (name = 'DeepSeek V4.1 Flash 1214') => ({ deepseek: { models: {
  a: { id: 'deepseek-flash', name, release_date: '2026-12-14', modalities: { input: ['text'], output: ['text'] }, limit: { context: 1048576 }, cost: { input: 0.15, output: 0.6 } },
  b: { id: 'deepseek-v5', name: 'DeepSeek V5', release_date: '2026-12-15', modalities: { input: ['text'], output: ['text'] }, limit: { context: 1048576 }, cost: { input: 1, output: 2 } },
} } });

function harness(t, { live, now, catalogFetch }) {
  resetCatalogRefresh();
  applyCatalog(bundled);
  t.after(() => { resetCatalogRefresh(); applyCatalog(bundled); });
  const { config, db } = setup();
  t.after(() => db.close());
  const calls = [];
  const catalogFetchImpl = async (url, init) => { calls.push(url); return catalogFetch ? catalogFetch(url, init) : Response.json(modelsDev()); };
  const api = createApi({ config, db, now, ctx: { llmDeps: { now, catalogFetchImpl, fetchImpl: async () => Response.json({ data: live.map(id => ({ id })) }) } } });
  return { api, calls, config, connect: () => api('POST', '/api/model-config/connect', {}, { providerId: 'deepseek', apiKey: KEY }) };
}

const flash = out => out.config.connections[0].models.find(m => m.id === 'deepseek-flash');

test('实时列表里有目录外的模型：立即刷新目录，返回里就是新名称，并写进数据目录', async t => {
  const h = harness(t, { live: ['deepseek-flash', 'deepseek-v5'], now: at(HOUR) });
  const out = await h.connect();
  assert.equal(out.ok, true);
  assert.deepEqual(h.calls, ['https://models.dev/api.json']);
  assert.equal(flash(out).name, 'DeepSeek V4.1 Flash 1214');
  assert.equal(out.config.connections[0].models.find(m => m.id === 'deepseek-v5').inCatalog, true);
  assert.equal(catalogSyncedAt, new Date(T0 + HOUR).toISOString());
  assert.equal(out.config.catalogSyncedAt, catalogSyncedAt);
  const saved = loadCatalog(runtimeCatalogFile(h.config));
  assert.equal(saved.providers.deepseek.models[1].name, 'DeepSeek V4.1 Flash 1214');
  assert.deepEqual(fs.readdirSync(h.config.dataDir).filter(f => f.endsWith('.tmp')), []);
});

test('目录新鲜且模型都在目录里：不刷新', async t => {
  const h = harness(t, { live: ['deepseek-flash', 'deepseek-v4-pro'], now: at(HOUR) });
  assert.equal((await h.connect()).ok, true);
  assert.deepEqual(h.calls, []);
});

test('目录超过 24 小时：即使 ID 一致也刷新（别名背后换版本的情况）', async t => {
  const h = harness(t, { live: ['deepseek-flash'], now: at(25 * HOUR) });
  const out = await h.connect();
  assert.equal(h.calls.length, 1);
  assert.equal(flash(out).name, 'DeepSeek V4.1 Flash 1214');
});

test('检查连接同样触发；10 分钟冷却内不重复请求，并发共用一次', async t => {
  let clock = 25 * HOUR;
  let release;
  const gate = new Promise(r => { release = r; });
  const h = harness(t, { live: ['deepseek-flash'], now: () => new Date(T0 + clock), catalogFetch: async () => { await gate; return Response.json(modelsDev()); } });
  const both = Promise.all([h.connect(), h.connect()]);
  release();
  await both;
  assert.equal(h.calls.length, 1);
  const id = (await h.api('GET', '/api/model-config')).connections[0].id;
  clock += 5 * 60 * 1000;
  applyCatalog(bundled); // 让目录看起来又过期了

  await h.api('POST', `/api/model-config/connections/${id}/check`);
  assert.equal(h.calls.length, 1, '冷却期内不再请求');
  clock += 10 * 60 * 1000;
  await h.api('POST', `/api/model-config/connections/${id}/check`);
  assert.equal(h.calls.length, 2, '冷却结束后检查连接会刷新');
});

test('刷新失败：连接照常成功，目录保持原样，也不写文件', async t => {
  for (const fail of [() => { throw new Error('offline'); }, () => new Response('x', { status: 500 }), () => Response.json({})]) {
    const h = harness(t, { live: ['deepseek-flash', 'deepseek-v5'], now: at(HOUR), catalogFetch: fail });
    const out = await h.connect();
    assert.equal(out.ok, true);
    assert.equal(h.calls.length, 1);
    assert.equal(catalogSyncedAt, bundled.syncedAt);
    assert.equal(flash(out).name, getProvider('deepseek').modelInfo['deepseek-flash'].name);
    assert.equal(fs.existsSync(runtimeCatalogFile(h.config)), false);
  }
});

test('自定义接口不触发刷新；未开启且没注入时不联网', async t => {
  const h = harness(t, { live: ['x'], now: at(30 * HOUR) });
  const custom = await h.api('POST', '/api/model-config/connect', {}, { providerId: 'custom', apiKey: KEY, baseUrl: 'https://example.com/v1' });
  assert.equal(custom.ok, true);
  assert.deepEqual(h.calls, []);
});

test('启动：数据目录里的运行时目录较新就用它，损坏或较旧时用内置', t => {
  const { config, db } = setup();
  t.after(() => { db.close(); applyCatalog(bundled); });
  const file = runtimeCatalogFile(config);
  const newer = { syncedAt: new Date(T0 + HOUR).toISOString(), source: 'x', providers: { deepseek: { models: [{ id: 'deepseek-flash', name: 'Runtime Flash' }] } } };
  fs.writeFileSync(file, JSON.stringify(newer));
  initCatalog(config);
  assert.equal(catalogSyncedAt, newer.syncedAt);
  assert.equal(getProvider('deepseek').modelInfo['deepseek-flash'].name, 'Runtime Flash');
  fs.writeFileSync(file, JSON.stringify({ ...newer, syncedAt: new Date(T0 - HOUR).toISOString() }));
  initCatalog(config);
  assert.equal(catalogSyncedAt, bundled.syncedAt);
  for (const bad of ['{', JSON.stringify({ ...newer, providers: {} })]) {
    fs.writeFileSync(file, bad);
    initCatalog(config);
    assert.equal(catalogSyncedAt, bundled.syncedAt);
  }
  assert.equal(path.dirname(file), config.dataDir);
});
