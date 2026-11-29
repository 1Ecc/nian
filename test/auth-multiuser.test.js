import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../server/config.js';
import { LEGACY_USER, openDb } from '../server/db.js';
import { createServer, validateBindSafety } from '../server/index.js';
import { createSwitchableLlm } from '../server/llm/index.js';
import { seedSources } from '../server/pipeline/run.js';
import { startScheduler } from '../server/scheduler.js';
import { userSecretsRoot } from '../server/secrets.js';
import { cardDraft, item, requestInProcess, seedItems } from './helpers.js';

const DAY = '2026-11-29';
const NOW = `${DAY}T08:00:00.000Z`;
const PASSWORD = '长期记得的密码-123';
const SHA = value => createHash('sha256').update(value).digest('hex');

function fixture(t, { legacy, config: patch, ctx } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-auth-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'paiban.db');
  if (legacy) legacy(file, root);
  const config = loadConfig({ root, dataDir: root, tz: 'UTC', scheduler: false, publicUrl: 'http://localhost:4180',
    publicUrls: [], allowRemote: false, trustProxy: false, llm: { provider: 'none', fallbacks: 'off' }, ...patch });
  const db = openDb(file);
  seedSources(db);
  db.run("UPDATE sources SET enabled=0 WHERE id IN ('aihot','hn','github','ph')");
  t.after(() => db.close());
  const llm = createSwitchableLlm(config, ctx?.llmDeps);
  const logs = [];
  const server = createServer({ db, config, llm, ctx, now: () => new Date(NOW), log: msg => logs.push(msg) });
  const call = async (method, url, { body, cookie, headers } = {}) => {
    const response = await requestInProcess(server, url, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers },
    });
    const setCookie = response.headers.get('set-cookie');
    return { status: response.status, body: await response.json(), setCookie, cookie: setCookie?.split(';')[0] };
  };
  const session = async (route, body, headers) => {
    const result = await call('POST', '/api/auth/' + route, { body, headers });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.match(result.cookie, /^nian_session=[\w-]{43}$/);
    return { ...result, user: result.body.user,
      send: (method, url, body, headers) => call(method, url, { body, cookie: result.cookie, headers }) };
  };
  const owner = (overrides = {}) => session('setup', { username: ' OWNER@example.test ', password: PASSWORD, ...overrides });
  const invite = async (owner, options = {}) => {
    const result = await owner.send('POST', '/api/admin/invites', options);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body.invite;
  };
  const member = async (owner, username = 'invited') => session('register', { username, password: PASSWORD,
    inviteCode: (await invite(owner)).code });
  return { db, config, root, file, llm, logs, call, session, owner, invite, member };
}

test('初始化前仅认证白名单公开，初始化只允许一次且新账号进入空档案', async t => {
  const app = fixture(t);
  const status = await app.call('GET', '/api/auth/status');
  assert.deepEqual(status.body, { authenticated: false, setupRequired: true, legacyDataPresent: false,
    registrationEnabled: false, allowRemote: false, user: null });
  for (const [method, route] of [
    ['GET', '/api/state'], ['POST', '/api/cards/unknown/decide'], ['GET', '/api/settings/export'],
    ['PUT', '/api/model-config/connections'], ['GET', '/api/admin/users'], ['GET', '/api/auth/me'],
    ['GET', '/api/auth/sessions'], ['GET', '/api/unlisted'],
  ]) {
    const result = await app.call(method, route, { body: method === 'GET' ? undefined : {} });
    assert.deepEqual([result.status, result.body], [401, { error: '请先登录' }], route);
  }
  for (const body of [{ username: 'a', password: PASSWORD }, { username: 'a/b', password: PASSWORD },
    { username: 'valid', password: '        ' }, { username: 'valid', password: 'A'.repeat(129) },
    { username: 'valid', password: PASSWORD, displayName: '猫'.repeat(41) }]) {
    assert.equal((await app.call('POST', '/api/auth/setup', { body })).status, 400);
  }
  const [a, b] = await Promise.all(['owner@example.test', 'second'].map(username =>
    app.call('POST', '/api/auth/setup', { body: { username, password: PASSWORD } })));
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const first = a.status === 200 ? a : b;
  assert.equal((await app.call('GET', '/api/state', { cookie: first.cookie.slice(0, -1) + '!' })).status, 401);
  const me = await app.call('GET', '/api/auth/status', { cookie: first.cookie });
  assert.deepEqual(me.body.user, first.body.user);
  assert.equal(me.body.setupRequired, false);
  assert.equal(first.body.migratedLegacy, false);
  assert.equal(first.body.user.role, 'owner');
  const state = await app.call('GET', '/api/state', { cookie: first.cookie });
  assert.equal(state.status, 200);
  assert.equal(state.body.profileReady, false);
  assert.equal(state.body.me.dimensions.length, 7);
  assert.ok(state.body.me.dimensions.every(d => !d.lit));
});

