import { fetchPublicText } from '../pipeline/drop-page.js';
import { isPublicHttpUrl } from '../util.js';
import { parseGeneric } from './generic.js';
import { parseWechat, isWechatArticle, WechatVerificationError } from './wechat.js';
import { readX, xStatus } from './x.js';

export async function readLink(url, { fetchImpl, allowFakeIp, env } = {}) {
  if (!isPublicHttpUrl(url)) throw new Error('只读取公开的 HTTP 或 HTTPS 链接');
  const address = new URL(url);
  const options = { fetchImpl, allowFakeIp, env };
  const status = xStatus(address);
  if (status) {
    try { return await readX(address.href, status, options); } catch { /* 继续读网页 */ }
  }

  const html = await fetchPublicText(address.href, options);
  if (isWechatArticle(address)) {
    try { return parseWechat(html, address.href); } catch (error) {
      if (error instanceof WechatVerificationError) throw error;
    }
  }
  return parseGeneric(html, address.href);
}
