import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { exportStatic } from '../scripts/export-static.mjs';
import { buildWebAssets } from '../server/web-assets.js';

test('静态副本与应用返回同版 HTML 和模块，清单位于站点外，不覆盖已有目录', t => {
  const root = mkdtempSync(join(tmpdir(), 'nian-static-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'release');
  const web = join(import.meta.dirname, '../web');
  const result = exportStatic(web, dir);
  const { assets } = buildWebAssets(web);
  assert.equal(result.entry, assets.get('/main.js').version);
  const page = readFileSync(join(dir, 'public/index.html'));
  assert.deepEqual(page, assets.get('/index.html').buf);
  assert.deepEqual(brotliDecompressSync(readFileSync(join(dir, 'public/index.html.br'))), page);
  assert.deepEqual(gunzipSync(readFileSync(join(dir, 'public/index.html.gz'))), page);
  assert.equal(readFileSync(join(dir, 'SHA256SUMS'), 'utf8').trim().split('\n').length, result.files);
  for (const name of ['api', 'data', '.env', 'SHA256SUMS', 'core/README.md']) {
    assert.equal(existsSync(join(dir, 'public', name)), false);
  }
  assert.throws(() => exportStatic(web, dir), { code: 'EEXIST' });
});
