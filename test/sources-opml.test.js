import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi as createRawApi, RAW_RESPONSE } from '../server/api.js';
import { buildOpml, parseOpml } from '../server/opml.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { recordSourceFailure, recordSourceSuccess } from '../server/pipeline/source-health.js';
import { runPublicDay } from '../server/pipeline/public-sift.js';
import { fetchSharedSources } from '../server/pipeline/run.js';
import { parseRsshubRoute, rsshubUrl, sourceFeedUrl, sourceFromText } from '../server/pipeline/sources.js';
import { createServer, requestInProcess, setup } from './helpers.js';

const OPML = `<?xml version="1.0"?>
<opml version="2.0"><head><title>x</title></head><body>
  <!-- <outline xmlUrl="https://commented.example/feed"/> -->
  <outline text="科技">
    <outline type="rss" text="A &amp; B 博客" xmlUrl="https://a.example/feed?x=1&amp;y=2" htmlUrl="https://a.example/"/>
    <outline text="嵌套">
      <outline type="rss" title='单引号 &#x4E2D;&#25991;' xmlUrl='https://b.example/atom.xml'></outline>
    </outline>
  </outline>
  <outline text="本机" xmlUrl="http://127.0.0.1/feed"/>
  <outline text="脚本" xmlUrl="javascript:alert(1)"/>
  <outline text="重复" xmlUrl="https://a.example/feed?x=1&amp;y=2"/>
</body></opml>`;

const net = { ok: false };
const fakeFetch = async () => {
  if (!net.ok) throw new Error('boom');
  return new Response('<rss><channel><item><title>t</title><guid>1</guid><link>https://x.example/1</link></item></channel></rss>', { status: 200, headers: { 'content-type': 'application/xml' } });
};

function twoUsers(fetchImpl = fakeFetch, overrides) {
  const { db, config } = setup(overrides);
  const now = new Date().toISOString();
  db.run(`INSERT INTO users (id,username,display_name,role,password_hash,created_at) VALUES ('u2','u2','u2','member','x',?)`, now);
  const raw = createRawApi({ db, config, llm: createFixtureLlm({}), ctx: { fetchImpl } });
  const as = (user) => (method, url, body = {}) => raw(method, url, {}, body, { user });
  return { db, config, owner: as({ id: 'test-owner', role: 'owner' }), member: as({ id: 'u2', role: 'member' }) };
}

test('OPML 解析：嵌套、实体、单双引号、注释，拒绝 DOCTYPE/ENTITY 与非 OPML', () => {
  const feeds = parseOpml(OPML);
  assert.deepEqual(feeds.map(f => f.xmlUrl), [
    'https://a.example/feed?x=1&y=2', 'https://b.example/atom.xml', 'http://127.0.0.1/feed', 'javascript:alert(1)', 'https://a.example/feed?x=1&y=2']);
  assert.equal(feeds[0].title, 'A & B 博客');
  assert.equal(feeds[0].htmlUrl, 'https://a.example/');
  assert.equal(feeds[1].title, '单引号 中文');
  assert.throws(() => parseOpml('<!DOCTYPE opml [<!ENTITY a "b">]><opml><body/></opml>'), /不安全/);
  assert.throws(() => parseOpml('<?xml version="1.0"?><!ENTITY x "y"><opml/>'), /不安全/);
  assert.throws(() => parseOpml('<html></html>'), /不是 OPML/);
  assert.throws(() => parseOpml(''), /空/);
});

test('OPML 导出：2.0 结构、转义、只含订阅源', () => {
  const xml = buildOpml([{ title: 'A "&" <B>', xmlUrl: 'https://a.example/f?x=1&y=2', htmlUrl: 'https://a.example/' }, { title: 'N', xmlUrl: 'https://n.example/f' }], { now: new Date('2026-12-08T00:00:00Z') });
  assert.match(xml, /<opml version="2\.0">/);
  assert.match(xml, /text="A &quot;&amp;&quot; &lt;B&gt;"/);
  assert.match(xml, /xmlUrl="https:\/\/a\.example\/f\?x=1&amp;y=2" htmlUrl="https:\/\/a\.example\/"/);
  const back = parseOpml(xml);
  assert.equal(back[0].title, 'A "&" <B>');
  assert.equal(back[1].htmlUrl, '');
});

