import { fetchPublicText } from '../pipeline/drop-page.js';
import { isPublicHttpUrl } from '../util.js';
import { parseGeneric } from './generic.js';
import { parseWechat, isWechatArticle, WechatVerificationError } from './wechat.js';
import { readX, xStatus } from './x.js';

export async function readLink(url, { fetchImpl, allowFakeIp, env, max } = {}) {
  if (!isPublicHttpUrl(url)) throw new Error('只读取公开的 HTTP 或 HTTPS 链接');
  const address = new URL(url);
  const options = { fetchImpl, allowFakeIp, env, max };
  const status = xStatus(address);
  if (status) {
    try { return await readX(address.href, status, options); } catch { /* 继续读网页 */ }
  }

  const html = await fetchPublicText(address.href, options);
  if (isWechatArticle(address)) {
    try { return strip(parseWechat(html, address.href, max)); } catch (error) {
      if (error instanceof WechatVerificationError) throw error;
    }
  }
  return strip(parseGeneric(html, address.href, max));
}

// 旧调用方只认这几个字段。
const strip = ({ title, text, author, publishedAt, url, kind }) => ({ title, text, author, publishedAt, url, kind });
