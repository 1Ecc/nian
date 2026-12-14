// 模型接入。流水线只认一个接口：
//   llm.json({ day, step, scope, model, effort, system, shared, user, schema, parse, timeoutMs }) → { data, usage, model }
// scope 区分归并输入范围，shared 是请求内可供模型供应商缓存的前缀。
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { createAnthropicLlm } from './anthropic.js';
import { createPublicModelFetch } from './public-fetch.js';
import { createOpenAiLlm } from './openai.js';
import { effectiveRouting, inactiveRuntime, readConnections, runtimeFor } from './connections.js';

export const MODEL_REQUIRED = '还没连上你的模型，先去「设置 → 模型」连一个';

/** 这一步现在做不了，要等模型：没接模型，或手动模式下结果还没放回来。不算失败。 */
export class LlmPending extends Error {
  constructor(message, detail = {}) {
    super(message);
    this.name = 'LlmPending';
    this.detail = detail;
  }
}

/** 模型调用失败：鉴权、限流、拒答、输出截断、输出不合结构等。 */
export class LlmError extends Error {
  constructor(message, { cause, retryable = false, code = '', meta = null } = {}) {
    super(message, { cause });
    this.name = 'LlmError';
    this.retryable = retryable;
    this.code = code;
    this.meta = meta;
  }
}

export function stepTimeoutMs(step) {
  if (step === 'sift') return 180_000;
  if (['translate', 'rank', 'write'].includes(step)) return 300_000;
  return 120_000;
}

/** 按结构校验模型输出，不合格抛 LlmError。 */
export function validate(schema, raw, parse) {
  if (parse) return parse(raw);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new LlmError('模型输出不合结构，请稍后再试', { cause: first });
  }
  return parsed.data;
}

// 手动模式：把完整请求写成文件，等人（或另一个会话里的模型）把结果放回来。
// 用于在没有 API 密钥时验证流水线，也方便逐字检查送给模型的内容。
function createManualLlm(config) {
  const root = config.user ? path.join(config.dataDir, 'users', config.user.id) : config.dataDir;
  return {
    name: 'manual',
    live: false,
    async json({ day, step, scope, system, shared = '', user, schema, parse }) {
      const dir = path.join(root, 'llm', day);
      let name = step;
      if (step === 'sift' && ['public', 'private'].includes(scope)) {
        const hash = createHash('sha256').update(JSON.stringify([system, shared, user])).digest('hex').slice(0, 20);
        name = `${step}-${scope}-${hash}`;
      } else if (['me-dialog', 'learn', 'portrait', 'refine'].includes(step)) {
        name = `${step}-${createHash('sha256').update(system + user).digest('hex').slice(0, 20)}`;
      }
      const reqFile = path.join(dir, `${name}.request.md`);
      const resFile = path.join(dir, `${name}.response.json`);
      if (fs.existsSync(resFile)) {
        let raw;
        try {
          raw = JSON.parse(fs.readFileSync(resFile, 'utf8'));
        } catch (err) {
          throw new LlmError('模型结果文件不是合法的 JSON', { cause: err });
        }
        return { data: validate(schema, raw, parse), usage: null, model: 'manual' };
      }
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const doc = [
        `# ${step} · ${day}`,
        '## system', system,
        '## user', [shared, user].filter(Boolean).join('\n\n'),
        '## 输出结构（JSON Schema）', '```json', JSON.stringify(z.toJSONSchema(schema), null, 2), '```',
        `把结果写到同目录的 ${name}.response.json，然后重新运行。`,
      ].join('\n\n');
      fs.writeFileSync(reqFile, doc, { mode: 0o600 });
      throw new LlmPending('正在等你放回模型结果', { request: reqFile, response: resFile });
    },
  };
}

function createNoLlm() {
  return {
    name: 'none',
    live: false,
    async json() {
      throw new LlmPending(MODEL_REQUIRED, { missing: 'provider' });
    },
  };
}

/** 测试用：按步骤名返回预先写好的结果，或调用给定的函数。 */
export function createFixtureLlm(handlers) {
  const calls = [];
  return {
    name: 'fixture',
    live: true,
    calls,
    supports: step => Boolean(handlers[step]),
    async json(req) {
      calls.push(req);
      const h = handlers[req.step];
      if (!h) throw new LlmError('模型暂时无法处理这次请求');
      const raw = typeof h === 'function' ? await h(req) : h;
      return { data: validate(req.schema, raw, req.parse), usage: null, model: 'fixture' };
    },
  };
}

