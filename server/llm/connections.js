import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { UserError } from '../follow.js';
import { readSecret, secretsRoot, writeSecret } from '../secrets.js';
import { PROVIDERS, catalogSyncedAt, getProvider } from './providers.js';
import { endpoint, listProviderModels, mergeCatalog, modelFailure } from './model-list.js';
import { refreshCatalogIfNeeded } from './catalog-refresh.js';

const location = config => path.join(secretsRoot(config), 'llm-connections.json');
export const hasConnectionsFile = config => fs.existsSync(location(config));
const legacySettings = config => readSecret(path.join(secretsRoot(config), 'llm.json'), '旧模型配置格式不正确');
const works = ['write', 'sift', 'refine', 'learn'];
const emptyRouting = () => ({ default: null, write: null, sift: null, refine: null, learn: null });
const empty = () => ({ version: 3, connections: [], routing: emptyRouting(), credentials: {} });
const save = (config, state) => writeSecret(location(config), state);
const now = () => new Date().toISOString();
const route = (connectionId, model) => model ? { connectionId, model } : null;

function legacyRouting(id, models) {
  const routing = emptyRouting();
  routing.default = route(id, models.translateModel || models.siftModel);
  for (const work of ['sift', 'refine', 'learn']) {
    const model = models[work + 'Model'];
    if (model && model !== routing.default?.model) routing[work] = route(id, model);
  }
  return routing;
}

function migrateV2(old) {
  const state = empty();
  const retained = new Map();
  for (const c of old.connections) {
    if (c.mode !== 'byok') continue;
    const prev = retained.get(c.providerId);
    if (!prev || c.id === old.activeConnectionId ||
        (prev.id !== old.activeConnectionId && c.updatedAt >= prev.updatedAt)) retained.set(c.providerId, c);
  }
  for (const c of retained.values()) {
    const { id, providerId, name, baseUrl, updatedAt } = c;
    state.connections.push({ id, providerId, name, baseUrl, updatedAt, enabled: true, check: c.test ?? null, models: [] });
    state.credentials[id] = { apiKey: old.credentials?.[id]?.apiKey || '' };
    if (id === old.activeConnectionId) {
      const models = Object.fromEntries(Object.entries(c.modelIds || {}).map(([work, ref]) =>
        [work + 'Model', old.models.find(m => m.id === ref)?.name]));
      state.routing = legacyRouting(id, models);
    }
  }
  return state;
}

function fromLegacy(old) {
  const state = empty();
  if (!['anthropic', 'openai'].includes(old?.provider) || (old.provider === 'openai' && !old.baseUrl)) return state;
  const baseUrl = endpoint(old.baseUrl || getProvider('anthropic').baseUrl);
  const provider = old.provider === 'anthropic' ? getProvider('anthropic') : PROVIDERS.find(p => p.baseUrl === baseUrl) || getProvider('custom');
  const id = 'legacy';
  state.connections.push({ id, providerId: provider.id, name: provider.name + ' · 默认连接', baseUrl,
    enabled: true, updatedAt: now(), models: [], check: null });
  state.credentials[id] = { apiKey: old.apiKey || '' };
  state.routing = legacyRouting(id, { ...old, translateModel: old.translateModel || old.siftModel || (provider.id === 'anthropic' ? 'claude-opus-5-5' : '') });
  return state;
}

export function readConnections(config) {
  const state = readSecret(location(config), '模型连接配置格式不正确');
  if (!state) return fromLegacy(legacySettings(config) || (!config.user && config.llm));
  if (Array.isArray(state.connections)) {
    if (state.version === 2) return migrateV2(state);
    if (state.version === 3 && state.routing && state.credentials) return state;
  }
  throw new Error('模型连接配置格式不正确');
}

// 旧 PUT /api/llm 只在新文件尚未落盘时可用。
export function saveLegacySettings(config, input) {
  if (hasConnectionsFile(config)) throw new UserError('请使用新版模型连接配置', 409);
  if (input.provider !== 'none') {
    if (!['anthropic', 'openai'].includes(input.provider)) throw new UserError('请选择自带密钥的服务商');
    endpoint(input.baseUrl || (input.provider === 'anthropic' && getProvider('anthropic').baseUrl), true);
    if (!input.apiKey || !input.translateModel) throw new UserError('请填写自己的密钥与写卡模型');
  }
  save(config, fromLegacy(input));
}