function oldStore(file, root) {
  const old = new DatabaseSync(file);
  try {
    old.exec(`
      CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT NOT NULL);
      INSERT INTO kv VALUES
        ('profile','{"confirmed":true,"goals":["旧档案"],"hours":7}'),
        ('settings','{"theme":"dark","pushTime":"06:30"}'),
        ('seen:${DAY}','"${NOW}"'),
        ('schema_version','22');
      CREATE TABLE me_dimensions(id TEXT PRIMARY KEY,lit INTEGER,summary TEXT,about TEXT,goals_json TEXT,updated_at TEXT);
      INSERT INTO me_dimensions VALUES('career',1,'旧职业','旧说明','["继续做样机"]','${NOW}');
      CREATE TABLE sources(
        id TEXT PRIMARY KEY,kind TEXT,name TEXT,descr TEXT DEFAULT '',config TEXT DEFAULT '{}',
        enabled INTEGER DEFAULT 0,builtin INTEGER DEFAULT 0,last_ok_at TEXT,last_error TEXT,created_at TEXT);
      INSERT INTO sources(id,kind,name,config,builtin,created_at) VALUES
        ('legacy-rss','rss','主人旧信源','{"url":"https://private-old.example/rss"}',0,'${NOW}'),
        ('public-old','rss','旧公共源','{}',1,'${NOW}');
      CREATE TABLE items(id TEXT PRIMARY KEY,source_id TEXT,title TEXT,fetched_at TEXT,day TEXT,
        fate TEXT,fate_reason TEXT,shift_id TEXT,rescued INTEGER DEFAULT 0);
      INSERT INTO items VALUES
        ('drop:old-drop','drop','旧投喂正文','${NOW}','${DAY}','shift','','old-shift',1),
        ('legacy-rss:1','legacy-rss','旧私人 RSS','${NOW}','${DAY}','weak','分数低',NULL,0),
        ('removed-source:1','removed-source','来源不明的旧材料','${NOW}','${DAY}','shift','','old-mixed',0),
        ('public-old:2','public-old','旧混合变化的公共证据','${NOW}','${DAY}','shift','','old-mixed',0),
        ('public-old:1','public-old','旧公共条目','${NOW}','${DAY}','new','',NULL,0);
      CREATE TABLE shifts(id TEXT PRIMARY KEY,day TEXT,title TEXT,shift TEXT,who TEXT,kind TEXT,
        item_count INTEGER,fate TEXT,fate_reason TEXT,card_id TEXT);
      INSERT INTO shifts VALUES
        ('old-shift','${DAY}','旧变化','旧变化细节','个人','作品',1,'card','','old-card'),
        ('old-mixed','${DAY}','旧混合变化','混有来源不明的证据','个人','作品',2,'pool','',NULL);
      CREATE TABLE cards(id TEXT PRIMARY KEY,day TEXT,rank INTEGER,shift_id TEXT,body TEXT,created_at TEXT);
      CREATE TABLE trials(id TEXT PRIMARY KEY,card_id TEXT,goal TEXT,title TEXT,steps TEXT,pass TEXT,stop TEXT,
        total_days INTEGER,start_day TEXT,result TEXT,result_at TEXT);
      INSERT INTO trials VALUES('old-trial','old-card','旧目标','旧试做','[]','','',7,'${DAY}',NULL,NULL);
      CREATE TABLE waits(id TEXT PRIMARY KEY,card_id TEXT,title TEXT,wait_for TEXT,start_day TEXT,status TEXT,status_day TEXT,hit INTEGER,closed_at TEXT);
      INSERT INTO waits VALUES('old-wait','old-card','旧守候','等案例','${DAY}','在等',NULL,0,NULL);
      CREATE TABLE ledger(id TEXT PRIMARY KEY,card_id TEXT,verdict TEXT,title TEXT,day TEXT,outcome TEXT,tag TEXT,can_reopen INTEGER,reopened_at TEXT);
      INSERT INTO ledger VALUES('old-ledger','old-card','try','旧成果','${DAY}','曾经完成','试过，成了',0,NULL);
      CREATE TABLE drops(id TEXT PRIMARY KEY,text TEXT,created_at TEXT,status TEXT,item_id TEXT);
      INSERT INTO drops VALUES('old-drop','旧投喂原文','${NOW}','queued','drop:old-drop');
      CREATE TABLE runs(day TEXT PRIMARY KEY,stage TEXT,started_at TEXT,finished_at TEXT,stats TEXT,note TEXT,error TEXT);
      INSERT INTO runs VALUES('${DAY}','done','${NOW}','${NOW}','{"scanned":3}','旧日批',NULL);
    `);
    old.prepare('INSERT INTO cards VALUES(?,?,?,?,?,?)').run('old-card', DAY, 1, 'old-shift', JSON.stringify(cardDraft('S1')), NOW);
  } finally { old.close(); }
  const dir = path.join(root, '.secrets');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'llm.json'), JSON.stringify({ provider: 'none' }));
  fs.writeFileSync(path.join(dir, 'llm-connections.json'), JSON.stringify({
    version: 2, activeConnectionId: null, connections: [], models: [], subscriptions: [], credentials: { old: { apiKey: 'legacy-model-key' } },
  }));
  fs.writeFileSync(path.join(dir, 'push.json'), JSON.stringify({ serverchanKey: 'SCT_legacy_owner_key' }));
}

