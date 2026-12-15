import assert from 'node:assert/strict';
import test from 'node:test';
import { client, NetworkError } from '../web/core/api.js';

test('启动和拍板请求超时中止，模型请求不沿用短超时', async t => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, 15_000);
    return controller.signal;
  });
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    seen.push(options.signal);
    return Response.json({});
  });
  await client.getAuthStatus();
  await client.getState();
  await client.getPublicSignalsSummary();
  await client.decideCard('a', 'try');
  await client.undoCard('a');
  await client.setCardReason('a', '理由');
  await client.refineCard('a', { message: '改一下' });
  assert.deepEqual(seen, [...Array(6).fill(controller.signal), undefined]);
});

test('响应头已到但正文超时仍报告网络错误，写请求不自动重放', async t => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => controller.signal);
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => {
      controller.abort();
      throw controller.signal.reason;
    },
  }));
  await assert.rejects(client.decideCard('a', 'try'), err => err instanceof NetworkError && /超时/.test(err.message));
  assert.equal(fetch.mock.callCount(), 1);
});
