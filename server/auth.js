import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { requestHost, requestProtocol } from './config.js';
import { claimLegacy, hasPendingLegacy, seedDimensions } from './db.js';
import { UserError } from './follow.js';
import { LEGACY_SECRETS, prepareSecretsDir, secretsRoot } from './secrets.js';

const derive = promisify(scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1 };
const hash = value => createHash('sha256').update(value).digest('hex');
const DAY = 86400000;
const WINDOW = 15 * 60 * 1000;
const TTL = 30 * DAY;
const COOKIE = 'nian_session';
const LEGACY_SECRET_CLEANUP = 'legacy_secret_cleanup';
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const activeInvite = 'revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?) AND used_count<max_uses';
const activeSession = 'revoked_at IS NULL AND expires_at>?';
const authError = '账号或密码不正确';
const rateLimitError = () => new UserError('操作过于频繁，请 15 分钟后再试', 429);
const dummy = `scrypt:${randomBytes(16).toString('hex')}:${randomBytes(64).toString('hex')}`;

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
  const key = await derive(password, salt, 64, SCRYPT);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

async function matches(password, stored = dummy) {
  if (typeof password !== 'string' || password.length > 256) password = '';
  if (!/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)) return false;
  const [, salt, key] = stored.split(':');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), 64, SCRYPT), Buffer.from(key, 'hex'));
}

const publicUser = row => ({ id: row.id, username: row.username, displayName: row.display_name, role: row.role });
const account = row => ({ ...publicUser(row), createdAt: row.created_at, lastLoginAt: row.last_login_at });
const adminUser = row => ({ ...account(row), disabled: Boolean(row.disabled) });

