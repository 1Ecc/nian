// 「丢给小念」的读链接：当场读全文，并把读取过程、读到多少、读不到的原因一起交给界面。
// 顺序：登录墙直接说明 → 专用读取器（X 单帖、公众号、B 站、GitHub）→ 通用正文（Readability）→ Jina Reader 兜底。
import { fetchPublicText, PublicFetchError } from '../pipeline/drop-page.js';
import { clip, isPublicHttpUrl } from '../util.js';
import { parseGeneric } from './generic.js';
import { parseWechat, isWechatArticle, WechatVerificationError, wechatBizFromHtml } from './wechat.js';
import { readX, xStatus } from './x.js';

export const FULL_MAX = 20000;
const ENOUGH = 200;
const WALLS = [
  [/(^|\.)zhihu\.com$/, '知乎'], [/(^|\.)xiaohongshu\.com$|(^|\.)xhslink\.com$/, '小红书'],
  [/(^|\.)douyin\.com$/, '抖音'], [/(^|\.)weibo\.(com|cn)$/, '微博'],
];

const ok = (text) => ({ tone: 'ok', text });
const warn = (text) => ({ tone: 'bad', text });
const words = (text) => String(text || '').replace(/\s+/g, '').length;
const fmt = (n) => Number(n).toLocaleString('en-US');
const wallSite = (url) => WALLS.find(([re]) => re.test(url.hostname.replace(/\.$/, '')))?.[1];

class ReaderWall extends PublicFetchError {
  constructor(site) {
    super(site);
    this.site = site;
  }
}

function done(base, steps) {
  const text = base.text.slice(0, FULL_MAX);
  return { images: null, ...base, text, chars: words(text), steps };
}

export function dropArticle(result) {
  if (!result?.text && result?.quality !== 'wall') return null;
  const { url, title, author, publishedAt, text, quality, chars, images, reader } = result;
  return { url, title, author, publishedAt, text, quality, chars, images, reader };
}

function wallResult(site, url, steps) {
  steps.push(ok(`认出：${site}`), warn(`${site}要登录才给看全文，服务器读不到`));
  return done({ title: '', text: '', author: site, publishedAt: null, url, kind: 'wall', site, reader: '—',
    quality: 'wall', why: `${site}要登录才给看全文，服务器上读不到。`, fix: '把正文复制进来，小念照样会读。' }, steps);
}

async function readBilibili(address, opts, steps) {
  if (!/(^|\.)bilibili\.com$/.test(address.hostname)) return null;
  const bvid = address.pathname.match(/\/video\/(BV[0-9A-Za-z]{10})/)?.[1];
  if (!bvid) return null;
  steps.push(ok('认出：B 站视频'));
  const data = JSON.parse(await fetchPublicText(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, opts));
  const v = data?.data;
  if (data?.code !== 0 || !v?.title) throw new Error('B 站接口没有返回这个视频');
  const text = clip([v.desc, v.dynamic].filter(Boolean).join('\n'), FULL_MAX) || v.title;
  steps.push(ok('用 B 站公开接口：读到标题、简介'));
  return done({
    title: v.title, text, author: v.owner?.name ? `B 站：${v.owner.name}` : 'B 站', reader: 'B 站接口', kind: 'bilibili',
    publishedAt: Number.isFinite(v.pubdate) ? new Date(v.pubdate * 1000).toISOString() : null, url: address.href,
    quality: 'partial', why: '视频内容读不到，只读到简介。', fix: '想让小念看内容，贴几句你记下的要点。',
  }, steps);
}

async function readGithub(address, opts, steps) {
  if (address.hostname.replace(/^www\./, '') !== 'github.com') return null;
  const [owner, repo, extra] = address.pathname.split('/').filter(Boolean);
  if (!owner || !repo || extra) return null;
  steps.push(ok('认出：GitHub 仓库'));
  const headers = { 'User-Agent': 'nian/0.1', Accept: 'application/vnd.github+json' };
  const meta = JSON.parse(await fetchPublicText(`https://api.github.com/repos/${owner}/${repo}`, { ...opts, headers }));
  let readme = '';
  try {
    readme = await fetchPublicText(`https://api.github.com/repos/${owner}/${repo}/readme`, { ...opts, headers: { ...headers, Accept: 'application/vnd.github.raw' } });
  } catch (err) {
    if (err instanceof PublicFetchError) throw err;
  }
  const text = clip([meta.description, readme.replace(/<[^>]+>/g, ' ')].filter(Boolean).join('\n\n'), FULL_MAX);
  steps.push(ok(`用 GitHub 接口：简介 + README · ${fmt(meta.stargazers_count || 0)} 星`));
  return done({
    title: meta.full_name || `${owner}/${repo}`, text, author: 'GitHub', reader: 'GitHub 接口', kind: 'github',
    publishedAt: meta.pushed_at || null, url: address.href, quality: words(text) >= ENOUGH ? 'full' : 'partial',
  }, steps);
}

