// 上游响应只用于判别错误和提取模型 ID。接口错误使用固定文案。
import { UserError } from '../follow.js';
import { isPublicHttpUrl } from '../util.js';
import { createPublicModelFetch } from './public-fetch.js';

const messages = {
  missing_key: ['请重新粘贴 Key', '保存 Key 后再检查连接'],
  invalid_key: ['Key 不对', '检查是否复制完整、是不是这家服务商的 Key'],
  insufficient_balance: ['账户余额不足', '到服务商控制台充值后再检查一次'],
  bad_endpoint: ['接口地址不对，或服务暂时不可用', '核对接口地址'],
  rate_limited: ['请求太频繁', '等一分钟再试'],
  network: ['连不上这个地址', '检查网络或换个地址'],
  unknown: ['没能连上', '检查 Key 和接口地址'],
};
export function modelFailure(code) {
  const [title, tip] = messages[code];
  return { ok: false, code, title, tip };
}

export function endpoint(value, scoped = false) {
  const raw = String(value ?? '').trim();
  let url;
  try { url = new URL(raw); } catch { throw new UserError('接口地址要是完整的 http:// 或 https:// 地址'); }
  if (raw.length > 1000 || !/^https?:\/\//i.test(raw) || url.username || url.password || /[?#\r\n]/.test(raw)) {
    throw new UserError('接口地址只接受 http(s)，不能包含账号、查询参数或片段');
  }
  if (scoped && (url.protocol !== 'https:' || !isPublicHttpUrl(url.href))) throw new UserError('模型接口须使用公网 HTTPS 地址');
  return url.toString().replace(/\/+$/, '');
}

export function mergeCatalog(provider, ids) {
  return ids.map(id => {
    const known = Object.hasOwn(provider.modelInfo, id) ? provider.modelInfo[id] : null;
    return { id, name: id, contextWindow: null, inputCostPerM: null, outputCostPerM: null, structuredOutput: null, ...known, inCatalog: !!known };
  }).sort((a, b) => Number(b.inCatalog) - Number(a.inCatalog)
    || (b.releaseDate || '').localeCompare(a.releaseDate || '') || a.id.localeCompare(b.id));
}

export async function listProviderModels(config, provider, baseUrl, apiKey, { fetchImpl } = {}) {
  if (!apiKey || /[\r\n\0]/.test(apiKey) || apiKey.length > 4000) return modelFailure('invalid_key');
  const anthropic = provider.protocol === 'anthropic';
  const url = anthropic ? baseUrl.replace(/\/v1$/, '') + '/v1/models?limit=1000' : baseUrl + '/models';
  const headers = anthropic ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' } : { Authorization: 'Bearer ' + apiKey };
  const doFetch = fetchImpl || (config.user ? createPublicModelFetch({ allowFakeIp: !config.allowRemote }) : fetch);
  let res, text;
  try {
    res = await doFetch(url, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
    text = await res.text();
  } catch { return modelFailure('network'); }
  if (!res.ok) {
    if (res.status === 401) return modelFailure('invalid_key');
    if (res.status === 402 || /insufficient|balance|quota exceeded|arrears|余额|欠费/i.test(text)) return modelFailure('insufficient_balance');
    if (res.status === 403) return modelFailure('invalid_key');
    if (res.status === 429) return modelFailure('rate_limited');
    if ([404, 405, 501].includes(res.status) && provider.models.length) {
      return { ok: true, models: [], message: '服务商没给模型列表，先用目录里的常用模型' };
    }
    return modelFailure(res.status === 404 || res.status >= 500 ? 'bad_endpoint' : 'unknown');
  }
  let data;
  try { data = JSON.parse(text); } catch { return modelFailure('bad_endpoint'); }
  const rows = data?.data ?? data?.models;
  if (!Array.isArray(rows)) return modelFailure('bad_endpoint');
  const ids = new Set();
  for (const row of rows) {
    const id = typeof row === 'string' ? row : row?.id;
    if (typeof id !== 'string' || !id.trim() || id.length > 160 || /[\r\n\0]/.test(id) || id === apiKey || (apiKey.length >= 8 && id.includes(apiKey))) continue;
    ids.add(id.trim());
    if (ids.size === 500) break;
  }
  return { ok: true, models: [...ids] };
}
