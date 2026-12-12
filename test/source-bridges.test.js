import assert from 'node:assert/strict';
import test from 'node:test';
import { createFixtureLlm } from '../server/llm/index.js';
import { loadConfig } from '../server/config.js';
import { fetchSharedSources, recordXBridge, runDaily } from '../server/pipeline/run.js';
import { SOURCE_KINDS, sourceFromText, sourceRunnable, sourceWebsite, xWindowStart } from '../server/pipeline/sources.js';
import { translateDay } from '../server/pipeline/translate.js';
import { startScheduler } from '../server/scheduler.js';
import { saveItemState } from '../server/visibility.js';
import { createApi, setup } from './helpers.js';

const sinceIso = '2026-12-01T00:00:00Z';
const wechatUrl = 'https://mp.weixin.qq.com/s/article';
const wechatHtml = '<html><body><div id="js_content">文章正文</div><script>var nickname = "试验笔记"; var biz = "abc==";</script></body></html>';
const rssItem = (id, date = sinceIso) => `<item><guid>${id}</guid><link>https://example.org/${id}</link><title>更新 ${id}</title><pubDate>${date}</pubDate><description>更新摘要</description></item>`;
const rss = (...items) => `<rss><channel>${items.join('')}</channel></rss>`;
const atom = '<feed><entry><id>article</id><title>文章题目</title><link href="https://mp.weixin.qq.com/s/article"/><summary>文章摘要</summary></entry></feed>';
const noSleep = async () => {};

