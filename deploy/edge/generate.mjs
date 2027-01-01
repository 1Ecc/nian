// Generate an nginx site from immutable export-static.mjs staging directories.
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { resolve, join, relative, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const hash = data => createHash('sha256').update(data).digest('hex').slice(0, 12);
const security = indent => [
  'X-Content-Type-Options "nosniff"',
  'Referrer-Policy "no-referrer"',
  'X-Frame-Options "DENY"',
  'Content-Security-Policy "frame-ancestors \'none\'; object-src \'none\'; base-uri \'self\'"',
  'Permissions-Policy "camera=(), microphone=(), geolocation=()"',
].map(header => `${indent}add_header ${header} always;`).join('\n');

function readExport(dir) {
  const root = resolve(dir, 'public');
  // Paths are embedded in nginx configuration without escaping; fail closed.
  if (!/^\/[a-zA-Z0-9_./-]+$/.test(root)) throw Error('Unsafe export path: ' + root);
  const entries = new Map();
  function walk(folder) {
    for (const name of readdirSync(folder)) {
      const file = join(folder, name);
      const stat = lstatSync(file);
      if (stat.isSymbolicLink()) throw Error('Symlinks are not allowed: ' + file);
      if (stat.isDirectory()) { walk(file); continue; }
      if (!stat.isFile()) throw Error('Invalid export entry: ' + file);
      const path = '/' + relative(root, file);
      if (path.endsWith('.br') || path.endsWith('.gz')) continue;
      if (!/^\/[a-zA-Z0-9_./-]+\.(js|mjs|css|svg|png|webmanifest|LICENSE)$/.test(path) && path !== '/index.html') throw Error('Invalid export file: ' + path);
      if (/^\/(api|assets|data)\//.test(path)) throw Error('Reserved export path: ' + path);
      const bytes = readFileSync(file);
      for (const [suffix, decompress] of [['.br', brotliDecompressSync], ['.gz', gunzipSync]]) {
        try {
          const sidecar = lstatSync(file + suffix);
          if (!sidecar.isFile() || sidecar.isSymbolicLink() || !decompress(readFileSync(file + suffix)).equals(bytes)) throw Error('Invalid compressed asset: ' + file + suffix);
        } catch (e) { if (e.code !== 'ENOENT') throw e; }
      }
      entries.set(path, { file, hash: hash(bytes) });
    }
  }
  walk(root);
  if (!entries.has('/index.html') || !entries.has('/main.js')) throw Error('Export is missing index.html or main.js');
  const html = readFileSync(entries.get('/index.html').file, 'utf8');
  const refs = [...html.matchAll(/(?:href|src)="(\/[^"?]+)\?v=([0-9a-f]{12})"/g)];
  if (!refs.some(([, path]) => path === '/main.js')) throw Error('Missing versioned entry');
  for (const [, path, version] of refs) {
    if (entries.get(path)?.hash !== version) throw Error('Invalid asset reference: ' + path);
  }
  return entries;
}

export function generate(currentDir, previousDir, prefix, originIP) {
  if (isIP(originIP) !== 4) throw Error('Provide a valid IPv4 origin address');
  const current = readExport(currentDir);
  const previous = previousDir ? readExport(previousDir) : new Map();
  if (prefix && !/^\/[a-zA-Z0-9_./-]+$/.test(prefix)) throw Error('Unsafe deployment prefix');
  if (prefix && previousDir && basename(resolve(currentDir)) === basename(resolve(previousDir))) throw Error('Export basenames must differ');
  const deployed = file => {
    if (!prefix) return file;
    const currentRoot = resolve(currentDir) + '/';
    const base = file.startsWith(currentRoot) ? resolve(currentDir) : resolve(previousDir);
    return join(prefix, basename(base), relative(base, file));
  };
  const files = new Map();
  const caches = new Map();
  function add(key, file, cache) {
    if (files.has(key) && files.get(key) !== file) return; // current release takes precedence
    files.set(key, deployed(file));
    caches.set(key, cache);
  }
  for (const [path, entry] of current) {
    add(`${path}|`, entry.file, 'no-cache');
    // The HTML and installed PWA manifest use this legacy icon revision.
    if (/^\/(?:icon(?:-(?:192|512)(?:-maskable)?)?|favicon-(?:16x16|32x32))\.(?:svg|png)$/.test(path)) {
      add(`${path}|v=nian-3`, entry.file, 'no-cache');
    }
    add(`${path}|v=${entry.hash}`, entry.file, path === '/index.html' || path === '/sw.js' ? 'no-cache' : 'public, max-age=31536000, immutable');
  }
  for (const [path, entry] of previous) {
    if (path !== '/index.html' && path !== '/sw.js') add(`${path}|v=${entry.hash}`, entry.file, 'public, max-age=31536000, immutable');
  }
  const paths = [...new Set([...current.keys(), ...previous.keys()].filter(p => p !== '/index.html' || current.has(p)))].sort();
  const locations = paths.map(path => `    location = ${path} {\n        if ($request_method !~ ^(GET|HEAD)$) { return 418; }\n        if ($nian_file = "") { return 404; }\n        alias $nian_file;\n        add_header Cache-Control $nian_cache;\n        add_header Vary "Accept-Encoding" always;\n${security('        ')}\n    }`).join('\n');
  const rows = map => [...map].map(([key, value]) => {
    const pattern = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return `    "~^${pattern}$" "${value}";`;
  }).join('\n');
  return readFileSync(fileURLToPath(new URL('./site.template.conf', import.meta.url)), 'utf8')
    .replaceAll('@@ORIGIN_IP@@', originIP).replace('@@FILES@@', rows(files)).replace('@@CACHE@@', rows(caches))
    .replace('@@SECURITY_ORIGIN@@', security('        ')).replace('@@SECURITY_SHELL@@', security('        '))
    .replace('@@INDEX@@', deployed(current.get('/index.html').file)).replace('@@LOCATIONS@@', locations);
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const takeOption = name => {
    const option = args.indexOf(name);
    if (option === -1) return undefined;
    if (!args[option + 1] || args[option + 1].startsWith('--')) throw Error('Missing ' + name + ' value');
    return args.splice(option, 2)[1];
  };
  const prefix = takeOption('--prefix');
  const originIP = takeOption('--origin-ip');
  if (args.length < 1 || args.length > 2 || args.some(arg => arg.startsWith('--'))) throw Error('Usage: node deploy/edge/generate.mjs --origin-ip IPV4 [--prefix /srv/nian] CURRENT_EXPORT [PREVIOUS_EXPORT]');
  process.stdout.write(generate(args[0], args[1], prefix, originIP));
}