test('旧库暂存、重开和首次认领保留主键、旧档案、归属、日批及凭据文件', async t => {
  const app = fixture(t, { legacy: oldStore });
  assert.equal((await app.call('GET', '/api/auth/status')).body.legacyDataPresent, true);
  assert.equal(app.db.get("SELECT user_id FROM me_dimensions WHERE id='career'").user_id, LEGACY_USER);
  const before = openDb(app.file);
  assert.equal(before.get('SELECT count(*) AS n FROM user_runs').n, 1);
  before.close();

  const owner = await app.owner();
  assert.equal(owner.body.migratedLegacy, true);
  const ownerId = owner.user.id;
  for (const [table, key, value] of [
    ['cards', 'id', 'old-card'], ['trials', 'id', 'old-trial'], ['waits', 'id', 'old-wait'],
    ['ledger', 'id', 'old-ledger'], ['drops', 'id', 'old-drop'], ['user_runs', 'day', DAY],
    ['user_kv', 'k', 'profile'], ['me_dimensions', 'id', 'career'],
    ['user_item_rescues', 'item_id', 'drop:old-drop'], ['user_shift_states', 'shift_id', 'old-shift'],
  ]) assert.equal(app.db.get(`SELECT user_id FROM ${table} WHERE ${key}=?`, value).user_id, ownerId, table);
  assert.equal(app.db.get("SELECT owner_user_id FROM shifts WHERE id='old-shift'").owner_user_id, ownerId);
  assert.equal(app.db.get("SELECT owner_user_id FROM shifts WHERE id='old-mixed'").owner_user_id, ownerId);
  assert.equal(app.db.get("SELECT owner_user_id FROM items WHERE id='legacy-rss:1'").owner_user_id, ownerId);
  assert.equal(app.db.get("SELECT owner_user_id FROM items WHERE id='removed-source:1'").owner_user_id, ownerId);
  assert.equal(app.db.get("SELECT owner_user_id FROM sources WHERE id='legacy-rss'").owner_user_id, ownerId);
  assert.equal(app.db.get("SELECT owner_user_id FROM items WHERE id='public-old:1'").owner_user_id, null);
  assert.equal(app.db.get("SELECT owner_user_id FROM sources WHERE id='public-old'").owner_user_id, null);
  assert.equal(app.db.kvGet('schema_version'), 22);
  assert.equal(app.db.kvGet('profile'), null);
  assert.equal(app.db.get("SELECT serial FROM ledger WHERE id='old-ledger'").serial, '#01');

  const state = (await owner.send('GET', '/api/state')).body;
  assert.equal(state.profileReady, true);
  assert.equal(state.me.dimensions.find(d => d.id === 'career').summary, '旧职业');
  assert.equal(state.settings.pushTime, '06:30');
  assert.equal(state.seenAt, NOW);
  assert.equal(state.run.stage, 'done');
  assert.equal(state.sources.find(s => s.id === 'public-old').on, false);
  const signals = (await owner.send('GET', '/api/signals/items')).body.items;
  assert.equal(signals.find(i => i.id === 'drop:old-drop').rescued, true);
  assert.equal(signals.find(i => i.id === 'drop:old-drop').shiftId, 'old-shift');

  const secretDir = userSecretsRoot(app.config, ownerId);
  assert.equal(fs.statSync(secretDir).mode & 0o777, 0o700);
  for (const name of ['llm.json', 'llm-connections.json', 'push.json']) {
    assert.equal(fs.statSync(path.join(secretDir, name)).mode & 0o777, 0o600);
    assert.equal(fs.existsSync(path.join(app.root, '.secrets', name)), false);
  }
  const member = await app.member(owner);
  const otherSignals = (await member.send('GET', '/api/signals/items')).body.items;
  assert.deepEqual(otherSignals.map(i => i.id), ['public-old:1', 'public-old:2']);
  assert.equal(otherSignals[1].shiftId, null);
  assert.equal((await member.send('GET', '/api/signals/shifts/old-mixed')).status, 404);
  assert.equal((await member.send('GET', '/api/signals/shifts/old-shift')).status, 404);
  assert.equal((await member.send('GET', '/api/follow/items/trial/old-trial')).status, 404);
  assert.equal((await member.send('GET', '/api/settings')).body.pushChannels.serverchanConfigured, false);
  assert.equal((await member.send('GET', '/api/state')).body.sources.find(s => s.id === 'public-old').on, true);
  assert.equal(app.db.get('PRAGMA integrity_check').integrity_check, 'ok');
});

