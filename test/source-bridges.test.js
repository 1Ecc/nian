import assert from 'node:assert/strict';
import test from 'node:test';
import { createFixtureLlm } from '../server/llm/index.js';
import { runDaily } from '../server/pipeline/run.js';
import { SOURCE_KINDS, sourceFromText, sourceRunnable, sourceWebsite } from '../server/pipeline/sources.js';
import { createApi, setup } from './helpers.js';

const sinceIso = '2026-12-01T00:00:00Z';
const wechatUrl = 'https://mp.weixin.qq.com/s/article';
const wechatHtml = '<html><body><div id="js_content">文章正文</div><script>var nickname = "试验笔记"; var biz = "abc==";</script></body></html>';
const rssItem = (id, date = sinceIso) => `<item><guid>${id}</guid><link>https://example.org/${id}</link><title>更新 ${id}</title><pubDate>${date}</pubDate><description>更新摘要</description></item>`;
const rss = (...items) => `<rss><channel>${items.join('')}</channel></rss>`;
const atom = '<feed><entry><id>article</id><title>文章题目</title><link href="https://mp.weixin.qq.com/s/article"/><summary>文章摘要</summary></entry></feed>';

test('X RSSHub 桥采用配置的实例和账号，过滤旧帖并最多返回四十条', async () => {
  const source = sourceFromText('https://twitter.com/Test/', { xBridge: 'rsshub' });
  const items = await SOURCE_KINDS['x-account'](source, {
    xBridge: 'rsshub', rsshubBase: 'https://rss.example.org', sinceIso,
    fetchImpl: async (url) => {
      assert.equal(url, 'https://rss.example.org/twitter/user/Test');
      return new Response(rss(rssItem('old', '2026-11-30'), ...Array.from({ length: 42 }, (_, n) => rssItem(n))));
    },
  });
  assert.equal(items.length, 40);
  assert.deepEqual(items[0], {
    extId: '0', url: 'https://example.org/0', title: '更新 0', summary: '更新摘要',
    author: 'X：@Test', publishedAt: '2026-12-01T00:00:00.000Z', score: null,
  });
  await assert.rejects(SOURCE_KINDS['x-account'](source, { xBridge: 'off' }), {
    message: 'X 账号还没接数据桥（NIAN_X_BRIDGE）',
  });
});

test('twitterapi 桥兼容两层返回格式和部分缺字段，响应和错误都不暴露密钥', async () => {
  const twitterApiKey = 'fixture-key-abc123';
  const source = sourceFromText('@Test', { xBridge: 'twitterapi' });
  let nested = true;
  const ctx = {
    xBridge: 'twitterapi', twitterApiKey, sinceIso,
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://api.twitterapi.io/twitter/user/last_tweets?userName=Test');
      assert.equal(init.headers['X-API-Key'], twitterApiKey);
      assert.equal(init.redirect, 'error');
      const tweets = [
        { id: 'old', text: '过期', createdAt: '2026-11-30' },
        { id: '123', text: '第一条', createdAt: sinceIso, likeCount: 75 },
        { url: 'https://x.com/Test/status/124' },
        { id: 'echo', text: twitterApiKey },
        null,
      ];
      return Response.json(nested ? { data: { tweets } } : { tweets });
    },
  };
  const expected = [
    { extId: '123', url: 'https://x.com/Test/status/123', title: '第一条', summary: '第一条',
      author: 'X：@Test', publishedAt: '2026-12-01T00:00:00.000Z', score: 75 },
    { extId: 'https://x.com/Test/status/124', url: 'https://x.com/Test/status/124', title: 'X 帖子', summary: '',
      author: 'X：@Test', publishedAt: null, score: null },
  ];
  for (const shape of [true, false]) {
    nested = shape;
    const items = await SOURCE_KINDS['x-account'](source, ctx);
    assert.deepEqual(items, expected);
    assert.ok(!JSON.stringify(items).includes(twitterApiKey));
  }
  for (const fetchImpl of [
    async () => { throw new Error(`headers: ${twitterApiKey}`); },
    async () => new Response(twitterApiKey),
    async () => Response.json({ message: twitterApiKey }, { status: 401 }),
  ]) {
    await assert.rejects(SOURCE_KINDS['x-account'](source, { ...ctx, fetchImpl }), error => {
      assert.match(error.message, /twitterapi\.io 抓取失败/);
      assert.ok(!error.stack.includes(twitterApiKey));
      assert.equal(error.cause, undefined);
      return true;
    });
  }
});

