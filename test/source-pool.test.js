import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi as createRawApi } from '../server/api.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { catalogEntry, listCatalog, parseCatalog } from '../server/pipeline/wechat-catalog.js';
import { readFull } from '../server/readers/full.js';
import { clearReadCache, sourceKey } from '../server/source-pool.js';
import { setup } from './helpers.js';

const feed = '<rss><channel><item><guid>1</guid><title>最新一篇</title><link>https://n.example/1</link><pubDate>Thu, 10 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>';
const longText = '这是一段足够长的正文。'.repeat(60);
const article = `<html><head><title>好文章</title></head><body><article><h1>好文章</h1><p>${longText}</p><p>${longText}</p></article></body></html>`;

function app({ fetchImpl, llm = createFixtureLlm({}) } = {}) {
  const { db, config } = setup();
  const now = new Date().toISOString();
  db.run(`INSERT INTO users (id,username,display_name,role,password_hash,created_at) VALUES ('m1','m1','小李','member','x',?)`, now);
  const raw = createRawApi({ db, config, llm, ctx: { fetchImpl: fetchImpl || (async () => new Response(feed)) } });
  const as = (user) => (method, url, body = {}) => raw(method, url, {}, body, { user });
  return { db, config, owner: as({ id: 'test-owner', role: 'owner' }), member: as({ id: 'm1', role: 'member' }) };
}

test('去重标识：X 不分大小写，订阅地址去掉末尾斜杠，公众号按名称', () => {
  assert.equal(sourceKey('x-account', { handle: 'Karpathy' }), 'x:karpathy');
  assert.equal(sourceKey('rss', { url: 'https://A.example/feed/' }), 'rss:https://a.example/feed');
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
  const off = await owner('POST', '/api/admin/wechat-catalog/toggle', { name: '机器之心' });
  assert.equal(off.enabled, false);
  const hit = await member('POST', '/api/sources/preview', { text: '量子位' });
  assert.deepEqual([hit.kind, hit.catalog, hit.canSubmit], ['wechat-mp', true, true]);
  await member('POST', '/api/sources', { text: '量子位' });
  const req = (await owner('GET', '/api/state')).sourcesView.requests.review[0];
  await owner('POST', `/api/admin/source-requests/${req.id}/approve`, {});
  assert.equal(JSON.parse(db.get("SELECT config FROM sources WHERE kind='wechat-mp'").config).feedUrl, catalogEntry(db, '量子位').feedUrl);
});

test('X 桥：站长可立刻试抓，失败时信源页显示中断', async () => {
  const { owner, member } = app({ fetchImpl: async () => Response.json({ code: 404, message: 'User not found' }) });
  await owner('POST', '/api/sources', { text: '@karpathy' });
  const res = await owner('POST', '/api/admin/bridges/x/test', {});
  assert.equal(res.bridge.ok, false);
  assert.match(res.bridge.error, /fxtwitter 不可用（404/);
  const view = (await member('GET', '/api/state')).sourcesView.bridges.x;
  assert.deepEqual([view.via, view.ok], ['fxtwitter', false]);
  assert.ok(view.since);
  await assert.rejects(member('POST', '/api/admin/bridges/x/test', {}), { status: 403 });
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

test('丢给小念：链接读取只对站长开放；站长读过的全文随投递存下，日批直接用', async () => {
  clearReadCache();
  let reads = 0;
  const { db, owner, member } = app({ fetchImpl: async (url) => {
    if (url === 'https://blog.example/post') reads += 1;
    return new Response(article, { headers: { 'content-type': 'text/html' } });
  } });
  await assert.rejects(member('POST', '/api/drops/read', { url: 'https://blog.example/post' }), { status: 403, message: /灰度/ });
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

test('丢给小念：先看一眼走用户自己的模型，只回一句话和关系', async () => {
  clearReadCache();
  const llm = createFixtureLlm({ refine: { gist: '讲了一个新办法', rel: '和你做内容有关' } });
  const { owner } = app({ llm, fetchImpl: async () => new Response(article, { headers: { 'content-type': 'text/html' } }) });
  await assert.rejects(owner('POST', '/api/drops/glance', { url: 'https://blog.example/post' }), { status: 409 });
  await owner('POST', '/api/drops/read', { url: 'https://blog.example/post' });
  const g = await owner('POST', '/api/drops/glance', { url: 'https://blog.example/post' });
  assert.deepEqual(g, { ok: true, gist: '讲了一个新办法', rel: '和你做内容有关' });
});