/** Jina Reader：替我们渲染页面再抽正文。免费、有频率限制；只在前面都读不到时才用。 */
async function readJina(address, opts, config) {
  const headers = { Accept: 'text/plain', 'X-Return-Format': 'markdown', ...(config.jinaKey && { Authorization: `Bearer ${config.jinaKey}` }) };
  const raw = await fetchPublicText(`https://r.jina.ai/${address.href}`, { ...opts, headers, timeoutMs: 25000 });
  const title = raw.match(/^Title:\s*(.+)$/m)?.[1]?.trim() || '';
  const body = (raw.split(/^Markdown Content:\s*$/m)[1] ?? raw)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[#>*\-\s]+/gm, '').replace(/\n{2,}/g, '\n').trim();
  return { title, text: clip(body, FULL_MAX) };
}

/**
 * 读一个链接的全文。返回 { title, text, author, publishedAt, url, kind, quality, chars, images, reader, steps, why?, fix?, site, biz? }。
 * quality：full 读到全文 / partial 只读到一部分 / wall 要登录读不到 / fail 读不到。
 */
export async function readFull(url, { fetchImpl, allowFakeIp, config = {} } = {}) {
  if (!isPublicHttpUrl(url)) throw new Error('只读取公开的 HTTP 或 HTTPS 链接');
  const address = new URL(url);
  const host = address.hostname.replace(/^www\./, '');
  const opts = { fetchImpl, allowFakeIp, checkUrl: (target) => {
    const site = wallSite(target);
    if (site) throw new ReaderWall(site);
  } };
  const steps = [];

  const wall = wallSite(address);
  if (wall) return wallResult(wall, url, steps);

  const status = xStatus(address);
  if (status) {
    steps.push(ok('认出：X 单帖'));
    try {
      const x = await readX(address.href, status, { ...opts, max: FULL_MAX });
      steps.push(ok(`读到帖子正文 · ${x.author}`));
      return done({ ...x, site: 'X', reader: 'X 单帖读取器', quality: 'full', handle: x.author.replace(/^X：@/, '') }, steps);
    } catch (err) {
      if (err instanceof ReaderWall) return wallResult(err.site, url, steps);
      if (err instanceof PublicFetchError) throw err;
      steps.push(warn('fxtwitter 和官方 oEmbed 都没读到，换成读网页'));
    }
  }

  for (const special of [readBilibili, readGithub]) {
    try {
      const out = await special(address, opts, steps);
      if (out) return { ...out, site: out.kind === 'bilibili' ? 'B 站' : 'GitHub' };
    } catch (err) {
      if (err instanceof ReaderWall) return wallResult(err.site, url, steps);
      if (err instanceof PublicFetchError) throw err;
      steps.push(warn(clip(err.message, 60)));
    }
  }

  let html = '';
  let generic = null;
  try {
    html = await fetchPublicText(address.href, opts);
  } catch (err) {
    if (err instanceof ReaderWall) return wallResult(err.site, url, steps);
    if (err instanceof PublicFetchError) throw err;
    steps.push(warn(`直接读：${clip(err.message, 50)}`));
  }
  if (html && isWechatArticle(address)) {
    steps.push(ok('认出：公众号文章'));
    try {
      const w = parseWechat(html, address.href, FULL_MAX);
      const chars = words(w.text);
      steps.push(ok(`用「公众号正文」读取器：读到全文 ${fmt(chars)} 字${w.images ? ` · ${w.images} 张配图` : ''}`));
      return done({ ...w, site: '微信公众号', reader: '公众号读取器', quality: 'full', biz: wechatBizFromHtml(html) }, steps);
    } catch (err) {
      if (err instanceof WechatVerificationError) {
        steps.push(warn('公众号要求验证'));
        return done({ title: '', text: '', author: '', publishedAt: null, url, kind: 'wechat', site: '微信公众号', reader: '—',
          quality: 'fail', why: '公众号这会儿要求验证，读不到。', fix: '稍后再试，或把正文粘进来。' }, steps);
      }
    }
  }
  if (html) {
    if (!steps.length) steps.push(ok(`认出：普通网页 · ${host}`));
    try {
      generic = parseGeneric(html, address.href, FULL_MAX);
      if (!generic.fromMeta && words(generic.text) >= ENOUGH) {
        steps.push(ok(`用「通用正文」读取器：读到 ${fmt(words(generic.text))} 字`));
        return done({ ...generic, site: host, reader: '通用正文读取器', quality: 'full' }, steps);
      }
      steps.push(warn('页面里正文太少（可能要浏览器渲染）'));
    } catch {
      steps.push(warn('页面里没有读到正文'));
    }
  }

  if (config.jinaReader !== false) {
    try {
      const j = await readJina(address, opts, config);
      if (words(j.text) >= ENOUGH) {
        steps.push(ok(`换 Jina 兜底：读到 ${fmt(words(j.text))} 字`));
        return done({ title: j.title || generic?.title || host, text: j.text, author: generic?.author || '', publishedAt: generic?.publishedAt || null,
          url, kind: 'jina', site: host, reader: 'Jina 兜底', quality: 'full' }, steps);
      }
      steps.push(warn('换 Jina 兜底：也只拿到页面外壳'));
    } catch (err) {
      steps.push(warn(`换 Jina 兜底：${clip(err.message, 40)}`));
    }
  }

  if (generic?.text) {
    return done({ ...generic, site: host, reader: '网页摘要', quality: 'partial',
      why: '只读到网页的标题和简介。', fix: '想让小念读全文，把正文粘进来。' }, steps);
  }
  return done({ title: '', text: '', author: '', publishedAt: null, url, kind: 'fail', site: host, reader: '—', quality: 'fail',
    why: '这个网页读不到内容。', fix: '把正文复制进来，小念照样会读。' }, steps);
}

