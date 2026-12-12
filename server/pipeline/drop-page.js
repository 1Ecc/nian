import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isPublicHttpUrl, MAX_TEXT_BYTES, readLimitedText } from '../util.js';

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const FAKE_IP = /^198\.1[89]\./;

export class PublicFetchError extends Error {}

export function createPublicLookup({ allowFakeIp = false } = {}) {
  return function lookup(host, options, callback) {
    dns.lookup(host, { all: true, family: 4 }, (error, addresses) => {
      if (error) return callback(error);
      const ok = (addr) => isPublicHttpUrl('http://' + addr) || (allowFakeIp && FAKE_IP.test(addr));
      if (!addresses.length || addresses.some(a => !ok(a.address))) {
        return callback(new PublicFetchError('地址未解析到公网'));
      }
      if (options.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

export const publicLookup = createPublicLookup({ allowFakeIp: false });
const localPublicLookup = createPublicLookup({ allowFakeIp: true });

async function openPublic(url, { headers, signal, fetchImpl, allowFakeIp = false }) {
  if (fetchImpl) {
    const res = await fetchImpl(url.href, { headers, signal, redirect: 'manual', lookup: publicLookup });
    return { status: res.status, headers: res.headers, body: res.body, redirected: res.redirected, close: () => res.body?.cancel().catch(() => {}) };
  }
  const client = url.protocol === 'https:' ? https : http;
  const lookup = allowFakeIp ? localPublicLookup : publicLookup;
  return new Promise((resolve, reject) => {
    const req = client.get(url, { lookup, agent: false, signal, headers }, res => {
      resolve({ status: res.statusCode, headers: new Headers(res.headers), body: res, close: () => res.destroy() });
    });
    req.on('error', reject);
  });
}

/** 每跳校验地址，让套接字直接使用已检查的 DNS 结果。 */
export async function fetchPublicText(raw, {
  fetchImpl, headers = { 'User-Agent': 'Mozilla/5.0 Nian' }, timeoutMs = 15000, allowFakeIp = false,
  signal: deadline, checkUrl,
} = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = deadline ? AbortSignal.any([deadline, timeout]) : timeout;
  const requestHeaders = new Headers(headers);
  for (let hop = 0; hop <= 3; hop += 1) {
    signal.throwIfAborted();
    if (!isPublicHttpUrl(raw)) throw new PublicFetchError('只读取公开的 HTTP 或 HTTPS 链接');
    const url = new URL(raw);
    checkUrl?.(url);
    const res = await openPublic(url, { fetchImpl, headers: Object.fromEntries(requestHeaders), signal, allowFakeIp });
    try {
      if (res.redirected) throw new PublicFetchError('必须逐跳检查重定向');
      if (REDIRECTS.has(res.status)) {
        const location = res.headers.get('location');
        if (!location || hop === 3) throw new Error('页面重定向无效或次数过多');
        const next = new URL(location, url);
        if (next.origin !== url.origin) {
          for (const name of ['authorization', 'proxy-authorization', 'cookie']) requestHeaders.delete(name);
        }
        raw = next.href;
        continue;
      }
      if (res.status < 200 || res.status >= 300) throw new Error(`${url.hostname} 返回 ${res.status}`);
      if (Number(res.headers.get('content-length')) > MAX_TEXT_BYTES) throw new Error('页面过大，超过 5 MB');
      return await readLimitedText(res.body, { ignoreBOM: true });
    } finally {
      res.close();
    }
  }
}
