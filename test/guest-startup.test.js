import assert from 'node:assert/strict';
import './register-web.js';
import test from 'node:test';

const { client } = await import('../web/core/api.js');
const { slices, patch, createInitialState } = await import('../web/core/store.js');
const { bootSession, login, signOut } = await import('../web/features/auth/actions.js');

test.beforeEach(() => {
  globalThis.location = { hash: '#/today' };
  for (const [name, value] of Object.entries(createInitialState())) slices[name].value = value;
  client.getAuthStatus = async () => ({ authenticated: false });
  client.getPublicSignalsSummary = async () => { throw new Error('offline'); };
});

const flush = () => new Promise(resolve => setImmediate(resolve));

test('游客首屏不等公开摘要，切页和外观修改不被覆盖', async () => {
  const status = Promise.withResolvers();
  const summary = Promise.withResolvers();
  let started = false;
  client.getAuthStatus = () => status.promise;
  client.getPublicSignalsSummary = () => { started = true; return summary.promise; };
  const boot = bootSession();
  assert.equal(started, false);
  status.resolve({ authenticated: false });
  await boot;
  assert.ok(started && slices.server.peek().today.cards.length);
  patch('shell', { route: 'signals' });
  patch('server', { settings: { theme: 'dark' } });
  summary.resolve({ day: '2026-12-15', sources: ['a'], funnel: { today: { scanned: 123, formed: 4 } } });
  await flush();
  const server = slices.server.peek();
  assert.equal(server.today.scannedCount, 123);
  assert.equal(server.signals.shifts, 4);
  assert.equal(server.settings.theme, 'dark');
  assert.equal(slices.shell.peek().route, 'signals');
});

test('登录与再次退出均隔离旧摘要，摘要失败保留示例', async () => {
  const summary = Promise.withResolvers();
  client.getPublicSignalsSummary = () => summary.promise;
  await bootSession();
  client.authLogin = async () => ({ user: { id: 1 } });
  client.getState = async () => ({ today: { cards: [] } });
  assert.equal(await login({}), true);
  assert.equal(slices.session.peek().authenticated, true);
  client.getPublicSignalsSummary = async () => { throw new Error('offline'); };
  await signOut('', false);
  summary.resolve({ sources: ['stale'] });
  await flush();
  assert.deepEqual(slices.server.peek().sources, []);
  assert.ok(slices.server.peek().today.cards.length);
});

test('认证异常、状态缺失、已登录读取失败均不请求游客数据', async () => {
  let calls = 0;
  client.getPublicSignalsSummary = async () => { calls++; };
  client.getState = async () => { throw new Error('offline'); };
  for (const status of [null, {}, { authenticated: true }]) {
    client.getAuthStatus = async () => { if (!status) throw new Error('offline'); return status; };
    await bootSession();
    assert.equal(slices.session.peek().checked, false);
    assert.ok(slices.session.peek().error);
    assert.equal(calls, 0);
  }
  assert.equal(slices.session.peek().authenticated, true);
});

test('已登录启动只读取工作台，读取期间不显示空工作台', async () => {
  const initial = Promise.withResolvers();
  client.getAuthStatus = async () => ({ authenticated: true });
  client.getState = () => initial.promise;
  let calls = 0;
  client.getPublicSignalsSummary = async () => { calls++; };
  const boot = bootSession();
  await flush();
  assert.equal(slices.session.peek().checked, false);
  initial.resolve({ today: { cards: ['private'] } });
  await boot;
  assert.equal(slices.session.peek().checked, true);
  assert.deepEqual(slices.server.peek().today.cards, ['private']);
  assert.equal(calls, 0);
});

test('摘要未到不冒用示例扫描量，真实零条如实显示', async () => {
  const summary = Promise.withResolvers();
  client.getPublicSignalsSummary = () => summary.promise;
  await bootSession();
  assert.equal(slices.server.peek().today.scannedCount, null);
  summary.resolve({ funnel: { today: { scanned: 0 } } });
  await flush();
  assert.equal(slices.server.peek().today.scannedCount, 0);
});

test('退出时若服务器仍返回登录状态，不打开游客工作台或沿用旧数据', async () => {
  let calls = 0;
  client.getAuthStatus = async () => ({ authenticated: true, user: { id: 'b' } });
  client.getPublicSignalsSummary = async () => { calls++; };
  patch('server', { today: { cards: ['private'] } });
  await signOut();
  assert.equal(slices.session.peek().checked, false);
  assert.match(slices.session.peek().error, /重新加载/);
  assert.deepEqual(slices.server.peek().today.cards, []);
  assert.equal(calls, 0);
});

test('服务端已登录但工作台读取失败，显示重载入口，关闭提交表单', async () => {
  patch('session', { checked: true, authDialogOpen: true });
  client.authLogin = async () => ({ user: { id: 'new' } });
  client.getState = async () => { throw new Error('请求超时'); };
  assert.equal(await login({}), false);
  const session = slices.session.peek();
  assert.equal(session.authenticated, true);
  assert.equal(session.checked, false);
  assert.equal(session.authDialogOpen, false);
  assert.match(session.error, /超时/);
  assert.equal(slices.server.peek().bootstrapped, false);
});