test('口令与 token 只存哈希，会话 Cookie、滑动有效期、节流与改密踢出设备', async t => {
  const app = fixture(t);
  const owner = await app.owner();
  assert.match(owner.cookie, /^nian_session=/);
  assert.match(owner.setCookie, /HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000/);
  assert.match(app.db.get('SELECT password_hash FROM users').password_hash, /^scrypt:[\da-f]{32}:[\da-f]{128}$/);
  assert.equal(app.db.get('SELECT token_hash FROM sessions').token_hash, SHA(owner.cookie.split('=')[1]));
  const unknown = await app.call('POST', '/api/auth/login', { body: { username: 'no-one', password: 'wrong' } });
  for (let i = 0; i < 4; i++) {
    const wrong = await app.call('POST', '/api/auth/login', { body: { username: ' OWNER@EXAMPLE.TEST ', password: 'wrong' } });
    assert.deepEqual([wrong.status, wrong.body], [401, { error: '账号或密码不正确' }]);
    assert.deepEqual([unknown.status, unknown.body], [wrong.status, wrong.body]);
  }
  const fifth = await app.call('POST', '/api/auth/login', { body: { username: owner.user.username, password: 'wrong' } });
  assert.equal(fifth.status, 429);
  const limited = await app.call('POST', '/api/auth/login', { body: { username: owner.user.username, password: PASSWORD } });
  assert.deepEqual([limited.status, limited.body.error], [429, '操作过于频繁，请 15 分钟后再试']);

  const trusted = createServer({ config: { ...app.config, trustProxy: true }, db: app.db, llm: app.llm });
  const next = async (route, body, cookie) => requestInProcess(trusted, route, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.4', ...(cookie && { cookie }) },
  });
  // 一次成功登录清零同一来源的失败记录。
  const loginBody = { username: owner.user.username, password: PASSWORD, remember: false };
  for (let i = 0; i < 4; i++) assert.equal((await next('/api/auth/login', { ...loginBody, password: 'wrong' })).status, 401);
  const browserLogin = await next('/api/auth/login', loginBody);
  assert.equal(browserLogin.status, 200);
  const transient = browserLogin.headers.get('set-cookie');
  assert.match(transient, /HttpOnly; SameSite=Lax; Path=\//);
  assert.doesNotMatch(transient, /Max-Age/);
  for (let i = 0; i < 4; i++) assert.equal((await next('/api/auth/login', { ...loginBody, password: 'wrong' })).status, 401);

  const transientHash = SHA(transient.split(';')[0].split('=')[1]);
  const short = app.db.get('SELECT id,created_at,expires_at FROM sessions WHERE token_hash=?', transientHash);
  assert.equal(Date.parse(short.expires_at) - Date.parse(short.created_at), 86400000);
  const long = app.db.get('SELECT id,created_at,expires_at FROM sessions WHERE token_hash=?', SHA(owner.cookie.split('=')[1]));
  assert.equal(Date.parse(long.expires_at) - Date.parse(long.created_at), 2592000000);
  const previous = new Date(Date.now() - 2 * 3600000).toISOString();
  app.db.run('UPDATE sessions SET last_seen_at=?,expires_at=? WHERE id=?', previous, new Date(Date.now() + 60000).toISOString(), long.id);
  const view = await owner.send('GET', '/api/auth/sessions');
  assert.match(view.setCookie, /Max-Age=2592000/);
  const current = view.body.sessions.find(s => s.current);
  assert.equal(current.id, long.id);
  assert.ok(current.lastSeenAt > previous);
  assert.ok(Date.parse(current.expiresAt) - Date.parse(current.lastSeenAt) === 2592000000);
  assert.doesNotMatch(JSON.stringify(view.body), /token_hash|password_hash/);
  assert.equal((await owner.send('PUT', '/api/auth/me', { displayName: '主人名字' })).body.user.displayName, '主人名字');
  assert.equal((await owner.send('POST', '/api/auth/password', { currentPassword: 'wrong', newPassword: 'new-password' })).status, 403);
  assert.deepEqual((await owner.send('POST', '/api/auth/password', { currentPassword: PASSWORD, newPassword: 'new-password' })).body,
    { ok: true, revokedOthers: 1 });
  assert.equal((await app.call('GET', '/api/state', { cookie: transient.split(';')[0] })).status, 401);
  assert.equal((await owner.send('GET', '/api/auth/me')).body.user.id, owner.user.id);
  const logout = await owner.send('POST', '/api/auth/logout', {});
  assert.equal(logout.setCookie, 'nian_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  assert.equal((await owner.send('POST', '/api/auth/logout', {})).status, 200);
  assert.equal((await owner.send('GET', '/api/state')).status, 401);
  assert.equal((await next('/api/auth/login', { ...loginBody, password: 'new-password' })).status, 200);
  assert.doesNotMatch(JSON.stringify(app.db.all('SELECT * FROM auth_audit_logs')), /new-password|wrong|nian_session=/);
  assert.deepEqual(new Set(app.db.all("SELECT detail FROM auth_audit_logs WHERE event='login_fail'").map(r => r.detail)), new Set(['bad_user', 'bad_pwd']));
});

test('邀请码只回显一次，注册原子扣减并处理重名、耗尽、吊销与过期', async t => {
  const app = fixture(t);
  const owner = await app.owner();
  for (const body of [{ maxUses: 0 }, { maxUses: 101 }, { expiresInDays: 0 }, { expiresInDays: 366 }]) {
    assert.equal((await owner.send('POST', '/api/admin/invites', body)).status, 400);
  }
  const invite = await app.invite(owner, { maxUses: 1, expiresInDays: 7, note: '周末测试' });
  assert.match(invite.code, /^NIAN-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(app.db.get('SELECT code_hash FROM invite_codes').code_hash, SHA(invite.code));
  const listed = (await owner.send('GET', '/api/admin/invites')).body.invites[0];
  assert.equal(listed.codePrefix, invite.code.slice(0, 9) + '...');
  assert.ok(!JSON.stringify(listed).includes(invite.code));
  assert.equal(listed.note, '周末测试');
  assert.equal((await app.call('GET', '/api/auth/status')).body.registrationEnabled, true);
  const register = (username, code = invite.code) => app.call('POST', '/api/auth/register', { body: {
    username, password: PASSWORD, inviteCode: code,
  } });
  assert.equal((await register(owner.user.username)).status, 409);
  assert.equal(app.db.get('SELECT used_count FROM invite_codes').used_count, 0);
  const concurrent = await Promise.all([register('invite-one', ' ' + invite.code.toLowerCase()), register('invite-two')]);
  assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 403]);
  const member = concurrent.find(r => r.status === 200);
  assert.equal(member.body.user.role, 'member');
  assert.equal((await register('used-up')).status, 403);
  assert.equal((await app.call('GET', '/api/auth/status')).body.registrationEnabled, false);
  assert.deepEqual((await app.call('GET', '/api/admin/invites', { cookie: member.cookie })).body, { error: '仅管理员可执行此操作' });
  const revoked = await app.invite(owner);
  assert.equal(revoked.expiresAt, null);
  assert.equal((await owner.send('POST', '/api/admin/invites/' + revoked.id + '/revoke', {})).status, 200);
  assert.equal((await register('after-revoked', revoked.code)).status, 403);
  const expired = await app.invite(owner, { expiresInDays: 1 });
  app.db.run('UPDATE invite_codes SET expires_at=? WHERE id=?', '2000-01-01', expired.id);
  assert.equal((await register('after-expired', expired.code)).status, 403);
  assert.equal((await owner.send('GET', '/api/admin/users')).body.users.length, 2);
});

test('停用账号立即吊销所有会话，管理员不可被停用，设备只能由本人下线', async t => {
  const app = fixture(t);
  const owner = await app.owner();
  const member = await app.member(owner);
  const login = await app.session('login', { username: member.user.username, password: PASSWORD });
  const sessions = (await member.send('GET', '/api/auth/sessions')).body.sessions;
  assert.equal(sessions.length, 2);
  assert.equal((await owner.send('DELETE', '/api/auth/sessions/' + sessions[0].id, {})).status, 404);
  assert.equal((await member.send('DELETE', '/api/auth/sessions/others', {})).body.sessions.length, 1);
  assert.equal((await login.send('GET', '/api/auth/me')).status, 401);
  const secondLogin = await app.session('login', { username: member.user.username, password: PASSWORD });
  const extraOwner = 'another-owner';
  app.db.run(`INSERT INTO users(id,username,role,password_hash,created_at)
    SELECT ?,?,'owner',password_hash,created_at FROM users WHERE id=?`, extraOwner, extraOwner, owner.user.id);
  const disable = (id, disabled = true) => owner.send('PUT', '/api/admin/users/' + id + '/status', { disabled });
  for (const id of [owner.user.id, extraOwner]) assert.equal((await disable(id)).status, 409);
  assert.equal((await disable(member.user.id)).body.user.disabled, true);
  for (const session of [member, secondLogin]) assert.equal((await session.send('GET', '/api/state')).status, 401);
  const blocked = await app.call('POST', '/api/auth/login', { body: { username: member.user.username, password: PASSWORD } });
  assert.deepEqual([blocked.status, blocked.body.error], [401, '账号或密码不正确']);
  assert.equal((await disable(member.user.id, false)).body.user.disabled, false);
  assert.equal((await member.send('GET', '/api/state')).status, 401);
  await app.session('login', { username: member.user.username, password: PASSWORD });
  const events = app.db.all('SELECT event FROM auth_audit_logs').map(r => r.event);
  for (const event of ['setup', 'invite_create', 'register', 'login_ok', 'revoke_session', 'user_status', 'login_fail']) assert.ok(events.includes(event), event);
});

