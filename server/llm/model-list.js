// “获取模型列表”：用一份草稿或已保存连接的密钥，向服务商拉取可用模型，并与本地目录快照合并。
// 密钥只用于这一次请求，绝不出现在返回值里；错误一律翻译成人话，不带上游原文。
import { UserError } from '../follow.js';
import { isPublicHttpUrl } from '../util.js';
import { endpoint, readConnections } from './connections.js';
import { createPublicModelFetch } from './public-fetch.js';
import { PROVIDERS, catalogSyncedAt, getProvider } from './providers.js';

const MAX_MODELS = 500;
const MESSAGES = {
  invalid_key: 'Key 无效，请检查是否复制完整、是否属于这家服务商',
  insufficient_balance: '余额不足，请到服务商控制台充值后再试',
  bad_endpoint: '地址不对或服务不可用，请检查接口地址',
  rate_limited: '请求太频繁，稍后再试',
  network: '网络不通，连不上这个地址',
  unknown: '拉取失败，请检查接口地址与 Key',
};
const fail = (code) => ({ ok: false, code, error: MESSAGES[code] });

function classify(status, text) {
  if (status === 402 || (status !== 401 && /insufficient|balance|quota exceeded|arrears|余额|欠费/i.test(text))) return 'insufficient_balance';
  if (status === 401 || status === 403) return 'invalid_key';
  if (status === 429) return 'rate_limited';
  if (status === 404 || status >= 500) return 'bad_endpoint';
  return 'unknown';
}

function target(provider, baseUrl) {
  if (provider.protocol === 'anthropic') {
    return `${baseUrl.replace(/\/v1$/, '')}/v1/models?limit=1000`;
  }
  return `${baseUrl}/models`;
}

function headersFor(provider, apiKey) {
  if (provider.protocol === 'anthropic') return { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', Accept: 'application/json' };
  return { Accept: 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) };
}

/** 与目录快照合并：命中的带上下文/价格等元数据，未命中的只有 id。目录里较新的排前面。 */
export function mergeCatalog(provider, remote) {
  const info = PROVIDERS.find((p) => p.id === provider.id)?.modelInfo || {};
  const models = remote.map(({ id, name }) => {
    const known = info[id];
    return known ? { id, name: known.name || name || id, inCatalog: true, ...known } : { id, name: name || id, inCatalog: false };
  });
  return models.sort((a, b) => Number(b.inCatalog) - Number(a.inCatalog)
    || (b.releaseDate || '').localeCompare(a.releaseDate || '') || a.id.localeCompare(b.id));
}

export async function listProviderModels(config, input, { fetchImpl } = {}) {
  let providerId = input.providerId;
  let baseUrl = input.baseUrl;
  let apiKey = String(input.apiKey ?? '').trim();
  if (input.connectionId != null) {
    // 读取的是当前用户自己的连接文件，别人的 ID 在这里等同于不存在。
    const state = readConnections(config);
    const saved = state.connections.find((c) => c.id === String(input.connectionId));
    if (!saved) throw new UserError('找不到这条连接', 404);
    if (saved.mode === 'subscription') {
      return { ok: true, subscription: true, models: [], message: '本机订阅不需要拉取模型列表，模型由你电脑上登录的工具决定' };
    }
    providerId = saved.providerId;
    baseUrl = saved.baseUrl;
    apiKey = state.credentials[saved.id]?.apiKey || '';
  }
  let provider;
  try { provider = getProvider(providerId); } catch (err) { throw new UserError(err.message); }
  let base;
  try { base = endpoint(baseUrl || provider.baseUrl); } catch (err) { throw new UserError(err.message); }
  if (!base.startsWith('https://') || !isPublicHttpUrl(base)) throw new UserError('模型接口须使用公网 HTTPS 地址');
  if (!apiKey && provider.protocol === 'anthropic') throw new UserError('请先填写 API 密钥');

  const doFetch = fetchImpl || createPublicModelFetch({ allowFakeIp: !config.allowRemote });
  let res;
  let text = '';
  try {
    res = await doFetch(target(provider, base), { method: 'GET', headers: headersFor(provider, apiKey), signal: AbortSignal.timeout(15000), redirect: 'error' });
    text = await res.text();
  } catch {
    return fail('network');
  }
  if (!res.ok) return fail(classify(res.status, text));
  let data;
  try { data = JSON.parse(text); } catch { return fail('bad_endpoint'); }
  const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : null;
  if (!rows) return fail('bad_endpoint');
  const seen = new Set();
  const remote = [];
  for (const row of rows) {
    const id = String(typeof row === 'string' ? row : row?.id ?? '').trim();
    if (!id || id.length > 160 || /[\r\n\0]/.test(id) || seen.has(id)) continue;
    seen.add(id);
    remote.push({ id, name: typeof row === 'object' ? String(row.display_name || row.name || '').slice(0, 160) : '' });
    if (remote.length >= MAX_MODELS) break;
  }
  return { ok: true, subscription: false, providerId: provider.id, count: remote.length, models: mergeCatalog(provider, remote), catalogSyncedAt };
}
