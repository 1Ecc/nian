import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { generate } from '../deploy/edge/generate.mjs';

const digest = data => createHash('sha256').update(data).digest('hex').slice(0, 12);
test('nginx serves only exact exported versions as immutable and preserves previous version', () => {
  const root = mkdtempSync(join(tmpdir(), 'nian-edge-'));
  try {
    const make = (name, js) => {
      const dir = join(root, name);
      mkdirSync(join(dir, 'public'), { recursive: true });
      const bytes = Buffer.from(js);
      writeFileSync(join(dir, 'public/icon.svg'), '<svg/>');
      writeFileSync(join(dir, 'public/main.js'), bytes);
      writeFileSync(join(dir, 'public/main.js.gz'), gzipSync(bytes));
      writeFileSync(join(dir, 'public/main.js.br'), brotliCompressSync(bytes));
      writeFileSync(join(dir, 'public/index.html'), `<script src="/main.js?v=${digest(bytes)}"></script>`);
      writeFileSync(join(dir, 'public/sw.js'), 'worker');
      return dir;
    };
    const previous = make('previous', 'old');
    const current = make('current', 'new');
    const config = generate(current, previous, '/srv/nian', '192.0.2.1');
    assert.ok(config.includes(`"~^/main\\.js\\|v=${digest('new')}$" "/srv/nian/current/public/main.js";`));
    assert.ok(config.includes(`"~^/main\\.js\\|v=${digest('old')}$" "/srv/nian/previous/public/main.js";`));
    assert.ok(config.includes(`"~^/main\\.js\\|$" "no-cache";`));
    assert.ok(config.includes(`"~^/sw\\.js\\|v=${digest('worker')}$" "no-cache";`));
    const fileMap = config.split('map "$uri|$args" $nian_file {')[1].split('\n}')[0];
    assert.match(config, /icon.*v=nian-3.*"no-cache"/);
    assert.doesNotMatch(config, /main.*v=nian-3/);
    const patterns = [...fileMap.matchAll(/"(~\^.*?)" "/g)].map(([, pattern]) => new RegExp(pattern.slice(1)));
    assert.ok(patterns.some(pattern => pattern.test(`/main.js|v=${digest('new')}`)));
    for (const args of [`V=${digest('new')}`, `v=${digest('new').toUpperCase()}`, `v=${digest('new')}&v=wrong`, 'v=wrong']) {
      assert.ok(!patterns.some(pattern => pattern.test(`/main.js|${args}`)), args);
    }
    assert.match(config, /default "";/);
    assert.match(config, /if \(\$nian_file = ""\) \{ return 404; \}/);
    assert.ok(!config.includes('@@'));
    assert.ok(config.includes('try_files $uri @origin_challenge;'));
    assert.match(config, /proxy_ssl_verify on;/);
    assert.match(config, /server 192\.0\.2\.1:443;/);
    assert.match(config, /text\/javascript js mjs;/);
    assert.match(config, /client_max_body_size 600k;/);
    assert.match(config, /default_type text\/html;/);
    assert.throws(() => generate(current, previous, '/srv/nian', 'not-an-ip'), /valid IPv4/);
    assert.match(config, /proxy_set_header X-Forwarded-For \$remote_addr;/);
    assert.match(config, /proxy_request_buffering off;/);
    assert.match(config, /location \^~ \/api\/ \{ return 418; \}/);
    writeFileSync(join(current, 'public/main.js.gz'), gzipSync('wrong'));
    assert.throws(() => generate(current, undefined, undefined, '192.0.2.1'), /Invalid compressed asset/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
