import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdmin } from '../server/auth.js';
import { createServer, requestInProcess, setup } from './helpers.js';

const START = Date.parse('2026-12-12T01:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const PASSWORD = 'test-feedback-password';
const feedback = { kind: 'bug', text: '打开页面时出错' };
const adminPath = '/api/admin/feedback';

function fixture(t, overrides = {}) {
  const { db, config } = setup({ trustProxy: false, requireAuthProof: false, registrationOpen: true, webWatch: false, ...overrides });
  t.after(() => db.close());
  let clock = START;
  const server = createServer({ db, config, now: () => new Date(clock) });
  const call = async (method, url, { body, cookie, headers, rawBody } = {}) => {
    const response = await requestInProcess(server, url, {
      method,
      body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie !== undefined && { cookie }), ...headers },
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const submit = (body = feedback, options) => call('POST', '/api/feedback', { cookie: '', body, ...options });
  const session = async (action, body) => {
    const result = await call('POST', `/api/auth/${action}`, { body: { password: PASSWORD, ...body }, cookie: '' });
    assert.equal(result.status, 200);
    assert.match(result.cookie, /^nian_session=/);
    return { user: result.body.user, cookie: result.cookie };
  };
  return { db, config, call, submit, session, advance: ms => { clock += ms; } };
}

test('会话决定反馈归属，游客可留联系方式，UA 取自请求头', async t => {
  const app = fixture(t);
  const { user, cookie } = await app.session('register', { username: 'feedback-member', displayName: '反馈成员' });
  const loggedIn = await app.submit({ ...feedback, text: '  打开页面时出错\n', contact: '长'.repeat(101),
    page: '#/today', user_id: 'forged', ua: 'forged' }, { cookie, headers: { 'user-agent': 'a'.repeat(201) } });
  const visitor = await app.submit({ kind: 'idea', text: '希望有快捷入口', contact: 'guest@example.test', user_id: user.id });
  for (const result of [loggedIn, visitor]) {
    assert.equal(result.status, 200);
    assert.deepEqual(Object.keys(result.body).sort(), ['id', 'ok']);
    assert.equal(result.body.ok, true);
    assert.match(result.body.id, /^[\w-]+$/);
  }
  const find = id => ({ ...app.db.get('SELECT * FROM user_feedback WHERE id=?', id) });
  const created_at = new Date(START).toISOString();
  assert.deepEqual(find(loggedIn.body.id), { id: loggedIn.body.id, user_id: user.id, ...feedback,
    contact: '', page: '#/today', ua: 'a'.repeat(200), created_at });
  assert.deepEqual(find(visitor.body.id), { id: visitor.body.id, user_id: null, kind: 'idea', text: '希望有快捷入口',
    contact: 'guest@example.test', page: '', ua: '', created_at });
});

test('反馈字段校验和公开写入守卫沿用正式 HTTP 接口', async t => {
  const app = fixture(t);
  for (const [body, error] of [
    [{ ...feedback, kind: 'BUG' }, '请选择有效的反馈类型'],
    [{ ...feedback, text: '\n  ' }, '写点什么再提交吧'],
    [{ kind: 'bug' }, '写点什么再提交吧'],
    [{ ...feedback, text: false }, '反馈内容须为文字'],
    [{ ...feedback, text: '🍵'.repeat(1001) }, '最多 1000 字'],
    [{ ...feedback, contact: '字'.repeat(101) }, '联系方式最多 100 字'],
    [{ ...feedback, page: '字'.repeat(61) }, '页面最多 60 字'],
    [{ ...feedback, contact: null }, '联系方式须为文字'],
    [{ ...feedback, page: 1 }, '页面须为文字'],
  ]) {
    const result = await app.submit(body);
    assert.deepEqual([result.status, result.body], [400, { error }]);
  }
  assert.equal((await app.submit(feedback, { headers: { origin: 'https://foreign.example' } })).status, 403);
  assert.equal((await app.submit(feedback, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await app.submit(feedback, { rawBody: '[' })).status, 400);
  assert.equal((await app.submit([])).status, 400);
  assert.equal((await app.submit({ ...feedback, text: 'a'.repeat(64 * 1024) })).status, 413);
  assert.equal((await app.call('GET', '/api/feedback', { cookie: '' })).status, 401);
  assert.equal(app.db.get('SELECT count(*) AS n FROM user_feedback').n, 0);
  assert.equal((await app.submit({ kind: 'other', text: ` ${'🍵'.repeat(1000)} `, contact: '字'.repeat(100), page: '字'.repeat(60) },
    { headers: { origin: 'http://localhost:4180' } })).status, 200);
});

test('账号与访客 IP 分开计数，滑动窗口到期会释放额度', async t => {
  const app = fixture(t, { trustProxy: true });
  const member = await app.session('register', { username: 'feedback-limit' });
  const anotherDevice = await app.session('login', { username: member.user.username });
  const atIp = (ip, cookie = '') => app.submit(feedback, { cookie, headers: { 'x-forwarded-for': ip } });
  const expectLimit = ({ status, body }) =>
    assert.deepEqual([status, body], [429, { error: '提交太频繁了，过一会儿再试' }]);
  const ip = '192.0.2.1';
  const otherIp = '192.0.2.2';
  assert.equal((await atIp(ip)).status, 200);
  app.advance(1);
  for (let i = 0; i < 2; i++) assert.equal((await atIp(ip)).status, 200);
  expectLimit(await atIp(`198.51.100.1, ${ip}`));
  assert.equal((await atIp(otherIp)).status, 200);

  const statuses = await Promise.all(Array.from({ length: 10 }, () => atIp(ip, member.cookie)));
  assert.ok(statuses.every(result => result.status === 200));
  expectLimit(await atIp(otherIp, anotherDevice.cookie));
  assert.equal((await app.submit()).status, 200);

  app.advance(HOUR - 1);
  assert.equal((await atIp(ip)).status, 200);
  expectLimit(await atIp(ip));
  expectLimit(await atIp(ip, anotherDevice.cookie));
  app.advance(1);
  assert.equal((await atIp(ip, anotherDevice.cookie)).status, 200);
});

test('未登录或普通成员无法读取反馈汇总或标为已看', async t => {
  const app = fixture(t);
  const { cookie } = await app.session('register', { username: 'feedback-member' });
  const routes = [['GET', adminPath], ['POST', `${adminPath}/seen`, {}]];
  for (const [method, url, body] of routes) {
    assert.equal((await app.call(method, url, { cookie: '', body })).status, 401);
    assert.equal((await app.call(method, url, { cookie, body })).status, 403);
  }
});

test('管理员列表返回提交者信息，筛选独立于各管理员的已看进度', async t => {
  const app = fixture(t);
  const member = await app.session('register', { username: 'feedback-member', displayName: '反馈成员' });
  await createAdmin(app.db, app.config, { username: 'other-owner', password: PASSWORD });
  const otherOwner = await app.session('login', { username: 'other-owner' });
  const bug = (await app.submit(feedback, { cookie: member.cookie })).body.id;
  app.advance(10);
  const idea = (await app.submit({ kind: 'idea', text: '建议' })).body.id;
  const all = await app.call('GET', `${adminPath}?limit=1`);
  assert.deepEqual([all.status, all.body.total, all.body.unseen], [200, 2, 2]);
  assert.deepEqual(all.body.items, [{ id: idea, kind: 'idea', text: '建议', contact: '', page: '', ua: '',
    createdAt: new Date(START + 10).toISOString(), user: null }]);

  const bugs = await app.call('GET', `${adminPath}?kind=bug`);
  assert.deepEqual(bugs.body, { items: [{ id: bug, ...feedback, contact: '', page: '', ua: '',
    createdAt: new Date(START).toISOString(), user: { username: member.user.username, displayName: '反馈成员' } }], total: 1, unseen: 2 });
  assert.equal((await app.call('GET', `${adminPath}?kind=invalid`)).status, 400);

  const seen = await app.call('POST', `${adminPath}/seen`, { body: {} });
  assert.deepEqual([seen.status, seen.body], [200, { unseen: 0 }]);
  assert.equal((await app.call('GET', adminPath)).body.unseen, 0);
  assert.equal((await app.call('GET', adminPath, { cookie: otherOwner.cookie })).body.unseen, 2);

  // 推进到下一毫秒前再次提交，验证已看时间相同时也能看到新反馈。
  const newest = (await app.submit({ kind: 'other', text: '补充' })).body.id;
  const updated = (await app.call('GET', adminPath)).body;
  assert.deepEqual(updated.items.map(item => item.id), [newest, idea, bug]);
  assert.deepEqual([updated.total, updated.unseen], [3, 1]);
  assert.equal((await app.call('GET', `${adminPath}?kind=bug`)).body.unseen, 1);
});

test('反馈列表默认返回 200 条，最多返回 500 条', async t => {
  const app = fixture(t);
  app.db.run(`WITH RECURSIVE sequences(n) AS (VALUES (1) UNION ALL SELECT n+1 FROM sequences WHERE n<501)
    INSERT INTO user_feedback (id,kind,text,created_at) SELECT 'feedback-' || n,'other','反馈',? FROM sequences`, new Date(START).toISOString());
  for (const [query, expected] of [['', 200], ['?limit=999', 500]]) {
    const { body } = await app.call('GET', `${adminPath}${query}`);
    assert.deepEqual([body.items.length, body.total, body.unseen], [expected, 501, 501]);
  }
  assert.equal((await app.call('GET', `${adminPath}?limit=0`)).status, 400);
});

test('交流群二维码：只认 PNG/JPEG，缺文件返回 null', async () => {
  const { readGroupQr } = await import('../server/user-feedback.js');
  const fsm = await import('node:fs');
  const os = await import('node:os');
  const pathm = await import('node:path');
  const dir = fsm.mkdtempSync(pathm.join(os.tmpdir(), 'nian-qr-'));
  const file = pathm.join(dir, 'qr.png');
  assert.equal(readGroupQr({ groupQr: file }), null);
  fsm.writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]));
  assert.equal(readGroupQr({ groupQr: file }).type, 'image/png');
  fsm.writeFileSync(file, '<svg/>');
  assert.equal(readGroupQr({ groupQr: file }), null);
  fsm.rmSync(dir, { recursive: true, force: true });
});
