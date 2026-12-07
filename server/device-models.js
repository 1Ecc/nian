import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createFailureLimiter } from './auth.js';
import { UserError } from './follow.js';
import { LlmError, LlmPending, validate } from './llm/index.js';

const secret = () => randomBytes(32).toString('base64url');
const digest = token => createHash('sha256').update(token).digest('hex');
const tokenPattern = /^[\w-]{43}$/;
const onlineWindow = 25_000;
const jobTimeout = 16 * 60_000;
const maxDevices = 10;

// 设备授权（RFC 8628 体验）：电脑拿 deviceCode 轮询，网页凭短码 userCode 允许或拒绝。
// 两种码都只以哈希存在服务进程内存，10 分钟过期、单次使用；重启后需重新发起。
const USER_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ'; // 无元音、无易混字符
const userCodePattern = /^[BCDFGHJKLMNPQRSTVWXZ]{8}$/;
const grantTtl = 10 * 60_000;
const pollInterval = 5;
const maxGrants = 1_000;
const lookupLimits = { user: 10, ip: 30 };
const startLimit = 20;
const invalidCode = () => new UserError('授权码无效或已过期', 404);
const grantError = code => new UserError(code, 400);

export const normalizeUserCode = value => typeof value === 'string' ? value.toUpperCase().replace(/[\s-]/g, '') : '';
const formatUserCode = code => code.slice(0, 4) + '-' + code.slice(4);
const newUserCode = () => Array.from({ length: 8 }, () => USER_CODE_ALPHABET[randomInt(USER_CODE_ALPHABET.length)]).join('');
const deviceName = value => typeof value === 'string' && value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) || '我的电脑';

