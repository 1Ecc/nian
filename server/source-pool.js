// 信源 v3：全站一个公共池。站长加的直接入池；成员只能申请，站长审核后入池（ADR-0013）。
// 这里放识别预览、申请与审核、公众号目录上架、信源页视图，以及「丢给小念」的当场读取。
import crypto from 'node:crypto';
import { z } from 'zod';
import { saveWish, UserError } from './follow.js';
import { LlmError, LlmPending } from './llm/index.js';
import { SOURCE_KINDS, resolveWechatSource, sourceFeedUrl, sourceFromText, sourceRunnable, xHandle } from './pipeline/sources.js';
import { catalogEntry, listCatalog } from './pipeline/wechat-catalog.js';
import { PublicFetchError } from './pipeline/drop-page.js';
import { dropArticle, readFull } from './readers/full.js';
import { clip, dayOf, isPublicHttpUrl, nowIso, shiftDay } from './util.js';
import { funnel } from './signals.js';
import { visibleItems, visibleSources } from './visibility.js';

export const isAdmin = (user) => user?.role === 'owner';
const PROBE_MS = 8000;
const MAX_MEMBER_IMPORT = 50;

/** 同一个信源的规范化标识，用来去重。 */
export function sourceKey(kind, config = {}) {
  if (kind === 'x-account') {
    const handle = String(config.handle || '');
    return `x:${(xHandle(handle) || handle).toLowerCase()}`;
  }
  if (kind === 'wechat-mp') return `wx:${config.name || config.biz || config.articleUrl || ''}`;
  if (kind === 'keyword') return `kw:${String(config.q || '').toLowerCase()}`;
  if (kind === 'rss') {
    const raw = sourceFeedUrl(config);
    if (!URL.canParse(raw)) return `rss:${raw || ''}`;
    const url = new URL(raw);
    return `rss:${url.origin}${url.pathname.replace(/\/+$/, '')}${url.search}`;
  }
  return `${kind}:${JSON.stringify(config)}`;
}

const PUBLIC = 'owner_user_id IS NULL AND builtin=1';

function publicByKey(db, key) {
  return db.all(`SELECT id, kind, name, config FROM sources WHERE ${PUBLIC}`)
    .find(s => {
      const config = JSON.parse(s.config);
      return sourceKey(s.kind, config) === key || (s.kind === 'wechat-mp' && config.feedUrl
        && sourceKey('rss', { url: config.feedUrl }) === key);
    }) || null;
}

const requestKey = (r) => sourceKey(r.kind, JSON.parse(r.config));
const pendingKeys = (db) => new Set(db.all("SELECT kind, config FROM source_requests WHERE user_id=$user AND status='pending'").map(requestKey));

function watchCount(db, sourceId) {
  return db.get(`SELECT COUNT(*) AS n FROM users u WHERE u.disabled=0 AND NOT EXISTS (
    SELECT 1 FROM user_source_prefs p WHERE p.user_id=u.id AND p.source_id=? AND p.enabled=0)`, sourceId).n;
}

