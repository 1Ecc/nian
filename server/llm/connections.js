import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { UserError } from '../follow.js';
import { PROVIDERS, getProvider } from './providers.js';
import { buildModels, connectionModels } from './models.js';
import { readSecret, secretsRoot, writeSecret } from '../secrets.js';
import { SUBSCRIPTION_ADAPTERS, buildSubscription, assertSubscriptionAccess, SUBSCRIPTION_OWNER_ONLY } from './subscriptions.js';

const location = (config) => path.join(secretsRoot(config), 'llm-connections.json');
const readLegacy = config => readSecret(path.join(secretsRoot(config), 'llm.json'), '旧模型配置格式不正确');
const empty = () => ({ version: 2, activeConnectionId: null, connections: [], models: [], subscriptions: [], credentials: {} });
const clean = (v, max = 300) => String(v ?? '').trim().slice(0, max);

export function endpoint(value) {
  const raw = String(value ?? '').trim();
  let url;
  try { url = new URL(raw); } catch { throw new Error('接口地址要是完整的 http:// 或 https:// 地址'); }
  if (raw.length > 1000 || !/^https?:\/\//i.test(raw) || url.username || url.password || /[?#]/.test(raw)) throw new Error('接口地址只接受 http(s)，不能包含账号、查询参数或片段');
  return url.toString().replace(/\/+$/, '');
}

export function rejectCliCommand(value) {
  if (value != null && value !== '') {
    throw new Error('订阅模式由本机内置适配器自动定位命令行，不支持自定义可执行路径');
  }
}

function buildConnection(state, input, id, { legacy = false } = {}) {
  if (!legacy) rejectCliCommand(input.cliCommand);
  const prev = state.connections.find((c) => c.id === id);
  if (!['byok', 'subscription'].includes(input.mode)) throw new Error('请选择订阅连接或自带密钥');
  const provider = getProvider(input.providerId);
  const mode = input.mode;
  const baseUrl = mode === 'byok' ? endpoint(input.baseUrl || provider.baseUrl) : '';
  const cliCommand = mode === 'subscription' ? clean(input.cliCommand) : '';
  if (cliCommand && /[\r\n\0]/.test(cliCommand)) throw new Error('请填写命令名称或完整路径，不要填写命令参数');
  const sameTarget = prev?.providerId === provider.id && prev.mode === mode && prev.baseUrl === baseUrl;
  const key = mode === 'byok' ? clean(input.apiKey, 4000) || (sameTarget ? state.credentials[id]?.apiKey || '' : '') : '';
  if (!legacy && mode === 'byok' && !key) throw new Error('请填写你自己的 API 密钥');
  const models = buildModels(id, provider.id, legacy ? { ...input, mode: 'legacy' } : input);
  const subscription = mode === 'subscription' ? buildSubscription(id, provider.id) : null;
  const connection = {
    id, name: clean(input.name, 60) || `${provider.name} · ${mode === 'byok' ? '我的密钥' : '我的订阅'}`,
    providerId: provider.id, mode, baseUrl, cliCommand,
    modelIds: Object.fromEntries(models.map(m => [m.purpose, m.id])), subscriptionId: subscription?.id || null,
    credentialSource: input.credentialSource === 'environment' && legacy ? 'environment' : 'connection',
    updatedAt: new Date().toISOString(), test: null,
  };
  return { connection, models, subscription, credential: { apiKey: key } };
}

function replace(state, built) {
  const id = built.connection.id;
  const previousIds = Object.values(state.connections.find(c => c.id === id)?.modelIds || {});
  state.connections = [...state.connections.filter((c) => c.id !== id), built.connection];
  state.models = [...state.models.filter((m) => !previousIds.includes(m.id)), ...built.models];
  state.subscriptions = state.subscriptions.filter((s) => s.id !== `${id}-subscription`);
  if (built.subscription) state.subscriptions.push(built.subscription);
  state.credentials[id] = built.credential;
  return state;
}

/** 读取旧单连接配置或环境配置，在内存中迁移；首次写入才落盘，旧文件保留。 */
export function readConnections(config, user = config.user) {
  if (user !== config.user) config = { ...config, user };
  const member = user && user.role !== 'owner';
  const state = readSecret(location(config), '模型连接配置格式不正确');
  if (state) {
    if (state.version !== 2 || !Array.isArray(state.connections)) throw new Error('模型连接配置格式不正确');
    if (member) {
      const allowed = state.connections.filter(c => c.mode === 'byok');
      const ids = new Set(allowed.map(c => c.id));
      state.subscriptions = [];
      state.connections = allowed;
      state.models = state.models.filter(m => allowed.some(c => Object.values(c.modelIds).includes(m.id)));
      state.credentials = Object.fromEntries(Object.entries(state.credentials).filter(([id]) => ids.has(id)));
      if (!ids.has(state.activeConnectionId)) state.activeConnectionId = null;
    }
    return state;
  }
  const fallback = empty();
  if (member) return fallback;
  const saved = readLegacy(config);
  const old = saved || config.llm;
  if (!['anthropic', 'openai', 'cli'].includes(old?.provider) || (old.provider === 'openai' && !old.baseUrl)) return fallback;
  const providerId = old.provider === 'cli' || old.provider === 'anthropic' ? 'anthropic'
    : PROVIDERS.find((p) => p.id !== 'custom' && old.baseUrl?.replace(/\/+$/, '') === p.baseUrl)?.id || 'custom';
  const translateModel = old.translateModel || old.siftModel || (old.provider === 'anthropic' ? 'claude-opus-5-5' : '');
  const input = { ...old, translateModel, siftModel: old.siftModel || translateModel, providerId, mode: old.provider === 'cli' ? 'subscription' : 'byok', name: '原有模型连接', credentialSource: saved ? 'connection' : 'environment' };
  const built = buildConnection(fallback, input, 'legacy', { legacy: true });
  replace(fallback, built);
  fallback.activeConnectionId = 'legacy';
  return fallback;
}

export function saveConnection(config, input, user = config.user) {
  if (user !== config.user) config = { ...config, user };
  assertSubscriptionAccess(user, input);
  const state = readConnections(config);
  const id = input.id ? clean(input.id, 80) : crypto.randomUUID();
  if (input.id && !state.connections.some((c) => c.id === id)) throw new Error('找不到这条连接，请重新打开');
  const built = buildConnection(state, input, id);
  replace(state, built);
  writeSecret(location(config), state);
  return id;
}

export function activateConnection(config, id, user = config.user) {
  if (user !== config.user) config = { ...config, user };
  const state = readConnections(config);
  if (id !== null && !state.connections.some(c => c.id === id)) {
    if (user && user.role !== 'owner') throw new UserError(SUBSCRIPTION_OWNER_ONLY, 403);
    throw new Error('找不到这条连接');
  }
  state.activeConnectionId = id;
  writeSecret(location(config), state);
}

export function removeConnection(config, id, user = config.user) {
  if (user !== config.user) config = { ...config, user };
  const state = readConnections(config);
  const connection = state.connections.find((c) => c.id === id);
  if (!connection) throw new Error('找不到这条连接');
  if (state.activeConnectionId === id) throw new Error('这条连接正在使用，请先暂停或切换到其他连接');
  state.connections = state.connections.filter((c) => c.id !== id);
  state.models = state.models.filter((m) => !Object.values(connection.modelIds).includes(m.id));
  state.subscriptions = state.subscriptions.filter((s) => s.id !== connection.subscriptionId);
  delete state.credentials[id];
  writeSecret(location(config), state);
}

export function prepareConnection(config, input, user = config.user) {
  if (user !== config.user) config = { ...config, user };
  assertSubscriptionAccess(user, input);
  const state = readConnections(config);
  const id = input.id || 'draft';
  const built = buildConnection(state, input, id);
  replace(state, built);
  return runtimeFor(config, state, built.connection);
}

function runtimeFor(config, state, connection) {
  if (!connection) return { ...config.llm, provider: 'none', apiKey: '', baseUrl: '', cliCommand: '', siftModel: '', translateModel: '', credentialSource: 'connection' };
  const provider = getProvider(connection.providerId);
  return {
    ...config.llm, provider: connection.mode === 'subscription' ? (connection.providerId === 'openai' ? 'codex' : 'cli') : provider.protocol,
    apiKey: state.credentials[connection.id]?.apiKey || '', baseUrl: connection.baseUrl, cliCommand: '',
    credentialSource: connection.mode === 'subscription' ? 'subscription' : config.user?.role === 'member' ? 'connection' : connection.credentialSource,
    ...connectionModels(state, connection),
  };
}

export function activeRuntime(config, user = config.user) {
  if (user !== config.user) config = { ...config, user };
  const state = readConnections(config);
  // 保留开发期 manual/fixture 入口，但从不回退到平台付费凭据。
  if (!state.connections.length && !fs.existsSync(location(config))) {
    const legacy = user?.role === 'member' ? null : readLegacy(config);
    if (legacy && ['manual', 'none'].includes(legacy.provider) && user?.role !== 'member') return { ...config.llm, ...legacy };
    const testManual = config.llm.provider === 'manual' && Boolean(process.env.NODE_TEST_CONTEXT);
    if (!legacy && (['fixture', 'none'].includes(config.llm.provider) || testManual
      || (config.llm.provider === 'manual' && user?.role !== 'member'))) return { ...config.llm, apiKey: '' };
  }
  return runtimeFor(config, state, state.connections.find((c) => c.id === state.activeConnectionId));
}

export function publicConnections(config, user = config.user) {
  if (user !== config.user) config = { ...config, user };
  const state = readConnections(config);
  return {
    version: 2, activeConnectionId: state.activeConnectionId, providers: PROVIDERS, subscriptionAdapters: user && user.role !== 'owner' ? [] : SUBSCRIPTION_ADAPTERS,
    connections: state.connections.map(c => ({
      id: c.id, name: c.name, providerId: c.providerId, mode: c.mode, baseUrl: c.baseUrl, cliCommand: '',
      modelIds: c.modelIds, subscriptionId: c.subscriptionId, credentialSource: c.credentialSource,
      updatedAt: c.updatedAt, test: c.test, ...connectionModels(state, c),
      hasKey: Boolean(state.credentials[c.id]?.apiKey || user?.role !== 'member' && c.providerId === 'anthropic'
        && c.credentialSource === 'environment' && (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)),
      subscription: state.subscriptions.find(s => s.id === c.subscriptionId) || null,
    })),
  };
}

export const hasConnectionsFile = config => fs.existsSync(location(config));
