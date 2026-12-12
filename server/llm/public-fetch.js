import https from 'node:https';
import { createPublicLookup, publicLookup } from '../pipeline/drop-page.js';
import { isPublicHttpUrl } from '../util.js';

// URL 来自用户。直接用经过校验的 DNS 结果连到公网，不跟随重定向。
export function createPublicModelFetch({ allowFakeIp = false } = {}) {
  const lookup = allowFakeIp ? createPublicLookup({ allowFakeIp: true }) : publicLookup;
  return async function fetchPublicModel(input, init) {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.protocol !== 'https:' || !isPublicHttpUrl(url.href) || !['POST', 'GET'].includes(request.method)) {
      throw new Error('模型接口须使用公网 HTTPS 地址');
    }
    const body = request.method === 'GET' ? Buffer.alloc(0) : Buffer.from(await request.arrayBuffer());
    return new Promise((resolve, reject) => {
      const req = https.request(url, {
        method: request.method, lookup, agent: false, signal: request.signal,
        headers: { ...Object.fromEntries(request.headers), ...(body.length ? { 'Content-Length': body.length } : {}), 'Accept-Encoding': 'identity' },
      }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400) {
          res.destroy();
          reject(new Error('模型接口不能重定向'));
          return;
        }
        const chunks = [];
        let size = 0;
        res.on('data', chunk => {
          size += chunk.length;
          if (size > 4 * 1024 * 1024) res.destroy(new Error('模型响应过大'));
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => {
          const payload = [204, 205].includes(res.statusCode) ? null : Buffer.concat(chunks);
          resolve(new Response(payload, { status: res.statusCode, headers: res.headers }));
        });
      });
      req.on('error', reject);
      req.end(body.length ? body : undefined);
    });
  };
}

export const fetchPublicModel = createPublicModelFetch();
