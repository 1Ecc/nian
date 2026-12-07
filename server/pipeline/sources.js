// 刷：各个信号源的抓取。每个源返回统一结构的条目：
//   { extId, url, title, summary, author, publishedAt, score }
// 选型理由、访问限制和成本见 docs/调研-信号源.md。
import { fetch as proxyFetch, Socks5ProxyAgent } from 'undici';
import { clip, decodeEntities, evidenceUrl, fetchJson, isPublicHttpUrl, sleep, stripHtml } from '../util.js';
import { UserError } from '../follow.js';
import { fetchPublicText } from './drop-page.js';

const UA = 'nian/0.1 (personal, non-commercial)';

// ---------- AIHOT：X 账号、公众号、官方博客等数百个信源的聚合 ----------
// 匿名只读，同一 IP 约 60 次/分钟。个人非商用免费；对外商用须先取得书面授权。
// 程序化访问按对方要求使用 aihot-api/2.0.0 这个 User-Agent。
const AIHOT = 'https://aihot.news/api/v1/items';

function fromAihot(it) {
  return {
    extId: it.id,
    url: it.links?.original || it.links?.aihot || '',
    title: it.title || it.originalTitle || '',
    summary: it.summary || '',
    author: it.source?.name || 'AIHOT',
    publishedAt: it.publishedAt || it.discoveredAt || null,
    score: typeof it.score === 'number' ? it.score : null,
  };
}

async function fetchAihot(source, ctx) {
  const cfg = source.config;
  const maxPages = ctx.maxPages || (cfg.q ? 1 : (cfg.maxPages || 6));
  const out = [];
  let dispatcher;
  try {
    // 浏览器的 PAC 由浏览器执行。后端只给固定的 AIHOT 接口配置 SOCKS 出口。
    if (ctx.aihotSocksProxy && !ctx.fetchImpl && !ctx.aihotBase) {
      try {
        dispatcher = new Socks5ProxyAgent(ctx.aihotSocksProxy);
      } catch {
        throw new Error('AIHOT 的 SOCKS5 配置无效，请检查服务端配置');
      }
    }
    const fetchImpl = dispatcher ? (url, init) => proxyFetch(url, { ...init, dispatcher }) : ctx.fetchImpl;
    let cursor = '';
    for (let page = 0; page < maxPages; page += 1) {
      const params = new URLSearchParams({ mode: 'all', window: cfg.q || ctx.backfill ? '7d' : '24h', limit: cfg.q ? '30' : '100' });
      if (cfg.q) params.set('q', cfg.q);
      if (cursor) params.set('cursor', cursor);
      const url = `${ctx.aihotBase || AIHOT}?${params}`;
      const options = {
        headers: { 'User-Agent': 'aihot-api/2.0.0' }, fetchImpl, redirect: dispatcher ? 'error' : 'follow',
      };
      const data = await fetchJson(url, options).catch(err => {
        if (!dispatcher || !['ECONNRESET', 'UND_ERR_SOCKET'].includes(err.cause?.code)) throw err;
        return fetchJson(url, options);
      });
      out.push(...(data.items || []).map(fromAihot));
      cursor = data.page?.hasMore ? data.page.nextCursor : '';
      if (!cursor) break;
      await sleep(ctx.politeMs ?? 1100);
    }
    return out;
  } catch (err) {
    if ((err instanceof TypeError && err.message === 'fetch failed') || err?.name === 'TimeoutError') {
      const detail = err.cause?.code || (err.name === 'TimeoutError' ? 'TIMEOUT' : '');
      const code = /^[A-Z][A-Z0-9_]{1,40}$/.test(detail) ? `（${detail}）` : '';
      const route = dispatcher ? 'SOCKS5 代理' : '服务端网络';
      throw new Error(`AIHOT 连接失败${code}，请检查${route}`, { cause: err });
    }
    throw err;
  } finally {
    await dispatcher?.destroy();
  }
}

