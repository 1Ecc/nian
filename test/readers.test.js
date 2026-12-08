import assert from 'node:assert/strict';
import test from 'node:test';
import { readLink } from '../server/readers/index.js';
import { wechatBizFromHtml } from '../server/readers/wechat.js';

const page = (head, body = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

test('X 帖子优先从 FxTwitter 取正文、账号名和时间', async () => {
  const url = 'https://mobile.twitter.com/test/status/123?s=20';
  const article = await readLink(url, { fetchImpl: async (request, init) => {
    assert.equal(request, 'https://api.fxtwitter.com/2/status/123');
    assert.equal(init.redirect, 'manual');
    return Response.json({
      status: { text: '一条\n帖文', author: { screen_name: 'Test', name: '测试' }, created_at: 'bad', created_timestamp: 1 },
    });
  } });
  assert.deepEqual(article, {
    title: '一条 帖文', text: '一条 帖文', author: 'X：@Test', publishedAt: '1970-01-01T00:00:01.000Z', url, kind: 'x',
  });
});

test('FxTwitter 缺正文时先读 oEmbed，再回落到通用网页', async () => {
  const url = 'https://x.com/test/status/123?ref=one';
  const calls = [];
  let oembedWorks = true;
  const fetchImpl = async (request) => {
    const address = new URL(request);
    calls.push(address.hostname);
    if (address.hostname === 'api.fxtwitter.com') return Response.json({ status: {} });
    if (address.hostname === 'publish.twitter.com') {
      assert.equal(address.searchParams.get('url'), url);
      assert.equal(address.searchParams.get('omit_script'), '1');
      if (!oembedWorks) return new Response(null, { status: 404 });
      return Response.json({
        html: '<blockquote><p>官方 &amp; <b>正文</b></p>— Display Name <a>时间</a></blockquote><script>ignore</script>',
        author_name: 'Test',
      });
    }
    assert.equal(request, url);
    return new Response(page('<meta property="og:title" content="兜底标题"><meta property="og:description" content="兜底摘要">'));
  };
  const article = await readLink(url, { fetchImpl });
  assert.equal(article.author, 'X：@Test');
  assert.equal(article.text, '官方 & 正文');
  assert.equal(article.kind, 'x');
  assert.deepEqual(calls.splice(0), ['api.fxtwitter.com', 'publish.twitter.com']);
  oembedWorks = false;
  assert.deepEqual(await readLink(url, { fetchImpl }), {
    title: '兜底标题', text: '兜底摘要', author: '', publishedAt: null, url, kind: 'generic',
  });
  assert.deepEqual(calls, ['api.fxtwitter.com', 'publish.twitter.com', 'x.com']);
});

test('公众号从正文区读文字并从脚本或链接取得名称和 biz', async () => {
  const url = 'https://mp.weixin.qq.com/s/some-article';
  const html = page('<meta property="og:title" content="文章 &amp; 标题"><meta name="author" content="备用作者">', `
    <div>导航</div><div id="js_content"><p>第一段</p><p>第二段<br>下一行<script>ignore()</script></p></div>
    <script>var nickname = "公众号 &amp; 名"; var ct = "1"; var biz = "abc=="; var msg_title = '备用标题';</script>`);
  assert.deepEqual(await readLink(url, { fetchImpl: async () => new Response(html) }), {
    title: '文章 & 标题', text: '第一段 第二段 下一行', author: '公众号：公众号 & 名',
    publishedAt: '1970-01-01T00:00:01.000Z', url, kind: 'wechat',
  });
  assert.equal(wechatBizFromHtml(html), 'abc==');
  assert.equal(wechatBizFromHtml('<a href="/mp/profile_ext?action=home&amp;__biz=def%3D%3D#wechat_redirect">主页</a>'), 'def==');
  const alternate = page('', String.raw`<a id="js_name">另一个号</a><div id="js_content">正文</div><script>var msg_title = '备\u7528标题';</script>`);
  const article = await readLink(url, { fetchImpl: async () => new Response(alternate) });
  assert.deepEqual([article.title, article.author, article.publishedAt], ['备用标题', '公众号：另一个号', null]);
});

test('公众号缺正文时复用同一页面走通用解析，验证页抛出明确提示', async () => {
  const url = 'https://mp.weixin.qq.com/s/unavailable';
  let calls = 0;
  const article = await readLink(url, { fetchImpl: async () => {
    calls++;
    return new Response(page('<meta property="og:title" content="可读的标题">'));
  } });
  assert.equal(article.kind, 'generic');
  assert.equal(calls, 1);
  await assert.rejects(readLink(url, {
    fetchImpl: async () => new Response(page('<title>公众号</title>', '<div>请完成验证</div>')),
  }), { message: '公众号要求验证，稍后再试' });
});

test('通用网页抽取正文并限长，无法读取时抛错', async () => {
  const url = 'https://example.org/a';
  const html = page('<title>网页题目</title>', `<nav>登录 导航</nav><article><p>第一段。</p><p>第二段。${'字'.repeat(3200)}</p></article>`);
  const article = await readLink(url, { fetchImpl: async () => new Response(html) });
  assert.equal(article.title, '网页题目');
  assert.equal(article.text.length, 3000);
  assert.match(article.text, /第一段。 第二段。/);
  assert.doesNotMatch(article.text, /登录|导航/);
  await assert.rejects(readLink(url, { fetchImpl: async () => new Response(page('')) }), /没有读到网页正文/);
});

test('读取器保留重定向的公网限制和跳数限制', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return Response.redirect('http://127.0.0.1/private');
  };
  await assert.rejects(readLink('https://example.org/a', { fetchImpl }), /只读取公开/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(readLink('https://example.org/a', {
    fetchImpl: async () => {
      calls++;
      return Response.redirect('https://example.org/a');
    },
  }), /重定向无效或次数过多/);
  assert.equal(calls, 4);
});