test('公众号桥支持 WeWe RSS 约定和自定义 feedUrl，未配置时报错', async () => {
  const source = { kind: 'wechat-mp', name: '试验笔记', config: { biz: 'abc==', name: '试验笔记' } };
  const requested = [];
  const ctx = { sinceIso, fetchImpl: async (url) => {
    requested.push(url);
    return new Response(atom);
  } };
  const items = await SOURCE_KINDS['wechat-mp'](source, { ...ctx, wechatRssBase: 'https://wechat.example.org/' });
  assert.deepEqual(items[0], {
    extId: 'article', url: wechatUrl, title: '文章题目', summary: '文章摘要',
    author: '公众号：试验笔记', publishedAt: null, score: null,
  });
  const withFeed = { ...source, config: { ...source.config, feedUrl: 'https://alternate.example.org/feed' } };
  await SOURCE_KINDS['wechat-mp'](withFeed, { ...ctx, wechatRssBase: 'https://unneeded.example.org' });
  assert.deepEqual(requested, ['https://wechat.example.org/feeds/abc%3D%3D.atom', 'https://alternate.example.org/feed']);
  await assert.rejects(SOURCE_KINDS['wechat-mp'](source, ctx), { message: '公众号还没接订阅桥（NIAN_WECHAT_RSS_BASE）' });
});

test('识别 X 主页、账号和公众号文章，并按桥配置判断可运行性', () => {
  const x = sourceFromText('https://x.com/Test?ref=profile');
  assert.equal(x.kind, 'x-account');
  assert.equal(x.enabled, 0);
  assert.equal(x.config.handle, 'Test');
  assert.match(x.descr, /站点配置 NIAN_X_BRIDGE 后即可抓取/);
  assert.equal(sourceFromText('@Test', { xBridge: 'twitterapi' }).enabled, 1);
  assert.equal(sourceRunnable(x), false);
  assert.equal(sourceRunnable(x, { xBridge: 'rsshub' }), true);
  assert.equal(sourceRunnable(x, { xBridge: 'twitterapi' }), true);
  const wechat = sourceFromText(wechatUrl, { wechatRssBase: 'https://wechat.example.org' });
  assert.deepEqual(wechat, {
    kind: 'wechat-mp', name: '公众号', config: { articleUrl: wechatUrl }, enabled: 0, descr: '正在识别公众号',
  });
  assert.equal(sourceWebsite(wechat, wechat.config), wechatUrl);
  assert.equal(sourceRunnable(wechat), false);
  assert.equal(sourceRunnable(wechat, { wechatRssBase: 'https://wechat.example.org' }), true);
  assert.equal(sourceRunnable({ ...wechat, config: { feedUrl: 'https://wechat.example.org/feed' } }), true);
});

test('接口解析公众号后再保存，状态、开关、在线测试和手动日批使用桥配置', async t => {
  const { db, config } = setup({ xBridge: 'twitterapi', twitterApiKey: 'fixture-api-key', wechatRssBase: 'https://wechat.example.org' });
  t.after(() => db.close());
  const llm = createFixtureLlm({ sift: { shifts: [], ignored: [] } });
  const fetchImpl = async (url, init) => {
    if (url === wechatUrl) return new Response(wechatHtml);
    if (url === 'https://mp.weixin.qq.com/s/challenge') return new Response('<html><body>环境异常</body></html>');
    if (url === 'https://wechat.example.org/feeds/abc%3D%3D.atom') return new Response(atom);
    assert.equal(url, 'https://api.twitterapi.io/twitter/user/last_tweets?userName=Test');
    assert.equal(init.headers['X-API-Key'], config.twitterApiKey);
    return Response.json({ tweets: [{ id: '123', text: '测试帖子', likeCount: 61 }] });
  };
  const api = createApi({ db, config, llm, ctx: { fetchImpl } });
  await assert.rejects(api('POST', '/api/sources', {}, { text: 'https://mp.weixin.qq.com/s/challenge' }),
    { name: 'UserError', message: '公众号要求验证，稍后再试' });
  assert.equal(db.get("SELECT COUNT(*) AS n FROM sources WHERE kind='wechat-mp'").n, 0);
  await api('POST', '/api/sources', {}, { text: '@Test' });
  const state = await api('POST', '/api/sources', {}, { text: wechatUrl });
  const x = state.sources.find(source => source.kind === 'x-account');
  const mp = state.sources.find(source => source.kind === 'wechat-mp');
  assert.deepEqual([x.on, x.runnable, mp.on, mp.runnable, mp.name, mp.websiteUrl], [true, true, true, true, '试验笔记', wechatUrl]);
  assert.deepEqual(JSON.parse(db.get('SELECT config FROM sources WHERE id = ?', mp.id).config),
    { articleUrl: wechatUrl, biz: 'abc==', name: '试验笔记' });
  const toggled = await api('POST', `/api/sources/${mp.id}/toggle`, {});
  assert.equal(toggled.sources.find(source => source.id === mp.id).on, false);
  await api('POST', `/api/sources/${mp.id}/toggle`, {});
  assert.equal((await api('POST', `/api/sources/${mp.id}/test`, {})).count, 1);
  assert.equal((await api('POST', `/api/sources/${x.id}/test`, {})).count, 1);
  assert.ok(!JSON.stringify(await api('POST', '/api/run', {})).includes(config.twitterApiKey));
  assert.deepEqual(db.all('SELECT author FROM items ORDER BY author').map(item => item.author), ['X：@Test', '公众号：试验笔记']);

  const off = createApi({ db, config: { ...config, xBridge: 'off', wechatRssBase: '' }, llm, ctx: { fetchImpl } });
  const paused = await off('POST', '/api/sources', {}, { text: wechatUrl });
  const unscheduled = paused.sources.filter(source => source.kind === 'wechat-mp').find(source => !source.on);
  assert.equal(unscheduled.runnable, false);
  assert.match(unscheduled.desc, /NIAN_WECHAT_RSS_BASE/);
  await assert.rejects(off('POST', `/api/sources/${unscheduled.id}/toggle`, {}), { status: 409 });
});