test('导入 OPML：跳过重复、拒绝内网与脚本地址、返回汇总，导出再导入不重复', async () => {
  const { owner } = twoUsers();
  const res = await owner('POST', '/api/sources/import-opml', { opml: OPML });
  assert.equal(res.added, 2);
  assert.equal(res.skipped, 1);
  assert.equal(res.invalid.length, 2);
  assert.ok(res.invalid.every(i => i.reason && i.url));
  const mine = res.state.sources.filter(s => s.origin === 'admin');
  assert.ok(mine.every(s => s.public && s.removable));
  assert.deepEqual(mine.map(s => s.name).sort(), ['A & B 博客', '单引号 中文'].sort());
  assert.equal(mine.find(s => s.name === 'A & B 博客').websiteUrl, 'https://a.example/');
  const out = await owner('GET', '/api/sources/export.opml');
  assert.ok(out[RAW_RESPONSE]);
  assert.match(out.filename, /^nian-sources-\d{4}-\d{2}-\d{2}\.opml$/);
  const exported = parseOpml(out.body).map(f => f.xmlUrl);
  assert.ok(exported.includes('https://a.example/feed?x=1&y=2'));
  assert.ok(exported.includes('https://www.producthunt.com/feed'));
  assert.ok(!exported.some(u => u.includes('aihot')));
  const again = await owner('POST', '/api/sources/import-opml', { opml: out.body });
  assert.equal(again.added, 0);
  assert.equal(again.skipped, 3);
});

test('导入 OPML：单次最多 100 个，格式不对返回 400', async () => {
  const { owner } = twoUsers();
  const many = `<opml><body>${Array.from({ length: 130 }, (_, i) => `<outline xmlUrl="https://f${i}.example/rss"/>`).join('')}</body></opml>`;
  const res = await owner('POST', '/api/sources/import-opml', { opml: many });
  assert.equal(res.added, 100);
  assert.equal(res.overLimit, 30);
  await assert.rejects(owner('POST', '/api/sources/import-opml', { opml: '<opml><body><outline text="只有分组"/></body></opml>' }), /没有找到订阅源/);
  await assert.rejects(owner('POST', '/api/sources/import-opml', {}), /空/);
});

test('成员导入 OPML 只记申请；站长导入进公共池，所有人都能导出', async () => {
  const { owner, member, db } = twoUsers();
  await owner('POST', '/api/sources/import-opml', { opml: OPML });
  const mine = await member('POST', '/api/sources/import-opml', { opml: '<opml><body><outline text="M" xmlUrl="https://m.example/feed"/><outline text="A" xmlUrl="https://a.example/feed?x=1&amp;y=2"/></body></opml>' });
  assert.equal(mine.requested, true);
  assert.equal(mine.added, 1);
  assert.equal(mine.skipped, 1, '已在公共池的不再申请');
  assert.equal(db.get("SELECT COUNT(*) AS n FROM source_requests WHERE user_id='u2' AND status='pending'").n, 1);
  assert.equal(mine.state.sourcesView.requests.mine[0].name, 'M');
  const exported = parseOpml((await member('GET', '/api/sources/export.opml')).body).map(f => f.xmlUrl);
  assert.ok(!exported.includes('https://m.example/feed'), '申请没通过前不进池');
  assert.ok(exported.includes('https://b.example/atom.xml'));
  const again = await member('POST', '/api/sources/import-opml', { opml: '<opml><body><outline text="M" xmlUrl="https://m.example/feed"/></body></opml>' });
  assert.equal(again.added, 0, '同一地址不重复申请');
});

