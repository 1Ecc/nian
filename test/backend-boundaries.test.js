import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createFixtureLlm } from '../server/llm/index.js';
import { fetchPublicText, publicLookup } from '../server/pipeline/drop-page.js';
import { runDaily } from '../server/pipeline/run.js';
import { createServer, requestInProcess, setup } from './helpers.js';

const DAY = '2026-11-27';

function fixture(t, options) {
  const { db, config } = setup(options);
  t.after(() => {
    db.close();
    rmSync(config.dataDir, { recursive: true, force: true });
  });
  return { db, config, llm: createFixtureLlm({}), day: DAY };
}

test('服务启动拒绝非回环地址，接受四种回环写法', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'nian-listen-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const preload = "import http from 'node:http'; http.Server.prototype.listen = function(port, host, ready) { console.log('listen:' + host); ready(); };";
  const entry = fileURLToPath(new URL('../server/index.js', import.meta.url));
  const start = host => spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload), entry], {
    encoding: 'utf8', timeout: 5000,
    env: { ...process.env, NIAN_HOST: host, NIAN_DATA_DIR: dir, NIAN_SCHEDULER: 'off' },
  });
  for (const host of ['0.0.0.0', '192.168.1.8', '::', 'example.org']) {
    const out = start(host);
    assert.equal(out.status, 1, out.stderr);
    assert.match(out.stderr, /小念仅允许监听本机回环地址/);
    assert.equal(out.stdout, '');
  }
  for (const [host, bound] of [['127.0.0.1', '127.0.0.1'], ['localhost', 'localhost'], ['::1', '::1'], ['[::1]', '::1']]) {
    const out = start(host);
    assert.equal(out.status, 0, out.stderr);
    assert.ok(out.stdout.includes('listen:' + bound + '\n'));
    assert.match(out.stdout, /小念已启动/);
  }
});

test('API 写请求优先校验 Origin，缺省时核对 Referer，读请求无需来源校验', async t => {
  const context = fixture(t, { publicUrl: 'https://nian.example:8443' });
  const server = createServer(context);
  const post = (headers, encrypted = false) => requestInProcess(server, '/api/drops', {
    encrypted,
    method: 'POST', body: '{"text":"一条线索"}', headers: { 'Content-Type': 'application/json', ...headers },
  });
  for (const referer of ['http://malicious.example/path', 'https://nian.example/', '://invalid', 'file:///x', '']) {
    assert.equal((await post({ referer })).status, 403);
  }
  for (const referer of ['http://localhost:4180/path', 'https://localhost:4180/path', 'https://nian.example:8443/dashboard?x=1']) {
    assert.equal((await post({ referer }, referer.startsWith('https://localhost'))).status, 200);
  }
  assert.equal((await post({ origin: 'http://localhost:4180' }, true)).status, 403);
  assert.equal((await post({ origin: 'http://foreign.example', referer: 'http://localhost:4180/' })).status, 403);
  assert.equal((await post({ origin: '', referer: 'http://localhost:4180/' })).status, 403);
  assert.equal((await post({ origin: 'https://nian.example:8443', referer: 'http://foreign.example/' })).status, 200);
  assert.equal((await post({})).status, 200);
  for (const method of ['GET', 'HEAD']) {
    assert.equal((await requestInProcess(server, '/api/settings', { method, headers: { origin: 'null' } })).status, 200);
  }
  assert.equal((await requestInProcess(server, '/api/sources/aihot', { method: 'DELETE',
    headers: { referer: 'http://foreign.example', 'Content-Type': 'application/json' } })).status, 403);
  const misconfigured = createServer({ ...context, config: { ...context.config, publicUrl: 'file:///tmp/index.html' } });
  assert.equal((await requestInProcess(misconfigured, '/api/drops', { method: 'POST', body: '{"text":"不能跨站"}',
    headers: { origin: 'null', 'Content-Type': 'application/json' } })).status, 403);
});