test('远程监听要求显式开关和启用的主人，反代头只在可信时生效', async t => {
  const app = fixture(t);
  const remote = { ...app.config, host: '0.0.0.0' };
  assert.throws(() => validateBindSafety({ db: app.db, config: remote }), /PAIBAN_ALLOW_REMOTE=1/);
  assert.throws(() => validateBindSafety({ db: app.db, config: { ...remote, allowRemote: true } }), /请先在本机回环地址/);
  const spoof = { origin: 'https://proxy.example', 'x-forwarded-host': 'proxy.example', 'x-forwarded-proto': 'https' };
  assert.equal((await app.call('POST', '/api/auth/setup', { body: { username: 'owner', password: PASSWORD }, headers: spoof })).status, 403);
  const owner = await app.owner();
  assert.doesNotMatch(owner.setCookie, /Secure/);
  assert.doesNotThrow(() => validateBindSafety({ db: app.db, config: { ...remote, allowRemote: true } }));
  assert.throws(() => validateBindSafety({ db: app.db, config: remote }), /PAIBAN_ALLOW_REMOTE=1/);

  const config = { ...app.config, trustProxy: true, publicUrls: ['https://nian.example', 'https://second.example'] };
  const server = createServer({ db: app.db, config, llm: app.llm });
  const login = headers => requestInProcess(server, '/api/auth/login', {
    method: 'POST', body: JSON.stringify({ username: owner.user.username, password: PASSWORD }),
    headers: { 'content-type': 'application/json', ...headers },
  });
  for (const headers of [spoof, { origin: 'https://second.example' }, { referer: 'https://nian.example/login' }]) {
    const response = await login(headers);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie'), /; Secure$/);
  }
  assert.equal((await login({ ...spoof, origin: 'http://proxy.example' })).status, 403);
  assert.equal((await login({ ...spoof, 'content-type': 'text/plain' })).status, 415);
  app.db.run("UPDATE users SET disabled=1 WHERE role='owner'");
  assert.throws(() => validateBindSafety({ db: app.db, config: { ...remote, allowRemote: true } }), /请先在本机回环地址/);
});

const connection = (key, overrides = {}) => ({
  mode: 'byok', providerId: 'deepseek', apiKey: key, translateModel: 'writer', siftModel: 'sifter',
  refineModel: 'editor', learnModel: 'learner', ...overrides,
});
const subscription = { mode: 'subscription', providerId: 'openai', translateModel: 'gpt-model' };

async function useConnection(session, input) {
  const saved = await session.send('PUT', '/api/model-config/connections', input);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const active = await session.send('PUT', '/api/model-config/active', { id: saved.body.savedId });
  assert.equal(active.status, 200, JSON.stringify(active.body));
  return saved.body.savedId;
}

test('成员隔离宿主 CLI、环境和旧连接，个人 BYOK 只影响本人的活动实例', async t => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push([init.headers.Authorization, JSON.parse(init.body).model]);
    return Response.json({ choices: [{ message: { content: '{"ok":true,"say":"你好"}' } }] });
  };
  const app = fixture(t, { config: { llm: { provider: 'openai', apiKey: 'host-reserved-key',
    baseUrl: 'https://example.com/v1', translateModel: 'host-model' } }, ctx: { llmDeps: { fetchImpl } } });
  const owner = await app.owner();
  const member = await app.member(owner);
  const oldRoot = path.join(app.root, '.secrets');
  fs.mkdirSync(oldRoot, { recursive: true });
  fs.writeFileSync(path.join(oldRoot, 'llm.json'), JSON.stringify({ ...app.config.llm, apiKey: 'another-host-key' }));
  const cli = await owner.send('PUT', '/api/model-config/connections', subscription);
  assert.equal(cli.status, 200);
  assert.equal((await owner.send('PUT', '/api/model-config/active', { id: cli.body.savedId })).status, 200);
  const empty = await member.send('GET', '/api/model-config');
  assert.deepEqual([empty.body.connections, empty.body.subscriptionAdapters, empty.body.activeConnectionId], [[], [], null]);
  assert.equal((await member.send('GET', '/api/llm')).body.hasKey, false);
  assert.equal((await member.send('POST', '/api/run', {})).body.run.stage, 'wait_model');
  const forbidden = '仅系统主人账号可使用本机订阅连接，请添加自有 API 密钥';
  for (const [method, url, body] of [
    ['PUT', '/api/model-config/connections', subscription],
    ['POST', '/api/model-config/test', subscription],
    ['PUT', '/api/model-config/active', { mode: 'subscription', id: cli.body.savedId }],
    ['PUT', '/api/model-config/active', { id: cli.body.savedId }],
    ['PUT', '/api/llm', { provider: 'cli' }],
    ['POST', '/api/llm/test', { provider: 'cli' }],
  ]) {
    const failed = await member.send(method, url, body);
    assert.deepEqual([failed.status, failed.body.error], [403, forbidden], url);
  }
  assert.deepEqual(calls, []);
  const ownerConnection = await useConnection(owner, connection('owner-byok-test-key', { translateModel: 'owner-writer' }));
  const memberConnection = await useConnection(member, connection('member-byok-test-key', { translateModel: 'member-writer' }));
  const ownerFile = path.join(userSecretsRoot(app.config, owner.user.id), 'llm-connections.json');
  const memberFile = path.join(userSecretsRoot(app.config, member.user.id), 'llm-connections.json');
  const storedMember = JSON.parse(fs.readFileSync(memberFile, 'utf8'));
  assert.equal(storedMember.credentials[memberConnection].apiKey, 'member-byok-test-key');
  assert.equal(fs.statSync(memberFile).mode & 0o777, 0o600);
  assert.equal(JSON.parse(fs.readFileSync(ownerFile, 'utf8')).activeConnectionId, ownerConnection);
  assert.doesNotMatch(JSON.stringify(storedMember), /owner-byok|host-reserved|another-host|subscription-adapter/);
  assert.throws(() => userSecretsRoot(app.config, '../outside'), /用户目录标识无效/);
  assert.equal((await member.send('POST', '/api/llm/test', {})).body.ok, true);
  assert.equal((await owner.send('POST', '/api/llm/test', {})).body.ok, true);
  assert.equal((await member.send('PUT', '/api/model-config/active', { id: null })).status, 200);
  assert.equal((await member.send('POST', '/api/llm/test', {})).body.ok, false);
  assert.equal((await owner.send('POST', '/api/llm/test', {})).body.ok, true);
  assert.deepEqual(calls, [
    ['Bearer member-byok-test-key', 'member-writer'],
    ['Bearer owner-byok-test-key', 'owner-writer'],
    ['Bearer owner-byok-test-key', 'owner-writer'],
  ]);
  const exposed = await member.send('GET', '/api/model-config');
  assert.doesNotMatch(JSON.stringify(exposed.body), /member-byok-test-key|owner-byok-test-key|host-reserved-key/);
});