export function effectiveRouting(state) {
  const available = r => r && state.connections.some(c =>
    c.id === r.connectionId && c.enabled && !c.needsCheck && c.check?.ok !== false);
  return Object.fromEntries(works.map(work => {
    const own = state.routing[work];
    const fallback = state.routing.default;
    return [work, available(own) ? own : available(fallback) ? fallback : null];
  }));
}

function connection(state, id) {
  const c = state.connections.find(c => c.id === id);
  if (!c) throw new UserError('找不到这条连接', 404);
  return c;
}

export function runtimeFor(config, state, id) {
  const c = connection(state, id);
  const apiKey = state.credentials[id]?.apiKey || '';
  // 只有显式启用 Anthropic 的旧版独立进程可以使用 SDK 的环境认证。
  const useEnv = !config.user && id === 'legacy' && !apiKey && config.llm.provider === 'anthropic'
    && c.baseUrl === getProvider('anthropic').baseUrl && !legacySettings(config);
  return { ...config.llm, provider: getProvider(c.providerId).protocol, apiKey, baseUrl: c.baseUrl,
    credentialSource: useEnv ? 'environment' : 'connection' };
}

export function inactiveRuntime(config, state) {
  if (!state.connections.length && !hasConnectionsFile(config)) {
    const old = legacySettings(config);
    const provider = old?.provider || config.llm.provider;
    if (['manual', 'fixture'].includes(provider)) return { ...config.llm, ...old, provider, apiKey: '' };
  }
  return { provider: 'none', apiKey: '', baseUrl: '' };
}

export function activeRuntime(config) {
  const state = readConnections(config);
  const effective = effectiveRouting(state);
  const selected = effective.write || Object.values(effective).find(Boolean);
  if (!selected) return inactiveRuntime(config, state);
  return { ...runtimeFor(config, state, selected.connectionId), translateModel: effective.write?.model || '',
    siftModel: effective.sift?.model || '', refineModel: effective.refine?.model || '', learnModel: effective.learn?.model || '' };
}

function keyHint(key) {
  if (!key) return '';
  if (key.length < 12) return '••••';
  return (key.match(/^sk-(?:ant-|or-|proj-)?/)?.[0] || key.slice(0, 3)) + '••••' + key.slice(-4);
}

function availableModels(c) {
  const provider = getProvider(c.providerId);
  return c.models.length ? c.models : [...new Set([...provider.models, ...Object.values(provider.picks).filter(Boolean)])];
}

export function publicConnections(config) {
  const state = readConnections(config);
  const effective = effectiveRouting(state);
  return {
    version: 3, catalogSyncedAt,
    providers: PROVIDERS.map(({ id, name, mark, baseUrl, keyUrl, keyPrefix, blurb, recommended, picks }) =>
      ({ id, name, mark, baseUrl, keyUrl, keyPrefix, blurb, recommended, picks })),
    connections: state.connections.map(c => {
      const key = state.credentials[c.id]?.apiKey;
      return { ...c, needsCheck: !!c.needsCheck, needsKey: !!c.needsCheck && !key,
        keyHint: keyHint(key), models: c.needsCheck ? [] : mergeCatalog(getProvider(c.providerId), availableModels(c)) };
    }),
    routing: state.routing, effective, live: Object.values(effective).some(Boolean),
  };
}

function applyCheck(c, result, started) {
  if (result.ok) delete c.needsCheck;
  c.updatedAt = now();
  c.models = result.models || [];
  c.check = { at: c.updatedAt, ok: result.ok, code: result.code || '', message: result.message || result.title || '',
    ms: Math.round(performance.now() - started), count: c.models.length };
}

