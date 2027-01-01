// 前端静态资源：启动时读进内存，按内容哈希加版本号。ADR-0009 零构建，源码原样保留。
// - importmap 把每个本地模块的绝对路径映射到带 ?v= 的地址，模块之间的相对 import 也走这张表；
// - <head> 注入全部 modulepreload，浏览器拿到首页就并行拉取，不再逐层发现依赖；
// - 带当前版本号的请求强缓存一年，其余（静态外壳、Worker 等）用 ETag 协商；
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

function bundleStyles(html, files, versions) {
  const links = /<link\s+rel=["']stylesheet["']\s+href=["']([^"']+)["']\s*\/?>/gi;
  const local = new Set();
  const styles = [];
  for (const [, href] of html.matchAll(links)) {
    if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
    const base = new URL(href, 'http://x/');
    const file = files.get(base.pathname);
    if (!file) continue;
    local.add(href);
    styles.push(file.toString('utf8').replace(/\burl\(\s*(["']?)(.*?)\1\s*\)/gi, (all, quote, ref) => {
      if (!ref || /^(?:[a-z][\w+.-]*:|\/|#)/i.test(ref)) return all;
      const url = new URL(ref, base);
      return 'url(' + quote + url.pathname + url.search + url.hash + quote + ')';
    }));
  }
  if (!styles.length) return html;
  const css = Buffer.from(styles.join('\n'));
  const version = hashOf(css);
  files.set('/app.css', css);
  versions.set('/app.css', version);
  let first = true;
  return html.replace(links, (tag, href) => {
    if (!local.has(href)) return tag;
    if (!first) return '';
    first = false;
    return '<link rel="stylesheet" href="/app.css?v=' + version + '">';
  });
}

export function buildWebAssets(webDir, { icpNumber = process.env.NIAN_ICP_NUMBER || '' } = {}) {
  icpNumber = icpNumber.trim();
  if (icpNumber && !/^[\u4e00-\u9fff]{1,8}ICP备[0-9]{8,10}号(?:-[0-9]{1,3})?$/.test(icpNumber)) {
    throw new Error('Invalid NIAN_ICP_NUMBER');
  }
  const files = new Map(walk(webDir).map(rel => [rel, fs.readFileSync(path.join(webDir, ...rel.split('/').filter(Boolean)))]));
  const versions = new Map();
  for (const [rel, buf] of files) versions.set(rel, hashOf(buf));
  const versioned = rel => `${rel}?v=${versions.get(rel)}`;

  const html = bundleStyles(files.get('/index.html')?.toString('utf8') ?? '', files, versions);
  // Service Worker 与首页使用同一快照，只接纳明确列出的静态资源版本。
  if (files.has('/sw.js')) {
    const allowed = Object.fromEntries([...versions].filter(([rel]) => rel !== '/sw.js' && !/^\/(?:api|data|assets)(?:\/|$)/.test(rel) && /^\/[a-zA-Z0-9_./-]+\.(?:js|mjs|css|svg|png|webmanifest)$/.test(rel)));
    const worker = files.get('/sw.js').toString('utf8').replace('/* NIAN_STATIC_MANIFEST */ {}', JSON.stringify(allowed));
    files.set('/sw.js', Buffer.from(worker));
    versions.set('/sw.js', hashOf(files.get('/sw.js')));
  }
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

  const page = html
    .replace('<!-- NIAN_ICP_FOOTER -->', icpNumber ? `<footer class="icp-footer"><a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">${icpNumber}</a></footer>` : '')
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">${JSON.stringify(importMap)}</script>\n${preload}`)
    .replace(/(<script type="module" src=")([^"?]+)(")/g, (all, a, src, b) => {
      const rel = new URL(src, 'http://x/').pathname;
      return versions.has(rel) ? `${a}${versioned(rel)}${b}` : all;
    });

  const assets = new Map();
  for (const [rel, buf] of files) assets.set(rel, { ...entry(buf, path.extname(rel)), version: versions.get(rel) });
  if (html) assets.set('/index.html', { ...entry(Buffer.from(page), '.html'), version: null });
  return { assets, modules: preload ? preload.split('\n').length : 0 };
}

function pickEncoding(req) {
  const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
  let br = 0, gzip = 0;
  for (const item of accept.split(',')) {
    const [name, quality = '1'] = item.trim().split(/\s*;\s*q\s*=\s*/);
    if (name === 'br') br = Number(quality);
    if (name === 'gzip') gzip = Number(quality);
  }
  if (br > 0 && br >= gzip) return 'br';
  return gzip > 0 ? 'gzip' : null;
}

// 只在请求内生成导航页，永不改写快照中的离线外壳。
function serveHome(req, res, asset, boot, cookies) {
  let body = asset.buf;
  if (boot) {
    const json = JSON.stringify(boot).replace(/[<>&\u2028\u2029]/g,
      char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
    let script = '<script type="application/json" id="nian-boot">' + json + '</script>\n';
    const page = body.toString('utf8');
    // 游客首屏要用示例卡片，提前并行下载，免得等登录判定后再多一次往返。
    const fixtures = !boot.status?.authenticated && page.match(/"\/dev\/fixtures\.js":"(\/dev\/fixtures\.js\?v=[\w-]+)"/);
    if (fixtures) script += '<link rel="modulepreload" href="' + fixtures[1] + '">\n';
    body = Buffer.from(page.replace(/<script type="module" src="\/main\.js(?:\?[^"]*)?">/, match => script + match));
  }
  const encoding = pickEncoding(req);
  if (encoding === 'br') body = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
  if (encoding === 'gzip') body = zlib.gzipSync(body);
  res.writeHead(200, {
    'Content-Type': asset.type,
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    Vary: 'Cookie, Accept-Encoding',
    ...(encoding && { 'Content-Encoding': encoding }),
    ...(cookies && { 'Set-Cookie': cookies }),
  });
  res.end(req.method === 'HEAD' ? undefined : body);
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
    serve(req, res, url, { boot, cookies } = {}) {
      let rel;
      try {
        rel = url.pathname === '/' ? '/index.html' : url.pathname === '/favicon.ico' ? '/icon.svg' : decodeURIComponent(url.pathname);
      } catch {
        return false;
      }
      const asset = get().assets.get(rel);
      if (!asset) return false;
      if (url.pathname === '/') {
        serveHome(req, res, asset, boot, cookies);
        return true;
      }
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
      const encoding = pickEncoding(req);
      const body = asset[encoding] ?? asset.buf;
      if (asset[encoding]) headers['Content-Encoding'] = encoding;
      headers['Content-Length'] = body.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    },
  };
}
