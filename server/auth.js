import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { requestHost, requestProtocol } from './config.js';
import { claimLegacy, hasPendingLegacy, seedDimensions } from './db.js';
import { UserError } from './follow.js';
import { LEGACY_SECRETS, prepareSecretsDir, secretsRoot } from './secrets.js';
import { createAuthProof } from './auth-proof.js';

const derive = promisify(scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1 };
const hash = value => createHash('sha256').update(value).digest('hex');
const DAY = 86400000;
const WINDOW = 15 * 60 * 1000;
const TTL = 30 * DAY;
const COOKIE = 'nian_session';
const LEGACY_SECRET_CLEANUP = 'legacy_secret_cleanup';
const activeSession = 'revoked_at IS NULL AND expires_at>?';
const authError = '账号或密码不正确';
const rateLimitError = () => new UserError('操作过于频繁，请 15 分钟后再试', 429);
const busyError = () => new UserError('尝试过于频繁，请稍后再试', 429);
const dummy = `scrypt:${randomBytes(16).toString('hex')}:${randomBytes(64).toString('hex')}`;
// 默认 libuv 池有四个线程，给其他工作留一个。
const MAX_HASHES = 3;
const MAX_WAITING_HASHES = 8;
const waitingHashes = [];
let activeHashes = 0;

async function derivePassword(password, salt, beforeHash) {
  if (activeHashes < MAX_HASHES) activeHashes += 1;
  else {
    if (waitingHashes.length >= MAX_WAITING_HASHES) throw busyError();
    await new Promise(resolve => waitingHashes.push(resolve));
  }
  try {
    beforeHash?.();
    return await derive(password, salt, 64, SCRYPT);
  } finally {
    const next = waitingHashes.shift();
    if (next) next();
    else activeHashes -= 1;
  }
}

const usernameOf = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const length = value => [...value].length;

function displayName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (length(name) < 1 || length(name) > 40) throw new UserError('显示名称须为 1 到 40 字');
  return name;
}

function passwordInput(value) {
  if (typeof value !== 'string' || value.length > 256 || length(value) < 8 || length(value) > 128 || !value.trim()) {
    throw new UserError('密码须为 8 到 128 字，且不能全为空白');
  }
  return value;
}

function accountInput(body) {
  const username = usernameOf(body.username);
  if (!/^[a-z0-9][a-z0-9._@+-]{2,63}$/.test(username)) throw new UserError('请输入 3 到 64 位的用户名或邮箱');
  return { username, name: body.displayName === undefined ? username.slice(0, 40) : displayName(body.displayName), password: passwordInput(body.password) };
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derivePassword(password, salt);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

async function matches(password, stored = dummy, beforeHash) {
  if (typeof password !== 'string' || password.length > 256) password = '';
  if (!/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const [, salt, key] = stored.split(':');
  return timingSafeEqual(await derivePassword(password, Buffer.from(salt, 'hex'), beforeHash), Buffer.from(key, 'hex'));
}

const publicUser = row => ({ id: row.id, username: row.username, displayName: row.display_name, role: row.role });
const account = row => ({ ...publicUser(row), createdAt: row.created_at, lastLoginAt: row.last_login_at });
const adminUser = row => ({ ...account(row), disabled: Boolean(row.disabled) });

export function clientIp(req, config) {
  return (config.trustProxy ? req.headers['x-forwarded-for']?.split(',').at(-1)?.trim() : '') || req.socket?.remoteAddress || '';
}

function cookie(ctx, config, token, maxAge) {
  const { req, setCookie } = ctx;
  const origin = req.headers.origin ?? req.headers.referer;
  const secure = requestProtocol(req, config) === 'https'
    || [config.publicUrl, ...(config.publicUrls ?? [])].some(value => {
      if (!URL.canParse(value)) return false;
      const publicUrl = new URL(value);
      const host = requestHost(req, config);
      return publicUrl.protocol === 'https:' && (origin === undefined && host === publicUrl.host
        || URL.canParse(origin) && new URL(origin).origin === publicUrl.origin);
    });
  setCookie(`${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/${maxAge === undefined ? '' : `; Max-Age=${maxAge}`}${secure ? '; Secure' : ''}`);
}

function tokenOf(req) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const pair = part.trim();
    if (pair.startsWith(`${COOKIE}=`)) {
      const token = pair.slice(COOKIE.length + 1);
      return /^[\w-]{43}$/.test(token) ? token : null;
    }
  }
  return null;
}