export function createPublicLlm({ baseUrl, model, apiKey }, deps) {
  const llm = createOpenAiLlm({ llm: { baseUrl, apiKey } }, deps);
  return { ...llm, identity: () => ({ model, provider: 'openai', baseUrl }) };
}

export function createLlm(config, deps = {}) {
  const { provider } = config.llm;
  if (config.user) deps = { fetchImpl: createPublicModelFetch({ allowFakeIp: !config.allowRemote }), ...deps };
  switch (provider) {
    case 'anthropic': return createAnthropicLlm(config, deps);
    case 'openai': return createOpenAiLlm(config, deps);
    case 'manual': return createManualLlm(config);
    case 'fixture': return deps.fixtureLlm || createNoLlm();
    case 'none': return createNoLlm();
    default: throw new Error(`不认识的模型接入方式：${config.llm.provider}`);
  }
}

function workFor(step) {
  if (step === 'sift' || step === 'rank') return 'sift';
  if (step === 'refine' || step === 'me-dialog') return 'refine';
  if (step === 'learn' || step === 'portrait' || step === 'lenses') return 'learn';
  return 'write';
}

/**
 * 可以在运行中换掉的模型接入。在“我”页改了配置后调用 reload()，不用重启服务。
 * 对外仍是同一个对象，流水线和接口不用关心它换没换。
 */
export function createSwitchableLlm(config, deps = {}) {
  const users = new Map();
  function switchable(user) {
    let current;
    const reload = () => {
      const scoped = user ? { ...config, user } : config;
      const state = readConnections(scoped);
      const routes = effectiveRouting(state);
      const adapters = new Map();
      const byWork = new Map();
      for (const [work, r] of Object.entries(routes)) {
        if (!r) continue;
        if (!adapters.has(r.connectionId)) {
          const runtime = runtimeFor(scoped, state, r.connectionId);
          adapters.set(r.connectionId, createLlm({ ...scoped, llm: runtime }, deps));
        }
        const c = state.connections.find(c => c.id === r.connectionId);
        byWork.set(work, { adapter: adapters.get(c.id), identity: { model: r.model, provider: c.providerId, baseUrl: c.baseUrl } });
      }
      const resolve = step => byWork.get(workFor(step));
      const inactive = createLlm({ ...scoped, llm: inactiveRuntime(scoped, state) }, deps);
      current = {
        name: (resolve('write')?.adapter || adapters.values().next().value || inactive).name,
        live: byWork.size > 0 || inactive.live,
        json(req) {
          const selected = resolve(req.step);
          return selected ? selected.adapter.json({ ...req, model: selected.identity.model }) : inactive.json(req);
        },
        identity: step => resolve(step)?.identity || null,
        supports: step => (resolve(step)?.adapter || inactive).supports?.(step) ?? true,
        budgetPerAttempt: step => (resolve(step)?.adapter || inactive).budgetPerAttempt?.(step) ?? false,
      };
    };
    const get = () => { if (!current) reload(); return current; };
    return {
      userId: user?.id,
      get name() { return get().name; },
      get live() { return get().live; },
      json: (req) => get().json(req),
      identity: step => get().identity(step),
      supports: step => get().supports(step),
      budgetPerAttempt: step => get().budgetPerAttempt(step),
      reload,
    };
  }

  const legacy = switchable(config.user);
  const forUser = (user) => {
    if (config.user?.id === user.id && config.user.role === user.role) return legacy;
    const cached = users.get(user.id);
    if (cached?.role === user.role) return cached.llm;
    const llm = switchable(user);
    users.set(user.id, { role: user.role, llm });
    return llm;
  };
  return { forUser,
    reloadForUser: userId => users.get(userId)?.llm.reload(),
    get name() { return legacy.name; },
    get live() { return legacy.live; },
    json: req => legacy.json(req),
    identity: step => legacy.identity(step),
    supports: step => legacy.supports(step),
    budgetPerAttempt: step => legacy.budgetPerAttempt(step),
    reload: () => legacy.reload(),
  };

}