function modelTransport(calls) {
  return async (_url, init) => {
    const { model, messages } = JSON.parse(init.body);
    const key = init.headers.Authorization;
    const input = messages.at(-1).content;
    calls.push({ model, key, input });
    const marker = key.includes('owner') ? '主人独有' : '成员独有';
    let data;
    if (model === 'sifter') data = { shifts: [{ title: marker, shift: '之前需要很多人，现在一人可验证', who: '个人',
      kind: '作品', items: [1, 2, 3, 4] }], ignored: [] };
    if (model === 'writer') data = { cards: [cardDraft('S1', { title: marker, signals: [1, 2, 3, 4] })], skipped: [], waitChecks: [], emptyNote: '' };
    if (model === 'editor') data = { reply: marker, draftPatch: {} };
    if (model === 'learner') {
      const evidence = Object.keys(JSON.parse(input).evidence).find(id => id.startsWith('decision:'));
      data = { discoveries: [{ targetType: 'dimension', dimId: 'health', appendAbout: marker, text: marker, evidenceIds: [evidence] }] };
    }
    assert.ok(data, model);
    return Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] });
  };
}

test('两个账号贯穿建档、信号、日批、拍板、改卡、跟进、推送与导出的数据隔离', async t => {
  const calls = [];
  const pushes = [];
  const fetchImpl = async raw => {
    const url = new URL(raw);
    if (url.hostname === 'sctapi.ftqq.com') { pushes.push(url.pathname); return Response.json({ code: 0 }); }
    if (['owner-rss.example', 'member-rss.example'].includes(url.hostname)) {
      return new Response(`<rss><channel><item><guid>same-id</guid><title>${url.hostname} 的私有信号</title>
        <link>https://shared.example/reference</link></item></channel></rss>`);
    }
    if (url.hostname === 'aihot.news') return Response.json({ items: [] });
    throw new Error('意外外部请求');
  };
  const app = fixture(t, { ctx: { fetchImpl, llmDeps: { fetchImpl: modelTransport(calls) } } });
  const owner = await app.owner();
  const member = await app.member(owner);
  fs.writeFileSync(path.join(app.root, 'profile.seed.json'), JSON.stringify({ goals: ['主人宿主种子'], hours: 13 }));
  assert.deepEqual((await member.send('GET', '/api/state')).body.profile.goals, []);
  const prepare = async (session, label, key, host, sendKey) => {
    const send = session.send;
    const fresh = await send('GET', '/api/me');
    assert.deepEqual(fresh.body.dimensions.map(d => d.id).sort(), ['career', 'efficiency', 'finance', 'growth', 'health', 'interest', 'other']);
    // 老的宿主种子对 owner 仍可见，成员的七个维度始终从空白开始。
    if (session.user.role === 'member') assert.ok(fresh.body.dimensions.every(d => !d.lit));
    assert.equal((await send('PUT', '/api/profile', { confirmed: true, goals: [label + '目标'], hours: 8 })).status, 200);
    assert.equal((await send('PUT', '/api/me/dimensions/career', { about: label + '资料', goals: [label + '职业'], summary: label })).status, 200);
    assert.equal((await send('PUT', '/api/settings', { theme: session.user.role === 'owner' ? 'dark' : 'system', serverchanKey: sendKey })).status, 200);
    const source = (await send('POST', '/api/sources', { text: 'https://' + host + '/feed', userId: 'external-user-id' })).body.sources.find(s => !s.builtin);
    assert.ok(source?.id);
    assert.equal((await send('POST', '/api/drops', { text: label + '随手记材料' })).status, 200);
    await useConnection(session, connection(key));
    return source.id;
  };
  const ownerKey = 'SCT_owner_push_123456';
  const memberKey = 'SCT_member_push_987654';
  const ownerSource = await prepare(owner, '主人独有', 'owner-model-key', 'owner-rss.example', ownerKey);
  const memberSource = await prepare(member, '成员独有', 'member-model-key', 'member-rss.example', memberKey);
  assert.equal((await owner.send('POST', '/api/sources/aihot/toggle', {})).body.sources.find(s => s.id === 'aihot').on, true);
  assert.equal((await member.send('GET', '/api/state')).body.sources.find(s => s.id === 'aihot').on, false);
  seedItems(app.db, DAY, [item(1), item(2)]);
  const daily = await Promise.all([owner, member].map(session => session.send('POST', '/api/run', { userId: 'ignored' })));
  for (const out of daily) {
    assert.equal(out.status, 200, JSON.stringify(out.body));
    assert.equal(out.body.run.stage, 'done', out.body.run.error);
    assert.equal(out.body.cards.length, 1);
  }
  const [ownerCard, memberCard] = daily.map(out => out.body.cards[0]);
  assert.notEqual(ownerCard.id, memberCard.id);
  assert.equal(ownerCard.title, '主人独有');
  assert.equal(memberCard.title, '成员独有');
  assert.equal(app.db.all('SELECT rank FROM cards').every(r => r.rank === 1), true);
  const flows = [];
  for (const [session, card, marker] of [[owner, ownerCard, '主人独有'], [member, memberCard, '成员独有']]) {
    const send = session.send;
    assert.equal((await send('POST', '/api/cards/' + card.id + '/refine', { message: marker + '改卡' })).body.round, 1);
    assert.equal((await send('POST', '/api/cards/' + card.id + '/forge', {})).body.card.blueprint.serial, '#NIAN-001');
    const decided = await send('POST', '/api/cards/' + card.id + '/decide', { v: 'try' });
    assert.equal(decided.status, 200, JSON.stringify(decided.body));
    const trial = decided.body.follow.trials[0];
    const done = await send('POST', '/api/trials/' + trial.id + '/result', { r: 'go' });
    assert.equal(done.body.follow.works[0].serial, '#01');
    const wish = await send('POST', '/api/waits/wish', { title: marker + '守候', waitFor: marker + '证据', missingItems: [marker + '证据'] });
    assert.equal(wish.status, 200, JSON.stringify(wish.body));
    const dialog = await send('POST', '/api/me/dialog', { mode: 'dimension', dimId: 'growth' });
    assert.equal(dialog.status, 200, JSON.stringify(dialog.body));
    const learned = await send('POST', '/api/learn/summarize', {});
    assert.equal(learned.status, 200, JSON.stringify(learned.body));
    assert.equal(learned.body.proposals.length, 1);
    const push = await send('POST', '/api/push/test', {});
    assert.equal(push.body.results[0].ok, true);
    flows.push({ trial, wait: wish.body.wait, work: done.body.follow.works[0],
      dialog: dialog.body.session.id, discovery: learned.body.proposals[0].id });
  }
  assert.deepEqual(pushes, ['/' + ownerKey + '.send', '/' + memberKey + '.send']);
  assert.notEqual(flows[0].trial.id, flows[1].trial.id);
  assert.notEqual(flows[0].wait.id, flows[1].wait.id);
  for (const index of [0, 1]) {
    const [actor, target] = index === 0 ? [owner, member] : [member, owner];
    const otherCard = index === 0 ? memberCard : ownerCard;
    const otherSource = index === 0 ? memberSource : ownerSource;
    const { trial, wait, work, dialog, discovery } = flows[1 - index];
    const privateItem = app.db.get('SELECT id FROM items WHERE source_id=?', otherSource).id;
    for (const [method, url, body] of [
      ['POST', '/api/cards/' + otherCard.id + '/decide', { v: 'pass' }],
      ['POST', '/api/cards/' + otherCard.id + '/refine', { message: '外部改卡' }],
      ['POST', '/api/cards/' + otherCard.id + '/forge', {}],
      ['GET', '/api/follow/export/card/' + otherCard.id],
      ['POST', '/api/follow/export/card/' + otherCard.id + '/launch', {}],
      ['GET', '/api/follow/items/trial/' + trial.id],
      ['POST', '/api/trials/' + trial.id + '/step', { i: 0, done: true }],
      ['POST', '/api/trials/' + trial.id + '/result', { r: 'stop' }],
      ['GET', '/api/follow/items/wait/' + wait.id],
      ['POST', '/api/waits/' + wait.id + '/drop', {}],
      ['GET', '/api/follow/items/ledger/' + work.id],
      ['POST', '/api/sources/' + otherSource + '/toggle', {}],
      ['DELETE', '/api/sources/' + otherSource, {}],
      ['GET', '/api/signals/shifts/' + otherCard.shiftId],
      ['POST', '/api/signals/items/' + encodeURIComponent(privateItem) + '/rescue', {}],
      ['POST', '/api/me/dialog', { mode: 'dimension', dimId: 'growth', sessionId: dialog }],
      ['POST', '/api/learn/' + discovery + '/confirm', {}],
    ]) assert.equal((await actor.send(method, url, body)).status, 404, url);
    const asText = async url => JSON.stringify((await actor.send('GET', url + '?userId=' + target.user.id)).body);
    const otherLabel = index === 0 ? '成员独有' : '主人独有';
    for (const route of ['/api/state', '/api/settings/export', '/api/signals/items', '/api/signals/shifts']) {
      const data = await asText(route);
      assert.ok(!data.includes(otherLabel), route);
      assert.ok(!data.includes(otherCard.id), route);
      assert.ok(!data.includes(otherSource), route);
      assert.ok(!data.includes(ownerKey) && !data.includes(memberKey), route);
    }
    const exported = (await actor.send('GET', '/api/settings/export')).body;
    for (const key of ['cards', 'trials', 'waits', 'drops', 'ledger', 'cardChats', 'pushes', 'runs', 'dialogs', 'discoveries']) assert.equal(exported[key].length, 1, key);
    assert.equal(exported.me.dimensions.length, 7);
    assert.equal(exported.settings.theme, index === 0 ? 'dark' : 'system');
    const file = path.join(userSecretsRoot(app.config, actor.user.id), 'push.json');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).serverchanKey, index === 0 ? ownerKey : memberKey);
  }

  const publicItem = 'aihot:e1';
  assert.equal((await owner.send('POST', '/api/signals/items/' + encodeURIComponent(publicItem) + '/rescue', {})).status, 200);
  assert.equal((await owner.send('GET', '/api/signals/items')).body.items.find(it => it.id === publicItem).rescued, true);
  assert.equal((await member.send('GET', '/api/signals/items')).body.items.find(it => it.id === publicItem).rescued, false);
  for (const { key, input } of calls) assert.ok(!input.includes(key.includes('owner') ? '成员独有' : '主人独有'));
  assert.equal(app.db.get('SELECT count(*) AS n FROM me_dimensions').n, 14);
  assert.equal(app.db.get('SELECT count(DISTINCT user_id) AS n FROM card_chats').n, 2);
});

