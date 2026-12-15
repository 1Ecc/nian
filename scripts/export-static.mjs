// Prepare a private staging directory from a release checkout. Never export data or API routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildWebAssets } from '../server/web-assets.js';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function exportStatic(webDir, target) {
  const { assets } = buildWebAssets(webDir);
  const html = assets.get('/index.html').buf;
  const refs = [...html.toString().matchAll(/(?:href|src)="(\/[^"?]+)\?v=([0-9a-f]{12})"/g)];
  if (!refs.some(([, path]) => path === '/main.js')) throw Error('Missing versioned entry');
  for (const [, path, hash] of refs) {
    if (assets.get(path)?.version !== hash) throw Error('Invalid asset reference: ' + path);
  }
  mkdirSync(target, { mode: 0o700 }); // refuse in-place updates
  const hashes = [];
  for (const [path, file] of assets) {
    if (!/^\/[a-zA-Z0-9_./-]+\.(js|mjs|css|svg|png|webmanifest|LICENSE)$/.test(path) && path !== '/index.html') continue;
    if (/^\/(api|assets|data)\//.test(path)) throw Error('Reserved path: ' + path);
    const relative = 'public' + path;
    mkdirSync(join(target, relative, '..'), { recursive: true });
    const write = (suffix, bytes) => {
      if (!bytes) return;
      writeFileSync(join(target, relative + suffix), bytes, { flag: 'wx' });
      hashes.push(digest(bytes) + '  ' + relative + suffix);
    };
    write('', file.buf);
    write('.br', file.br);
    write('.gz', file.gzip);
  }
  writeFileSync(join(target, 'SHA256SUMS'), hashes.sort().join('\n') + '\n');
  return { entry: assets.get('/main.js').version, html: digest(html).slice(0, 12), files: hashes.length };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw Error('Specify a new staging directory');
  console.log(exportStatic(resolve(import.meta.dirname, '../web'), resolve(process.argv[2])));
}
