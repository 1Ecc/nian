import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { UserError } from './follow.js';
import { LlmError, LlmPending, validate } from './llm/index.js';

const secret = () => randomBytes(32).toString('base64url');
const digest = token => createHash('sha256').update(token).digest('hex');
const tokenPattern = /^[\w-]{43}$/;
const onlineWindow = 25_000;
const jobTimeout = 16 * 60_000;

export function createDeviceModels(db) {
  const pairing = new Map();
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

  return {
    owns,
    list(userId) {
      return db.all('SELECT id,name,created_at FROM model_devices WHERE user_id=? ORDER BY created_at,id', userId)
        .map(device => ({ id: device.id, name: device.name, createdAt: device.created_at,
          online: jobs.has(device.id) || Date.now() - (connected.get(device.id) ?? 0) < onlineWindow }));
    },
    issue(userId) {
      const now = Date.now();
      for (const [key, item] of pairing) {
        if (item.expires <= now || item.userId === userId) pairing.delete(key);
      }
      if (pairing.size >= 1_000) throw new UserError('配对请求过多，请稍后再试', 429);
      const code = secret();
      pairing.set(digest(code), { userId, expires: now + 10 * 60_000 });
      return { code };
    },
    revoke(userId, id) {
      if (!db.run('DELETE FROM model_devices WHERE id=? AND user_id=?', id, userId).changes) {
        throw new UserError('找不到这台设备', 404);
      }
      connected.delete(id);
      finish(id, new LlmPending('设备授权已撤销'));
      return { ok: true };
    },
    handle(action, headers, body) {
      if (action === 'pair') {
        const key = typeof body.code === 'string' && tokenPattern.test(body.code) && digest(body.code);
        const grant = pairing.get(key);
        if (!grant || grant.expires <= Date.now() ||
          !db.get('SELECT id FROM users WHERE id=? AND disabled=0', grant.userId)) {
          throw new UserError('配对码无效或已过期', 403);
        }
        if (db.get('SELECT COUNT(*) AS n FROM model_devices WHERE user_id=?', grant.userId).n >= 10) {
          throw new UserError('最多配对 10 台电脑，请先移除闲置设备', 409);
        }
        const token = secret();
        const id = randomUUID();
        const name = typeof body.name === 'string' && body.name.trim().slice(0, 60) || '我的电脑';
        db.run('INSERT INTO model_devices(id,user_id,name,token_hash,created_at) VALUES(?,?,?,?,?)',
          id, grant.userId, name, digest(token), new Date().toISOString());
        pairing.delete(key);
        connected.set(id, Date.now());
        return { token };
      }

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
