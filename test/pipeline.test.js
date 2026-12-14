import { visibleItems, visibleShifts } from '../server/visibility.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createFixtureLlm } from '../server/llm/index.js';
import { runDaily } from '../server/pipeline/run.js';
import { grams, prefilter, similar } from '../server/pipeline/sift.js';
import { looksLikeStarFarm, parseFeed, sourceFromText } from '../server/pipeline/sources.js';
import { funnel } from '../server/state.js';
import { canonicalUrl, dayOf, isPublicHttpUrl, normTitle, shiftDay } from '../server/util.js';
import { cardDraft, item, seedItems, seedPrivateItems, setup } from './helpers.js';

const DAY = '2026-11-12';

test('日期和链接的小工具', () => {
  assert.equal(dayOf(new Date('2026-11-12T16:30:00Z'), 'Asia/Shanghai'), '2026-11-13');
  assert.equal(shiftDay('2026-11-01', -1), '2026-10-31');
  assert.equal(canonicalUrl('https://www.Example.com/a/?utm_source=x&b=1#top'), 'example.com/a?b=1');
  assert.equal(canonicalUrl('https://twitter.com/a/status/1'), canonicalUrl('https://x.com/a/status/1'));
  assert.equal(isPublicHttpUrl('http://127.0.0.1:8080/x'), false);
  assert.equal(isPublicHttpUrl('http://192.168.1.2/'), false);
  assert.equal(isPublicHttpUrl('file:///etc/passwd'), false);
  assert.equal(isPublicHttpUrl('https://example.com/post'), true);
});

test('解析 RSS 和 Atom', () => {
  const rss = '<rss><channel><item><title><![CDATA[标题 &amp; 一]]></title><link>https://a.com/1</link><guid>g1</guid><pubDate>Thu, 12 Nov 2026 01:00:00 GMT</pubDate><description>&lt;p&gt;正文&lt;/p&gt;</description></item></channel></rss>';
  assert.deepEqual(parseFeed(rss)[0], { extId: 'g1', url: 'https://a.com/1', title: '标题 & 一', summary: '正文', publishedAt: '2026-11-12T01:00:00.000Z' });
  const atom = '<feed><entry><id>tag:1</id><title>新品</title><link rel="alternate" href="https://b.com/x?a=1&amp;b=2"/><published>2026-11-12T02:00:00Z</published><content type="html">&lt;p&gt;一句话 &lt;a href="#"&gt;Discussion&lt;/a&gt; | &lt;a href="#"&gt;Link&lt;/a&gt;&lt;/p&gt;</content></entry></feed>';
  const e = parseFeed(atom)[0];
  assert.equal(e.url, 'https://b.com/x?a=1&b=2');
  assert.equal(e.summary, '一句话');
});

test('用户贴的信号源：订阅地址、X 账号、关键词', () => {
  assert.equal(sourceFromText('https://example.com/feed.xml').kind, 'rss');
  const x = sourceFromText('@karpathy');
  assert.equal(x.kind, 'x-account');
  assert.equal(x.enabled, 0, 'X 账号还盯不了，不能假装开着');
  assert.equal(sourceFromText('AI 短剧').kind, 'keyword');
});

test('GitHub 上刷星的盗版引流仓库被挡掉，正常项目留下', () => {
  assert.equal(looksLikeStarFarm({ name: 'a/clion-standalone-enhancement', description: 'CLion full installer: complete standalone setup, all features activated', language: 'HTML' }), true);
  assert.equal(looksLikeStarFarm({ name: 'b/metatrader-5-bot', description: 'Community-driven MetaTrader 5 bot with full features ready for desktop use', language: 'TypeScript' }), true);
  assert.equal(looksLikeStarFarm({ name: 'sostenesfreitas/ocarina-recomp', description: 'Ocarina of Time running natively on Windows, no emulator.', language: 'C' }), false);
  assert.equal(looksLikeStarFarm({ name: 'HybridRobotics/supermimic', description: 'Humanoid whole-body motion tracking with one differentiable world model.', language: 'Python' }), false);
});

test('规则筛选：重复、近似重复、低分各有去向，每个来源都有保底名额', () => {
  const { db, config } = setup({ siftLimit: 12, weakScore: 45 });
  seedItems(db, DAY, [
    item(1), item(2, { url: 'https://example.com/p/1?utm_source=x' }),              // 同一个链接
    item(3, { title: 'Google 发布 Gemini Decisions API 与 Gemini Decision 1 决策模型' }),
    item(4, { title: 'Google 发布 Gemini Decision 1 模型及 Gemini Decisions API' }), // 近似重复
    item(5, { score: 30 }),                                                          // 低分
    ...Array.from({ length: 20 }, (_, i) => item(10 + i)),
  ]);
  seedItems(db, DAY, Array.from({ length: 5 }, (_, i) => item(100 + i, { score: null })), 'github');
  const { candidates, counts } = prefilter(db, config, DAY);
  assert.equal(candidates.length, 12);
  assert.ok(counts.dup >= 2);
  assert.match(db.get(`SELECT fate_reason AS r FROM ${visibleItems} WHERE id = 'aihot:e2'`).r, /是同一条/);
  assert.match(db.get(`SELECT fate_reason AS r FROM ${visibleItems} WHERE id = 'aihot:e4'`).r, /讲的是同一件事/);
  assert.equal(candidates.filter((c) => c.source_id === 'github').length, 5, '不带评分的来源不能被整体挤掉');
  assert.equal(candidates.find((c) => c.id === 'aihot:e3').echo, 1, '近似重复要记到留下的那条上');
  assert.match(db.get(`SELECT fate_reason AS r FROM ${visibleItems} WHERE id = 'aihot:e5'`).r, /来源评分 30/);
  assert.equal(db.get(`SELECT COUNT(*) AS n FROM ${visibleItems} WHERE fate = 'new'`).n, 12, '没送去归并的都要有去向');
  assert.ok(similar(grams(normTitle('完全不同的一句话在这里')), grams(normTitle('另外一个毫不相干的标题'))) < 0.2);
});