test('调度器共享抓取一次，各账号按设置时间运行，未接模型的成员停在等模型', async t => {
  let now = new Date(`${DAY}T07:20:00Z`);
  const calls = [];
  let grabs = 0;
  const fetchImpl = async url => {
    assert.equal(new URL(url).hostname, 'aihot.news');
    grabs += 1;
    return Response.json({ items: [] });
  };
  const app = fixture(t, { ctx: { fetchImpl, llmDeps: { fetchImpl: modelTransport(calls) } } });
  const owner = await app.owner();
  const member = await app.member(owner);
  const inactive = await app.member(owner, 'member-disabled');
  await owner.send('PUT', '/api/admin/users/' + inactive.user.id + '/status', { disabled: true });
  for (const [session, pushTime] of [[owner, '08:00'], [member, '08:01']]) {
    await session.send('PUT', '/api/profile', { confirmed: true, goals: ['做样机'], hours: 4 });
    await session.send('PUT', '/api/settings', { pushTime });
  }
  // 调度器应抓住由其他用户启用而公共默认关闭的源。
  await member.send('POST', '/api/sources/aihot/toggle', {});
  await useConnection(owner, connection('owner-own-model'));
  seedItems(app.db, DAY, [item(1)]);
  const done = Promise.withResolvers();
  const scheduler = startScheduler({ db: app.db, config: app.config, llm: app.llm, ctx: { fetchImpl },
    now: () => now, log: msg => { if (msg === DAY + '：done') done.resolve(); } });
  t.after(scheduler.stop);
  await done.promise;
  assert.equal(app.db.get('SELECT count(*) AS n FROM user_runs').n, 1);
  now = new Date(`${DAY}T07:21:00Z`);
  await scheduler.tick();
  assert.deepEqual(app.db.all('SELECT user_id,stage FROM user_runs ORDER BY stage').map(r => [r.user_id, r.stage]),
    [[owner.user.id, 'done'], [member.user.id, 'wait_model']]);
  assert.equal(grabs, 1);
  assert.deepEqual(calls.map(c => c.key), ['Bearer owner-own-model', 'Bearer owner-own-model']);
  assert.equal(app.db.get('SELECT count(*) AS n FROM items WHERE owner_user_id IS NULL').n, 1);
  assert.equal(app.db.get('SELECT count(*) AS n FROM cards WHERE user_id=?', member.user.id).n, 0);
  await useConnection(member, connection('member-own-model'));
  now = new Date(`${DAY}T07:22:00Z`);
  await scheduler.tick();
  assert.equal(app.db.get('SELECT stage FROM user_runs WHERE user_id=?', member.user.id).stage, 'done');
  assert.equal(grabs, 1);
  assert.deepEqual(calls.map(c => c.key), ['Bearer owner-own-model', 'Bearer owner-own-model', 'Bearer member-own-model', 'Bearer member-own-model']);
});

