import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PROVIDERS, getProvider } from './providers.js';
import { buildModels, connectionModels } from './models.js';
import { SUBSCRIPTION_ADAPTERS, buildSubscription } from './subscriptions.js';

const location = (config) => path.join(config.root, '.secrets', 'llm-connections.json');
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
export function readConnections(config) {
  if (fs.existsSync(location(config))) {
    const state = JSON.parse(fs.readFileSync(location(config), 'utf8'));
    if (state.version !== 2 || !Array.isArray(state.connections)) throw new Error('模型连接配置格式不正确');
    return state;
  }
  const oldFile = path.join(config.root, '.secrets', 'llm.json');
  const saved = fs.existsSync(oldFile);
  const old = saved ? JSON.parse(fs.readFileSync(oldFile, 'utf8')) : config.llm;
  const state = empty();
  if (!['anthropic', 'openai', 'cli'].includes(old.provider)) return state;
  const providerId = old.provider === 'cli' || old.provider === 'anthropic' ? 'anthropic'
    : PROVIDERS.find((p) => p.id !== 'custom' && old.baseUrl?.replace(/\/+$/, '') === p.baseUrl)?.id || 'custom';
  const translateModel = old.translateModel || old.siftModel || (old.provider === 'anthropic' ? 'claude-opus-5-5' : '');
  const input = { ...old, translateModel, siftModel: old.siftModel || translateModel, providerId, mode: old.provider === 'cli' ? 'subscription' : 'byok', name: '原有模型连接', credentialSource: saved ? 'connection' : 'environment' };
  const built = buildConnection(state, input, 'legacy', { legacy: true });
  replace(state, built);
  state.activeConnectionId = 'legacy';
  return state;
}

function write(config, state) {
  const file = location(config);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}

export function saveConnection(config, input) {
  const state = readConnections(config);
  const id = input.id ? clean(input.id, 80) : crypto.randomUUID();
  if (input.id && !state.connections.some((c) => c.id === id)) throw new Error('找不到这条连接，请重新打开');
  const built = buildConnection(state, input, id);
  replace(state, built);
  write(config, state);
  return id;
}

export function activateConnection(config, id) {
  const state = readConnections(config);
  if (id !== null && !state.connections.some((c) => c.id === id)) throw new Error('找不到这条连接');
  state.activeConnectionId = id;
  write(config, state);
}

export function removeConnection(config, id) {
  const state = readConnections(config);
  const connection = state.connections.find((c) => c.id === id);
  if (!connection) throw new Error('找不到这条连接');
  if (state.activeConnectionId === id) throw new Error('这条连接正在使用，请先暂停或切换到其他连接');
  state.connections = state.connections.filter((c) => c.id !== id);
  state.models = state.models.filter((m) => !Object.values(connection.modelIds).includes(m.id));
  state.subscriptions = state.subscriptions.filter((s) => s.id !== connection.subscriptionId);
  delete state.credentials[id];
  write(config, state);
}

export function prepareConnection(config, input) {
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
    credentialSource: connection.mode === 'subscription' ? 'subscription' : connection.credentialSource,
    ...connectionModels(state, connection),
  };
}

export function activeRuntime(config) {
  const state = readConnections(config);
  // 保留开发期 manual/fixture 入口，但从不回退到平台付费凭据。
  if (!state.connections.length && !fs.existsSync(location(config)) && ['manual', 'fixture', 'none'].includes(config.llm.provider)) return config.llm;
  return runtimeFor(config, state, state.connections.find((c) => c.id === state.activeConnectionId));
}

export function publicConnections(config) {
  const state = readConnections(config);
  return {
    version: 2, activeConnectionId: state.activeConnectionId, providers: PROVIDERS, subscriptionAdapters: SUBSCRIPTION_ADAPTERS,
    connections: state.connections.map((c) => ({ ...c, cliCommand: '', ...connectionModels(state, c), hasKey: Boolean(state.credentials[c.id]?.apiKey || c.providerId === 'anthropic' && c.credentialSource === 'environment' && (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)),
      subscription: state.subscriptions.find((s) => s.id === c.subscriptionId) || null })),
  };
}
