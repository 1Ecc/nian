// 服务入口：接口 + 静态页面 + 定时器，一个进程。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clientIp, createAuth, isPublicAuth, resolveSession } from './auth.js';
import { createDeviceModels } from './device-models.js';
import { createApi, RAW_RESPONSE } from './api.js';
import { loadConfig, requestHost, requestProtocol } from './config.js';
import { openDb } from './db.js';
import { UserError } from './follow.js';
import { createSwitchableLlm } from './llm/index.js';
import { releaseHeldLeases, seedSources } from './pipeline/run.js';
import { readPublicSignals } from './public-signals.js';
import { startScheduler } from './scheduler.js';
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
  config.deviceModels ??= createDeviceModels(db);
  const api = createApi({ db, config, llm, ctx, now });
  const auth = createAuth({ db, config });
  const web = createWebAssets(config.webDir, { watch: config.webWatch !== false });
  const publicOrigins = new Set([config.publicUrl, ...(config.publicUrls ?? [])]
    .filter(value => URL.canParse(value)).map(value => new URL(value))
    .filter(url => ['http:', 'https:'].includes(url.protocol)).map(url => url.origin));
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    let cookies;
    const requestContext = { req, setCookie: value => { cookies = value; } };
    const send = (status, data) => {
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
        if (web.serve(req, res, url)) return undefined;
        return send(404, { error: '没有这个页面' });
      }
      const method = req.method === 'HEAD' ? 'GET' : req.method;
      const readOnly = method === 'GET';
      const publicSignal = readOnly && url.pathname.match(/^\/api\/public\/signals\/(summary|items|shifts(?:\/([\w-]+))?)$/);
      if (publicSignal) return send(200, readPublicSignals({ db, config, now }, publicSignal, Object.fromEntries(url.searchParams)));
      const deviceAction = method === 'POST' && url.pathname.match(/^\/api\/model-device\/(authorize|token|poll|result)$/)?.[1];
      const publicRoute = deviceAction || isPublicAuth(req.method, url.pathname);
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
      const body = readOnly ? {} : await readBody(req, deviceAction === 'result' ? 512 * 1024 : method === 'POST' && url.pathname === '/api/sources/import-opml' ? MAX_OPML_BODY : MAX_BODY);
      // 等待请求体期间，会话可能已被改密、停用或退出。
      if (!readOnly && session) session = resolveSession(db, config, requestContext);
      if (!publicRoute && !session) return send(401, { error: '请先登录' });
      if (adminRoute && session.user.role !== 'owner') return send(403, { error: '仅管理员可执行此操作' });
      if (deviceAction) {
        // 授权链接指向本站的公开地址；仅回环监听时直接沿用请求来源。
        const from = `${requestProtocol(req, config)}://${requestHost(req, config)}`;
        const own = URL.canParse(from) && new URL(from).origin;
        const origin = own && (publicOrigins.has(own) || !config.allowRemote) ? own : [...publicOrigins][0] ?? own;
        return send(200, config.deviceModels.handle(deviceAction, req.headers, body, { ip: clientIp(req, config), origin }));
      }
      Object.assign(requestContext, session);
      if (adminRoute || url.pathname.startsWith('/api/auth/')) {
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
      if (err instanceof UserError) return send(err.status, { error: err.message });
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