export function createDeviceModels(db, { now = () => Date.now() } = {}) {
  const grants = new Map(); // digest(deviceCode) → 授权请求
  const userCodes = new Map(); // digest(userCode) → digest(deviceCode)，仅待处理请求
  const limiter = createFailureLimiter();
  const connected = new Map();
  const jobs = new Map();
  const owns = (userId, id) => Boolean(typeof id === 'string' &&
    db.get('SELECT id FROM model_devices WHERE id=? AND user_id=?', id, userId));

  function activeDevice(id) {
    return db.get(`SELECT d.id FROM model_devices d JOIN users u ON u.id=d.user_id
      WHERE d.id=? AND u.disabled=0`, id);
  }

  function finish(id, error, value) {
    const job = jobs.get(id);
    if (!job) return;
    clearTimeout(job.timer);
    jobs.delete(id);
    if (error) job.reject(error);
    else job.resolve(value);
  }

  const countDevices = userId => db.get('SELECT COUNT(*) AS n FROM model_devices WHERE user_id=?', userId).n;
  const activeUser = userId => db.get('SELECT id FROM users WHERE id=? AND disabled=0', userId);

  function addDevice(userId, name) {
    const token = secret();
    const id = randomUUID();
    db.run('INSERT INTO model_devices(id,user_id,name,token_hash,created_at) VALUES(?,?,?,?,?)',
      id, userId, name, digest(token), new Date(now()).toISOString());
    connected.set(id, now());
    return token;
  }

  function dropGrant(key) {
    const grant = grants.get(key);
    if (!grant) return;
    grants.delete(key);
    if (userCodes.get(grant.userHash) === key) userCodes.delete(grant.userHash);
  }

  function sweep(t) {
    for (const [key, grant] of grants) if (grant.expires <= t) dropGrant(key);
  }

  /** 设备端公开接口：发起授权。不涉及任何账号信息。 */
  function startGrant(body, { ip = '', origin }) {
    const t = now();
    sweep(t);
    limiter.fail(JSON.stringify(['device-start', ip]), t, startLimit);
    if (grants.size >= maxGrants) throw new UserError('授权请求过多，请稍后再试', 429);
    const deviceCode = secret();
    let code;
    do code = newUserCode(); while (userCodes.has(digest(code)));
    const key = digest(deviceCode);
    const userHash = digest(code);
    grants.set(key, { userHash, name: deviceName(body.name), ip, createdAt: t, expires: t + grantTtl,
      interval: pollInterval, lastPoll: 0, status: 'pending', userId: null });
    userCodes.set(userHash, key);
    const userCode = formatUserCode(code);
    return { deviceCode, userCode, verificationUri: origin + '/#/devices',
      verificationUriComplete: origin + '/#/devices?code=' + userCode, expiresIn: grantTtl / 1000, interval: pollInterval };
  }

  /** 设备端公开接口：轮询领取令牌。成功后 deviceCode 立即作废。 */
  function redeemGrant(body) {
    const t = now();
    const key = typeof body.deviceCode === 'string' && tokenPattern.test(body.deviceCode) && digest(body.deviceCode);
    const grant = key && grants.get(key);
    if (!grant || grant.expires <= t) {
      if (key) dropGrant(key);
      throw grantError('expired_token');
    }
    if (grant.status === 'pending') {
      const early = grant.lastPoll && t - grant.lastPoll < grant.interval * 1000;
      grant.lastPoll = t;
      if (early) {
        grant.interval += 5;
        throw grantError('slow_down');
      }
      throw grantError('authorization_pending');
    }
    dropGrant(key);
    if (grant.status !== 'approved' || !activeUser(grant.userId) || countDevices(grant.userId) >= maxDevices) {
      throw grantError('access_denied');
    }
    return { token: addDevice(grant.userId, grant.name) };
  }

  /** 已登录用户凭短码查找待处理请求；猜错按账号和 IP 计入限流。 */
  function pendingGrant(userId, ip, input) {
    const t = now();
    const scopes = [[JSON.stringify(['device-code-user', userId]), lookupLimits.user],
      [JSON.stringify(['device-code-ip', ip]), lookupLimits.ip]];
    for (const [scope, limit] of scopes) limiter.check(scope, t, limit);
    sweep(t);
    const code = normalizeUserCode(input);
    const key = userCodePattern.test(code) && userCodes.get(digest(code));
    const grant = key && grants.get(key);
    if (!grant || grant.status !== 'pending' || grant.expires <= t) {
      if (scopes.map(([scope, limit]) => limiter.fail(scope, t, limit)).some(Boolean)) {
        throw new UserError('操作过于频繁，请 15 分钟后再试', 429);
      }
      throw invalidCode();
    }
    return { code, grant };
  }

  function review(action, userId, ip, input) {
    const { code, grant } = pendingGrant(userId, ip, input);
    if (action === 'lookup') {
      return { request: { userCode: formatUserCode(code), name: grant.name, ip: grant.ip,
        createdAt: new Date(grant.createdAt).toISOString(), expiresAt: new Date(grant.expires).toISOString() } };
    }
    if (action === 'approve' && countDevices(userId) >= maxDevices) {
      throw new UserError('最多授权 10 台电脑，请先移除闲置设备', 409);
    }
    // 短码一经处理即失效；令牌只在设备下次轮询时生成，并绑定到这里的 userId。
    userCodes.delete(grant.userHash);
    grant.status = action === 'approve' ? 'approved' : 'denied';
    grant.userId = action === 'approve' ? userId : null;
    return { ok: true, status: grant.status };
  }

  return {
    owns,
    review,
    list(userId) {
      return db.all('SELECT id,name,created_at FROM model_devices WHERE user_id=? ORDER BY created_at,id', userId)
        .map(device => ({ id: device.id, name: device.name, createdAt: device.created_at,
          online: jobs.has(device.id) || Date.now() - (connected.get(device.id) ?? 0) < onlineWindow }));
    },
    revoke(userId, id) {
      if (!db.run('DELETE FROM model_devices WHERE id=? AND user_id=?', id, userId).changes) {
        throw new UserError('找不到这台设备', 404);
      }
      connected.delete(id);
      finish(id, new LlmPending('设备授权已撤销'));
      return { ok: true };
    },
    handle(action, headers, body, context = {}) {
      if (action === 'authorize') return startGrant(body, context);
      if (action === 'token') return redeemGrant(body);

      const auth = /^Bearer ([\w-]{43})$/.exec(headers.authorization ?? '');
      const device = auth && db.get(`SELECT d.id FROM model_devices d JOIN users u ON d.user_id=u.id
        WHERE d.token_hash=? AND u.disabled=0`, digest(auth[1]));
      if (!device) throw new UserError('设备授权无效', 401);
      const id = device.id;
      connected.set(id, Date.now());
      const job = jobs.get(id);
      if (action === 'poll') {
        if (!job || job.dispatched) return { task: null };
        job.dispatched = true;
        return { task: job.task };
      }
      if (action === 'result') {
        if (!job?.dispatched || job.task.id !== body.id) throw new UserError('任务已失效', 409);
        finish(id, body.ok === true ? null : new LlmError('本机订阅调用失败，请查看电脑终端'),
          { data: body.data, usage: null, model: job.task.request.model || '本机订阅默认模型' });
        return { ok: true };
      }
      throw new UserError('没有这个接口', 404);
    },
    async json(userId, id, provider, req) {
      if (!owns(userId, id) || !activeDevice(id)) throw new LlmPending('请在模型连接中配对并选择你的电脑');
      if (jobs.has(id)) throw new LlmPending('这台电脑正在处理另一个模型任务，请稍后重试');
      if (Date.now() - (connected.get(id) ?? 0) >= onlineWindow) throw new LlmPending('你的电脑离线，启动本机连接后可重试');
      const { step, model, system, shared, user, schema } = req;
      const request = { step, model, system, shared, user, jsonSchema: z.toJSONSchema(schema) };
      const result = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(id, new LlmPending('等待电脑返回超时，请重试')), jobTimeout);
        timer.unref();
        jobs.set(id, { task: { id: randomUUID(), provider, request }, timer, resolve, reject, dispatched: false });
      });
      if (!owns(userId, id) || !activeDevice(id)) throw new LlmPending('设备授权已撤销');
      return { ...result, data: validate(schema, result.data, step) };
    },
  };
}
