// 刷：各个信号源的抓取。每个源返回统一结构的条目：
//   { extId, url, title, summary, author, publishedAt, score }
// 选型理由、访问限制和成本见 docs/调研-信号源.md。
import { fetch as proxyFetch, Socks5ProxyAgent } from 'undici';
import { clip, dayOf, decodeEntities, evidenceUrl, fetchJson, isPublicHttpUrl, nowIso, shiftDay, sleep, stripHtml } from '../util.js';
import { UserError } from '../follow.js';
import { fetchPublicText } from './drop-page.js';
import { isWechatArticle, parseWechat, wechatBizFromHtml, WechatVerificationError } from '../readers/wechat.js';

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
  const items = await fetchFeed(feedUrl(source.config), ctx);
  return items
    .slice(0, source.config.limit || 40)
    .map((it) => ({ ...it, author: source.name, score: null }));
}

const since = (items, sinceIso) => {
  const cutoff = Date.parse(sinceIso);
  return items.filter(it => !it.publishedAt || !(Date.parse(it.publishedAt) < cutoff));
};

async function fetchFeed(url, ctx) {
  const xml = await fetchPublicText(url, { ...ctx, headers: { 'User-Agent': `Mozilla/5.0 ${UA}` } });
  return since(parseFeed(xml), ctx.sinceIso);
}

// ---------- X 账号与公众号的站点级订阅桥 ----------
// X 默认走免费的 fxtwitter 时间线接口（非官方，可能中断）；站长也可以改用自建 RSSHub。不接付费接口。
const X_BRIDGE_MISSING = 'X 账号还没接数据桥（NIAN_X_BRIDGE）';
const WECHAT_BRIDGE_MISSING = '公众号还没接订阅桥（NIAN_WECHAT_RSS_BASE）';
const X_BRIDGES = new Set(['fxtwitter', 'rsshub']);
const xBridgeOn = ({ xBridge }) => X_BRIDGES.has(xBridge);
const wechatBridgeOn = (cfg, { wechatRssBase }) => Boolean(cfg?.feedUrl || wechatRssBase);
const X_PAGES = 3;
const X_LOOKBACK_DAYS = 3;
const X_PAUSE_MS = 1500;
let lastX;

