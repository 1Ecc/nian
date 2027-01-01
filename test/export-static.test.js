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

test('备案号同样注入导出和 Node 外壳，空值不展示，拒绝非法格式', t => {
  const root = mkdtempSync(join(tmpdir(), 'nian-icp-'));
  const previous = process.env.NIAN_ICP_NUMBER;
  t.after(() => { if (previous === undefined) delete process.env.NIAN_ICP_NUMBER; else process.env.NIAN_ICP_NUMBER = previous; rmSync(root, { recursive: true, force: true }); });
  const web = join(import.meta.dirname, '../web');
  process.env.NIAN_ICP_NUMBER = '';
  assert.doesNotMatch(buildWebAssets(web).assets.get('/index.html').buf.toString(), /beian\.miit/);
  process.env.NIAN_ICP_NUMBER = '粤ICP备12345678号-1';
  for (const digits of ['12345678', '123456789', '1234567890']) {
    process.env.NIAN_ICP_NUMBER = `粤ICP备${digits}号-1`;
    assert.match(buildWebAssets(web).assets.get('/index.html').buf.toString(), new RegExp(`粤ICP备${digits}号-1`));
  }
  process.env.NIAN_ICP_NUMBER = '粤ICP备12345678号-1';
  const expected = buildWebAssets(web).assets.get('/index.html').buf;
  assert.match(expected.toString(), /href="https:\/\/beian\.miit\.gov\.cn\/"[^>]*>粤ICP备12345678号-1<\/a>/);
  const dir = join(root, 'release');
  exportStatic(web, dir);
  assert.deepEqual(readFileSync(join(dir, 'public/index.html')), expected);
  for (const bad of ['<script>alert(1)</script>', '粤ICP备12345678号-1" onclick="x', '粤ICP备123号', '粤ICP备12345678901号']) {
    process.env.NIAN_ICP_NUMBER = bad;
    assert.throws(() => buildWebAssets(web), /Invalid NIAN_ICP_NUMBER/);
  }
});