test('自定义 RSS 拒绝私网、内嵌凭据和非 HTTP 地址，抓取只逐跳走公网', async t => {
  const context = fixture(t);
  const server = createServer(context);
  const add = async text => requestInProcess(server, '/api/sources',
    { method: 'POST', body: JSON.stringify({ text }), headers: { 'Content-Type': 'application/json' } });
  for (const url of ['http://127.1/feed', 'http://[::1]/feed', 'https://user:pw@example.org/feed',
    'https://local.internal/rss', 'file:///feed', 'ftp://example.org/feed', '//example.org/feed']) {
    assert.equal((await add(url)).status, 400, url);
  }
  assert.equal((await add('https://reader.example/entry')).status, 200);
  context.db.run("UPDATE sources SET owner_user_id=$user,builtin=0 WHERE origin='admin'");
  const urls = [];
  const fetchImpl = async (url, options) => {
    urls.push(url);
    assert.equal(options.redirect, 'manual');
    assert.equal(options.lookup, publicLookup);
    if (url.endsWith('/entry')) return new Response(null, { status: 302, headers: { Location: '/feed' } });
    return new Response(null, { status: 307, headers: { Location: 'http://169.254.169.254/latest' } });
  };
  const failed = await runDaily({ ...context, ctx: { fetchImpl } });
  assert.equal(failed.stage, 'failed');
  assert.deepEqual(urls, ['https://reader.example/entry', 'https://reader.example/feed']);
  assert.match(Object.values(failed.stats.bySource).find(s => s.error).error, /公开/);

  const oversized = await runDaily({ ...context, ctx: {
    fetchImpl: async () => new Response('假 RSS', { headers: { 'Content-Length': String(5 * 1024 * 1024 + 1) } }),
  } });
  assert.equal(oversized.stage, 'failed');
  assert.match(Object.values(oversized.stats.bySource).find(s => s.error).error, /页面过大/);

  const changed = await runDaily({ ...context, ctx: { fetchImpl: async () => new Response('<rss/>') } });
  assert.equal(changed.stage, 'done');
  assert.equal(changed.stats.fetched, true);
});

test('公网读取允许三次跳转，逐字节限制页面和 RSS 响应体', async () => {
  const MAX = 5 * 1024 * 1024;
  const read = fetchImpl => fetchPublicText('https://reader.example/0', { fetchImpl });
  const redirects = (last) => (url) => {
    const hop = Number(new URL(url).pathname.slice(1));
    return hop < last ? new Response(null, { status: 302, headers: { Location: '/' + (hop + 1) } }) : new Response('正文');
  };
  assert.equal(await read(redirects(3)), '正文');
  await assert.rejects(read(redirects(4)), /重定向/);
  await assert.rejects(read(async () => new Response('小', { headers: { 'Content-Length': String(MAX + 1) } })), /页面过大/);
  const chunks = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  await assert.rejects(read(async () => new Response(chunks)), /页面过大/);
  assert.equal((await read(async () => new Response(new Uint8Array(MAX)))).length, MAX);
});

test('网站图标与品牌静态资源均返回新版 NIAN 资源', async t => {
  const context = fixture(t);
  const server = createServer(context);
  const fav = await requestInProcess(server, '/favicon.ico', { method: 'GET' });
  assert.equal(fav.status, 200);
  assert.equal(fav.headers.get('content-type'), 'image/svg+xml');
  const body = await fav.text();
  assert.match(body, /NIAN favicon/);
  assert.match(body, /#E5B65A/);
  assert.match(body, /viewBox="0 0 48 48"/);
  assert.doesNotMatch(body, /拍/);

  for (const [route, type] of [
    ['/brand/nian-horizontal-lockup-light.svg', 'image/svg+xml'],
    ['/brand/nian-horizontal-lockup-dark.svg', 'image/svg+xml'],
    ['/icon-192.png', 'image/png'],
    ['/manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  ]) {
    const res = await requestInProcess(server, route, { method: 'GET' });
    assert.equal(res.status, 200, route);
    assert.equal(res.headers.get('content-type'), type, route);
  }
});

test('本机回环兼容 VPN Fake-IP（198.18.0.0/15），远程模式严格拒绝，私网地址一律拦截', async t => {
  const { default: dns } = await import('node:dns');
  const { createPublicLookup } = await import('../server/pipeline/drop-page.js');
  let addrs = ['198.18.0.96'];
  t.mock.method(dns, 'lookup', (_host, _opts, cb) => cb(null, addrs.map(address => ({ address, family: 4 }))));
  const check = (lookup) => new Promise((resolve, reject) => lookup('api.deepseek.com', { all: false }, (err, ip) => err ? reject(err) : resolve(ip)));
  await assert.rejects(check(publicLookup), /公网/);
  const localLookup = createPublicLookup({ allowFakeIp: true });
  assert.equal(await check(localLookup), '198.18.0.96');
  for (const blocked of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '169.254.169.254']) {
    addrs = [blocked];
    await assert.rejects(check(localLookup), /公网/);
  }
});
