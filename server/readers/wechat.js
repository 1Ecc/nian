import { parseHTML } from 'linkedom';
import { clip, decodeEntities } from '../util.js';
import { plainText } from './generic.js';

export function isWechatArticle(url) {
  return url.hostname === 'mp.weixin.qq.com' && url.pathname.startsWith('/s');
}

export class WechatVerificationError extends Error {
  constructor() {
    super('公众号要求验证，稍后再试');
  }
}

// 只解析字符串字面量。文章页常用 JS 转义写入标题和账号名。
function pageVar(html, name) {
  const match = html.match(new RegExp(String.raw`\bvar\s+${name}\s*=\s*(?:"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)')`));
  return decodeEntities((match?.[1] ?? match?.[2] ?? '')
    .replace(/\\(?:u([\da-f]{4})|x([\da-f]{2})|([\\/'"nrt]))/gi, (_, unicode, hex, escaped) =>
      unicode || hex ? String.fromCharCode(parseInt(unicode || hex, 16)) : ({ n: '\n', r: '\r', t: '\t' }[escaped] ?? escaped)));
}

export function wechatBizFromHtml(html) {
  const biz = pageVar(html, 'biz').trim();
  if (biz) return biz;
  const param = decodeEntities(html).match(/[?&]__biz=([^&#"'<>\s]+)/)?.[1];
  if (!param) return '';
  try { return decodeURIComponent(param); } catch { return ''; }
}

export function parseWechat(html, url, max = 3000) {
  const { document } = parseHTML(html);
  const content = document.querySelector('#js_content');
  for (const node of content?.querySelectorAll('script, style, noscript') ?? []) node.remove();
  const images = content?.querySelectorAll('img').length ?? 0;
  const text = plainText(content, max);
  if (!text && /环境异常|完成验证/.test(html)) throw new WechatVerificationError();
  if (!text) throw new Error('没有读到公众号正文');
  const title = document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim()
    || pageVar(html, 'msg_title').trim() || document.title?.trim() || clip(text, 100);
  const name = pageVar(html, 'nickname').trim()
    || document.querySelector('meta[name="author"], meta[property="author"]')?.getAttribute('content')?.trim()
    || document.querySelector('#js_name')?.textContent.trim();
  const ct = pageVar(html, 'ct');
  const date = new Date(/^\d+$/.test(ct) ? Number(ct) * 1000 : NaN);
  return { title, text, author: name ? `公众号：${name}` : '', publishedAt: Number.isFinite(+date) ? date.toISOString() : null, url, kind: 'wechat', images };
}
