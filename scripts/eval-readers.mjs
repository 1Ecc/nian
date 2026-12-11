// 「丢给小念」读链接覆盖率评测：逐个读 test/fixtures/reader-urls.txt 里的链接，统计读到全文的比例。
// 会联网，不在 npm test 里跑。用法：npm run eval:readers [-- 文件路径]
import fs from 'node:fs';
import { loadConfig } from '../server/config.js';
import { readFull } from '../server/readers/full.js';

const file = process.argv[2] || new URL('../test/fixtures/reader-urls.txt', import.meta.url);
const urls = fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const config = loadConfig();
const rows = [];
for (const url of urls) {
  const started = Date.now();
  let r;
  try {
    r = await readFull(url, { config, allowFakeIp: !config.allowRemote });
  } catch (err) {
    r = { quality: 'fail', reader: '—', chars: 0, why: err.message };
  }
  rows.push({ url, quality: r.quality, reader: r.reader, chars: r.chars, ms: Date.now() - started });
  console.log(`${r.quality.padEnd(7)} ${String(r.chars).padStart(6)} 字  ${String(r.reader).padEnd(10)} ${url}${r.why ? `  · ${r.why}` : ''}`);
}
const counted = rows.filter((r) => r.quality !== 'wall');
const full = counted.filter((r) => r.quality === 'full').length;
const pct = counted.length ? (full / counted.length * 100).toFixed(1) : '0';
console.log(`\n读到全文 ${full}/${counted.length}（${pct}%），登录墙 ${rows.length - counted.length} 个不计入。目标 ≥95%。`);
