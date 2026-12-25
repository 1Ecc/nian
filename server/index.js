// 服务入口：接口 + 静态页面 + 定时器，一个进程。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuth, isPublicAuth, resolveSession } from './auth.js';
import { createApi, RAW_RESPONSE } from './api.js';
import { loadConfig, requestHost, requestProtocol } from './config.js';
import { initCatalog } from './llm/providers.js';
import { openDb } from './db.js';
import { UserError } from './follow.js';
import { createSwitchableLlm } from './llm/index.js';
import { releaseHeldLeases, seedSources } from './pipeline/run.js';
import { publicSignalsResponse, publicSignalsSummary } from './signal-cache.js';
import { startScheduler } from './scheduler.js';
import { readGroupQr } from './user-feedback.js';
import { createWebAssets } from './web-assets.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.ico': 'image/x-icon',
};
const MAX_BODY = 64 * 1024;
const MAX_OPML_BODY = 600 * 1024; // OPML 正文上限 512KB，加上 JSON 转义的余量
const authProofAssets = new Set(['pow.js', 'helpers.js', 'types.js', 'algorithms/web/pbkdf2.js']);
const authProofAssetRoot = path.dirname(fileURLToPath(import.meta.resolve('altcha-lib')));
const authProofAssetPrefix = '/assets/auth-proof/';

function readBody(req, maxBody = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBody) { reject(new UserError('请求太大了', 413)); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!body || typeof body !== 'object' || Array.isArray(body)) return reject(new UserError('请提交 JSON 对象'));
        resolve(body);
      } catch {
        reject(new UserError('请求体不是合法的 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(webDir, pathname, res) {
  const rel = pathname === '/' ? 'index.html' : pathname === '/favicon.ico' ? 'icon.svg' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.resolve(webDir, rel);
  if (file !== webDir && !file.startsWith(webDir + path.sep)) return false; // 不许跳出 web 目录
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
  return true;
}

export function createServer({ config, db, llm, ctx, now, log = () => {} }) {
  const api = createApi({ db, config, llm, ctx, now });
  const auth = createAuth({ db, config });
  const web = createWebAssets(config.webDir, { watch: config.webWatch !== false });
  async function homeBoot(request) {
    let status;
    try {
      Object.assign(request, resolveSession(db, config, request, { touch: true }));
      status = await auth('GET', '/api/auth/status', {}, request);
    } catch (err) {
      log(`首页登录状态读取失败：${err.message}`);
      return null;
    }
    const boot = { v: 1, status };
    try {
      if (status.authenticated) boot.state = await api('GET', '/api/state', {}, {}, request);
      else boot.summary = publicSignalsSummary({ db, config, now });
    } catch (err) {
      log(`首页启动数据读取失败：${err.message}`);
    }
    return boot;
  }

  const publicOrigins = new Set([config.publicUrl, ...(config.publicUrls ?? [])]
    .filter(value => URL.canParse(value)).map(value => new URL(value))
    .filter(url => ['http:', 'https:'].includes(url.protocol)).map(url => url.origin));
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    let cookies;
    const requestContext = { req, setCookie: value => { cookies = value; } };
    const send = (status, data) => {
      // 已受理的写卡按日租约执行，客户端离开只丢弃响应。
      if (res.destroyed) return;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
        ...(cookies && { 'Set-Cookie': cookies }) });
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify(data));
    };
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: '不支持这个方法' });
        if (url.pathname.startsWith(authProofAssetPrefix)) {
          const asset = url.pathname.slice(authProofAssetPrefix.length);
          if (config.requireAuthProof && authProofAssets.has(asset) && serveStatic(authProofAssetRoot, asset, res)) return undefined;
          return send(404, { error: '没有这个页面' });
        }
        const boot = url.pathname === '/' ? await homeBoot(requestContext) : null;
        if (web.serve(req, res, url, { boot, cookies })) return undefined;
        return send(404, { error: '没有这个页面' });
      }
      const method = req.method === 'HEAD' ? 'GET' : req.method;
      const readOnly = method === 'GET';
      if (readOnly && url.pathname === '/api/public/group-qr') {
        const qr = readGroupQr(config);
        if (!qr) return send(404, { error: '没有设置交流群二维码' });
        res.writeHead(200, { 'Content-Type': qr.type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
        return res.end(req.method === 'HEAD' ? undefined : qr.body);
      }
      const publicSignal = readOnly && url.pathname.match(/^\/api\/public\/signals\/(summary|items|shifts(?:\/([\w-]+))?)$/);
      if (publicSignal) return publicSignalsResponse({ db, config, now }, publicSignal, Object.fromEntries(url.searchParams), req, res);
      const publicRoute = isPublicAuth(req.method, url.pathname)
        || (method === 'POST' && url.pathname === '/api/feedback');
      const adminRoute = url.pathname.startsWith('/api/admin/');
      let session = resolveSession(db, config, requestContext, { touch: readOnly });
      if (!publicRoute && !session) return send(401, { error: '请先登录' });
      if (adminRoute && session.user.role !== 'owner') return send(403, { error: '仅管理员可执行此操作' });
      if (!readOnly) {
        // 浏览器写入须来自本站。无来源头的本机客户端仍须提交 JSON。
        const { origin, referer } = req.headers;
        const host = requestHost(req, config);
        if (origin !== undefined || referer !== undefined) {
          const from = origin ?? (URL.canParse(referer) ? new URL(referer).origin : '');
          const expected = `${requestProtocol(req, config)}://${host}`;
          const sameHost = host && URL.canParse(expected) && from === new URL(expected).origin;
          if (!sameHost && !publicOrigins.has(from)) {
            return send(403, { error: '不接受跨站请求' });
          }
        }
        if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') return send(415, { error: '只接受 JSON' });
      }
      const body = readOnly ? {} : await readBody(req, method === 'POST' && url.pathname === '/api/sources/import-opml' ? MAX_OPML_BODY : MAX_BODY);
      // 等待请求体期间，会话可能已被改密、停用或退出。
      if (!readOnly && session) session = resolveSession(db, config, requestContext);
      if (!publicRoute && !session) return send(401, { error: '请先登录' });
      if (adminRoute && session.user.role !== 'owner') return send(403, { error: '仅管理员可执行此操作' });
      Object.assign(requestContext, session);
      if (url.pathname.startsWith('/api/admin/users') || url.pathname.startsWith('/api/auth/')) {
        return send(200, await auth(method, url.pathname, body, requestContext));
      }
      const out = await api(method, url.pathname, Object.fromEntries(url.searchParams), body, requestContext);
      if (out?.[RAW_RESPONSE]) {
        res.writeHead(200, { 'Content-Type': out.type, 'Content-Disposition': `attachment; filename="${out.filename}"`, 'Cache-Control': 'no-store',
          ...(cookies && { 'Set-Cookie': cookies }) });
        return res.end(out.body);
      }
      return send(200, out);
    } catch (err) {
      if (err instanceof UserError) return send(err.status, { error: err.message, ...(err.reason && { reason: err.reason }) });
      log(`接口出错 ${req.method} ${url.pathname}：${err.stack || err.message}`);
      return send(500, { error: '服务出错了，稍后再试' });
    }
  });
}