test('成员 OPML 最多申请 50 条，私有订阅不阻止站长把同一地址导入公共池', async () => {
  const { db, owner, member } = twoUsers();
  db.run(`INSERT INTO sources (id,kind,name,config,created_at,owner_user_id,origin)
    VALUES ('old','rss','旧个人源','{"url":"https://f0.example/feed"}','2026-12-10',$user,'private')`);
  db.run(`INSERT INTO sources (id,kind,name,config,created_at,owner_user_id,origin)
    VALUES ('member-private','rss','成员旧个人源','{"url":"https://private.example/feed"}','2026-12-10','u2','private')`);
  await assert.rejects(member('DELETE', '/api/sources/old'), { status: 404 });
  await member('DELETE', '/api/sources/member-private');
  assert.equal(db.get("SELECT id FROM sources WHERE id='member-private'"), undefined);
  const importFeeds = (n) => ({ opml: `<opml><body>${Array.from({ length: n }, (_, i) => `<outline xmlUrl="https://f${i}.example/feed"/>`).join('')}</body></opml>` });
  assert.equal((await owner('POST', '/api/sources/import-opml', importFeeds(1))).added, 1);
  const result = await member('POST', '/api/sources/import-opml', importFeeds(60));
  assert.deepEqual([result.added, result.skipped, result.overLimit], [49, 1, 10]);
  assert.equal(result.state.sourcesView.requests.pending, 49);
  assert.equal(result.state.sourcesView.requests.mine.length, 30);
});

test('HTTP：导出带附件头，导入允许 512KB 而其他路由仍是 64KB', async () => {
  const { db, config } = setup();
  const server = createServer({ db, config, llm: createFixtureLlm({}), now: () => new Date('2026-12-08T04:00:00Z') });
  const json = { 'content-type': 'application/json' };
  const out = await requestInProcess(server, '/api/sources/export.opml');
  assert.equal(out.status, 200);
  assert.match(out.headers.get('content-disposition'), /^attachment; filename="nian-sources-2026-12-08\.opml"$/);
  assert.match(out.headers.get('content-type'), /x-opml/);
  assert.match(await out.text(), /<opml version="2\.0">/);
  const pad = '<!-- ' + 'x'.repeat(200 * 1024) + ' -->';
  const big = await requestInProcess(server, '/api/sources/import-opml', { method: 'POST', headers: json,
    body: JSON.stringify({ opml: `<opml><body>${pad}<outline xmlUrl="https://big.example/feed"/></body></opml>` }) });
  assert.equal(big.status, 200);
  assert.equal((await big.json()).added, 1);
  const other = await requestInProcess(server, '/api/sources', { method: 'POST', headers: json, body: JSON.stringify({ text: 'x'.repeat(100 * 1024) }) });
  assert.equal(other.status, 413);
});

test('RSSHub：rsshub:// 与 / 路由展开成订阅，保存原路由，换 base 后跟着变', async () => {
  const s = sourceFromText('rsshub://github/trending/daily/any');
  assert.equal(s.kind, 'rss');
  assert.deepEqual(s.config, { url: 'https://rsshub.app/github/trending/daily/any', rsshub: '/github/trending/daily/any' });
  assert.deepEqual(sourceFromText('/twitter/user/karpathy').config.rsshub, '/twitter/user/karpathy');
  assert.equal(parseRsshubRoute('https://x.example/'), null);
  assert.equal(parseRsshubRoute('//evil.example/x'), null);
  assert.throws(() => sourceFromText('rsshub://a/../b'), /RSSHub 路由格式/);
  assert.throws(() => sourceFromText('rsshub://'), /RSSHub 路由格式/);
  const prev = process.env.NIAN_RSSHUB_BASE;
  process.env.NIAN_RSSHUB_BASE = 'https://hub.example.org/';
  try {
    assert.equal(rsshubUrl('/a/b'), 'https://hub.example.org/a/b');
    assert.equal(sourceFeedUrl(s.config), 'https://hub.example.org/github/trending/daily/any');
    assert.equal(sourceFromText('rsshub://a/b').config.url, 'https://hub.example.org/a/b');
    process.env.NIAN_RSSHUB_BASE = 'http://127.0.0.1:1200';
    assert.throws(() => sourceFromText('rsshub://a/b'), /公开/);
  } finally {
    if (prev === undefined) delete process.env.NIAN_RSSHUB_BASE; else process.env.NIAN_RSSHUB_BASE = prev;
  }
  const { owner } = twoUsers();
  const added = await owner('POST', '/api/sources', { text: 'rsshub://github/trending/daily/any' });
  const row = added.sources.find(x => x.origin === 'admin');
  assert.equal(row.name, 'RSSHub /github/trending/daily/any');
  assert.equal(row.websiteUrl, '');
});