export function xHandle(text) {
  const home = text.match(/^https?:\/\/(?:www\.)?(?:x\.com|(?:mobile\.)?twitter\.com)\/@?([a-z0-9_]{1,15})(?:\/status\/\d+)?\/?(?:[?#].*)?$/i);
  return home?.[1] || text.match(/^@([a-z0-9_]{1,15})$/i)?.[1] || '';
}

/** 某时区里某天 00:00 对应的 UTC 时刻。 */
function zonedMidnight(day, tz) {
  const utc = Date.parse(`${day}T00:00:00Z`);
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  let lo = utc - 86400000;
  let hi = utc + 86400000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (format.format(mid) < day) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * X 账号的收帖窗口：前一天 00:00（站点时区）起；上次成功更早时从上次成功起补抓，最多回溯 3 天。
 */
export function xWindowStart({ now = new Date(), tz = 'Asia/Shanghai', lastOkAt = null } = {}) {
  const yesterday = shiftDay(dayOf(now, tz), -1);
  let start = zonedMidnight(yesterday, tz);
  const last = Date.parse(lastOkAt || '');
  if (Number.isFinite(last) && last < start) start = Math.max(last, +now - X_LOOKBACK_DAYS * 86400000);
  return start;
}

const tweetTime = (t) => {
  if (Number.isFinite(t?.created_timestamp)) return t.created_timestamp * 1000;
  const ms = Date.parse(t?.created_at || '');
  return Number.isFinite(ms) ? ms : NaN;
};

/** fxtwitter 时间线：翻页直到越过窗口，过滤转发、回复和旧帖。返回条目，并在 stats 上记下漏斗。 */
async function fetchFxTwitter(handle, author, source, ctx) {
  const base = (ctx.fxtwitterBase || 'https://api.fxtwitter.com').replace(/\/+$/, '');
  const start = xWindowStart({ now: ctx.now ? new Date(ctx.now) : new Date(), tz: ctx.tz, lastOkAt: source.last_ok_at });
  const stats = { got: 0, rt: 0, reply: 0, old: 0, keep: 0, at: nowIso(), via: 'fxtwitter' };
  const out = [];
  let cursor = '';
  const pages = Math.min(X_PAGES, ctx.maxPages ?? X_PAGES);
  for (let page = 0; page < pages; page += 1) {
    const url = `${base}/2/profile/${encodeURIComponent(handle)}/statuses${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
    let data;
    try {
      data = JSON.parse(await fetchPublicText(url, { ...ctx, headers: { 'User-Agent': `Mozilla/5.0 ${UA}` } }));
    } catch (err) {
      const why = /返回 (\d+)/.exec(err?.message || '')?.[1];
      throw new Error(`fxtwitter 不可用${why ? `（${why}）` : ''}`, { cause: err });
    }
    if (Number.isInteger(data?.code) && data.code !== 200) throw new Error(`fxtwitter 不可用（${data.code}）`);
    if (!Array.isArray(data?.results)) throw new Error('fxtwitter 返回的时间线格式不正确');
    const results = data.results;
    let oldest = Infinity;
    for (const t of results) {
      stats.got += 1;
      const at = tweetTime(t);
      if (Number.isFinite(at)) oldest = Math.min(oldest, at);
      const by = String(t?.author?.screen_name || '');
      if (t?.reposted_by || by.toLowerCase() !== handle.toLowerCase()) { stats.rt += 1; continue; }
      if (t?.replying_to) { stats.reply += 1; continue; }
      if (!Number.isFinite(at) || at < start) { stats.old += 1; continue; }
      const text = typeof t.text === 'string' ? t.text : '';
      const id = /^\d+$/.test(String(t.id || '')) ? String(t.id) : '';
      if (!id || !text) continue;
      out.push({
        extId: id, url: evidenceUrl(t.url) || `https://x.com/${handle}/status/${id}`, title: clip(text, 100), summary: clip(text, 400),
        author, publishedAt: new Date(at).toISOString(), score: Number.isFinite(t.likes) ? t.likes : null,
      });
    }
    cursor = data?.cursor?.bottom || '';
    if (!cursor || !results.length || oldest < start || page + 1 === pages) break;
    await (ctx.sleep ?? sleep)(X_PAUSE_MS);
  }
  stats.keep = out.length;
  Object.defineProperty(out, 'stats', { value: stats, enumerable: false });
  return out;
}

async function fetchXAccount(source, ctx) {
  if (!xBridgeOn(ctx)) throw new Error(X_BRIDGE_MISSING);
  const saved = String(source.config.handle ?? '');
  const handle = /^[a-z0-9_]{1,15}$/i.test(saved) ? saved : xHandle(saved);
  if (!handle) throw new Error('请添加有效的 X 账号主页或 @账号名');
  const author = `X：@${handle}`;
  const fetchAccount = async () => {
    if (ctx.xBridge === 'fxtwitter') return fetchFxTwitter(handle, author, source, ctx);
    const items = await fetchFeed(rsshubUrl(`/twitter/user/${handle}`, ctx.rsshubBase), ctx);
    return items.slice(0, 40).map(it => ({ ...it, author, score: null }));
  };
  if (ctx.preview) return fetchAccount();
  const previous = lastX;
  const job = (async () => {
    if (previous) {
      await previous.done;
      ctx.signal?.throwIfAborted();
      const wait = X_PAUSE_MS - (performance.now() - previous.finished);
      if (wait > 0) await (ctx.sleep ?? sleep)(Math.ceil(wait));
    }
    ctx.signal?.throwIfAborted();
    return fetchAccount();
  })();
  const entry = { done: job.catch(() => {}).finally(() => { entry.finished = performance.now(); }) };
  lastX = entry;
  return job;
}

async function fetchWechatMp(source, ctx) {
  const cfg = source.config;
  if (!wechatBridgeOn(cfg, ctx)) throw new Error(WECHAT_BRIDGE_MISSING);
  if (!cfg.feedUrl && !cfg.biz) throw new Error('没有识别到公众号标识，请重新添加公众号文章链接');
  // 目录上架的号直接带 feedUrl（Wechat2RSS）；旧的自建桥按 WeWe RSS 路径约定。
  const url = cfg.feedUrl || `${ctx.wechatRssBase.replace(/\/+$/, '')}/feeds/${encodeURIComponent(cfg.biz)}.atom`;
  const items = await fetchFeed(url, ctx);
  return items.slice(0, 40).map(it => ({ ...it, author: `公众号：${cfg.name || source.name}`, score: null }));
}

export async function resolveWechatSource(source, ctx = {}) {
  const { articleUrl } = source.config;
  let html;
  let article;
  try {
    html = await fetchPublicText(articleUrl, ctx);
    article = parseWechat(html, articleUrl);
  } catch (error) {
    if (error instanceof WechatVerificationError) throw new UserError(error.message);
    throw new UserError('读不到这篇公众号文章，请检查链接或换一篇文章');
  }
  const name = article.author.slice('公众号：'.length);
  const biz = wechatBizFromHtml(html) || new URL(articleUrl).searchParams.get('__biz');
  if (!biz || !name) throw new UserError('这篇文章里没有找到公众号名称或标识，请换一篇文章');
  const resolved = { ...source, name, config: { ...source.config, biz, name } };
  const runnable = sourceRunnable(resolved, ctx);
  return { ...resolved, enabled: Number(runnable), descr: runnable ? '通过公众号订阅桥抓取' : '已记下。站点配置 NIAN_WECHAT_RSS_BASE 后即可抓取' };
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
  'x-account': fetchXAccount,
  'wechat-mp': fetchWechatMp,
};

/** 抓取信号源时的上下文：站点级的代理与 X、公众号桥配置。调用方传入的 ctx 可覆盖（测试注入 fetchImpl 等）。 */
export function sourceContext(config, ctx = {}) {
  return {
    aihotSocksProxy: config.aihotSocksProxy, xBridge: config.xBridge, fxtwitterBase: config.fxtwitterBase,
    wechatRssBase: config.wechatRssBase, tz: config.tz, allowFakeIp: !config.allowRemote, ...ctx,
  };
}

export function sourceRunnable(source, options = {}) {
  if (source.kind === 'x-account') return xBridgeOn(options);
  if (source.kind === 'wechat-mp') return wechatBridgeOn(source.config, options);
  return Object.hasOwn(SOURCE_KINDS, source.kind);
}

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
  if (source.kind === 'wechat-mp') return evidenceUrl(config?.articleUrl) || (config?.catalog ? 'https://wechat2rss.xlab.app/' : '');
  if (source.kind === 'x-account') {
    const handle = config?.handle;
    return typeof handle === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(handle)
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
 * 把用户贴进来的一段话认成信号源。公众号文章的归属在保存前另行确认。
 */
export function sourceFromText(text, options = {}) {
  const t = text.trim();
  const route = parseRsshubRoute(t);
  if (route) {
    if (!isPublicHttpUrl(rsshubUrl(route))) throw new UserError('RSSHub 实例地址（NIAN_RSSHUB_BASE）必须是公开的 HTTP 或 HTTPS 地址');
    return { kind: 'rss', name: clip(`RSSHub ${route}`, 60), descr: '通过 RSSHub 生成的订阅', config: { url: rsshubUrl(route), rsshub: route }, enabled: 1 };
  }
  const urlInput = /^(?:[a-z][\w+.-]*:\/\/|https?:|javascript:|data:|file:|\/\/)/i.test(t);
  if (urlInput && (!/^https?:\/\//i.test(t) || !isPublicHttpUrl(t))) throw new UserError('请使用公开且不含凭据的 HTTP 或 HTTPS 链接');
  const handle = xHandle(t);
  if (handle) {
    const enabled = Number(xBridgeOn(options));
    return {
      kind: 'x-account', name: `@${handle}`, config: { handle }, enabled,
      descr: enabled ? (options.xBridge === 'rsshub' ? '经自建 RSSHub 抓取' : '经 fxtwitter 免费读取，只收前一天和当天的原帖') : '已记下。站点配置 NIAN_X_BRIDGE 后即可抓取',
    };
  }
  if (urlInput) {
    if (isWechatArticle(new URL(t))) {
      return { kind: 'wechat-mp', name: '公众号', descr: '正在识别公众号', config: { articleUrl: t }, enabled: 0 };
    }
    return { kind: 'rss', name: new URL(t).hostname.replace(/^www\./, ''), descr: '你添加的订阅地址', config: { url: t }, enabled: 1 };
  }
  return { kind: 'keyword', name: clip(t, 40), descr: '你添加的关键词，在 AIHOT 和 Hacker News 里搜', config: { q: clip(t, 80) }, enabled: 1 };
}
