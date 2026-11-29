// 服务入口：接口 + 静态页面 + 定时器，一个进程。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.js';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { UserError } from './follow.js';
import { createSwitchableLlm } from './llm/index.js';
import { seedSources } from './pipeline/run.js';
import { startScheduler } from './scheduler.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.ico': 'image/x-icon',
};
const MAX_BODY = 64 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new UserError('请求太大了', 413)); req.destroy(); return; }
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
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.resolve(webDir, rel);
  if (file !== webDir && !file.startsWith(webDir + path.sep)) return false; // 不许跳出 web 目录
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
  return true;
}

export function createServer({ config, db, llm, ctx, now, log = () => {} }) {
  const api = createApi({ db, config, llm, ctx, now });
  const publicUrl = URL.canParse(config.publicUrl) ? new URL(config.publicUrl) : null;
  const publicOrigin = ['http:', 'https:'].includes(publicUrl?.protocol) ? publicUrl.origin : null;
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: '不支持这个方法' });
        if (serveStatic(config.webDir, url.pathname, res)) return undefined;
        return send(404, { error: '没有这个页面' });
      }
      const readOnly = req.method === 'GET' || req.method === 'HEAD';
      if (!readOnly) {
        // 还没有登录机制，先挡住别的网页跨站发来的写请求：只收同源的 JSON 请求。
        const { origin, referer, host } = req.headers;
        if (origin !== undefined || referer !== undefined) {
          const from = origin ?? (URL.canParse(referer) ? new URL(referer).origin : '');
          const sameHost = host && (from === `http://${host}` || from === `https://${host}`);
          if (!sameHost && from !== publicOrigin) {
            return send(403, { error: '不接受跨站请求' });
          }
        }
        if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') return send(415, { error: '只接受 JSON' });
      }
      const body = readOnly ? {} : await readBody(req);
      return send(200, await api(req.method === 'HEAD' ? 'GET' : req.method, url.pathname, Object.fromEntries(url.searchParams), body));
    } catch (err) {
      if (err instanceof UserError) return send(err.status, { error: err.message });
      log(`接口出错 ${req.method} ${url.pathname}：${err.stack || err.message}`);
      return send(500, { error: '服务出错了，稍后再试' });
    }
  });
}

// 直接运行本文件时启动服务；被测试引用时不启动。
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  if (!['127.0.0.1', '::1', '[::1]', 'localhost'].includes(config.host)) {
    throw new Error('小念仅允许监听本机回环地址，请将 PAIBAN_HOST 设为 127.0.0.1、::1 或 localhost');
  }
  const host = config.host === '[::1]' ? '::1' : config.host;
  const db = openDb(path.join(config.dataDir, 'paiban.db'));
  seedSources(db);
  const llm = createSwitchableLlm(config);
  const log = (msg) => console.log(`[${new Date().toISOString()}] ${msg}`);
  const server = createServer({ config, db, llm, log });
  server.listen(config.port, host, () => {
    const displayHost = host === '::1' ? '[::1]' : host === '127.0.0.1' ? 'localhost' : host;
    log(`小念已启动：http://${displayHost}:${config.port}（模型：${llm.name}）`);
    if (config.scheduler) startScheduler({ db, config, llm, log });
  });
  const stop = () => server.close(() => { db.close(); process.exit(0); });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