test('源健康：失败累加、成功清零，状态里带出', async () => {
  const { db, owner, member } = twoUsers();
  await owner('POST', '/api/sources', { text: 'https://h.example/feed' });
  const id = (await owner('GET', '/api/state')).sources.find(s => s.origin === 'admin').id;
  const row = () => db.get('SELECT * FROM sources WHERE id=?', id);
  recordSourceFailure(db, row(), '超时');
  recordSourceFailure(db, row(), '超时');
  let s = (await owner('GET', '/api/state')).sources.find(x => x.id === id);
  assert.equal(s.consecutiveFailures, 2);
  assert.equal(s.error, '超时');
  assert.ok(s.lastErrorAt);
  assert.equal(s.lastSuccessAt, null);
  assert.equal((await member('GET', '/api/state')).sources.find(x => x.id === id).consecutiveFailures, 2, '公共池的健康状态大家看到的是同一份');
  recordSourceSuccess(db, row());
  s = (await owner('GET', '/api/state')).sources.find(x => x.id === id);
  assert.equal(s.consecutiveFailures, 0);
  assert.equal(s.error, null);
  assert.ok(s.lastSuccessAt);
  assert.ok(s.lastErrorAt, '保留最近一次失败时间');
});

test('源健康：手动试抓无论成功失败都不改公共健康和当天抓取结果', async () => {
  const { db, owner } = twoUsers();
  db.run('UPDATE sources SET enabled=1 WHERE id=?', 'ph');
  const failing = async () => { throw new Error('boom'); };
  const ctx = { fetchImpl: failing };
  await fetchSharedSources({ db, day: '2026-12-08', ctx });
  const ph = (await owner('GET', '/api/state')).sources.find(x => x.id === 'ph');
  assert.ok(ph.consecutiveFailures >= 1);
  assert.ok(ph.error);
  assert.ok(ph.lastErrorAt);
  const saved = db.systemDb().kvGet('shared:2026-12-08');
  const health = src => [src.consecutiveFailures, src.error, src.lastErrorAt, src.lastSuccessAt];
  const failed = await owner('POST', '/api/sources/ph/test', {});
  assert.equal(failed.ok, false);
  assert.deepEqual(health(failed.state.sources.find(x => x.id === 'ph')), health(ph));
  net.ok = true;
  const retried = await owner('POST', '/api/sources/ph/test', {});
  assert.equal(retried.ok, true, retried.error);
  assert.deepEqual(health(retried.state.sources.find(x => x.id === 'ph')), health(ph));
  assert.deepEqual(db.systemDb().kvGet('shared:2026-12-08'), saved);
  await fetchSharedSources({ db, day: '2026-12-08', ctx: { fetchImpl: fakeFetch } });
  const healed = (await owner('GET', '/api/state')).sources.find(x => x.id === 'ph');
  assert.equal(healed.consecutiveFailures, 0);
  assert.equal(healed.error, null);
  net.ok = false;
});