export async function connect(config, input, deps) {
  let provider = PROVIDERS.find(p => p.id === input.providerId);
  if (!provider) return modelFailure('unknown');
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  let baseUrl;
  try { baseUrl = endpoint(input.baseUrl || provider.baseUrl, !!config.user); }
  catch { return modelFailure('bad_endpoint'); }
  if (apiKey && baseUrl.includes(apiKey) && apiKey.length >= 8) return modelFailure('bad_endpoint');
  const started = performance.now();
  const result = await listProviderModels(config, provider, baseUrl, apiKey, deps);
  if (!result.ok) return result;
  if (await refreshCatalogIfNeeded(config, provider, result.models, deps)) provider = getProvider(provider.id);
  // 网络请求之后再读取当前状态，保留等待期间其他连接和分工的修改。
  const state = readConnections(config);
  const prev = state.connections.find(c => c.providerId === provider.id);
  const c = prev || { id: randomUUID(), providerId: provider.id, name: provider.name };
  Object.assign(c, { baseUrl, enabled: true });
  applyCheck(c, result, started);
  if (!prev) state.connections.push(c);
  state.credentials[c.id] = { apiKey };
  if (!state.routing.default) {
    const models = availableModels(c);
    const choose = pick => route(c.id, models.includes(pick) ? pick : models[0]);
    const cheap = choose(provider.picks.cheap);
    const write = choose(provider.picks.write);
    state.routing.default = cheap;
    if (write && write.model !== cheap.model) {
      state.routing.write ??= write;
      state.routing.learn ??= write;
    }
  }
  save(config, state);
  return { ok: true, connectionId: c.id, replaced: !!prev };
}

export async function checkConnection(config, id, deps) {
  const before = readConnections(config);
  const original = connection(before, id);
  const key = before.credentials[id]?.apiKey || '';
  if (original.needsCheck && !key) return modelFailure('missing_key');
  const started = performance.now();
  let base;
  try { base = endpoint(original.baseUrl, !!config.user); } catch { /* 旧地址可能已不可用。 */ }
  const result = base ? await listProviderModels(config, getProvider(original.providerId), base, key, deps) : modelFailure('bad_endpoint');
  if (result.ok) await refreshCatalogIfNeeded(config, getProvider(original.providerId), result.models, deps);
  const state = readConnections(config);
  const c = connection(state, id);
  if (c.baseUrl !== original.baseUrl || (state.credentials[id]?.apiKey || '') !== key) throw new UserError('连接已更改，请重新检查', 409);
  applyCheck(c, result, started);
  save(config, state);
  return result.ok ? { ok: true } : result;
}

export function patchConnection(config, id, input) {
  const state = readConnections(config);
  const c = connection(state, id);
  if ('enabled' in input) {
    if (typeof input.enabled !== 'boolean') throw new UserError('请选择暂停或恢复');
    c.enabled = input.enabled;
  }
  if ('name' in input) {
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 60) throw new UserError('连接名称须为 1–60 个字符');
    c.name = input.name.trim();
  }
  const base = 'baseUrl' in input ? endpoint(input.baseUrl, !!config.user) : c.baseUrl;
  const oldKey = state.credentials[id]?.apiKey || '';
  let apiKey;
  if ('apiKey' in input) {
    apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    if (!apiKey || /[\r\n\0]/.test(apiKey) || apiKey.length > 4000) throw new UserError('请粘贴完整的 Key');
  }
  if ((base !== c.baseUrl || apiKey !== undefined) &&
      [oldKey, apiKey].some(key => key?.length >= 8 && base.includes(key))) {
    throw new UserError('接口地址不能包含 Key');
  }
  if (base !== c.baseUrl || apiKey !== undefined) {
    c.baseUrl = base;
    delete state.credentials[id];
    Object.assign(c, { check: null, models: [], needsCheck: true });
    if (apiKey !== undefined) state.credentials[id] = { apiKey };
  }
  c.updatedAt = now();
  save(config, state);
}

export function removeConnection(config, id) {
  const state = readConnections(config);
  connection(state, id);
  state.connections = state.connections.filter(c => c.id !== id);
  delete state.credentials[id];
  for (const [work, r] of Object.entries(state.routing)) if (r?.connectionId === id) state.routing[work] = null;
  save(config, state);
}

export function setRouting(config, input) {
  const state = readConnections(config);
  const routing = emptyRouting();
  for (const work of Object.keys(routing)) {
    const r = input[work];
    if (r === null) continue;
    if (!r || typeof r.model !== 'string' || !r.model.trim() || r.model.length > 160 || /[\r\n\0]/.test(r.model)) {
      throw new UserError('请完整填写分工，模型名称须为 1–160 个字符且不含换行');
    }
    connection(state, r.connectionId);
    routing[work] = route(r.connectionId, r.model.trim());
  }
  state.routing = routing;
  save(config, state);
}