export function resolveSession(db, config, ctx, { touch = true } = {}) {
  const token = tokenOf(ctx.req);
  if (!token) return null;
  const now = new Date();
  const at = now.toISOString();
  const row = db.get(`SELECT u.*,s.id AS session_id,s.remember,s.last_seen_at
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.disabled=0`, hash(token), at);
  if (!row) return null;
  if (touch && now - new Date(row.last_seen_at) >= 3600000) {
    const expiry = new Date(+now + TTL).toISOString();
    db.run(`UPDATE sessions SET last_seen_at=?,expires_at=CASE WHEN remember=1 THEN ? ELSE expires_at END
      WHERE id=? AND ${activeSession}`, at, expiry, row.session_id, at);
    if (row.remember) cookie(ctx, config, token, TTL / 1000);
  }
  return { user: publicUser(row), sessionId: row.session_id };
}

function createSession(db, config, ctx, userId, remember, now) {
  const token = randomBytes(32).toString('base64url');
  const duration = remember ? TTL : DAY;
  db.run(`INSERT INTO sessions(id,user_id,token_hash,user_agent,ip,created_at,last_seen_at,expires_at,remember)
    VALUES (?,?,?,?,?,?,?,?,?)`, randomUUID(), userId, hash(token), (ctx.req.headers['user-agent'] ?? '').slice(0, 500),
  clientIp(ctx.req, config), now.toISOString(), now.toISOString(), new Date(+now + duration).toISOString(), Number(remember));
  return () => cookie(ctx, config, token, remember ? TTL / 1000 : undefined);
}

export function hasLegacyData(db, config) {
  return hasPendingLegacy(db) || LEGACY_SECRETS.some(name => fs.existsSync(path.join(config.root, '.secrets', name)));
}

const fileIdentity = stat => [stat.dev, stat.ino, stat.size, stat.mtimeMs].join(':');