test('日批使用读到的投喂正文、作者和时间，读不到时保存原文和投喂时间', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  const llm = createFixtureLlm({ sift: { shifts: [], ignored: [] } });
  const day = '2026-12-08';
  const created = `${day}T04:00:00.000Z`;
  const drop = '看看这条 https://x.com/Test/status/123';
  const fallback = '原话 https://example.org/unavailable';
  const insert = "INSERT INTO drops (user_id,id,text,created_at,status) VALUES ($user,?,?,?,'new')";
  db.run(insert, 'read', drop, created);
  db.run(insert, 'fallback', fallback, created);
  const run = await runDaily({ db, config, llm, day, ctx: { fetchImpl: async (url) => {
    if (url === 'https://api.fxtwitter.com/2/status/123') {
      return Response.json({ status: { text: '正'.repeat(1400), created_at: sinceIso } });
    }
    assert.equal(url, 'https://example.org/unavailable');
    return new Response(null, { status: 404 });
  } } });
  assert.equal(run.stats.drops, 2);
  const items = db.all('SELECT id, source_id, title, summary, author, published_at FROM items ORDER BY id');
  assert.deepEqual(items.map(it => [it.id, it.source_id, it.author, it.published_at]), [
    ['drop:fallback', 'drop', '你丢的', created], ['drop:read', 'drop', 'X：@Test', '2026-12-01T00:00:00.000Z'],
  ]);
  assert.equal(items[0].summary, fallback);
  assert.equal(items[1].title.length, 100);
  assert.equal(items[1].summary, `（你丢的）${drop}\n${'正'.repeat(999)}…`);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM user_item_rescues WHERE user_id=$user AND rescued=1').n, 2);
});

test('定时与命令行日批只传 config 时也带上桥配置', async t => {
  const { db, config } = setup({ xBridge: 'twitterapi', twitterApiKey: 'fixture-api-key' });
  t.after(() => db.close());
  const llm = createFixtureLlm({ sift: { shifts: [], ignored: [] } });
  const s = sourceFromText('https://x.com/Test/status/42', config);
  assert.deepEqual([s.kind, s.config.handle, s.enabled], ['x-account', 'Test', 1]);
  db.run(`INSERT INTO sources (id,kind,name,descr,config,enabled,builtin,created_at,owner_user_id)
    VALUES ('u-x',?,?,?,?,1,0,?,$user)`, s.kind, s.name, s.descr, JSON.stringify(s.config), sinceIso);
  const run = await runDaily({ db, config, llm, day: '2026-12-08', ctx: { fetchImpl: async (url, init) => {
    if (url.startsWith('https://api.twitterapi.io/')) {
      assert.equal(init.headers['X-API-Key'], 'fixture-api-key');
      return Response.json({ tweets: [{ id: '9', text: '新帖', createdAt: new Date().toISOString() }] });
    }
    return new Response(null, { status: 404 });
  } } });
  assert.equal(run.stats.bySource['u-x'].error, undefined);
  assert.equal(run.stats.bySource['u-x'].fetched, 1);
});
