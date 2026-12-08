// OPML 订阅清单的读写。不引入 XML 库：只认 <outline> 标签上的属性，
// 拒绝 DOCTYPE / ENTITY（防实体膨胀），实体只解 XML 预定义的五个和数字引用。
import { UserError } from './follow.js';
import { decodeEntities } from './util.js';

export const MAX_OPML_BYTES = 512 * 1024;

const OUTLINE = /<outline\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTR = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** 返回 [{ title, xmlUrl, htmlUrl }]，嵌套分组里的订阅会被一并摊平。没有 xmlUrl 的分组节点忽略。 */
export function parseOpml(text) {
  const xml = String(text ?? '');
  if (!xml.trim()) throw new UserError('文件是空的');
  if (xml.length > MAX_OPML_BYTES) throw new UserError('文件太大了', 413);
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(xml)) throw new UserError('文件里含有不安全的声明（DOCTYPE/ENTITY），已拒绝');
  if (!/<opml\b/i.test(xml)) throw new UserError('这不是 OPML 文件');
  const body = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const out = [];
  for (const m of body.matchAll(OUTLINE)) {
    const attrs = {};
    for (const a of m[1].matchAll(ATTR)) attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? '').trim();
    if (!attrs.xmlurl) continue;
    out.push({ title: attrs.title || attrs.text || '', xmlUrl: attrs.xmlurl, htmlUrl: attrs.htmlurl || '' });
  }
  return out;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** feeds: [{ title, xmlUrl, htmlUrl? }] */
export function buildOpml(feeds, { title = '小念的信号源', now = new Date() } = {}) {
  const lines = feeds.map((f) => `    <outline type="rss" text="${esc(f.title)}" title="${esc(f.title)}" xmlUrl="${esc(f.xmlUrl)}"${f.htmlUrl ? ` htmlUrl="${esc(f.htmlUrl)}"` : ''}/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${esc(title)}</title>
    <dateCreated>${now.toUTCString()}</dateCreated>
  </head>
  <body>
${lines.join('\n')}
  </body>
</opml>
`;
}
