// 前端静态资源：启动时读进内存，按内容哈希加版本号。ADR-0009 零构建，源码原样保留。
// - importmap 把每个本地模块的绝对路径映射到带 ?v= 的地址，模块之间的相对 import 也走这张表；
// - <head> 注入全部 modulepreload，浏览器拿到首页就并行拉取，不再逐层发现依赖；
// - 带当前版本号的请求强缓存一年，其余（首页、Worker 等）用 ETag 协商；
// - 文本资源预先压好 br / gzip。
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8',
};
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.webmanifest', '.md']);
const MODULE = new Set(['.js', '.mjs']);
const IMMUTABLE = 'public, max-age=31536000, immutable';
const IMPORT_RE = /(?:^|[\s;}])(?:import|export)\s*(?:[^'"`;]*?\sfrom\s*)?['"]([^'"\n]+)['"]|import\(\s*['"]([^'"\n]+)['"]\s*\)/g;

const hashOf = buf => createHash('sha256').update(buf).digest('hex').slice(0, 12);

function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else if (entry.isFile()) out.push('/' + path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function encodings(buf, ext) {
  if (!TEXT.has(ext) || buf.length < 512) return {};
  return {
    br: zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }),
    gzip: zlib.gzipSync(buf, { level: 9 }),
  };
}

function entry(buf, ext) {
  return { buf, type: TYPES[ext] || 'application/octet-stream', etag: `"${hashOf(buf)}"`, ...encodings(buf, ext) };
}

/** 从入口出发，沿静态 import 收集模块（不含动态 import，演示数据不预加载）。 */
function moduleGraph(files, imports, entryPath) {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file) || !files.has(file)) return;
    seen.add(file);
    const src = files.get(file).toString('utf8');
    for (const m of src.matchAll(IMPORT_RE)) {
      if (m[2]) continue;
      const spec = m[1];
      const target = imports[spec] ?? (spec.startsWith('.') || spec.startsWith('/') ? new URL(spec, `http://x${file}`).pathname : null);
      if (target) visit(target);
    }
  };
  visit(entryPath);
  return [...seen];
}

export function buildWebAssets(webDir) {
  const files = new Map(walk(webDir).map(rel => [rel, fs.readFileSync(path.join(webDir, ...rel.split('/').filter(Boolean)))]));
  const versions = new Map();
  for (const [rel, buf] of files) versions.set(rel, hashOf(buf));
  const versioned = rel => `${rel}?v=${versions.get(rel)}`;

  const html = files.get('/index.html')?.toString('utf8') ?? '';
  const mapMatch = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  const bare = mapMatch ? JSON.parse(mapMatch[1]).imports ?? {} : {};
  const bareAbs = Object.fromEntries(Object.entries(bare).map(([k, v]) => [k, new URL(v, 'http://x/').pathname]));
  const importMap = { imports: {} };
  for (const [k, v] of Object.entries(bareAbs)) importMap.imports[k] = versions.has(v) ? versioned(v) : v;
  for (const rel of files.keys()) {
    if (MODULE.has(path.extname(rel))) importMap.imports[rel] = versioned(rel);
  }
  const preload = moduleGraph(files, bareAbs, '/main.js')
    .map(rel => `<link rel="modulepreload" href="${versioned(rel)}">`).join('\n');

  let page = html
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">${JSON.stringify(importMap)}</script>\n${preload}`)
    .replace(/(<link rel="stylesheet" href=")([^"?]+)(")/g, (all, a, href, b) => {
      const rel = new URL(href, 'http://x/').pathname;
      return versions.has(rel) ? `${a}${versioned(rel)}${b}` : all;
    })
    .replace(/(<script type="module" src=")([^"?]+)(")/g, (all, a, src, b) => {
      const rel = new URL(src, 'http://x/').pathname;
      return versions.has(rel) ? `${a}${versioned(rel)}${b}` : all;
    });

  const assets = new Map();
  for (const [rel, buf] of files) assets.set(rel, { ...entry(buf, path.extname(rel)), version: versions.get(rel) });
  if (html) assets.set('/index.html', { ...entry(Buffer.from(page), '.html'), version: null });
  return { assets, modules: preload ? preload.split('\n').length : 0 };
}

function pickEncoding(req, asset) {
  const accept = String(req.headers['accept-encoding'] || '');
  if (asset.br && /\bbr\b/.test(accept)) return ['br', asset.br];
  if (asset.gzip && /\bgzip\b/.test(accept)) return ['gzip', asset.gzip];
  return [null, asset.buf];
}

// 同一目录只读一次、只挂一个监视器（测试里会创建很多个服务实例）。
const cache = new Map();

function snapshot(webDir, watch) {
  let slot = cache.get(webDir);
  if (!slot) {
    slot = { built: null, watching: false };
    cache.set(webDir, slot);
  }
  if (watch && !slot.watching) {
    slot.watching = true;
    try {
      let timer;
      fs.watch(webDir, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => { slot.built = null; }, 100);
        timer.unref?.();
      }).unref?.();
    } catch { /* 只读或不支持 watch 的环境：启动时的快照即为最终版本 */ }
  }
  return () => (slot.built ??= buildWebAssets(webDir));
}

/** 返回一个处理函数：命中则写响应并返回 true。webDir 有改动时（本机开发）自动重建。 */
export function createWebAssets(webDir, { watch = true } = {}) {
  const get = snapshot(path.resolve(webDir), watch);
  return {
    get stats() { return { files: get().assets.size, modules: get().modules }; },
    serve(req, res, url) {
      let rel;
      try {
        rel = url.pathname === '/' ? '/index.html' : url.pathname === '/favicon.ico' ? '/icon.svg' : decodeURIComponent(url.pathname);
      } catch {
        return false;
      }
      const asset = get().assets.get(rel);
      if (!asset) return false;
      const fresh = asset.version && url.searchParams.get('v') === asset.version;
      const headers = {
        'Content-Type': asset.type,
        'Cache-Control': fresh ? IMMUTABLE : 'no-cache',
        ETag: asset.etag,
        Vary: 'Accept-Encoding',
      };
      if (req.headers['if-none-match'] === asset.etag) {
        res.writeHead(304, headers);
        res.end();
        return true;
      }
      const [encoding, body] = pickEncoding(req, asset);
      if (encoding) headers['Content-Encoding'] = encoding;
      headers['Content-Length'] = body.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    },
  };
}
