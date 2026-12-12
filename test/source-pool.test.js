import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi as createRawApi } from '../server/api.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { fetchSharedSources } from '../server/pipeline/run.js';
import { catalogEntry, listCatalog, parseCatalog, syncCatalog } from '../server/pipeline/wechat-catalog.js';
import { PublicFetchError, publicLookup } from '../server/pipeline/drop-page.js';
import { readFull } from '../server/readers/full.js';
import { clearReadCache, sourceKey } from '../server/source-pool.js';
import { item, seedItems, setup } from './helpers.js';

const feed = '<rss><channel><item><guid>1</guid><title>最新一篇</title><link>https://n.example/1</link><pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>';
const longText = '这是一段足够长的正文。'.repeat(60);
const article = `<html><head><title>好文章</title></head><body><article><h1>好文章</h1><p>${longText}</p><p>${longText}</p></article></body></html>`;

function app({ fetchImpl, llm = createFixtureLlm({}), now, config: overrides } = {}) {
  const { db, config } = setup(overrides);
  db.run(`INSERT INTO users (id,username,display_name,role,password_hash,created_at) VALUES ('m1','m1','小李','member','x',?)`, new Date().toISOString());
  const raw = createRawApi({ db, config, llm, now, ctx: { fetchImpl: fetchImpl || (async () => new Response(feed)), sleep: async () => {} } });
  const as = (user) => (method, url, body = {}) => raw(method, url, {}, body, { user });
  return { db, config, as, owner: as({ id: 'test-owner', role: 'owner' }), member: as({ id: 'm1', role: 'member' }) };
}

test('去重标识：X 不分大小写，订阅地址去掉末尾斜杠，公众号按名称', () => {
  assert.equal(sourceKey('x-account', { handle: 'Karpathy' }), 'x:karpathy');
  assert.equal(sourceKey('x-account', { handle: 'https://x.com/Karpathy' }), 'x:karpathy');
  assert.equal(sourceKey('rss', { url: 'https://A.example/feed/' }), 'rss:https://a.example/feed');
  assert.equal(sourceKey('rss', { url: 'https://A.example:443/Feed/?q=UP#fragment' }), 'rss:https://a.example/Feed?q=UP');
  assert.equal(sourceKey('wechat-mp', { name: '机器之心', feedUrl: 'x' }), 'wx:机器之心');
});

