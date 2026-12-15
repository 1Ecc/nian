import assert from 'node:assert/strict';
import test from 'node:test';
import './register-web.js';

const { client, setUnauthorizedHandler, UnauthorizedError } = await import('../web/core/api.js');
const { patch, resetSession, slices } = await import('../web/core/store.js');
const { toastMessage } = await import('../web/core/toast.js');
const { startRunPolling, refreshState, runNow } = await import('../web/features/shared/run.js');

const old = { today: { cards: [{ id: 'private-A' }] } };

test.afterEach(() => {
  setUnauthorizedHandler(null);
  resetSession();
});

test('换号或拍板后，已经发出的轮询不能覆盖新快照', async t => {
  let poll;
  t.mock.method(globalThis, 'setTimeout', fn => { poll = fn; });
  patch('session', { authenticated: true, user: { id: 'A' } });
  patch('server', { run: { stage: 'fetching' } });
  const stop = startRunPolling();
  t.after(stop);
  for (const switchUser of [false, true]) {
    const delayed = Promise.withResolvers();
    const read = t.mock.method(client, 'getState', () => delayed.promise);
    const pending = poll();
    assert.equal(read.mock.callCount(), 1);
    if (switchUser) {
      resetSession();
      patch('session', { user: { id: 'B' } });
    }
    patch('server', { today: { cards: [{ id: 'new', decision: 'try' }] } });
    const current = slices.server.peek();
    delayed.resolve(old);
    await pending;
    assert.equal(slices.server.peek(), current);
    read.mock.restore();
  }
});

test('重登后旧刷新和扫描不能写状态、发提示或清除新的扫描标记', async t => {
  const delayed = Promise.withResolvers();
  t.mock.method(client, 'getState', () => delayed.promise);
  t.mock.method(client, 'runPipeline', () => delayed.promise);
  const pending = [refreshState(), runNow()];
  resetSession();
  patch('shell', { runningNow: true });
  const current = slices.server.peek();
  const message = toastMessage.peek();
  delayed.resolve(old);
  await Promise.all(pending);
  assert.equal(slices.server.peek(), current);
  assert.equal(slices.shell.peek().runningNow, true);
  assert.equal(toastMessage.peek(), message);
});

test('只有当前会话的 401 能触发登录失效', async t => {
  const expired = t.mock.fn();
  setUnauthorizedHandler(expired);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: '失效' }, { status: 401 }));
  const pending = client.getState();
  resetSession();
  await assert.rejects(pending, UnauthorizedError);
  assert.equal(expired.mock.callCount(), 0);
  await assert.rejects(client.getState(), UnauthorizedError);
  assert.equal(expired.mock.callCount(), 1);
});

test('换号后迟到的真实 HTTP 成功响应不向业务层返回旧账号数据', async t => {
  const delayed = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', () => delayed.promise);
  const pending = client.getState();
  resetSession();
  delayed.resolve(Response.json(old));
  await assert.rejects(pending, error => !error.data && /已忽略旧请求/.test(error.message));
});