test('X RSSHub 桥采用配置的实例和账号，过滤旧帖并最多返回四十条', async () => {
  const source = sourceFromText('https://twitter.com/Test/', { xBridge: 'rsshub' });
  const items = await SOURCE_KINDS['x-account'](source, {
    xBridge: 'rsshub', rsshubBase: 'https://rss.example.org', sinceIso, sleep: noSleep,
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

test('fxtwitter 桥免费读时间线：去掉转发和回复，只收前一天和当天，翻页有上限，记下漏斗', async () => {
  const source = { ...sourceFromText('@Test', { xBridge: 'fxtwitter' }), last_ok_at: null };
  const now = '2026-12-11T09:00:00Z';
  const at = (iso) => Math.floor(Date.parse(iso) / 1000);
  const pages = [
    { code: 200, results: [
      { id: '1', text: '今天的原帖', created_timestamp: at('2026-12-11T02:00:00Z'), author: { screen_name: 'Test' }, likes: 9, url: 'https://x.com/Test/status/1' },
      { id: '2', text: '转发别人', created_timestamp: at('2026-12-11T01:00:00Z'), author: { screen_name: 'other' }, reposted_by: { screen_name: 'Test' } },
      { id: '3', text: '回复', created_timestamp: at('2026-12-11T00:00:00Z'), author: { screen_name: 'Test' }, replying_to: { screen_name: 'x' } },
    ], cursor: { bottom: 'c2' } },
    { code: 200, results: [
      { id: '4', text: '昨天的原帖', created_timestamp: at('2026-12-10T03:00:00Z'), author: { screen_name: 'Test' } },
      { id: '5', text: '前天的', created_timestamp: at('2026-12-09T10:00:00Z'), author: { screen_name: 'Test' } },
    ], cursor: { bottom: 'c3' } },
  ];
  const urls = [];
  const items = await SOURCE_KINDS['x-account'](source, {
    xBridge: 'fxtwitter', fxtwitterBase: 'https://fx.example.org', tz: 'Asia/Shanghai', now, sleep: noSleep,
    fetchImpl: async (url) => { urls.push(url); return Response.json(pages[urls.length - 1] || { code: 200, results: [] }); },
  });
  assert.deepEqual(urls, ['https://fx.example.org/2/profile/Test/statuses', 'https://fx.example.org/2/profile/Test/statuses?cursor=c2']);
  assert.deepEqual(items.map(it => [it.extId, it.author, it.score]), [['1', 'X：@Test', 9], ['4', 'X：@Test', null]]);
  assert.deepEqual({ ...items.stats, at: undefined }, { got: 5, rt: 1, reply: 1, old: 1, keep: 2, at: undefined, via: 'fxtwitter' });
  assert.equal(xWindowStart({ now: new Date(now), tz: 'Asia/Shanghai' }).toString(), String(Date.parse('2026-12-09T16:00:00Z')));
  await assert.rejects(SOURCE_KINDS['x-account'](source, { xBridge: 'fxtwitter', sleep: noSleep, fetchImpl: async () => Response.json({ code: 404, message: 'User not found' }) }),
    { message: /fxtwitter 不可用（404/ });
  await assert.rejects(SOURCE_KINDS['x-account'](source, { xBridge: 'fxtwitter', sleep: noSleep, fetchImpl: async () => new Response('x', { status: 503 }) }),
    { message: /fxtwitter 不可用/ });
});

test('X 时间窗口覆盖时区切换和三天补抓，翻到第三页就结束', async () => {
  const now = new Date('2026-10-05T00:00:00Z');
  const tz = 'Australia/Sydney';
  assert.equal(xWindowStart({ now, tz }), Date.parse('2026-10-03T14:00:00Z'));
  assert.equal(xWindowStart({ now, tz, lastOkAt: '2026-10-03T02:00:00Z' }), Date.parse('2026-10-03T02:00:00Z'));
  assert.equal(xWindowStart({ now, tz, lastOkAt: '2026-09-01T02:00:00Z' }), Date.parse('2026-10-02T00:00:00Z'));
  const queries = [];
  const items = await SOURCE_KINDS['x-account'](sourceFromText('@Test'), {
    now, tz, xBridge: 'fxtwitter', sleep: noSleep,
    fetchImpl: async (url) => {
      queries.push(new URL(url).searchParams.get('cursor'));
      const n = queries.length;
      return Response.json({ code: 200, cursor: { bottom: String(n) }, results: [
        { id: String(n), text: '原帖', author: { screen_name: 'Test' }, created_at: '2026-10-04T20:00:00Z' },
      ] });
    },
  });
  assert.deepEqual(queries, [null, '1', '2']);
  assert.equal(items.stats.keep, 3);
});

test('X 共享抓取串行等待账号间隔，重试保留同日成功，下一轮全失败后可恢复', async () => {
  const { db, config } = setup();
  for (const name of ['first', 'second']) {
    db.run(`INSERT INTO sources (id,kind,name,config,builtin,created_at) VALUES (?,'x-account',?,?,1,?)`,
      name, name, JSON.stringify({ handle: name }), sinceIso);
  }
  let failed = new Set(['second']);
  let active = false;
  const events = [];
  const ctx = {
    xBridge: config.xBridge,
    sleep: async (ms) => events.push(ms),
    fetchImpl: async (url) => {
      assert.equal(active, false);
      active = true;
      const handle = new URL(url).pathname.split('/')[3];
      events.push(handle);
      await Promise.resolve();
      active = false;
      if (failed.has(handle)) return Response.json({ code: 200, unexpected: true });
      return Response.json({ code: 200, results: [
        { id: '1', text: '原帖', author: { screen_name: handle }, created_timestamp: Math.floor(Date.now() / 1000) },
        { id: '2', text: '转发', reposted_by: {}, created_timestamp: Math.floor(Date.now() / 1000) },
      ] });
    },
  };
  const day = '2026-12-10';
  const sys = db.systemDb();
  const result = await fetchSharedSources({ db, day, ctx });
  assert.equal(result.first.fetched, 2);
  assert.equal(result.first.fresh, 1);
  assert.match(result.second.error, /格式不正确/);
  const first = events.indexOf('first');
  assert.equal(events[first + 2], 'second');
  assert.ok(events[first + 1] > 0 && events[first + 1] <= 1500);
  assert.equal(sys.kvGet('bridge:x').ok, true);
  await fetchSharedSources({ db, day, ctx });
  assert.equal(sys.kvGet('bridge:x').ok, true, '同日已经有一个账号成功，重试失败不代表桥故障');
  failed = new Set(['first', 'second']);
  await fetchSharedSources({ db, day: '2026-12-11', ctx });
  assert.equal(sys.kvGet('bridge:x').ok, false);
  failed.delete('second');
  await fetchSharedSources({ db, day: '2026-12-11', ctx });
  assert.equal(sys.kvGet('bridge:x').ok, true);
});

test('旧 twitterapi 配置转为 off 并提示', (t) => {
  const { config } = setup();
  const before = process.env.NIAN_X_BRIDGE;
  t.after(() => {
    if (before === undefined) delete process.env.NIAN_X_BRIDGE;
    else process.env.NIAN_X_BRIDGE = before;
  });
  const warn = t.mock.method(console, 'warn', () => {});
  process.env.NIAN_X_BRIDGE = 'twitterapi';
  assert.equal(loadConfig({ root: config.root }).xBridge, 'off');
  assert.match(warn.mock.calls[0].arguments[0], /twitterapi.*off/);
});

test('X 桥健康：同一轮全部失败记为中断并保留开始时间，任一成功即恢复', () => {
  const { db } = setup();
  const system = db.systemDb();
  const xs = [{ id: 'a', kind: 'x-account' }, { id: 'b', kind: 'x-account' }, { id: 'r', kind: 'rss' }];
  recordXBridge(system, xs, { a: { error: 'fxtwitter 不可用（404）' }, b: { error: 'e' }, r: { fetched: 1 } }, '2026-12-10T00:00:00Z');
  assert.deepEqual(system.kvGet('bridge:x'), { ok: false, since: '2026-12-10T00:00:00Z', error: 'fxtwitter 不可用（404）', checkedAt: '2026-12-10T00:00:00Z' });
  recordXBridge(system, xs, { a: { error: 'e' }, b: { error: 'e' } }, '2026-12-11T00:00:00Z');
  assert.equal(system.kvGet('bridge:x').since, '2026-12-10T00:00:00Z');
  recordXBridge(system, xs, { a: { error: 'e' }, b: { fetched: 2 } }, '2026-12-11T01:00:00Z');
  assert.equal(system.kvGet('bridge:x').ok, true);
  recordXBridge(system, xs, { r: { fetched: 1 } });
  assert.equal(system.kvGet('bridge:x').ok, true, '这一轮没有 X 源时不改状态');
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
  assert.equal(sourceFromText('@Test', { xBridge: 'fxtwitter' }).enabled, 1);
  assert.match(sourceFromText('@Test', { xBridge: 'fxtwitter' }).descr, /fxtwitter/);
  assert.equal(sourceRunnable(x), false);
  assert.equal(sourceRunnable(x, { xBridge: 'rsshub' }), true);
  assert.equal(sourceRunnable(x, { xBridge: 'fxtwitter' }), true);
  assert.equal(sourceRunnable(x, { xBridge: 'twitterapi' }), false, '付费桥已删除');
  const wechat = sourceFromText(wechatUrl, { wechatRssBase: 'https://wechat.example.org' });
  assert.deepEqual(wechat, {
    kind: 'wechat-mp', name: '公众号', config: { articleUrl: wechatUrl }, enabled: 0, descr: '正在识别公众号',
  });
  assert.equal(sourceWebsite(wechat, wechat.config), wechatUrl);
  assert.equal(sourceRunnable(wechat), false);
  assert.equal(sourceRunnable(wechat, { wechatRssBase: 'https://wechat.example.org' }), true);
  assert.equal(sourceRunnable({ ...wechat, config: { feedUrl: 'https://wechat.example.org/feed' } }), true);
});

const fxPage = (id, text) => Response.json({ code: 200, results: [{ id, text, created_timestamp: Math.floor(Date.now() / 1000) - 60, author: { screen_name: 'Test' }, likes: 61 }], cursor: {} });

test('X 与自建公众号桥在手动试抓和未配平台模型的定时采集中使用相同配置', async t => {
  const oldKey = process.env.NIAN_PUBLIC_LLM_KEY;
  process.env.NIAN_PUBLIC_LLM_KEY = '';
  t.after(() => {
    if (oldKey === undefined) delete process.env.NIAN_PUBLIC_LLM_KEY;
    else process.env.NIAN_PUBLIC_LLM_KEY = oldKey;
  });
  const { db, config } = setup({ tz: 'UTC', scheduler: true, xBridge: 'fxtwitter',
    fxtwitterBase: 'https://fx.example.org', wechatRssBase: 'https://wechat.example.org' });
  t.after(() => db.close());
  const llm = createFixtureLlm({ sift: { shifts: [], ignored: [] } });
  const fetchImpl = async (url) => {
    if (url === wechatUrl) return new Response(wechatHtml);
    if (url === 'https://mp.weixin.qq.com/s/challenge') return new Response('<html><body>环境异常</body></html>');
    if (url === 'https://wechat.example.org/feeds/abc%3D%3D.atom') return new Response(atom);
    assert.equal(url, 'https://fx.example.org/2/profile/Test/statuses');
    return fxPage('123', '测试帖子');
  };
  const api = createApi({ db, config, llm, ctx: { fetchImpl, sleep: noSleep } });
  await assert.rejects(api('POST', '/api/sources', {}, { text: 'https://mp.weixin.qq.com/s/challenge' }),
    { name: 'UserError', message: '公众号要求验证，稍后再试' });
  assert.equal(db.get("SELECT COUNT(*) AS n FROM sources WHERE kind='wechat-mp'").n, 0);
  await api('POST', '/api/sources', {}, { text: '@Test' });
  await assert.rejects(api('POST', '/api/sources', {}, { text: '@test' }), { status: 409, message: /已在公共池/ });
  const state = await api('POST', '/api/sources', {}, { text: wechatUrl });
  const x = state.sources.find(source => source.kind === 'x-account');
  const mp = state.sources.find(source => source.kind === 'wechat-mp');
  assert.deepEqual([x.on, x.runnable, x.public, x.origin, mp.on, mp.runnable, mp.name, mp.websiteUrl], [true, true, true, 'admin', true, true, '试验笔记', wechatUrl]);
  assert.deepEqual(JSON.parse(db.get('SELECT config FROM sources WHERE id = ?', mp.id).config),
    { articleUrl: wechatUrl, biz: 'abc==', name: '试验笔记' });
  const toggled = await api('POST', `/api/sources/${mp.id}/toggle`, {});
  assert.equal(toggled.sources.find(source => source.id === mp.id).on, false);
  await api('POST', `/api/sources/${mp.id}/toggle`, {});
  assert.equal((await api('POST', `/api/sources/${mp.id}/test`, {})).count, 1);
  assert.equal((await api('POST', `/api/sources/${x.id}/test`, {})).count, 1);
  await api('POST', '/api/run', {});
  assert.equal(db.get('SELECT COUNT(*) AS n FROM items').n, 0);
  const logs = [];
  const today = new Date().toISOString().slice(0, 10);
  const scheduler = startScheduler({ db, config, llm, ctx: { fetchImpl, sleep: noSleep },
    now: () => new Date(today + 'T07:00Z'), log: msg => logs.push(msg) });
  t.after(scheduler.stop);
  await scheduler.tick();
  assert.deepEqual(db.all('SELECT author FROM items ORDER BY author').map(item => item.author), ['X：@Test', '公众号：试验笔记']);
  assert.ok(db.all('SELECT public_fate FROM items').every(row => row.public_fate === null));
  assert.ok(logs.some(msg => /请站长配置平台 Key/.test(msg)));
  const after = (await api('GET', '/api/state')).sources.find(s => s.id === x.id);
  assert.deepEqual([after.funnel.got, after.funnel.keep, after.funnel.via], [1, 1, 'fxtwitter']);

  const off = createApi({ db, config: { ...config, xBridge: 'off', wechatRssBase: '' }, llm, ctx: { fetchImpl } });
  db.run('DELETE FROM sources WHERE id=?', mp.id);
  await assert.rejects(off('POST', '/api/sources', {}, { text: wechatUrl }), { status: 409, message: /不在 Wechat2RSS 目录/ });
  const view = (await off('GET', '/api/state')).sourcesView;
  assert.deepEqual([view.canManage, view.bridges.x.via, view.bridges.x.ok], [true, 'off', false]);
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
      return Response.json({ status: { text: '正'.repeat(2000), created_at: sinceIso } });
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
  assert.equal(items[1].summary, `（你丢的）${drop}\n${'正'.repeat(1499)}…`);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM user_item_rescues WHERE user_id=$user AND rescued=1').n, 2);
});

test('日批复用已存投递，成员旧链接不读取，摘要和写卡各取正文规定长度', async () => {
  const { db, config } = setup();
  const day = '2026-12-11';
  const at = `${day}T01:00:00.000Z`;
  const url = 'https://posts.example/article';
  const body = `${'正'.repeat(1500)}${'文'.repeat(2500)}${'末'.repeat(300)}`;
  const saved = { url, title: '已读文章', author: '作者', text: body, quality: 'full', chars: body.length };
  db.run("INSERT INTO users (id,username,role,password_hash,created_at) VALUES ('member','member','member','x',?)", at);
  const insert = "INSERT INTO drops (user_id,id,text,created_at,status,article) VALUES (?,?,?,?,'new',?)";
  db.run(insert, db.userId, 'saved', `${'附'.repeat(300)} ${url}`, at, JSON.stringify(saved));
  db.run(insert, db.userId, 'wall', 'https://www.zhihu.com/question/1', at, JSON.stringify({ quality: 'wall', title: '', text: '' }));
  db.run(insert, 'member', 'legacy', url, at, null);
  const ctx = { fetchImpl: async () => assert.fail('这些投递不用发请求') };
  const llm = createFixtureLlm({ sift: { shifts: [], ignored: [] } });
  await runDaily({ db, config, llm, day, ctx });
  const member = db.forUser({ id: 'member', role: 'member' });
  await runDaily({ db: member, config, llm, day, ctx });
  assert.equal(db.get("SELECT summary FROM items WHERE id='drop:saved'").summary.split('\n')[1], `${'正'.repeat(1499)}…`);
  assert.equal(db.get("SELECT summary FROM items WHERE id='drop:legacy'").summary, url);
  assert.equal(db.get("SELECT article FROM drops WHERE id='legacy'").article, null);
  assert.equal(JSON.parse(db.get("SELECT article FROM drops WHERE id='wall'").article).quality, 'wall');

  db.run("INSERT INTO shifts (id,day,title,shift,owner_user_id) VALUES ('saved-shift',?,'已读材料','变化',$user)", day);
  saveItemState(db, 'drop:saved', 'shift', '', 'saved-shift');
  let excerpt;
  await translateDay({ db, config, day, llm: createFixtureLlm({ translate: (req) => {
    excerpt = req.shared.split(' | ').at(-1).trim();
    return { cards: [], skipped: [], waitChecks: [], emptyNote: '' };
  } }) });
  assert.equal(excerpt, `${'正'.repeat(1500)}${'文'.repeat(2499)}…`);
});

test('私人日批也从 sourceContext 获得站点桥配置', async t => {
  const { db, config } = setup({ xBridge: 'fxtwitter' });
  t.after(() => db.close());
  const llm = createFixtureLlm({ sift: { shifts: [], ignored: [] } });
  const s = sourceFromText('https://x.com/Test/status/42', config);
  assert.deepEqual([s.kind, s.config.handle, s.enabled], ['x-account', 'Test', 1]);
  db.run(`INSERT INTO sources (id,kind,name,descr,config,enabled,builtin,created_at,owner_user_id)
    VALUES ('u-x',?,?,?,?,1,0,?,$user)`, s.kind, s.name, s.descr, JSON.stringify(s.config), sinceIso);
  const run = await runDaily({ db, config, llm, day: '2026-12-08', ctx: { sleep: noSleep, fetchImpl: async (url) => {
    if (url.startsWith('https://api.fxtwitter.com/')) return fxPage('9', '新帖');
    return new Response(null, { status: 404 });
  } } });
  assert.equal(run.stats.bySource['u-x'].error, undefined);
  assert.equal(run.stats.bySource['u-x'].fetched, 1);
});