test('成员加信源只记申请：带上试抓预览，不能重复申请，可撤回；站长通过后进公共池，所有人可见', async () => {
  const { db, owner, member } = app();
  const preview = await member('POST', '/api/sources/preview', { text: 'https://n.example/feed' });
  assert.equal(preview.kind, 'rss');
  assert.equal(preview.canSubmit, true);
  assert.ok(preview.lines.some(l => /试抓/.test(l.text)));
  const st = await member('POST', '/api/sources', { text: 'https://n.example/feed', why: '每周有干货' });
  assert.equal(st.requested, true);
  assert.equal(st.sources.some(s => s.origin === 'request'), false, '没通过前不进池');
  assert.equal(st.sourcesView.canManage, false);
  assert.deepEqual(st.sourcesView.requests.review, [], '成员看不到审核队列');
  const mine = st.sourcesView.requests.mine[0];
  assert.deepEqual([mine.status, mine.why, mine.name], ['pending', '每周有干货', 'n.example']);
  await assert.rejects(member('POST', '/api/sources', { text: 'https://n.example/feed/' }), { status: 409, message: /申请过/ });

  // 成员不能审批
  await assert.rejects(member('POST', `/api/admin/source-requests/${mine.id}/approve`, {}), { status: 403 });
  const ownerView = (await owner('GET', '/api/state')).sourcesView;
  assert.equal(ownerView.canManage, true);
  assert.equal(ownerView.requests.pending, 1);
  assert.equal(ownerView.requests.review[0].who, '小李');
  const approved = await owner('POST', `/api/admin/source-requests/${mine.id}/approve`, {});
  const pooled = approved.sources.find(s => s.origin === 'request');
  assert.deepEqual([pooled.public, pooled.on, pooled.removable], [true, true, true]);
  await assert.rejects(owner('POST', `/api/admin/source-requests/${mine.id}/approve`, {}), { status: 409 });
  const seen = await member('GET', '/api/state');
  const memberRow = seen.sources.find(s => s.id === pooled.id);
  assert.equal(memberRow.removable, false, '成员不能移出公共源');
  assert.equal(memberRow.watch, 2);
  assert.equal(seen.sourcesView.requests.mine[0].status, 'approved');
  await assert.rejects(member('DELETE', `/api/sources/${pooled.id}`), { status: 404 });
  // 已在池里的再申请：直接告诉他打开就行
  const dup = await member('POST', '/api/sources/preview', { text: 'https://n.example/feed' });
  assert.deepEqual([dup.canSubmit, dup.dup.id], [false, pooled.id]);
  await assert.rejects(member('POST', '/api/sources', { text: 'https://n.example/feed' }), { status: 409, message: /已在公共池/ });

  // 拒绝带理由；撤回只对自己待审的有效
  await member('POST', '/api/sources', { text: '@someone' });
  await member('POST', '/api/sources', { text: '小模型 评测' });
  const [kw, x] = (await member('GET', '/api/state')).sourcesView.requests.mine;
  await assert.rejects(owner('POST', `/api/admin/source-requests/${x.id}/reject`, { reason: ' ' }), { status: 400 });
  const rejected = await owner('POST', `/api/admin/source-requests/${x.id}/reject`, { reason: '只转发不原创' });
  assert.equal(rejected.sourcesView.requests.review.find(r => r.id === x.id).reason, '只转发不原创');
  await member('POST', `/api/source-requests/${kw.id}/withdraw`, {});
  await assert.rejects(member('POST', `/api/source-requests/${kw.id}/withdraw`, {}), { status: 404 });
  assert.equal(db.get('SELECT status FROM source_requests WHERE id=?', kw.id).status, 'withdrawn');

  // 站长移出：内置源不能移出
  await assert.rejects(owner('DELETE', '/api/sources/ph'), { status: 404 });
  await owner('DELETE', `/api/sources/${pooled.id}`);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM sources WHERE id=?', pooled.id).n, 0);
});