test('旧凭据暂存失败时旧库和原文件可再次认领', async t => {
  const app = fixture(t, { legacy: oldStore });
  const root = path.join(app.root, '.secrets');
  const push = path.join(root, 'push.json');
  const original = fs.readFileSync(push);
  fs.renameSync(push, push + '.saved');
  fs.mkdirSync(push);
  const setup = () => app.call('POST', '/api/auth/setup', { body: { username: 'owner', password: PASSWORD } });
  assert.equal((await setup()).status, 500);
  assert.equal(app.db.get('SELECT count(*) AS n FROM users').n, 0);
  assert.equal(app.db.get('SELECT count(*) AS n FROM sessions').n, 0);
  assert.equal(app.db.get('SELECT user_id FROM cards').user_id, LEGACY_USER);
  assert.equal((await app.call('GET', '/api/auth/status')).body.setupRequired, true);
  for (const dir of fs.readdirSync(path.join(root, 'users'))) {
    assert.deepEqual(fs.readdirSync(path.join(root, 'users', dir)), []);
  }
  fs.rmdirSync(push);
  fs.renameSync(push + '.saved', push);
  const retried = await setup();
  assert.equal(retried.status, 200, JSON.stringify(retried.body));
  assert.deepEqual(fs.readFileSync(path.join(userSecretsRoot(app.config, retried.body.user.id), 'push.json')), original);
});

test('命令行默认选启用的主人，支持用账号或 ID 指定成员', async t => {
  const app = fixture(t);
  const entry = fileURLToPath(new URL('../server/cli.js', import.meta.url));
  const run = (...opts) => spawnSync(process.execPath, [entry, 'status', '--day', DAY, ...opts], {
    encoding: 'utf8', timeout: 5000, env: { ...process.env, PAIBAN_DATA_DIR: app.root },
  });
  const empty = run();
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /初始化管理员账号/);
  const owner = await app.owner();
  const member = await app.member(owner);
  for (const [user, note, model] of [[owner.user, '主人日批', '主人私人模型'], [member.user, '成员日批', '成员私人模型']]) {
    const stats = { siftPrivate: { usage: { input: 12, output: 5 }, model } };
    app.db.run("INSERT INTO user_runs(user_id,day,stage,started_at,note,stats) VALUES(?,?,'done',?,?,?)", user.id, DAY, NOW, note, JSON.stringify(stats));
  }
  const ownerStatus = run().stdout;
  assert.match(ownerStatus, /主人日批/);
  assert.match(ownerStatus, /siftPrivate：输入 12 token，输出 5 token（主人私人模型）/);
  assert.doesNotMatch(ownerStatus, /成员私人模型/);
  for (const user of [member.user.id, member.user.username]) {
    const memberStatus = run('--user', user).stdout;
    assert.match(memberStatus, /成员日批/);
    assert.match(memberStatus, /siftPrivate：输入 12 token，输出 5 token（成员私人模型）/);
    assert.doesNotMatch(memberStatus, /主人私人模型/);
  }
  await owner.send('PUT', '/api/admin/users/' + member.user.id + '/status', { disabled: true });
  assert.equal(run('--user', member.user.username).status, 1);
});