function stageLegacySecrets(config, userId, copies) {
  const dir = secretsRoot(config, { id: userId });
  const root = secretsRoot(config, null);
  for (const name of LEGACY_SECRETS) {
    const source = path.join(root, name);
    const target = path.join(dir, name);
    const stat = fs.lstatSync(source, { throwIfNoEntry: false });
    if (!stat || fs.existsSync(target)) continue;
    if (!stat.isFile()) throw new Error('旧凭据文件无效');
    prepareSecretsDir(path.dirname(dir));
    prepareSecretsDir(dir);
    const fd = fs.openSync(target, 'wx', 0o600);
    copies.push({ name, target, identity: fileIdentity(stat) });
    try {
      fs.writeFileSync(fd, fs.readFileSync(source));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }
}

function finishLegacySecrets(db, config) {
  const system = db.systemDb();
  const files = system.kvGet(LEGACY_SECRET_CLEANUP);
  if (!files) return;
  const pending = files.filter(({ name, identity }) => {
    if (!LEGACY_SECRETS.includes(name)) return false;
    try {
      const source = path.join(secretsRoot(config, null), name);
      const stat = fs.lstatSync(source, { throwIfNoEntry: false });
      if (stat?.isFile() && fileIdentity(stat) === identity) fs.unlinkSync(source);
      return false;
    } catch {
      return true;
    }
  });
  if (pending.length) system.kvSet(LEGACY_SECRET_CLEANUP, pending);
  else system.kvDelete(LEGACY_SECRET_CLEANUP);
}

function addUser(db, id, username, name, role, passwordHash, at) {
  if (db.get('SELECT 1 FROM users WHERE username=?', username)) throw new UserError('这个账号名已存在', 409);
  db.run('INSERT INTO users(id,username,display_name,role,password_hash,created_at) VALUES (?,?,?,?,?,?)',
    id, username, name, role, passwordHash, at);
}

function auditAdmin(db, userId, username, event, at) {
  db.run('INSERT INTO auth_audit_logs(user_id,username,event,created_at) VALUES (?,?,?,?)', userId, username, event, at);
}

// 这两个操作只由持有实例本地文件权限的运维命令调用。
export async function createAdmin(db, config, input) {
  finishLegacySecrets(db, config);
  const { username, name, password } = accountInput(input);
  const passwordHash = await hashPassword(password);
  const id = randomUUID();
  const at = new Date().toISOString();
  const copies = [];
  let result;
  try {
    result = db.tx(() => {
      const firstAdmin = !db.get("SELECT 1 FROM users WHERE role='owner' LIMIT 1");
      addUser(db, id, username, name, 'owner', passwordHash, at);
      const migratedLegacy = firstAdmin && hasLegacyData(db, config);
      if (migratedLegacy) {
        claimLegacy(db, id);
        stageLegacySecrets(config, id, copies);
        if (copies.length) db.systemDb().kvSet(LEGACY_SECRET_CLEANUP, copies.map(({ name, identity }) => ({ name, identity })));
      }
      seedDimensions(db.forUser(id));
      auditAdmin(db, id, username, 'admin_create', at);
      return { user: publicUser(db.get('SELECT * FROM users WHERE id=?', id)), migratedLegacy };
    });
  } catch (err) {
    for (const { target } of copies) fs.rmSync(target, { force: true });
    throw err;
  }
  finishLegacySecrets(db, config);
  return result;
}

export async function createMember(db, input) {
  const { username, name, password } = accountInput(input);
  const passwordHash = await hashPassword(password);
  const id = randomUUID();
  const at = new Date().toISOString();
  return db.tx(() => {
    addUser(db, id, username, name, 'member', passwordHash, at);
    seedDimensions(db.forUser(id));
    auditAdmin(db, id, username, 'member_create', at);
    return publicUser(db.get('SELECT * FROM users WHERE id=?', id));
  });
}

export function grantAdmin(db, accountName) {
  const username = usernameOf(accountName);
  const at = new Date().toISOString();
  return db.tx(() => {
    const user = db.get('SELECT * FROM users WHERE username=? AND disabled=0', username);
    if (!user) throw new UserError('找不到指定的启用账号', 404);
    if (user.role === 'owner') return;
    db.run("UPDATE users SET role='owner' WHERE id=?", user.id);
    db.run(`UPDATE sessions SET revoked_at=? WHERE user_id=? AND ${activeSession}`, at, user.id, at);
    auditAdmin(db, user.id, username, 'admin_grant', at);
  });
}

export const isPublicAuth = (method, pathname) => method === 'GET' && pathname === '/api/auth/status'
  || method === 'POST' && ['/api/auth/login', '/api/auth/register', '/api/auth/logout', '/api/auth/challenge'].includes(pathname);

/** 15 分钟滑动窗口的失败计数：check 超限即抛 429，fail 记一次并返回是否已到上限。 */
export function createFailureLimiter() {
  const failures = new Map();
  let sweepAt = 0;
  const clearExpired = (now) => {
    if (now < sweepAt) return;
    sweepAt = now + WINDOW;
    for (const [key, times] of failures) if (times.at(-1) <= now - WINDOW) failures.delete(key);
  };
  const check = (key, now, limit = 5) => {
    clearExpired(now);
    const times = (failures.get(key) ?? []).filter(at => at > now - WINDOW);
    if (times.length >= limit) throw rateLimitError();
    return times;
  };
  const fail = (key, now, limit = 5) => {
    const times = [...check(key, now, limit), now];
    failures.delete(key);
    if (failures.size >= 10000) failures.delete(failures.keys().next().value);
    failures.set(key, times);
    return times.length >= limit;
  };
  return { check, fail, clear: key => failures.delete(key) };
}

export function createAuth({ db, config }) {
  finishLegacySecrets(db, config);
  const { check: checkFailures, fail, clear: clearFailures } = createFailureLimiter();
  const attempts = new Map();
  const withAttempt = async (limits, work) => {
    for (const [key, limit] of limits) if ((attempts.get(key) || 0) >= limit) throw busyError();
    for (const [key] of limits) attempts.set(key, (attempts.get(key) || 0) + 1);
    try {
      return await work();
    } finally {
      for (const [key] of limits) {
        const remaining = attempts.get(key) - 1;
        if (remaining) attempts.set(key, remaining);
        else attempts.delete(key);
      }
    }
  };
  const authProof = config.requireAuthProof ? createAuthProof() : null;

  const users = () => db.all('SELECT * FROM users ORDER BY created_at,id').map(adminUser);
  const byId = id => db.get('SELECT * FROM users WHERE id=?', id);
  const revokeOthers = (userId, sessionId, at) => Number(db.run(
    `UPDATE sessions SET revoked_at=? WHERE user_id=? AND id<>? AND ${activeSession}`, at, userId, sessionId, at).changes);

  return async function auth(method, pathname, body, ctx) {
    const { user, sessionId } = ctx;
    const now = new Date();
    const at = now.toISOString();
    const ip = clientIp(ctx.req, config);
    const audit = (event, row = user, detail = '', username = row?.username ?? '') => db.run(
      'INSERT INTO auth_audit_logs(user_id,username,event,ip,detail,created_at) VALUES (?,?,?,?,?,?)',
      row?.id ?? null, username, event, ip, detail, at);
    const sessions = () => db.all(`SELECT id,user_agent,ip,created_at,last_seen_at,expires_at
      FROM sessions WHERE user_id=? AND ${activeSession} ORDER BY last_seen_at DESC,id`, user.id, at).map(row => ({
      id: row.id, current: row.id === sessionId, userAgent: row.user_agent, ip: row.ip,
      createdAt: row.created_at, lastSeenAt: row.last_seen_at, expiresAt: row.expires_at,
    }));

    switch (`${method} ${pathname}`) {
      case 'GET /api/auth/status':
        return {
          authenticated: Boolean(user), allowRemote: Boolean(config.allowRemote), user: user ?? null,
          ...(config.registrationOpen === false && { registrationOpen: false }),
          ...(authProof && { authProofRequired: true }),
        };
      case 'POST /api/auth/challenge': {
        if (!authProof) throw new UserError('此实例未启用安全验证', 404);
        const { action } = body;
        if (action !== 'login' && action !== 'register') throw new UserError('未知的验证用途', 400);
        if (action === 'register' && config.registrationOpen === false) throw new UserError('预发暂由管理员开通账号', 403);
        fail(JSON.stringify(['challenge', ip]), +now, 80);
        return authProof.issue(ip, action, +now);
      }
      case 'POST /api/auth/login': {
        const username = usernameOf(body.username).slice(0, 128);
        const key = JSON.stringify(['login', ip, username]);
        const ipKey = JSON.stringify(['login-ip', ip]);
        const checkLogin = () => checkFailures(key, Date.now());
        checkLogin();
        return withAttempt([[key, 1], [ipKey, 2]], async () => {
          if (authProof) await authProof.consume(ip, 'login', body.authProof, +now);
          const candidate = db.get('SELECT * FROM users WHERE username=?', username);
          const valid = await matches(body.password, candidate?.password_hash, checkLogin);
          const login = db.tx(() => {
            const row = candidate && byId(candidate.id);
            if (!row || row.disabled || !valid || candidate.password_hash !== row.password_hash) {
              const limited = fail(key, Date.now());
              audit('login_fail', row ?? null, !row ? 'bad_user' : row.disabled ? 'disabled' : 'bad_pwd', username);
              return { limited };
            }
            db.run('UPDATE users SET last_login_at=? WHERE id=?', at, row.id);
            audit('login_ok', row);
            return { row, setSession: createSession(db, config, ctx, row.id, body.remember !== false, now) };
          });
          if (login.limited) throw rateLimitError();
          if (!login.row) throw new UserError(authError, 401);
          clearFailures(key);
          login.setSession();
          return { ok: true, user: publicUser(login.row) };
        });
      }
      case 'POST /api/auth/register': {
        if (config.registrationOpen === false) throw new UserError('预发暂由管理员开通账号', 403);
        const { username, name, password } = accountInput(body);
        const key = JSON.stringify(['register', ip]);
        checkFailures(key, +now);
        if (authProof) await authProof.consume(ip, 'register', body.authProof, +now);
        fail(key, Date.now());
        const passwordHash = await hashPassword(password);
        const id = randomUUID();
        const setSession = db.tx(() => {
          addUser(db, id, username, name, 'member', passwordHash, at);
          db.run('UPDATE users SET last_login_at=? WHERE id=?', at, id);
          seedDimensions(db.forUser(id));
          audit('register', byId(id));
          return createSession(db, config, ctx, id, body.remember !== false, now);
        });
        setSession();
        return { ok: true, user: publicUser(byId(id)) };
      }
      case 'POST /api/auth/logout': {
        if (sessionId) db.tx(() => {
          db.run('UPDATE sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL', at, sessionId);
          audit('logout');
        });
        cookie(ctx, config, '', 0);
        return { ok: true };
      }
      case 'GET /api/auth/me':
        return { user: account(byId(user.id)) };
      case 'PUT /api/auth/me':
        db.run('UPDATE users SET display_name=? WHERE id=?', displayName(body.displayName), user.id);
        return { user: account(byId(user.id)) };
      case 'POST /api/auth/password': {
        const key = JSON.stringify(['password', ip, user.id]);
        checkFailures(key, +now);
        return withAttempt([[key, 1]], async () => {
          const current = byId(user.id).password_hash;
          if (!await matches(body.currentPassword, current)) {
            if (fail(key, Date.now())) throw rateLimitError();
            throw new UserError('当前密码不正确', 403);
          }
          const next = await hashPassword(passwordInput(body.newPassword));
          const result = db.tx(() => {
            const t = new Date().toISOString();
            const updated = db.run(`UPDATE users SET password_hash=? WHERE id=? AND password_hash=? AND disabled=0
              AND EXISTS (SELECT 1 FROM sessions WHERE id=? AND user_id=users.id AND ${activeSession})`, next, user.id, current, sessionId, t);
            if (!updated.changes) throw new UserError('登录状态或密码已变更，请重试', 403);
            const revoked = revokeOthers(user.id, sessionId, t);
            audit('pwd_change');
            return { ok: true, revokedOthers: revoked };
          });
          clearFailures(key);
          return result;
        });
      }
      case 'GET /api/auth/sessions':
        return { sessions: sessions() };
      case 'GET /api/admin/users':
        return { users: users() };
    }

    const device = pathname.match(/^\/api\/auth\/sessions\/([\w-]+)$/);
    if (method === 'DELETE' && device) return db.tx(() => {
      const [, id] = device;
      if (id === 'others') revokeOthers(user.id, sessionId, at);
      else {
        const revoked = db.run('UPDATE sessions SET revoked_at=COALESCE(revoked_at,?) WHERE id=? AND user_id=?', at, id, user.id);
        if (!revoked.changes) throw new UserError('没有这个会话', 404);
        if (id === sessionId) cookie(ctx, config, '', 0);
      }
      audit('revoke_session', user, id);
      return { ok: true, sessions: sessions() };
    });
    const member = pathname.match(/^\/api\/admin\/users\/([\w-]+)\/status$/);
    if (method === 'PUT' && member) return db.tx(() => {
      if (typeof body.disabled !== 'boolean') throw new UserError('账号状态须为布尔值');
      const row = byId(member[1]);
      if (!row) throw new UserError('没有这个账号', 404);
      if (body.disabled && (row.id === user.id || row.role === 'owner')) throw new UserError('不能停用管理员账号', 409);
      db.run('UPDATE users SET disabled=? WHERE id=?', Number(body.disabled), row.id);
      if (body.disabled) db.run(`UPDATE sessions SET revoked_at=? WHERE user_id=? AND ${activeSession}`, at, row.id, at);
      audit('user_status', user, `${row.id}:${body.disabled ? 'disabled' : 'enabled'}`);
      return { user: adminUser(byId(row.id)), users: users() };
    });
    throw new UserError('没有这个接口', 404);
  };
}