test('并发申请和等试抓期间发生的入池在落库前重新去重', async () => {
  let release;
  let announce;
  let entered = 0;
  const open = new Promise((resolve) => { release = resolve; });
  const ready = new Promise((resolve) => { announce = resolve; });
  const { db, member } = app({ fetchImpl: async () => {
    entered += 1;
    if (entered === 2) announce();
    await open;
    return new Response(feed);
  } });
  const results = Promise.allSettled([
    member('POST', '/api/sources', { text: 'https://feeds.example/Feed#one' }),
    member('POST', '/api/sources', { text: 'https://feeds.example/Feed/#two' }),
  ]);
  await ready;
  release();
  const settled = await results;
  assert.equal(settled.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(settled.find((r) => r.status === 'rejected').reason.status, 409);
  assert.equal(db.get("SELECT COUNT(*) AS n FROM source_requests WHERE status='pending'").n, 1);
  await member('POST', '/api/sources', { text: 'https://feeds.example/feed' });
  assert.equal(db.get("SELECT COUNT(*) AS n FROM source_requests WHERE status='pending'").n, 2, '路径大小写有意义');

  const another = app({ fetchImpl: async () => {
    await another.owner('POST', '/api/sources', { text: 'https://feeds.example/new' });
    return new Response(feed);
  } });
  await assert.rejects(another.member('POST', '/api/sources', { text: 'https://feeds.example/new' }), { status: 409, message: /已在公共池/ });
  assert.equal(another.db.get('SELECT COUNT(*) AS n FROM source_requests').n, 0);
});

test('申请 inPool 随池变化，审核通过会关联现有源，其他账号不能撤回', async () => {
  const { db, config, member, owner } = app();
  const req = (await member('POST', '/api/sources', { text: '@Test' })).sourcesView.requests.mine[0];
  assert.equal(req.inPool, false);
  const raw = createRawApi({ db, config, llm: createFixtureLlm({}) });
  db.run("INSERT INTO users (id,username,role,password_hash,created_at) VALUES ('m2','m2','member','x','2026-12-11')");
  await assert.rejects(raw('POST', `/api/source-requests/${req.id}/withdraw`, {}, {}, { user: { id: 'm2', role: 'member' } }), { status: 404 });
  const state = await owner('POST', '/api/sources', { text: 'https://x.com/test' });
  const source = state.sources.find((s) => s.kind === 'x-account');
  assert.equal(state.sourcesView.requests.review[0].inPool, true);
  assert.equal((await member('GET', '/api/state')).sourcesView.requests.mine[0].preview.dup, null);
  const reviewed = await owner('POST', `/api/admin/source-requests/${req.id}/approve`);
  assert.equal(reviewed.sourcesView.requests.review[0].sourceId, source.id);
  const removed = await owner('DELETE', `/api/sources/${source.id}`);
  assert.equal(removed.sourcesView.requests.review[0].inPool, false);
});

test('state 信源七天看了、用上、进卡以及本轮漏斗按当前账号统计', async () => {
  const day = '2026-12-11';
  const prev = '2026-12-09';
  const at = `${day}T01:00:00.000Z`;
  const { db, owner, member } = app({ now: () => new Date(at) });
  db.run("UPDATE sources SET enabled=1 WHERE id IN ('aihot','hn')");
  db.run("INSERT INTO user_source_prefs VALUES ($user,'hn',0,?)", at);
  seedItems(db, day, [item(1), item(2), item(3)]);
  seedItems(db, '2026-12-05', [item(4)]);
  seedItems(db, '2026-12-04', [item(5)]);
  seedItems(db, day, [item(6)], 'hn');
  seedItems(db, day, [item(7)], 'drop');
  db.run("UPDATE items SET owner_user_id='m1' WHERE id='drop:e7'");
  db.run("INSERT INTO shifts (id,day,title,shift,stage,sift_scope) VALUES ('s1',?,'变化','变化','formed','public'),('s2',?,'预告','预告','emerging','public'),('s3',?,'关掉','关掉','formed','public')", day, day, day);
  db.run("UPDATE items SET public_fate='shift',public_shift_id='s1' WHERE id IN ('aihot:e1','aihot:e2')");
  db.run("UPDATE items SET public_fate='shift',public_shift_id='s2' WHERE id='aihot:e4'");
  db.run("UPDATE items SET public_fate='shift',public_shift_id='s3' WHERE id='hn:e6'");
  const card = "INSERT INTO cards (user_id,id,day,shift_id,rank,body,created_at) VALUES (?,?,?,?,?,?,?)";
  db.run(card, 'test-owner', 'c1', day, 's1', 1, '{"slot":"main"}', at);
  db.run(card, 'test-owner', 'c2', day, null, 2, '{"slot":"awaken"}', at);
  db.run(card, 'm1', 'other', day, 's1', 1, '{}', at);
  const run = 'INSERT INTO user_runs (user_id,day,stage,started_at,finished_at,stats) VALUES (?,?,?,?,?,?)';
  db.run(run, 'm1', day, 'done', at, at, '{}');
  assert.equal((await owner('GET', '/api/state')).sourcesView.round, null);
  db.run(run, 'test-owner', prev, 'done', `${prev}T00:00:00.000Z`, `${prev}T01:00:00.000Z`, '{}');
  db.run(run, 'test-owner', '2026-12-10', 'failed', at, null, '{}');
  seedItems(db, prev, [item(8)]);
  db.run("INSERT INTO shifts (id,day,title,shift) VALUES ('legacy',?,'旧变化','旧变化')", prev);
  db.run("UPDATE items SET fate='shift',shift_id='legacy' WHERE id='aihot:e8'");
  assert.deepEqual((await owner('GET', '/api/state')).sourcesView.round,
    { day: prev, at: `${prev}T01:00:00.000Z`, fetched: 1, deduped: 1, shifts: 1, cards: 0 });
  db.run(run, 'test-owner', day, 'sifting', at, null, '{"bySource":{"aihot":{"fetched":10},"hn":{"fetched":6}}}');
  const state = await owner('GET', '/api/state');
  const { scanned, used, cards, picked, spark, ratio } = state.sources.find((s) => s.id === 'aihot');
  assert.deepEqual({ scanned, used, cards, picked, spark, ratio }, { scanned: 5, used: 4, cards: 1, picked: 1, spark: [1, 0, 0, 0, 1, 0, 3], ratio: 20 });
  assert.deepEqual(state.sourcesView.round, { day, at, fetched: 10, deduped: 4, shifts: 1, cards: 2 });
  assert.deepEqual((await member('GET', '/api/state')).sourcesView.round, { day, at, fetched: 5, deduped: 5, shifts: 2, cards: 1 });
});

test('state 只带自己的最近二十条投递和阅读元数据', async () => {
  const { db, owner } = app();
  const drop = 'INSERT INTO drops (user_id,id,text,created_at,status,dest,article) VALUES (?,?,?,?,?,?,?)';
  for (let i = 0; i < 21; i += 1) {
    db.run(drop, 'test-owner', `d${i}`, `念头 ${i}`, new Date(Date.UTC(2026, 11, 10, i)).toISOString(), 'new', '', null);
  }
  const at = '2026-12-11T00:00:00.000Z';
  db.run(drop, 'test-owner', 'read', '已读投递', at, 'queued', 'daily',
    JSON.stringify({ title: '文章', text: '私有文章正文', chars: 500, quality: 'partial' }));
  db.run(drop, 'm1', 'hidden', '别人的投递', at, 'new', '', null);
  const state = await owner('GET', '/api/state');
  assert.equal(state.drops.length, 20);
  assert.equal(state.drops.at(-1).id, 'd2');
  assert.deepEqual(state.drops[0], { id: 'read', text: '已读投递', status: '正在读。', at, dest: 'daily', quality: 'partial', title: '文章', chars: 500 });
  assert.deepEqual(state.drops.slice(1, 2).map(({ dest, quality, title, chars }) => [dest, quality, title, chars]), [['', null, null, null]]);
  assert.equal(JSON.stringify(state).includes('私有文章正文'), false);
});

test('公众号目录：解析 all.md，站长一键上架/下架，成员能看但不能改，按名称申请命中目录', async () => {
  const md = '# x\n## AI\n- [甲号](https://wechat2rss.xlab.app/feed/0123456789abcdef0123.xml)\n- [坏地址](https://evil.example/feed.xml)\n## 安全\n* [乙号](https://wechat2rss.xlab.app/feed/abcdefabcdefabcdefab.xml)';
  assert.deepEqual(parseCatalog(md).map(i => [i.name, i.category]), [['甲号', 'AI'], ['乙号', '安全']]);

  const { db, owner, member } = app();
  const list = await member('GET', '/api/wechat-catalog');
  assert.ok(list.total > 300);
  assert.equal(list.items[0].related, true, '和做东西相关的号排在前面');
  assert.ok(catalogEntry(db, '机器之心').feedUrl.startsWith('https://wechat2rss.xlab.app/feed/'));
  await assert.rejects(member('POST', '/api/admin/wechat-catalog/toggle', { name: '机器之心' }), { status: 403 });
  const on = await owner('POST', '/api/admin/wechat-catalog/toggle', { name: '机器之心' });
  assert.equal(on.enabled, true);
  const src = on.sources.find(s => s.kind === 'wechat-mp');
  assert.deepEqual([src.name, src.origin, src.runnable, src.on], ['机器之心', 'catalog', true, true]);
  assert.equal(listCatalog(db).items.find(i => i.name === '机器之心').sourceId, src.id);
  assert.equal(on.sourcesView.catalog.enabled, 1);

  const pre = await member('POST', '/api/sources/preview', { text: '机器之心' });
  assert.equal(pre.dup.id, src.id);
  const route = '/api/admin/wechat-catalog/toggle';
  const again = await owner('POST', route, { name: '机器之心', enabled: true });
  assert.equal(again.state.sources.find((s) => s.kind === 'wechat-mp').id, src.id);
  await member('POST', `/api/sources/${src.id}/toggle`);
  const off = await owner('POST', route, { name: '机器之心', enabled: false });
  assert.equal(off.enabled, false);
  assert.equal((await owner('POST', route, { name: '机器之心', enabled: false })).enabled, false);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM user_source_prefs WHERE source_id=?', src.id).n, 0);
  const hit = await member('POST', '/api/sources/preview', { text: '量子位' });
  assert.deepEqual([hit.kind, hit.catalog, hit.canSubmit], ['wechat-mp', true, true]);
  await member('POST', '/api/sources', { text: '量子位' });
  const req = (await owner('GET', '/api/state')).sourcesView.requests.review[0];
  await owner('POST', `/api/admin/source-requests/${req.id}/approve`, {});
  assert.equal(JSON.parse(db.get("SELECT config FROM sources WHERE kind='wechat-mp'").config).feedUrl, catalogEntry(db, '量子位').feedUrl);
});

test('目录同步失败沿用快照，同一天不重试，自建且未入目录的号不计上架', async () => {
  const { db, owner } = app();
  const prior = listCatalog(db);
  let calls = 0;
  const opts = { day: '2026-12-11', fetchImpl: async () => {
    calls += 1;
    return new Response('坏目录');
  } };
  const system = db.systemDb();
  assert.match((await syncCatalog(system, opts)).error, /内容异常/);
  assert.equal((await syncCatalog(system, opts)).synced, false);
  assert.equal(calls, 1);
  assert.deepEqual(listCatalog(db), prior);
  db.run(`INSERT INTO sources (id,kind,name,config,builtin,origin,created_at) VALUES
    ('self-hosted','wechat-mp','自建号','{"name":"自建号","biz":"abc"}',1,'admin','2026-12-11')`);
  assert.equal((await owner('GET', '/api/state')).sourcesView.catalog.enabled, 0);
});

test('审核时公众号已进目录就使用当前订阅地址', async () => {
  const { db, owner, member } = app({ fetchImpl: async () => new Response(
    '<div id="js_content">正文</div><script>var nickname = "新目录号"; var biz = "abc==";</script>',
  ) });
  const { id } = (await member('POST', '/api/sources', { text: 'https://mp.weixin.qq.com/s/new' })).sourcesView.requests.mine[0];
  db.run("INSERT INTO wechat_catalog (name, feed_url, synced_at) VALUES ('新目录号','https://feeds.example/new','2026-12-11')");
  const result = await owner('POST', `/api/admin/source-requests/${id}/approve`);
  assert.equal(result.sources.find((s) => s.name === '新目录号').runnable, true);
});

test('X 桥：站长立刻试抓只返回当次失败，正式采集才记为中断', async () => {
  const fetchImpl = async () => Response.json({ code: 404, message: 'User not found' });
  const { db, config, owner, member } = app({ fetchImpl });
  await owner('POST', '/api/sources', { text: '@karpathy' });
  const res = await owner('POST', '/api/admin/bridges/x/test', {});
  assert.equal(res.bridge.ok, false);
  assert.match(res.bridge.error, /fxtwitter 不可用（404/);
  assert.equal(res.sourcesView.bridges.x.ok, true);
  assert.equal(db.systemDb().kvGet('bridge:x'), null);
  await fetchSharedSources({ db, day: '2026-12-12', ctx: { fetchImpl, xBridge: config.xBridge, sleep: async () => {} } });
  const view = (await member('GET', '/api/state')).sourcesView.bridges.x;
  assert.deepEqual([view.via, view.ok], ['fxtwitter', false]);
  assert.ok(view.since);
  await assert.rejects(member('POST', '/api/admin/bridges/x/test', {}), { status: 403 });
});

test('远程成员试抓共用目标限额和站点并发，正式抓取与站长不受试抓限制', async () => {
  const gate = Promise.withResolvers();
  const reached = Promise.withResolvers();
  let blocked = 0;
  let fetched = 0;
  const fetchImpl = async url => {
    fetched += 1;
    if (new URL(url).hostname === 'hold.example') {
      if (++blocked === 4) reached.resolve();
      await gate.promise;
    }
    return new Response(feed.replace(/<pubDate>.*?<\/pubDate>/, ''));
  };
  const { db, owner, member, as } = app({ config: { allowRemote: true }, fetchImpl });
  db.run("INSERT INTO users (id,username,display_name,role,password_hash,created_at) VALUES ('m2','m2','成员','member','x','2026-12-12')");
  const other = as({ id: 'm2', role: 'member' });
  const preview = (send, text) => send('POST', '/api/sources/preview', { text });
  await owner('POST', '/api/sources', { text: 'https://collect.example/feed' });
  const active = Array.from({ length: 4 }, (_, i) => preview(member, 'https://hold.example/' + i));
  try {
    await reached.promise;
    await assert.rejects(preview(other, 'https://other.example/feed'), { status: 429, message: /现在试抓的人有点多/ });
    assert.equal((await preview(owner, 'https://other.example/feed')).kind, 'rss');
    const collected = await fetchSharedSources({ db, day: '2026-12-12', ctx: { fetchImpl } });
    assert.equal(Object.values(collected)[0].fetched, 1);
  } finally {
    gate.resolve();
    await Promise.all(active);
  }
  const before = fetched;
  for (let i = 0; i < 10; i++) await preview(i % 2 ? other : member, `https://target.example/feed/?v=${i}#fragment`);
  await assert.rejects(preview(other, 'http://TARGET.example/feed'), { status: 429, message: /这个地址刚试抓了多次/ });
  await assert.rejects(member('POST', '/api/sources', { text: 'https://target.example/feed?different' }), { status: 429 });
  assert.equal(fetched - before, 10);
});

test('远程成员每小时 20 次、24 小时 60 次，本机模式不限额', async () => {
  const start = Date.parse('2026-12-12T06:00Z');
  let at = start;
  const options = { now: () => new Date(at) };
  const { member, owner } = app({ ...options, config: { allowRemote: true } });
  const local = app({ ...options, config: { allowRemote: false } });
  const preview = (send, i) => send('POST', '/api/sources/preview', { text: '关键词 ' + i });
  for (let hour = 0; hour < 3; hour++) {
    at = start + hour * 3600000;
    for (let i = 0; i < 20; i++) {
      await preview(member, hour * 20 + i);
      await preview(local.member, 1);
    }
    if (hour < 2) await assert.rejects(preview(member, 'next'), { status: 429, message: /这一小时/ });
  }
  await assert.rejects(preview(member, 'next'), { status: 429, message: /过去 24 小时/ });
  assert.equal((await preview(owner, 'next')).kind, 'keyword');
  at = start + 24 * 3600000;
  assert.equal((await preview(member, 'next')).kind, 'keyword');
});

test('阻塞中的 X 预览不占用正式 X 抓取的串行队列', { timeout: 3000 }, async () => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const fetchImpl = async url => {
    if (url.includes('/previewing/')) {
      entered.resolve();
      await release.promise;
    }
    return Response.json({ code: 200, results: [] });
  };
  const { db, config, owner, member } = app({ config: { allowRemote: true }, fetchImpl });
  await owner('POST', '/api/sources', { text: '@collecting' });
  const preview = member('POST', '/api/sources/preview', { text: 'https://twitter.com/previewing' });
  try {
    await entered.promise;
    const collected = await fetchSharedSources({ db, day: '2026-12-12', ctx: { fetchImpl, xBridge: config.xBridge, sleep: async () => {} } });
    assert.equal(Object.values(collected)[0].error, undefined);
  } finally {
    release.resolve();
    await preview;
  }
});