// ---------- Hacker News：官方数据的 Algolia 检索接口，免费，无需密钥 ----------
const HN = 'https://hn.algolia.com/api/v1';

function fromHn(hit) {
  const comments = `https://news.ycombinator.com/item?id=${hit.objectID}`;
  const stats = `HN ${hit.points ?? 0} 分，${hit.num_comments ?? 0} 条评论。`;
  return {
    extId: String(hit.objectID),
    url: hit.url || comments,
    title: hit.title || '',
    summary: clip(`${stats}${hit.story_text ? ` ${stripHtml(hit.story_text)}` : ''}`, 400),
    author: 'Hacker News',
    publishedAt: hit.created_at || null,
    score: null,
  };
}

async function fetchHn(source, ctx) {
  const since = Math.floor(Date.parse(ctx.sinceIso) / 1000);
  const searchSince = since - (ctx.backfill ? 0 : 2) * 86400;
  const cfg = source.config;
  const queries = cfg.q
    ? [`search_by_date?query=${encodeURIComponent(cfg.q)}&tags=story&numericFilters=created_at_i>${searchSince},points>20&hitsPerPage=20`]
    : [
        `search_by_date?tags=show_hn&numericFilters=created_at_i>${since},points>${cfg.showMin || 40}&hitsPerPage=40`,
        `search?tags=story&numericFilters=created_at_i>${since},points>${cfg.storyMin || 200}&hitsPerPage=30`,
      ];
  const seen = new Set();
  const out = [];
  for (const q of queries) {
    const data = await fetchJson(`${ctx.hnBase || HN}/${q}`, { fetchImpl: ctx.fetchImpl });
    for (const hit of data.hits || []) {
      if (seen.has(hit.objectID) || !hit.title) continue;
      seen.add(hit.objectID);
      out.push(fromHn(hit));
    }
  }
  return out;
}

// ---------- GitHub：一周内新建、涨星最快的项目。搜索接口未登录约 10 次/分钟 ----------
// 第一轮验证发现：按“新建 + 星多”搜，30 条里约 20 条是刷星的盗版软件引流仓库
// （简介都是“完整版安装包、全功能已启用”一类，语言多为 HTML）。按简介特征挡掉。
const STAR_FARM = /(full|complete|standalone|pre-?configured|ready[- ]to[- ]run|all features?|every feature|full[- ]feature)[^.]{0,60}(installer|setup|desktop|build|config|suite|toolkit|trainer)|\b(crack(ed)?|keygen|activat(ed|or)|trainer tool|executor)\b|\bbot 2026\b|\b20\d\d[: ]+(full|complete|secure|a friendly)/i;
export function looksLikeStarFarm(repo) {
  const text = `${repo.name || ''} ${repo.description || ''}`;
  return STAR_FARM.test(text) || (repo.language === 'HTML' && /desktop|installer|setup|config/i.test(text));
}

async function fetchGithub(source, ctx) {
  const cfg = source.config;
  const since = new Date(Date.parse(ctx.sinceIso) - (ctx.backfill ? 0 : 6) * 86400000).toISOString().slice(0, 10);
  const q = `created:>${since} stars:>${cfg.minStars || 300}${cfg.q ? ` ${cfg.q}` : ''}`;
  const url = `${ctx.githubBase || 'https://api.github.com'}/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${cfg.limit || 50}`;
  const data = await fetchJson(url, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' }, fetchImpl: ctx.fetchImpl });
  return (data.items || []).filter((r) => !looksLikeStarFarm(r)).map((r) => ({
    extId: String(r.id),
    url: r.html_url,
    title: r.full_name,
    summary: clip(`${r.description || '（没有简介）'} · ${r.stargazers_count} 星${r.language ? ` · ${r.language}` : ''} · 创建于 ${String(r.created_at).slice(0, 10)}`, 400),
    author: 'GitHub',
    publishedAt: r.created_at || null,
    score: null,
  }));
}

// ---------- RSS / Atom：Product Hunt 和用户自己加的订阅 ----------
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
}

