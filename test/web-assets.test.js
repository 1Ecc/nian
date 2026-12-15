import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { buildWebAssets, createWebAssets } from '../server/web-assets.js';

const WEB = path.join(import.meta.dirname, '..', 'web');

function fakeRes() {
  const res = { status: 0, headers: {}, body: null };
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; };
  res.end = (body) => { res.body = body ?? null; };
  return res;
}
const req = (headers = {}, method = 'GET') => ({ method, headers });
const page = assets => assets.get('/index.html').buf.toString('utf8');

test('首页：importmap 给每个本地模块加版本号，modulepreload 覆盖入口的全部静态依赖', () => {
  const { assets, modules } = buildWebAssets(WEB);
  const html = page(assets);
  const map = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports;
  const mainVersion = assets.get('/main.js').version;
  assert.match(html, new RegExp(`<script type="module" src="/main\\.js\\?v=${mainVersion}">`));
  assert.equal(map['/main.js'], `/main.js?v=${mainVersion}`);
  assert.equal(map.preact, `/lib/preact.mjs?v=${assets.get('/lib/preact.mjs').version}`);
  for (const [rel, asset] of assets) {
    if (/\.m?js$/.test(rel)) assert.equal(map[rel], `${rel}?v=${asset.version}`, rel);
  }
  // 入口能静态走到的模块全部预加载；演示数据只在 ?demo=1 时动态加载，不预加载。
  const preloads = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]);
  assert.equal(preloads.length, modules);
  assert.ok(modules > 50, `只预加载了 ${modules} 个模块`);
  assert.ok(preloads.includes(map['/features/today/TodayPage.js']));
  assert.ok(!preloads.some(href => href.startsWith('/dev/')));
  const bundle = assets.get('/app.css');
  const styles = /<link rel="stylesheet" href="([^"]+)">/g;
  assert.deepEqual([...html.matchAll(styles)].map(m => m[1]), ['/app.css?v=' + bundle.version]);
  const original = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
  const expected = [...original.matchAll(styles)].map(([, href]) =>
    assets.get('/' + href).buf.toString().replace('./landscape.svg', '/features/me/landscape.svg')).join('\n');
  assert.equal(bundle.buf.toString(), expected);
  assert.deepEqual(zlib.brotliDecompressSync(bundle.br), bundle.buf);
  assert.deepEqual(zlib.gunzipSync(bundle.gzip), bundle.buf);
});

test('缓存：当前版本号强缓存一年，其余走 ETag 协商并支持 304', () => {
  const web = createWebAssets(WEB, { watch: false });
  const { assets } = buildWebAssets(WEB);
  const version = assets.get('/app.css').version;

  const fresh = fakeRes();
  assert.ok(web.serve(req(), fresh, new URL(`http://x/app.css?v=${version}`)));
  assert.equal(fresh.headers['Cache-Control'], 'public, max-age=31536000, immutable');

  const stale = fakeRes();
  web.serve(req(), stale, new URL('http://x/app.css?v=old'));
  assert.equal(stale.headers['Cache-Control'], 'no-cache');

  const home = fakeRes();
  web.serve(req(), home, new URL('http://x/index.html'));
  assert.equal(home.headers['Cache-Control'], 'no-cache');
  assert.match(home.headers['Content-Type'], /text\/html/);

  const again = fakeRes();
  web.serve(req({ 'if-none-match': home.headers.ETag }), again, new URL('http://x/index.html'));
  assert.equal(again.status, 304);
  assert.equal(again.body, null);
});

test('压缩：按 Accept-Encoding 返回预压缩的 br / gzip，内容与原文一致', () => {
  const web = createWebAssets(WEB, { watch: false });
  const raw = fs.readFileSync(path.join(WEB, 'core', 'api.js'));
  const br = fakeRes();
  web.serve(req({ 'accept-encoding': 'gzip, deflate, br' }), br, new URL('http://x/core/api.js'));
  assert.equal(br.headers['Content-Encoding'], 'br');
  assert.equal(br.headers.Vary, 'Accept-Encoding');
  assert.deepEqual(zlib.brotliDecompressSync(br.body), raw);
  assert.ok(br.body.length < raw.length / 2);

  const gz = fakeRes();
  web.serve(req({ 'accept-encoding': 'gzip' }), gz, new URL('http://x/core/api.js'));
  assert.equal(gz.headers['Content-Encoding'], 'gzip');
  assert.deepEqual(zlib.gunzipSync(gz.body), raw);

  const plain = fakeRes();
  web.serve(req(), plain, new URL('http://x/core/api.js'));
  assert.equal(plain.headers['Content-Encoding'], undefined);
  assert.deepEqual(plain.body, raw);
});

test('只认内存清单里的路径：越界、缺失和非法编码都不处理', () => {
  const web = createWebAssets(WEB, { watch: false });
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/nope.js', '/%E0%A4%A']) {
    assert.equal(web.serve(req(), fakeRes(), new URL(`http://x${p}`)), false, p);
  }
});

test('本机开发：收到 web 目录改动事件后重新生成版本号', async t => {
  let onChange;
  t.mock.method(fs, 'watch', (dir, options, listener) => {
    assert.equal(options.recursive, true);
    onChange = listener;
    return { unref() {} };
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-web-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<script type="importmap">{"imports":{}}</script><script type="module" src="main.js"></script>');
  fs.writeFileSync(path.join(dir, 'main.js'), "import './a.js';\n");
  fs.writeFileSync(path.join(dir, 'a.js'), 'export const a = 1;\n');
  const web = createWebAssets(dir, { watch: true });
  const versionOf = () => {
    const res = fakeRes();
    web.serve(req(), res, new URL('http://x/'));
    return res.body.toString().match(/a\.js\?v=([0-9a-f]+)/)[1];
  };
  const before = versionOf();
  fs.writeFileSync(path.join(dir, 'a.js'), 'export const a = 2;\n');
  onChange('change', 'a.js');
  let after = before;
  for (let i = 0; i < 40 && after === before; i += 1) {
    await new Promise(r => setTimeout(r, 50));
    after = versionOf();
  }
  assert.notEqual(after, before);
  fs.rmSync(dir, { recursive: true, force: true });
});