test('预览最长八秒，超时会结束请求并允许提交已识别的信源', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let notified;
  const started = new Promise((resolve) => { notified = resolve; });
  const { member } = app({ fetchImpl: async (_url, { signal }) => {
    notified(signal);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  } });
  const result = member('POST', '/api/sources/preview', { text: 'https://feeds.example/slow' });
  const signal = await started;
  t.mock.timers.tick(7000);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1000);
  const preview = await result;
  assert.equal(signal.aborted, true);
  assert.equal(preview.canSubmit, true);
  assert.match(preview.lines.find((l) => l.tone === 'bad').text, /超时/);
});

test('读全文：登录墙直接说明，通用网页读全文，读不到时换 Jina 兜底，都读不到说清原因', async () => {
  const wall = await readFull('https://www.zhihu.com/question/1', { fetchImpl: async () => { throw new Error('不该联网'); } });
  assert.deepEqual([wall.quality, wall.site], ['wall', '知乎']);
  assert.match(wall.fix, /复制进来/);

  const full = await readFull('https://blog.example/post', { fetchImpl: async () => new Response(article, { headers: { 'content-type': 'text/html' } }) });
  assert.deepEqual([full.quality, full.reader, full.title], ['full', '通用正文读取器', '好文章']);
  assert.ok(full.chars > 1000, '不再只取前 3000 字以内的一小段');
  assert.ok(full.steps.every(s => s.tone && s.text));

  const shell = '<html><head><title>SPA</title><meta name="description" content="一个单页应用"></head><body><div id="app"></div></body></html>';
  const jina = await readFull('https://spa.example/a', { fetchImpl: async (url) => url.startsWith('https://r.jina.ai/')
    ? new Response(`Title: 渲染后的标题\n\nMarkdown Content:\n# 标题\n${longText}\n![图](https://x/y.png)`)
    : new Response(shell, { headers: { 'content-type': 'text/html' } }) });
  assert.deepEqual([jina.quality, jina.reader, jina.title], ['full', 'Jina 兜底', '渲染后的标题']);
  assert.ok(!jina.text.includes('y.png'));

  const partial = await readFull('https://spa.example/b', { config: { jinaReader: false }, fetchImpl: async () => new Response(shell, { headers: { 'content-type': 'text/html' } }) });
  assert.equal(partial.quality, 'partial');
  const fail = await readFull('https://down.example/c', { fetchImpl: async () => new Response('', { status: 500 }) });
  assert.equal(fail.quality, 'fail');
  assert.ok(fail.why && fail.fix);
});