function atomLink(block) {
  const links = [...block.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1]);
  const pick = links.find((a) => /rel=["']alternate["']/i.test(a)) || links.find((a) => !/rel=/i.test(a)) || links[0] || '';
  return decodeEntities(pick.match(/href=["']([^"']+)["']/i)?.[1] || '');
}

/** 解析 RSS 2.0 或 Atom。只取列表需要的字段，不处理命名空间里的扩展。 */
export function parseFeed(xml) {
  const blocks = [...String(xml).matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
  return blocks.map((b) => {
    const isAtom = /^<entry/i.test(b);
    const url = isAtom ? atomLink(b) : decodeEntities(tag(b, 'link'));
    const date = tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date');
    const parsed = date ? new Date(date) : null;
    return {
      extId: tag(b, 'guid') || tag(b, 'id') || url,
      url,
      title: stripHtml(tag(b, 'title')),
      // Product Hunt 的摘要末尾带“Discussion | Link”这类导航文字，去掉
      summary: clip(stripHtml(decodeEntities(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content') || tag(b, 'content:encoded'))).replace(/\s*Discussion\s*\|\s*Link\s*$/i, ''), 400),
      publishedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null,
    };
  }).filter((it) => it.title && it.extId);
}

// ---------- RSSHub：把没有订阅源的站点（GitHub Trending、X、公众号…）生成成 RSS ----------
// 来源里只存 RSSHub 路由（如 /github/trending/daily/any），实际地址在抓取时按当前 RSSHUB_BASE 拼出，
// 换实例（NIAN_RSSHUB_BASE）后已添加的源自动跟着走。
export const DEFAULT_RSSHUB_BASE = 'https://rsshub.app';

export function rsshubBase(env = process.env) {
  return String(env.NIAN_RSSHUB_BASE || DEFAULT_RSSHUB_BASE).trim().replace(/\/+$/, '');
}

/** 认出 `rsshub://github/trending/daily/any` 或以 / 开头的路由，返回规范路由；不是则返回 null。 */
export function parseRsshubRoute(text) {
  const t = String(text).trim();
  const route = /^rsshub:\/\//i.test(t) ? `/${t.slice(9).replace(/^\/+/, '')}` : /^\/(?!\/)/.test(t) ? t : null;
  if (route === null) return null;
  if (route.length < 2 || route.length > 200 || /\s|\.\.|[<>"\\]/.test(route) || !/^\/[\w\-.~%!$&'()*+,;=:@/?#]+$/.test(route)) {
    throw new UserError('RSSHub 路由格式不对，例如 rsshub://github/trending/daily/any');
  }
  return route;
}

export function rsshubUrl(route, base = rsshubBase()) {
  return `${base}${route}`;
}

function feedUrl(config) {
  return config.rsshub ? rsshubUrl(config.rsshub) : config.url;
}

async function fetchRss(source, ctx) {
  const xml = await fetchPublicText(feedUrl(source.config), { headers: { 'User-Agent': `Mozilla/5.0 ${UA}` }, fetchImpl: ctx.fetchImpl, allowFakeIp: Boolean(ctx.allowFakeIp) });
  const since = Date.parse(ctx.sinceIso);
  return parseFeed(xml)
    .filter((it) => !it.publishedAt || Date.parse(it.publishedAt) >= since)
    .slice(0, source.config.limit || 40)
    .map((it) => ({ ...it, author: source.name, score: null }));
}

// 关键词：同时去 AIHOT 和 Hacker News 搜。
async function fetchKeyword(source, ctx) {
  const q = source.config.q;
  const results = await Promise.allSettled([
    fetchAihot({ config: { q } }, ctx),
    fetchHn({ config: { q } }, ctx),
  ]);
  const ok = results.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value);
  if (!ok.length && results.every((r) => r.status === 'rejected')) throw results[0].reason;
  return ok;
}

export const SOURCE_KINDS = {
  aihot: fetchAihot,
  hn: fetchHn,
  github: fetchGithub,
  rss: fetchRss,
  keyword: fetchKeyword,
};

const sourceHomepages = {
  aihot: 'https://aihot.news/',
  hn: 'https://news.ycombinator.com/',
  github: 'https://github.com/trending',
};

/** 订阅源的实际抓取地址（RSSHub 源按当前 base 展开）。 */
export const sourceFeedUrl = feedUrl;

export function sourceWebsite(source, config) {
  if (source.kind === 'rss' && (config?.rsshub || config?.htmlUrl)) return evidenceUrl(config.htmlUrl);
  if (source.kind === 'rss') return source.builtin && source.id === 'ph' ? 'https://www.producthunt.com/' : evidenceUrl(config?.url);
  if (source.kind === 'x-account') {
    const handle = config?.handle;
    return typeof handle === 'string' && /^[A-Za-z0-9_]{2,15}$/.test(handle)
      ? `https://x.com/${handle}` : evidenceUrl(handle);
  }
  return Object.hasOwn(sourceHomepages, source.kind) ? sourceHomepages[source.kind] : '';
}

/** 第一次启动时写入的默认信号源。 */
export const DEFAULT_SOURCES = [
  { id: 'aihot', kind: 'aihot', name: 'AIHOT', descr: 'X 账号、公众号、官方博客等数百个 AI 信源的聚合，自带评分', config: {} },
  { id: 'hn', kind: 'hn', name: 'Hacker News', descr: 'Show HN 的新作品，和当天的高分讨论', config: {} },
  { id: 'github', kind: 'github', name: 'GitHub', descr: '一周内新建、涨星最快的项目', config: {} },
  { id: 'ph', kind: 'rss', name: 'Product Hunt', descr: '当天上线的新产品', config: { url: 'https://www.producthunt.com/feed' } },
];

/**
 * 把用户贴进来的一段话认成信号源。能认出三种：订阅地址、X 账号、关键词。
 * X 账号目前抓不了（需要付费的数据服务），先记下来并如实标注。
 */
export function sourceFromText(text) {
  const t = text.trim();
  const route = parseRsshubRoute(t);
  if (route) {
    if (!isPublicHttpUrl(rsshubUrl(route))) throw new UserError('RSSHub 实例地址（NIAN_RSSHUB_BASE）必须是公开的 HTTP 或 HTTPS 地址');
    return { kind: 'rss', name: clip(`RSSHub ${route}`, 60), descr: '通过 RSSHub 生成的订阅', config: { url: rsshubUrl(route), rsshub: route }, enabled: 1 };
  }
  const urlInput = /^(?:[a-z][\w+.-]*:\/\/|https?:|javascript:|data:|file:|\/\/)/i.test(t);
  if (urlInput && (!/^https?:\/\//i.test(t) || !isPublicHttpUrl(t))) throw new UserError('请使用公开且不含凭据的 HTTP 或 HTTPS 链接');
  const handle = t.match(/^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/)?@?([A-Za-z0-9_]{2,15})\/?$/);
  if (/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i.test(t) || /^@[A-Za-z0-9_]{2,15}$/.test(t)) {
    const name = handle ? `@${handle[1]}` : t;
    return { kind: 'x-account', name, descr: '已记下。单独盯 X 账号需要付费的数据服务，第一版还没接', config: { handle: handle?.[1] || t }, enabled: 0 };
  }
  if (urlInput) {
    return { kind: 'rss', name: new URL(t).hostname.replace(/^www\./, ''), descr: '你添加的订阅地址', config: { url: t }, enabled: 1 };
  }
  return { kind: 'keyword', name: clip(t, 40), descr: '你添加的关键词，在 AIHOT 和 Hacker News 里搜', config: { q: clip(t, 80) }, enabled: 1 };
}