test('成员无法试抓公共源或他人的私有源，仍可试抓自己的私有源', async t => {
  const urls = [];
  const fetchImpl = async url => {
    urls.push(String(url));
    return new Response('<rss><channel></channel></rss>');
  };
  const { db, owner, member } = twoUsers(fetchImpl);
  t.after(() => db.close());
  const target = 'https://health.example/feed';
  const state = await owner('POST', '/api/sources', { text: target });
  const shared = state.sources.find(s => s.origin === 'admin');
  for (const [id, user] of [['mine', 'u2'], ['theirs', 'test-owner']]) {
    db.run(`INSERT INTO sources (id,kind,name,config,owner_user_id,created_at)
      VALUES (?,'rss',?,?,?,?)`, id, id, JSON.stringify({ url: `https://${id}.example/feed` }), user, new Date().toISOString());
  }
  await assert.rejects(member('POST', `/api/sources/${shared.id}/test`),
    { status: 403, message: '公共信号源由站点每天自动检查' });
  await assert.rejects(member('POST', '/api/sources/theirs/test'), { status: 404 });
  await assert.rejects(member('POST', '/api/admin/bridges/x/test'), { status: 403 });
  assert.equal((await member('POST', '/api/sources/preview', { text: target })).dup.id, shared.id);
  await assert.rejects(member('POST', '/api/sources', { text: target }), { status: 409 });
  await member('POST', `/api/sources/${shared.id}/toggle`);
  const articleUrl = 'https://mp.weixin.qq.com/s/an-article';
  const feedUrl = 'https://wechat.example/feeds/an-account.atom';
  db.run(`INSERT INTO sources (id,kind,name,config,builtin,created_at)
    VALUES ('public-wx','wechat-mp','公共公众号',?,1,?)`, JSON.stringify({ name: '公共公众号', articleUrl, feedUrl }), new Date().toISOString());
  for (const text of [articleUrl, feedUrl]) {
    assert.equal((await member('POST', '/api/sources/preview', { text })).dup.id, 'public-wx');
    await assert.rejects(member('POST', '/api/sources', { text }), { status: 409 });
  }
  assert.deepEqual(urls, []);
  assert.equal((await member('POST', '/api/sources/mine/test')).ok, true);
  assert.deepEqual(urls, ['https://mine.example/feed']);
});

test('正式公共采集持久化健康状态，成员读取不探测，超过 36 小时才过期', async t => {
  const day = '2026-12-08';
  const at = Date.parse(day + 'T08:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: at });
  let requests = 0;
  let failing = true;
  const fetchImpl = async () => {
    requests++;
    if (failing) throw new Error('试验超时');
    return new Response('<rss><channel></channel></rss>');
  };
  const { db, config, member } = twoUsers(fetchImpl, { tz: 'UTC' });
  t.after(() => db.close());
  db.run("UPDATE sources SET enabled=1 WHERE id='ph'");
  const health = async () => (await member('GET', '/api/state')).sources.find(s => s.id === 'ph').health;
  const opts = { db, config, day, ctx: { fetchImpl, publicLlm: createFixtureLlm({}) } };
  assert.deepEqual(await health(), { lastOkAt: null, consecutiveFailures: 0, lastError: null, stale: true });
  await runPublicDay({ ...opts, scheduleAt: at });
  const failed = await health();
  assert.deepEqual({ ...failed, lastError: undefined }, { lastOkAt: null, consecutiveFailures: 1, lastError: undefined, stale: true });
  assert.ok(failed.lastError);
  assert.equal(requests, 1);

  failing = false;
  // 第二天正式采集同一源，成功应清除上一次的失败记录。
  const next = '2026-12-09';
  t.mock.timers.tick(24 * 3600 * 1000);
  await runPublicDay({ ...opts, day: next, scheduleAt: Date.now() });
  const lastOkAt = new Date().toISOString();
  assert.deepEqual(await health(), { lastOkAt, consecutiveFailures: 0, lastError: null, stale: false });
  t.mock.timers.tick(36 * 3600 * 1000);
  assert.equal((await health()).stale, false);
  t.mock.timers.tick(1);
  assert.equal((await health()).stale, true);
  assert.equal(requests, 2);
});
