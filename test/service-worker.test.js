import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildWebAssets } from '../server/web-assets.js';

const web = new URL('../web', import.meta.url).pathname;
function harness() {
  const assets = buildWebAssets(web).assets;
  const handlers = {};
  const stores = new Map([['other-app', new Map()], ['nian-static-v1', new Map()]]);
  const key = r => typeof r === 'string' ? new URL(r, 'https://nian.test').href : r.url;
  const cache = { match: async r => stores.get('nian-static-v2').get(key(r)), put: async (r, v) => stores.get('nian-static-v2').set(key(r), v), keys: async () => [...stores.get('nian-static-v2').keys()].map(url => ({ url })), delete: async r => stores.get('nian-static-v2').delete(key(r)) };
  const caches = { keys: async () => [...stores.keys()], delete: async k => stores.delete(k), open: async () => { if (!stores.has('nian-static-v2')) stores.set('nian-static-v2', new Map()); return cache; } };
  let response;
  const self = { location: { origin: 'https://nian.test' }, addEventListener: (name, fn) => handlers[name] = fn, skipWaiting() {}, clients: { claim() {} } };
  vm.runInNewContext(assets.get('/sw.js').buf.toString(), { self, caches, URL, fetch: async () => response });
  const run = async (path, res, mode = 'cors') => {
    response = res;
    let result, pending = [];
    handlers.fetch({ request: { method: 'GET', url: new URL(path, self.location.origin).href, mode }, respondWith: p => result = p, waitUntil: p => pending.push(p) });
    if (result) await result;
    await Promise.all(pending);
    return !!result;
  };
  return { assets, stores, run, handlers };
}
function response(type = 'text/javascript', control = 'public, max-age=31536000, immutable') {
  return { ok: true, status: 200, redirected: false, type: 'basic', headers: new Headers({ 'content-type': type, 'cache-control': control }), clone() { return this; }, async text() { return '<html></html>'; } };
}
test('Worker 仅缓存清单版本的同源静态资源，检查响应类型和缓存指令', async () => {
  const h = harness();
  const version = h.assets.get('/main.js').version;
  const good = `/main.js?v=${version}`;
  for (const path of ['/?v=123', '/api/test?v=123', `/main.js?v=000000000000`, `${good}&x=1`, '/nope.js?v=123456789012', 'https://other.test/main.js?v=' + version]) assert.equal(await h.run(path, response()), false, path);
  for (const res of [{ ...response(), status: 206 }, { ...response(), redirected: true }, response('text/html'), response('text/javascript', 'public, immutable, no-store'), response('text/javascript', 'no-cache'), response('text/javascript', 'public, immutable, no-cache'), response('text/javascript', 'private, immutable')]) {
    assert.equal(await h.run(good, res), true);
    assert.equal(h.stores.get('nian-static-v2').size, 0);
  }
  await h.run(good, response());
  assert.equal(h.stores.get('nian-static-v2').size, 1);
  let activate;
  h.handlers.activate({ waitUntil: p => activate = p });
  await activate;
  assert.equal(h.stores.has('nian-static-v1'), false);
  assert.equal(h.stores.has('other-app'), true);
});


test('外壳刷新不缓存部分响应或重定向，仍可返回网络首页', async () => {
  for (const extra of [{ status: 206 }, { redirected: true }]) {
    const h = harness();
    const res = { ...response('text/html', 'no-cache'), ...extra };
    assert.equal(await h.run('/', res, 'navigate'), true);
    assert.equal(h.stores.get('nian-static-v2').size, 0);
  }
});
