import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import { createFixtureLlm } from '../server/llm/index.js';
import { createServer, requestInProcess, setup } from './helpers.js';

function fixture(t, now = () => new Date('2026-12-15T08:00:00Z')) {
  const { db, config } = setup({ webWatch: false });
  t.after(() => db.close());
  const logs = [];
  const server = createServer({ db, config, now, llm: createFixtureLlm({}), log: msg => logs.push(msg) });
  return { db, logs, get: (url, headers, method) => requestInProcess(server, url, { headers, method }) };
}

function readBoot(html) {
  const match = html.match(/<script type="application\/json" id="nian-boot">([\s\S]*?)<\/script>/);
  assert.ok(match && match.index < html.indexOf('<script type="module" src="/main.js?v='));
  assert.doesNotMatch(match[1], /[<>&\u2028\u2029]/);
  return JSON.parse(match[1]);
}

test('首页按会话内联对应接口数据，刷新 Cookie，离线外壳保持静态', async t => {
  const { db, get } = fixture(t);
  const name = '</script><script>&\u2028\u2029$&';
  db.run('UPDATE users SET display_name=? WHERE id=?', name, db.userId);
  db.run("UPDATE sessions SET remember=1,last_seen_at='2000-01-01T00:00:00Z'");
  const home = await get('/', { 'if-none-match': '*' });
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('cache-control'), 'no-store');
  assert.equal(home.headers.get('vary'), 'Cookie, Accept-Encoding');
  assert.equal(home.headers.get('etag'), null);
  assert.match(home.headers.get('set-cookie'), /^nian_session=/);
  const html = await home.text();
  const boot = readBoot(html);
  assert.equal(boot.status.user.displayName, name);
  assert.deepEqual(boot, {
    v: 1, status: await (await get('/api/auth/status')).json(), state: await (await get('/api/state')).json(),
  });

  const shell = await get('/index.html');
  assert.equal(shell.headers.get('cache-control'), 'no-cache');
  assert.ok(shell.headers.get('etag'));
  assert.equal(shell.headers.get('content-type'), home.headers.get('content-type'));
  assert.doesNotMatch(await shell.text(), /nian-boot/);
  const guest = { cookie: '', 'if-none-match': shell.headers.get('etag') };
  const response = await get('/', guest);
  assert.equal(response.status, 200);
  assert.deepEqual(readBoot(await response.text()), {
    v: 1, status: await (await get('/api/auth/status', { cookie: '' })).json(),
    summary: await (await get('/api/public/signals/summary')).json(),
  });
  for (const [encoding, decode] of [['br', zlib.brotliDecompressSync], ['gzip', zlib.gunzipSync]]) {
    const compressed = await get('/', { 'accept-encoding': encoding === 'br' ? 'gzip, br' : 'br;q=0, gzip' });
    assert.equal(compressed.headers.get('content-encoding'), encoding);
    assert.equal(decode(await compressed.bytes()).toString(), html);
  }
  const head = await get('/', {}, 'HEAD');
  assert.equal(head.headers.get('cache-control'), 'no-store');
  assert.equal(Number(head.headers.get('content-length')), Buffer.byteLength(html));
  assert.equal(await head.text(), '');
});

test('首页读取失败时逐级退回登录状态或静态外壳', async t => {
  const { db, get, logs } = fixture(t, () => { throw new Error('clock unavailable'); });
  for (const headers of [{}, { cookie: '' }]) {
    const response = await get('/', headers);
    assert.equal(response.status, 200);
    assert.deepEqual(readBoot(await response.text()), { v: 1, status: await (await get('/api/auth/status', headers)).json() });
  }
  assert.equal(logs.length, 2);
  t.mock.method(db, 'get', () => { throw new Error('session unavailable'); });
  const fallback = await get('/');
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get('cache-control'), 'no-store');
  assert.equal(await fallback.text(), await (await get('/index.html')).text());
});