test('日批端到端：每一条都有去向，最多 3 张卡，依据来自库里而不是模型', async () => {
  const { db, config } = setup();
  const source = seedPrivateItems(db, DAY, Array.from({ length: 8 }, (_, i) => item(i + 1)));
  const llm = createFixtureLlm({
    sift: { shifts: [1, 2, 3, 4].map((n) => ({ title: `变化 ${n}`, shift: '以前不行，现在行了。', who: '个人', kind: '作品', items: [n] })), ignored: [{ reason: '行业新闻', items: [5, 6] }] },
    translate: {
      cards: [cardDraft('S1'), cardDraft('S2', { suggest: 'pass' }), cardDraft('S3', { signals: [99] }), cardDraft('S4'), cardDraft('S9')],
      skipped: [{ shiftKey: 'S4', reason: '和你的目标不沾边' }], waitChecks: [], emptyNote: '',
    },
    portrait: { headline: '一个自己做内容的人。', tags: [], lines: [{ text: '你在尝试做内容', ref: 'i1' }] },
  });
  const options = { db, config, llm, day: DAY };
  // A manual run started while the scheduled run is in flight must share its result.
  const [run, manualRun] = await Promise.all([runDaily(options), runDaily(options)]);
  assert.equal(manualRun, run);
  assert.deepEqual(llm.calls.map(({ step }) => step), ['sift', 'translate', 'portrait']);
  assert.equal(run.stage, 'done', run.error || run.note);

  const f = funnel(db, DAY, DAY);
  assert.equal(f.scanned, f.dup + f.weak + f.offtopic + f.relevant + f.pending, '漏斗要对得上');
  assert.equal(f.pending, 0);
  assert.equal(f.cards, 3, '第 4 张和找不到出处的那张都不能要');
  assert.equal(db.get(`SELECT fate_reason AS r FROM ${visibleItems} WHERE id = ?`, source + ':e7').r, '和个人能做的事关系不大');
  assert.equal(db.get(`SELECT fate_reason AS r FROM ${visibleShifts} WHERE fate = 'skipped'`).r, '和你的目标不沾边');

  const third = JSON.parse(db.get(`SELECT body FROM cards WHERE rank = 3`).body);
  assert.equal(third.signals.length, 1, '模型给了不存在的依据编号时，用这个变化自己的条目');
  assert.match(third.signals[0].url, /^https:\/\/example\.com\/p\//);
});

test('没接模型时停在等模型，不算失败；档案没建好时不写卡', async () => {
  const { db, config } = setup();
  seedPrivateItems(db, DAY, [item(1)]);
  const { createLlm } = await import('../server/llm/index.js');
  const run = await runDaily({ db, config, llm: createLlm({ ...config, llm: { provider: 'none' } }), day: DAY });
  assert.equal(run.stage, 'wait_model');
  assert.equal(run.note, '还没连上你的模型，先去「设置 → 模型」连一个');
  assert.deepEqual(run.stats.pending, { missing: 'provider' });

  const b = setup();
  b.db.kvSet('profile', { confirmed: false, goals: [], hours: 0, budget: 0, pushTime: '08:00', have: [], wont: [], learned: [] });
  seedPrivateItems(b.db, DAY, [item(1)]);
  const llm = createFixtureLlm({ sift: { shifts: [{ title: '变化', shift: '变了', who: '个人', kind: '作品', items: [1] }], ignored: [] } });
  const run2 = await runDaily({ db: b.db, config: b.config, llm, day: DAY });
  assert.equal(run2.stage, 'awaiting-llm');
  assert.match(run2.note, /档案/);
  assert.equal(llm.calls.filter((c) => c.step === 'translate').length, 0);
});

test('今天没有够格的事：零张卡，留下一句说明', async () => {
  const { db, config } = setup();
  seedPrivateItems(db, DAY, [item(1)]);
  const llm = createFixtureLlm({
    sift: { shifts: [{ title: '变化', shift: '变了', who: '个人', kind: '作品', items: [1] }], ignored: [] },
    translate: { cards: [], skipped: [{ shiftKey: 'S1', reason: '和你无关' }], waitChecks: [], emptyNote: '今天的变化都和你的目标不沾边。' },
  });
  await runDaily({ db, config, llm, day: DAY });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM cards').n, 0);
  assert.equal(db.kvGet(`empty:${DAY}`), '今天的变化都和你的目标不沾边。');
});