test('全文读取遇到登录墙跳转或公网校验失败会结束，匿名跳转不带 Jina 密钥', async () => {
  const requested = [];
  const wall = await readFull('https://page.example/article', { fetchImpl: async (url) => {
    requested.push(url);
    return new Response(null, { status: 302, headers: { Location: 'https://www.zhihu.com/question/1' } });
  } });
  assert.equal(wall.quality, 'wall');
  assert.deepEqual(requested, ['https://page.example/article']);
  const { owner } = app({ fetchImpl: async (url, options) => {
    requested.push(url);
    assert.equal(options.lookup, publicLookup);
    throw new PublicFetchError('地址未解析到公网');
  } });
  await assert.rejects(owner('POST', '/api/drops/read', { url: 'https://guarded.example/page' }), { status: 400, message: /公网/ });
  const preview = await owner('POST', '/api/sources/preview', { text: 'https://guarded.example/feed' });
  assert.match(preview.lines.find((l) => l.tone === 'bad').text, /公网/);
  assert.deepEqual(requested.slice(1), ['https://guarded.example/page', 'https://guarded.example/feed']);

  const key = 'fixture-jina-key';
  const seen = [];
  const result = await readFull('https://page.example/shell', { config: { jinaKey: key }, fetchImpl: async (url, options) => {
    seen.push([new URL(url).hostname, new Headers(options.headers).get('authorization')]);
    if (url.startsWith('https://r.jina.ai/')) return new Response(null, { status: 302, headers: { Location: 'https://content.example/result' } });
    if (url.startsWith('https://content.example/')) return new Response(longText);
    return new Response(null, { status: 503 });
  } });
  assert.equal(result.quality, 'full');
  assert.deepEqual(seen, [['page.example', null], ['r.jina.ai', `Bearer ${key}`], ['content.example', null]]);
  assert.equal(JSON.stringify(result).includes(key), false);
});