function clientIp(req, config) {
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
  db.run(`INSERT INTO sessions(id,user_id,token_hash,user_agent,ip,created_at,last_seen_at,expires_at,remember)
    VALUES (?,?,?,?,?,?,?,?,?)`, randomUUID(), userId, hash(token), (ctx.req.headers['user-agent'] ?? '').slice(0, 500),
  clientIp(ctx.req, config), now.toISOString(), now.toISOString(), new Date(+now + (remember ? TTL : DAY)).toISOString(), Number(remember));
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

function accountCount(db) {
  return db.get('SELECT COUNT(*) AS n FROM users').n;
}

function inviteView(row, at) {
  return {
    id: row.id, codePrefix: row.code_prefix, note: row.note, maxUses: row.max_uses, usedCount: row.used_count,
    expiresAt: row.expires_at, revokedAt: row.revoked_at, createdAt: row.created_at,
    active: !row.revoked_at && (!row.expires_at || row.expires_at > at) && row.used_count < row.max_uses,
  };
}

function boundedInt(value, max, message) {
  if (!Number.isInteger(value) || value < 1 || value > max) throw new UserError(message);
  return value;
}

export const isPublicAuth = (method, pathname) => method === 'GET' && pathname === '/api/auth/status'
  || method === 'POST' && ['/api/auth/setup', '/api/auth/login', '/api/auth/register', '/api/auth/logout'].includes(pathname);

export function createAuth({ db, config }) {
  finishLegacySecrets(db, config);
  const failures = new Map();
  let sweepAt = 0;
  const clearExpired = (now) => {
    if (now < sweepAt) return;
    sweepAt = now + WINDOW;
    for (const [key, times] of failures) if (times.at(-1) <= now - WINDOW) failures.delete(key);
  };
  const checkFailures = (key, now) => {
    clearExpired(now);
    const times = failures.get(key) ?? [];
    if ((!times.length && failures.size >= 10000) || (times.length >= 5 && times.at(-1) > now - WINDOW)) {
      throw rateLimitError();
    }
    return times.filter(at => at > now - WINDOW);
  };
  const fail = (key, now) => {
    const times = [...checkFailures(key, now), now];
    failures.set(key, times);
    return times.length >= 5;
  };

  const users = () => db.all('SELECT * FROM users ORDER BY created_at,id').map(adminUser);
  const invites = at => db.all('SELECT * FROM invite_codes ORDER BY created_at DESC,rowid DESC').map(row => inviteView(row, at));
  const byId = id => db.get('SELECT * FROM users WHERE id=?', id);
  const addUser = (id, username, name, role, passwordHash, at) => {
    if (db.get('SELECT 1 FROM users WHERE username=?', username)) throw new UserError('这个账号名已存在', 409);
    db.run('INSERT INTO users(id,username,display_name,role,password_hash,created_at,last_login_at) VALUES (?,?,?,?,?,?,?)',
      id, username, name, role, passwordHash, at, at);
  };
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
      case 'GET /api/auth/status': {
        const setupRequired = !accountCount(db);
        return { authenticated: Boolean(user), setupRequired, legacyDataPresent: setupRequired && hasLegacyData(db, config),
          registrationEnabled: Boolean(db.get(`SELECT 1 FROM invite_codes WHERE ${activeInvite} LIMIT 1`, at)),
          allowRemote: Boolean(config.allowRemote), user: user ?? null };
      }
      case 'POST /api/auth/setup': {
        if (accountCount(db)) throw new UserError('管理员账号已初始化', 409);
        const { username, name, password } = accountInput(body);
        const passwordHash = await hashPassword(password);
        const id = randomUUID();
        const copies = [];
        let result;
        let setSession;
        try {
          result = db.tx(() => {
            if (accountCount(db)) throw new UserError('管理员账号已初始化', 409);
            const migratedLegacy = hasLegacyData(db, config);
            addUser(id, username, name, 'owner', passwordHash, at);
            claimLegacy(db, id);
            seedDimensions(db.forUser(id));
            stageLegacySecrets(config, id, copies);
            if (copies.length) db.systemDb().kvSet(LEGACY_SECRET_CLEANUP, copies.map(({ name, identity }) => ({ name, identity })));
            const row = byId(id);
            audit('setup', row);
            setSession = createSession(db, config, ctx, id, body.remember !== false, now);
            return { ok: true, user: publicUser(row), migratedLegacy };
          });
        } catch (err) {
          for (const { target } of copies) fs.rmSync(target, { force: true });
          throw err;
        }
        // 先保留原文件，直到 SQLite 提交成功，进程中断时仍至少保留一份。
        finishLegacySecrets(db, config);
        setSession();
        return result;
      }
      case 'POST /api/auth/login': {
        const username = usernameOf(body.username).slice(0, 128);
        const key = JSON.stringify(['login', ip, username]);
        checkFailures(key, +now);
        const candidate = db.get('SELECT * FROM users WHERE username=?', username);
        const valid = await matches(body.password, candidate?.password_hash);
        checkFailures(key, Date.now());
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
        failures.delete(key);
        login.setSession();
        return { ok: true, user: publicUser(login.row) };
      }
      case 'POST /api/auth/register': {
        const key = JSON.stringify(['register', ip, usernameOf(body.username).slice(0, 128)]);
        checkFailures(key, +now);
        const codeHash = hash(typeof body.inviteCode === 'string' ? body.inviteCode.replace(/\s/g, '').toUpperCase() : '');
        try {
          const { username, name, password } = accountInput(body);
          if (!db.get(`SELECT 1 FROM invite_codes WHERE code_hash=? AND ${activeInvite}`, codeHash, at)) {
            throw new UserError('邀请码无效或已失效', 403);
          }
          const passwordHash = await hashPassword(password);
          checkFailures(key, Date.now());
          const id = randomUUID();
          const setSession = db.tx(() => {
            const used = db.run(`UPDATE invite_codes SET used_count=used_count+1 WHERE code_hash=? AND ${activeInvite}`,
              codeHash, new Date().toISOString());
            if (!used.changes) throw new UserError('邀请码无效或已失效', 403);
            addUser(id, username, name, 'member', passwordHash, at);
            seedDimensions(db.forUser(id));
            audit('register', byId(id));
            return createSession(db, config, ctx, id, body.remember !== false, now);
          });
          failures.delete(key);
          setSession();
          return { ok: true, user: publicUser(byId(id)) };
        } catch (err) {
          if (err instanceof UserError && err.status !== 429 && fail(key, Date.now())) throw rateLimitError();
          throw err;
        }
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
        const current = byId(user.id).password_hash;
        if (!await matches(body.currentPassword, current)) throw new UserError('当前密码不正确', 403);
        const next = await hashPassword(passwordInput(body.newPassword));
        return db.tx(() => {
          const t = new Date().toISOString();
          const updated = db.run(`UPDATE users SET password_hash=? WHERE id=? AND password_hash=? AND disabled=0
            AND EXISTS (SELECT 1 FROM sessions WHERE id=? AND user_id=users.id AND ${activeSession})`, next, user.id, current, sessionId, t);
          if (!updated.changes) throw new UserError('登录状态或密码已变更，请重试', 403);
          const revoked = revokeOthers(user.id, sessionId, t);
          audit('pwd_change');
          return { ok: true, revokedOthers: revoked };
        });
      }
      case 'GET /api/auth/sessions':
        return { sessions: sessions() };
      case 'GET /api/admin/invites':
        return { invites: invites(at) };
      case 'POST /api/admin/invites': {
        const maxUses = boundedInt(body.maxUses === undefined ? 1 : body.maxUses, 100, '可用次数须为 1 到 100');
        const days = body.expiresInDays == null || body.expiresInDays === '' ? null
          : boundedInt(body.expiresInDays, 365, '有效天数须为 1 到 365');
        const expiresAt = days === null ? null : new Date(+now + days * DAY).toISOString();
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : '';
        return db.tx(() => {
          const group = () => Array.from({ length: 4 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join('');
          const id = randomUUID();
          let code;
          let inserted;
          do {
            code = `NIAN-${group()}-${group()}`;
            inserted = db.run(`INSERT INTO invite_codes(id,code_hash,code_prefix,note,created_by,max_uses,expires_at,created_at)
              VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(code_hash) DO NOTHING`, id, hash(code), `${code.slice(0, 9)}...`, note, user.id, maxUses, expiresAt, at);
          } while (!inserted.changes);
          audit('invite_create', user, id);
          const row = db.get('SELECT * FROM invite_codes WHERE id=?', id);
          return { invite: { ...inviteView(row, at), code }, invites: invites(at) };
        });
      }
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
    const invite = pathname.match(/^\/api\/admin\/invites\/([\w-]+)\/revoke$/);
    if (method === 'POST' && invite) return db.tx(() => {
      const revoked = db.run('UPDATE invite_codes SET revoked_at=COALESCE(revoked_at,?) WHERE id=?', at, invite[1]);
      if (!revoked.changes) throw new UserError('没有这个邀请码', 404);
      audit('invite_revoke', user, invite[1]);
      return { ok: true, invites: invites(at) };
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