async function withTimeout(work, ms) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('试抓超时');
      reject(error);
      controller.abort(error);
    }, ms);
    timer.unref();
  });
  try {
    return await Promise.race([work(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const line = (tone, text) => ({ tone, text });
const fmtTime = (iso, tz) => {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('zh-CN', { timeZone: tz, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  } catch { return ''; }
};

/** 认出用户贴的东西。公众号文章链接会读一次页面拿到名称；中文短名先去目录里找。 */
async function recognize(text, { config, sourceCtx, db }) {
  const t = clip(String(text || '').trim(), 300);
  if (t.length < 2) throw new UserError('贴一个账号、链接或关键词');
  const hit = !/^https?:|^@|^rsshub:|^\//i.test(t) ? catalogEntry(db, t) : null;
  if (hit) {
    return { kind: 'wechat-mp', name: hit.name, descr: `Wechat2RSS 目录 · ${hit.category}`, config: { name: hit.name, feedUrl: hit.feedUrl, catalog: true }, catalog: hit };
  }
  const s = sourceFromText(t, config);
  if (s.kind !== 'wechat-mp') return s;
  const { articleUrl } = s.config;
  const biz = new URL(articleUrl).searchParams.get('__biz');
  const existing = db.get(`SELECT kind,name,config FROM sources WHERE ${PUBLIC} AND kind='wechat-mp'
    AND (json_extract(config,'$.articleUrl')=? OR json_extract(config,'$.biz')=?) LIMIT 1`, articleUrl, biz);
  if (existing) {
    const saved = JSON.parse(existing.config);
    return { ...existing, config: saved, catalog: saved.catalog };
  }
  const resolved = await resolveWechatSource(s, sourceCtx);
  const entry = catalogEntry(db, resolved.name);
  if (entry) {
    return { kind: 'wechat-mp', name: entry.name, descr: `Wechat2RSS 目录 · ${entry.category}`, config: { name: entry.name, feedUrl: entry.feedUrl, catalog: true }, catalog: entry };
  }
  // 站点自建了 WeWe RSS 这类桥时，目录外的号也能订。
  if (resolved.enabled) return { ...resolved, catalog: null };
  return { ...resolved, descr: '不在 Wechat2RSS 目录里', catalog: null, unsupported: true };
}

async function probe(s, { sourceCtx, config }) {
  const lines = [];
  const since7 = new Date(Date.now() - 7 * 86400000).toISOString();
  try {
    if (s.kind === 'x-account') {
      if (config.xBridge === 'off') return [line('muted', '站点没开 X 订阅桥，先记下')];
      const items = await SOURCE_KINDS['x-account']({ ...s, last_ok_at: null }, { ...sourceCtx, sinceIso: since7 });
      const st = items.stats;
      if (st) {
        lines.push(line('ok', `${st.via === 'fxtwitter' ? 'fxtwitter' : 'RSSHub'} 试抓：${st.got} 条，前一天和当天的原帖 ${st.keep} 条`));
        lines.push(line('muted', `去掉转发 ${st.rt}、回复 ${st.reply}、更早的 ${st.old}`));
      } else {
        lines.push(line('ok', `试抓：读到 ${items.length} 条`));
      }
      return lines;
    }
    if (s.kind === 'rss' || (s.kind === 'wechat-mp' && !s.unsupported)) {
      const items = await SOURCE_KINDS[s.kind]({ ...s, last_ok_at: null }, { ...sourceCtx, sinceIso: since7 });
      lines.push(line(items.length ? 'ok' : 'muted', items.length ? `试抓：近 7 天 ${items.length} 篇` : '试抓成功，但近 7 天没有新内容'));
      const latest = items.filter((it) => it.publishedAt).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0] || items[0];
      if (latest) lines.push(line('muted', `最新：${fmtTime(latest.publishedAt, config.tz)}《${clip(latest.title, 40)}》`));
      return lines;
    }
    if (s.kind === 'keyword') return [line('ok', '按关键词处理：在 AIHOT 和 Hacker News 里搜')];
  } catch (err) {
    const why = clip(err?.message || String(err), 60);
    return [line('bad', s.kind === 'x-account' ? `现在试抓不到：${why}` : `试抓失败：${why}`), line('muted', '申请照样记下，站长会再试')];
  }
  return lines;
}

/** 输入即预览：识别、去重、目录命中、真实试抓。 */
export async function previewSource(text, ctx) {
  const deadline = performance.now() + PROBE_MS;
  try {
    const s = await withTimeout((signal) => recognize(text, {
      ...ctx, sourceCtx: { ...ctx.sourceCtx, allowFakeIp: false, signal },
    }), PROBE_MS);
    return await previewRecognized(s, ctx, Math.max(0, deadline - performance.now()));
  } catch (err) {
    if (err.message === '试抓超时') throw new UserError(err.message, 408);
    throw err;
  }
}

async function previewRecognized(s, { db, config, user, sourceCtx }, ms = PROBE_MS) {
  const admin = isAdmin(user);
  const key = sourceKey(s.kind, s.config);
  const pool = publicByKey(db, key);
  const label = { 'x-account': 'X 账号', 'wechat-mp': '公众号', rss: '订阅地址', keyword: '关键词' }[s.kind] || '信源';
  if (pool) {
    return { kind: s.kind, name: pool.name, lines: [line('ok', `已在公共池，${watchCount(db, pool.id)} 人在看`)],
      dup: { id: pool.id, name: pool.name, watch: watchCount(db, pool.id) }, catalog: Boolean(s.catalog), canSubmit: false };
  }
  const lines = [line('ok', `认出：${label} · ${s.name}`)];
  if (s.kind === 'wechat-mp') {
    if (s.catalog) lines.push(line('ok', `在 Wechat2RSS 目录里（${s.catalog.category}）`));
    else if (!s.unsupported) lines.push(line('ok', '走站点自建的公众号订阅桥'));
    else {
      lines.push(line('bad', '不在 Wechat2RSS 目录里，暂时订不了'));
      lines.push(line('muted', admin ? '单篇文章仍可以丢给小念读全文' : '可以先提交，站长会记下这个需求'));
      return { kind: s.kind, name: s.name, lines, dup: null, catalog: false, canSubmit: !admin };
    }
  }
  const timedProbe = (signal) => probe(s, { sourceCtx: { ...sourceCtx, allowFakeIp: false, signal }, config });
  const probed = ms < 1 ? [] : await withTimeout(timedProbe, ms).catch(() => []);
  lines.push(...(probed.length ? probed : [line('bad', '试抓超时'), line('muted', '申请照样记下，站长会再试')]));
  return { kind: s.kind, name: s.name, lines, dup: null, catalog: Boolean(s.catalog), canSubmit: true };
}

function insertPublic(db, s, { origin, addedBy }) {
  const id = `p-${crypto.randomUUID()}`;
  db.run(`INSERT INTO sources (id, kind, name, descr, config, enabled, builtin, created_at, owner_user_id, origin, added_by)
    VALUES (?, ?, ?, ?, ?, 1, 1, ?, NULL, ?, ?)`, id, s.kind, s.name, s.descr || '', JSON.stringify(s.config), nowIso(), origin, addedBy);
  return id;
}

const descrOf = (s, config) => {
  if (s.kind === 'x-account') return config.xBridge === 'rsshub' ? '经自建 RSSHub 抓取' : '经 fxtwitter 免费读取，只收前一天和当天的原帖';
  if (s.kind === 'keyword') return '关键词 · 在 AIHOT 和 Hacker News 里搜';
  return s.descr || '';
};

/** 站长加：直接入池。成员加：记一条申请。 */
export async function addSource(body, ctx) {
  const { db, config, user } = ctx;
  const s = await recognize(body.text, { ...ctx, sourceCtx: { ...ctx.sourceCtx, allowFakeIp: false } });
  const key = sourceKey(s.kind, s.config);
  const admin = isAdmin(user);
  const check = () => {
    const pool = publicByKey(db, key);
    if (pool) throw new UserError(`「${pool.name}」已在公共池，打开就行`, 409);
    if (!admin && pendingKeys(db).has(key)) throw new UserError('你已经申请过这个信源，等站长看过', 409);
  };
  check();
  const preview = admin ? null : await previewRecognized(s, ctx).catch(() => ({}));
  return db.tx(() => {
    check();
    if (admin) {
      if (s.unsupported) throw new UserError(`「${s.name}」不在 Wechat2RSS 目录里，暂时订不了`, 409);
      insertPublic(db, { ...s, descr: descrOf(s, config) }, { origin: s.catalog ? 'catalog' : 'admin', addedBy: user.id });
      return { added: true };
    }
    db.run(`INSERT INTO source_requests (id,user_id,raw_text,why,kind,name,config,feed_key,preview,status,created_at)
      VALUES (?,$user,?,?,?,?,?,?,?,'pending',?)`, crypto.randomUUID(), clip(String(body.text).trim(), 300), clip(String(body.why || '').trim(), 200),
    s.kind, s.name, JSON.stringify(s.config), key, JSON.stringify(preview), nowIso());
    return { requested: true };
  });
}

/** 成员导入 OPML：每个订阅地址记一条申请（最多 50 条）。 */
export function requestMany(db, feeds) {
  let added = 0;
  let skipped = 0;
  db.tx(() => {
    const pending = pendingKeys(db);
    for (const f of feeds.slice(0, MAX_MEMBER_IMPORT)) {
      const key = sourceKey('rss', f.config);
      if (publicByKey(db, key) || pending.has(key)) { skipped += 1; continue; }
      db.run(`INSERT INTO source_requests (id,user_id,raw_text,why,kind,name,config,feed_key,preview,status,created_at)
        VALUES (?,$user,?,'从 OPML 导入','rss',?,?,?,'{}','pending',?)`, crypto.randomUUID(), clip(f.xmlUrl, 300), clip(f.title, 60) || 'RSS', JSON.stringify(f.config), key, nowIso());
      pending.add(key);
      added += 1;
    }
  });
  return { added, skipped, overLimit: Math.max(0, feeds.length - MAX_MEMBER_IMPORT) };
}

export function withdrawRequest(db, id) {
  const r = db.run("UPDATE source_requests SET status='withdrawn', reviewed_at=? WHERE id=? AND user_id=$user AND status='pending'", nowIso(), id);
  if (!r.changes) throw new UserError('没有可撤回的申请', 404);
}

function pendingRequest(db, id) {
  const r = db.get('SELECT * FROM source_requests WHERE id=?', id);
  if (!r) throw new UserError('没有这条申请', 404);
  if (r.status !== 'pending') throw new UserError('这条申请已经处理过了', 409);
  return r;
}

export function approveRequest(db, id, { user, config }) {
  return db.tx(() => {
    const r = pendingRequest(db, id);
    const config_ = JSON.parse(r.config);
    const existing = publicByKey(db, sourceKey(r.kind, config_));
    if (!existing && r.kind === 'wechat-mp') {
      const entry = db.get('SELECT feed_url FROM wechat_catalog WHERE name=?', config_.name);
      if (entry) Object.assign(config_, { feedUrl: entry.feed_url, catalog: true });
      if (!sourceRunnable({ kind: r.kind, config: config_ }, config)) throw new UserError('这个公众号不在目录里，暂时订不了，只能记下', 409);
    }
    const sourceId = existing?.id || insertPublic(db, { kind: r.kind, name: r.name, config: config_, descr: descrOf({ kind: r.kind, descr: config_.catalog ? 'Wechat2RSS 目录' : '' }, config) },
      { origin: 'request', addedBy: r.user_id });
    db.run("UPDATE source_requests SET status='approved', reviewed_by=?, reviewed_at=?, source_id=? WHERE id=?", user.id, nowIso(), sourceId, id);
    return sourceId;
  });
}

export function rejectRequest(db, id, { user }, reason) {
  const why = typeof reason === 'string' ? clip(reason, 80) : '';
  if (!why) throw new UserError('请填写拒绝原因');
  db.tx(() => {
    pendingRequest(db, id);
    db.run("UPDATE source_requests SET status='rejected', reason=?, reviewed_by=?, reviewed_at=? WHERE id=?",
      why, user.id, nowIso(), id);
  });
}

/** 站长移出公共池：内置源不能移出。 */
function deletePublic(db, id) {
  const r = db.run(`DELETE FROM sources WHERE id=? AND ${PUBLIC} AND origin <> 'system'`, id);
  if (!r.changes) throw new UserError('这个信源不能移出', 404);
  db.run('DELETE FROM user_source_prefs WHERE source_id=?', id);
}

export function removePublic(db, id) {
  db.tx(() => deletePublic(db, id));
}

export function toggleCatalog(db, name, { user, enabled }) {
  const entry = catalogEntry(db, name);
  if (!entry) throw new UserError('目录里没有这个公众号', 404);
  return db.tx(() => {
    const on = db.get(`SELECT id FROM sources WHERE ${PUBLIC} AND kind='wechat-mp' AND json_extract(config,'$.name')=?`, entry.name);
    const next = enabled ?? !on;
    if (on && !next) deletePublic(db, on.id);
    if (!on && next) insertPublic(db, { kind: 'wechat-mp', name: entry.name, descr: `Wechat2RSS 目录 · ${entry.category}`, config: { name: entry.name, feedUrl: entry.feedUrl, catalog: true } },
      { origin: 'catalog', addedBy: user.id });
    return next;
  });
}

/** 立刻用一个公共 X 源试抓，只返回当次诊断。 */
export async function testXBridge(db, sourceCtx) {
  const system = db.systemDb();
  const s = system.get(`SELECT * FROM sources WHERE ${PUBLIC} AND kind='x-account' ORDER BY last_ok_at DESC LIMIT 1`);
  if (!s) throw new UserError('公共池里还没有 X 账号', 404);
  try {
    await withTimeout((signal) => SOURCE_KINDS['x-account'](
      { ...s, config: JSON.parse(s.config) },
      { ...sourceCtx, signal, sinceIso: new Date(Date.now() - 86400000).toISOString() },
    ), 20000);
    return { ok: true, since: null, error: '', checkedAt: nowIso() };
  } catch (err) {
    const checkedAt = nowIso();
    return { ok: false, since: checkedAt, error: clip(err?.message || String(err), 160), checkedAt };
  }
}

const requestView = (r, names, poolKeys) => {
  let preview = {};
  try { preview = JSON.parse(r.preview || '{}'); } catch { preview = {}; }
  return {
    id: r.id, who: names.get(r.user_id) || '成员', at: r.created_at, raw: r.raw_text, why: r.why, kind: r.kind, name: r.name,
    preview, status: r.status, reason: r.reason, sourceId: r.source_id, reviewedAt: r.reviewed_at, inPool: poolKeys.has(requestKey(r)),
  };
};

/** 信源页需要的额外信息：是否站长、X 桥状态、申请、目录概况。 */
export function sourcesView(db, config, day, run, stats, todayCounts) {
  const admin = isAdmin(db.user);
  const names = new Map(db.all('SELECT id, COALESCE(NULLIF(display_name,\'\'), username) AS name FROM users').map((u) => [u.id, u.name]));
  const poolKeys = new Set(db.all(`SELECT kind, config FROM sources WHERE ${PUBLIC}`).map(requestKey));
  const view = (r) => requestView(r, names, poolKeys);
  const mine = db.all("SELECT * FROM source_requests WHERE user_id=$user AND status<>'withdrawn' ORDER BY created_at DESC, rowid DESC LIMIT 30").map(view);
  const review = admin ? [
    ...db.all("SELECT * FROM source_requests WHERE status='pending' ORDER BY created_at, rowid").map(view),
    ...db.all("SELECT * FROM source_requests WHERE status IN ('approved','rejected') ORDER BY reviewed_at DESC, rowid DESC LIMIT 10").map(view),
  ] : [];
  const bridge = db.systemDb().kvGet('bridge:x', { ok: true, since: null, error: '' });
  let catalog = { total: 0, enabled: 0, syncedAt: '' };
  try {
    const c = listCatalog(db);
    catalog = { total: c.total, enabled: c.enabled, syncedAt: c.syncedAt };
  } catch { /* 目录表不可用时不影响信源页 */ }
  return {
    canManage: admin,
    bridges: { x: { via: config.xBridge, ok: config.xBridge === 'off' ? false : bridge.ok !== false, since: bridge.since || null, error: config.xBridge === 'off' ? '站点关闭了 X 订阅桥' : bridge.error || '' } },
    requests: { pending: db.get(`SELECT COUNT(*) AS n FROM source_requests WHERE status='pending'${admin ? '' : ' AND user_id=$user'}`).n, mine, review },
    catalog,
    round: sourceRound(db, day, run, stats, todayCounts),
  };
}

function sourceRound(db, day, run, stats, todayCounts) {
  if (!run) {
    run = db.get("SELECT * FROM user_runs WHERE user_id=$user AND day < ? AND stage='done' ORDER BY day DESC LIMIT 1", day);
    if (!run) return null;
    stats = JSON.parse(run.stats);
  }
  const counts = run.day === day ? todayCounts : funnel(db, run.day, run.day);
  // 与日批的 scanned 一样包含本人的投递与关闭前已经入库的可见条目。
  const deduped = db.get(`SELECT COUNT(*) AS n FROM ${visibleItems} WHERE day=?`, run.day).n;
  const off = new Set(db.all(`SELECT id FROM ${visibleSources} WHERE enabled=0`).map((s) => s.id));
  const results = Object.entries(stats.bySource || {}).filter(([, s]) => Number.isFinite(s?.fetched));
  const fetched = results.length
    ? results.reduce((sum, [id, s]) => sum + (off.has(id) ? 0 : s.fetched), 0)
    : deduped;
  return { day: run.day, at: run.finished_at || run.started_at, fetched, deduped, shifts: counts.shifts, cards: counts.cards };
}
/** 每个信源近 7 天每天进来的条数（火花线）、几个人在看。 */
export function sourceStats(db, visibleItems, day) {
  const weekFrom = shiftDay(day, -6);
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(weekFrom, i));
  const bySource = new Map();
  for (const r of db.all(`SELECT source_id, day, COUNT(*) AS n FROM ${visibleItems} WHERE day BETWEEN ? AND ? GROUP BY source_id, day`, weekFrom, day)) {
    if (!bySource.has(r.source_id)) bySource.set(r.source_id, {});
    bySource.get(r.source_id)[r.day] = r.n;
  }
  const active = db.get('SELECT COUNT(*) AS n FROM users WHERE disabled=0').n;
  const off = new Map(db.all(`SELECT p.source_id, COUNT(*) AS n FROM user_source_prefs p JOIN users u ON u.id=p.user_id
    WHERE p.enabled=0 AND u.disabled=0 GROUP BY p.source_id`).map((r) => [r.source_id, r.n]));
  return (id, isPublic) => ({
    spark: days.map((d) => bySource.get(id)?.[d] || 0),
    watch: isPublic ? Math.max(0, active - (off.get(id) || 0)) : 1,
  });
}

/* ---------------- 丢给小念 ---------------- */

const readCache = new Map();
const CACHE_MS = 30 * 60 * 1000;

function cached(url) {
  const hit = readCache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result;
  readCache.delete(url);
  return null;
}

function subOf(db, result) {
  if (result.kind === 'x' && result.handle) {
    const pool = publicByKey(db, sourceKey('x-account', { handle: result.handle }));
    return { kind: 'x-account', name: `@${result.handle}`, inPool: Boolean(pool), inCatalog: null, sourceId: pool?.id || null, text: `@${result.handle}` };
  }
  if (result.kind === 'wechat' && result.author) {
    const name = result.author.replace(/^公众号：/, '');
    const pool = publicByKey(db, `wx:${name}`);
    const entry = catalogEntry(db, name);
    return { kind: 'wechat-mp', name, inPool: Boolean(pool), inCatalog: Boolean(entry), sourceId: pool?.id || null, text: name };
  }
  return null;
}

export function requireReader(user) {
  if (!isAdmin(user)) throw new UserError('链接读取灰度中，暂只对站长开放', 403);
}

/** 当场读一个链接，返回读取过程和全文（站长）。 */
export async function readDrop(url, { db, config, user, sourceCtx }) {
  requireReader(user);
  const u = String(url || '').trim();
  if (!isPublicHttpUrl(u)) throw new UserError('请使用公开的 HTTP 或 HTTPS 链接');
  let result = cached(u);
  if (!result) {
    try {
      result = await readFull(u, { fetchImpl: sourceCtx.fetchImpl, config });
    } catch (err) {
      if (err instanceof PublicFetchError) throw new UserError(err.message);
      throw err;
    }
    readCache.set(u, { at: Date.now(), result });
    if (readCache.size > 200) readCache.delete(readCache.keys().next().value);
  }
  const { biz: _biz, fromMeta: _m, handle: _h, ...rest } = result;
  return { ...rest, sub: subOf(db, result) };
}

const Glance = z.object({ gist: z.string(), rel: z.string() });

/** 用用户自己的模型先看一眼：一句话讲清 + 和用户方向的关系。 */
export async function glanceDrop(url, { db, user, llm, day, profile }) {
  requireReader(user);
  const r = cached(String(url || '').trim());
  if (!r?.text) throw new UserError('先读一下这个链接', 409);
  const goals = [...(profile?.goals || []), ...(profile?.have || [])].slice(0, 8).join('；') || '（还没填）';
  try {
    const out = await llm.json({
      day, step: 'refine', effort: 'low', maxTokens: 400,
      system: '你在帮用户快速判断一篇内容值不值得细看。只输出结构化结果，中文，不要客套。gist：一句话（≤60 字）讲清这篇在说什么、新在哪里。rel：一句话（≤40 字）说它和用户的方向有什么关系；没关系就直说。',
      user: `用户的方向：${goals}\n\n标题：${r.title}\n来源：${r.author}\n正文：\n${clip(r.text, 6000)}`,
      schema: Glance,
    });
    return { ok: true, gist: clip(out.data.gist, 120), rel: clip(out.data.rel, 80) };
  } catch (err) {
    if (err instanceof LlmPending) return { ok: false, message: '还没接模型，先看正文吧' };
    if (err instanceof LlmError) return { ok: false, message: clip(err.message, 80) };
    throw err;
  }
}

/** 投递：站长带链接时把读好的全文一并存下；成员带链接会被挡住（灰度）。 */
export async function submitDrop(body, ctx) {
  const { db, user } = ctx;
  const raw = String(body.text || '').trim();
  const text = clip(raw, 2000);
  if (!text) throw new UserError('贴一个链接，或者写下一句念头');
  const urls = raw.match(/(?:[a-z][\w+.-]*:\/\/|javascript:|data:|file:)[^\s"'<>）)]+/gi) || [];
  if (urls.length && !isAdmin(user)) throw new UserError('链接读取灰度中，暂只对站长开放，可以把正文或你的想法写进来');
  if (urls.some((u) => !isPublicHttpUrl(u))) throw new UserError('请使用公开的 HTTP 或 HTTPS 链接');
  const dest = body.dest ?? 'daily';
  if (!['daily', 'wish'].includes(dest)) throw new UserError('请选择明早评估或放进在等');
  let article = null;
  const url = urls[0];
  if (url) {
    let r = cached(url);
    if (!r) {
      try { r = (await readDrop(url, ctx)) && cached(url); } catch { r = null; }
    }
    article = dropArticle(r);
    if (body.sub && r) {
      const sub = subOf(db, r);
      if (sub && !sub.inPool && (sub.kind === 'x-account' || sub.inCatalog)) await addSource({ text: sub.text }, ctx).catch(() => {});
      else if (sub?.sourceId) db.run('DELETE FROM user_source_prefs WHERE user_id=$user AND source_id=?', sub.sourceId);
    }
  }
  const at = nowIso();
  db.tx(() => {
    if (dest === 'wish') saveWish(db, { title: clip(article?.title || text, 120), waitFor: '等待匹配到更低成本的成熟配方' },
      ctx.day ?? dayOf(new Date(at), ctx.config.tz));
    db.run(`INSERT INTO drops (user_id, id, text, created_at, status, dest, article) VALUES ($user,?,?,?,?,?,?)`,
      crypto.randomUUID(), text, at, dest === 'wish' ? '已放进「在等」。' : 'new', dest, article ? JSON.stringify(article) : null);
  });
}

/** 测试用：清空读取缓存。 */
export const clearReadCache = () => readCache.clear();