test('读取器按域名选 B 站，所有路径正文最多 20000 字', async () => {
  const seen = [];
  const result = await readFull('https://page.example/video/BV1234567890', { fetchImpl: async (url) => {
    seen.push(url);
    return new Response(`<html><body><article><p>${'长'.repeat(25000)}</p></article></body></html>`);
  } });
  assert.deepEqual(seen, ['https://page.example/video/BV1234567890']);
  assert.equal(result.reader, '通用正文读取器');
  assert.equal(result.text.length, 20000);
  const video = await readFull('https://www.bilibili.com/video/BV1234567890', { fetchImpl: async () =>
    Response.json({ code: 0, data: { title: '长'.repeat(25000) } }),
  });
  assert.equal(video.text.length, 20000);
});

test('丢给小念：链接读取只对站长开放；站长读过的全文随投递存下，日批直接用', async () => {
  clearReadCache();
  let reads = 0;
  const { db, owner, member } = app({ fetchImpl: async (url) => {
    if (url === 'https://blog.example/post') reads += 1;
    return new Response(article, { headers: { 'content-type': 'text/html' } });
  } });
  const denied = { status: 403, message: '链接读取灰度中，暂只对站长开放' };
  await assert.rejects(member('POST', '/api/drops/read', { url: 'https://blog.example/post' }), denied);
  await assert.rejects(member('POST', '/api/drops/glance', { url: 'https://blog.example/post' }), denied);
  await assert.rejects(member('POST', '/api/drops', { text: '看看 https://blog.example/post' }), { status: 400, message: /灰度/ });
  await member('POST', '/api/drops', { text: '一句没有链接的念头' });

  const r = await owner('POST', '/api/drops/read', { url: 'https://blog.example/post' });
  assert.deepEqual([r.quality, r.title, r.sub], ['full', '好文章', null]);
  await owner('POST', '/api/drops/read', { url: 'https://blog.example/post' });
  assert.equal(reads, 1, '30 分钟内同一链接只读一次');
  const glance = await owner('POST', '/api/drops/glance', { url: 'https://blog.example/post' });
  assert.equal(glance.ok, false, '没接模型时如实说');

  await owner('POST', '/api/drops', { text: '看看 https://blog.example/post' });
  const saved = JSON.parse(db.get("SELECT article FROM drops WHERE user_id='test-owner'").article);
  assert.deepEqual([saved.title, saved.quality, saved.reader], ['好文章', 'full', '通用正文读取器']);
  assert.ok(saved.text.length > 1000);
  assert.equal(reads, 1, '投递时用读过的结果，不再读一次');
});