const loopback = host => ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(host);
export function validateBindSafety({ config, db }) {
  if (loopback(config.host)) return;
  if (!config.allowRemote) {
    throw new Error('小念仅允许监听本机回环地址，开放远程访问须设置 NIAN_ALLOW_REMOTE=1');
  }
  if (!db?.get("SELECT 1 FROM users WHERE role='owner' AND disabled=0 LIMIT 1")) {
    throw new Error('请先在服务器终端用 admin:create 创建管理员后再开放远程访问');
  }
}

// 直接运行本文件时启动服务；被测试引用时不启动。
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  initCatalog(config);
  if (!config.allowRemote) validateBindSafety({ config });
  const host = config.host === '[::1]' ? '::1' : config.host;
  const db = openDb(path.join(config.dataDir, 'nian.db'));
  validateBindSafety({ config, db });
  seedSources(db);
  const llm = createSwitchableLlm(config);
  const log = (msg) => console.log(`[${new Date().toISOString()}] ${msg}`);
  const server = createServer({ config, db, llm, log });
  server.listen(config.port, host, () => {
    const displayHost = host === '::1' ? '[::1]' : host === '127.0.0.1' ? 'localhost' : host;
    log(`小念已启动：http://${displayHost}:${config.port}`);
    if (config.scheduler) startScheduler({ db, config, llm, log });
  });
  let stopping = false;
  const stop = (code = 0) => {
    if (stopping) return;
    stopping = true;
    // 先释放本进程持有的日批租约，重启后不必等租约过期。
    try { releaseHeldLeases(); } catch (err) { log(`释放租约失败：${err.message}`); }
    server.close(() => { db.close(); process.exit(code); });
    server.closeIdleConnections?.();
    // 长连接或卡住的请求不阻止退出，交给容器重启。
    setTimeout(() => process.exit(code), 8000).unref();
  };
  process.on('SIGINT', () => stop(0));
  process.on('SIGTERM', () => stop(0));
  process.on('unhandledRejection', (err) => log(`未处理的异步错误：${err?.stack || err}`));
  process.on('uncaughtException', (err) => {
    log(`未捕获的异常，准备退出：${err?.stack || err}`);
    stop(1);
  });
}