test('成员整段文本检查链接，站长投递保留登录墙标记和在等去向', async () => {
  const { db, owner, member } = app({ fetchImpl: async () => assert.fail('登录墙不该发请求') });
  await assert.rejects(member('POST', '/api/drops', { text: `${'字'.repeat(2100)} https://page.example/article` }), { status: 400, message: /灰度/ });
  await assert.rejects(owner('POST', '/api/drops', { text: '念头', dest: 'unknown' }), { status: 400 });
  const url = 'https://www.zhihu.com/question/1';
  const state = await owner('POST', '/api/drops', { text: url, dest: 'wish' });
  assert.equal(state.drops[0].quality, 'wall');
  assert.equal(state.drops[0].title, null);
  assert.equal(state.drops[0].chars, 0);
  assert.equal(state.drops[0].dest, 'wish');
  assert.equal(state.waiting[0].title, url);
  assert.equal(db.get("SELECT COUNT(*) AS n FROM drops WHERE status='new'").n, 0);
});

test('丢给小念：先看一眼走用户自己的模型，只回一句话和关系', async () => {
  clearReadCache();
  const llm = createFixtureLlm({ refine: { gist: '讲了一个新办法', rel: '和你做内容有关' } });
  const { owner } = app({ llm, fetchImpl: async () => new Response(article, { headers: { 'content-type': 'text/html' } }) });
  await assert.rejects(owner('POST', '/api/drops/glance', { url: 'https://blog.example/post' }), { status: 409 });
  await owner('POST', '/api/drops/read', { url: 'https://blog.example/post' });
  const g = await owner('POST', '/api/drops/glance', { url: 'https://blog.example/post' });
  assert.deepEqual(g, { ok: true, gist: '讲了一个新办法', rel: '和你做内容有关' });
});

test('读取缓存按 URL 保存三十分钟', async (t) => {
  clearReadCache();
  const clock = t.mock.method(Date, 'now', () => timestamp);
  let timestamp = Date.parse('2026-12-11T00:00:00Z');
  let reads = 0;
  const { owner } = app({ fetchImpl: async () => {
    reads += 1;
    return new Response(article);
  } });
  const read = (path) => owner('POST', '/api/drops/read', { url: `https://cache.example/${path}` });
  await read('a');
  await read('b');
  timestamp += 30 * 60 * 1000 - 1;
  await read('a');
  assert.equal(reads, 2);
  timestamp += 1;
  await read('a');
  assert.equal(reads, 3);
  clock.mock.restore();
});
