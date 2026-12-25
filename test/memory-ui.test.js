// 「我」前端（ADR-0019：B2 三块式，数据来自 ADR-0018 记忆）：小念眼里的你 / 目标（五个方向）/ 你的牌面、首次认识无死路、草稿新字段、今日卡依据可直接改。
// 不开浏览器：纯函数直接测，组件渲染成 HTML 字符串检查文案、结构与 ARIA。
import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

const lib = new URL('../web/lib/', import.meta.url).href;
const hook = `
const map = {
  preact: 'preact.mjs',
  'preact/hooks': 'preact-hooks.mjs',
  htm: 'htm.mjs',
  '@preact/signals': 'preact-signals.mjs',
  '@preact/signals-core': 'signals-core.mjs',
  'preact-render-to-string': 'preact-render-to-string.mjs',
};
let root;
export function initialize(data) { root = data.lib; }
export function resolve(specifier, context, next) {
  if (map[specifier]) return { url: new URL(map[specifier], root).href, shortCircuit: true };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`, { data: { lib } });

const web = (p) => import(new URL(`../web/${p}`, import.meta.url).href);
const { renderToString } = await import('preact-render-to-string');
const { html } = await web('core/html.js');
const store = await web('core/store.js');
const { createDemoFixtures } = await web('dev/fixtures.js');
const model = await web('features/memory/model.js');
const { MePage } = await web('features/me/MePage.js');
const { GoalGrid } = await web('features/me/GoalGrid.js');
const { MeDrawer } = await web('features/me/MeDrawer.js');
const me = await web('features/me/portrait.js');
const { ChatLog, DraftReview } = await web('features/memory/MemoryChat.js');
const { investDefaults } = await web('features/memory/FirstMeet.js');
const { OnboardingPage } = await web('features/onboarding/OnboardingPage.js');
const { DeckCard } = await web('features/today/DeckCard.js');

const server = () => store.slices.server.peek();

function seed(patch = {}) {
  const fx = createDemoFixtures();
  store.resetSession();
  store.setServerState({ ...fx.state, ...patch });
  store.patch('session', { checked: true, authenticated: true, user: fx.user });
  store.patch('shell', { route: 'me' });
  return fx;
}

const MEMORY = {
  intents: [
    { id: 'i1', text: '学剪辑', mode: 'watch', priority: 0, stage: null, state: 'active', tags: ['learn'], lenses: [{ text: '剪辑模板', weight: 1 }], sourceType: 'said' },
    { id: 'i2', text: '做诊所前台工具', mode: 'pursue', priority: 1, stage: '做验证', blocker: '联系不到第一位前台', success: '3 位前台愿意试用一周',
      progress: { text: '试了离线转写，够准了', day: '2026-12-10', kind: 'trial' }, state: 'active', tags: ['works', 'tools'], lenses: [{ text: '语音转写成病历', weight: 1 }], sourceType: 'said' },
    { id: 'i3', text: '等离线转写免费', mode: 'pursue', priority: 0, stage: '在等', waitingFor: null, state: 'active', tags: [], lenses: [], sourceType: 'said' },
    { id: 'i4', text: '旧的小程序想法', mode: 'pursue', stage: '找切口', state: 'paused', tags: [], lenses: [], sourceType: 'said' },
    { id: 'i5', text: '做完的作品集', mode: 'pursue', completed: true, state: 'active', tags: [], lenses: [], sourceType: 'said' },
  ],
  facts: [
    { id: 'f1', kind: 'card', text: '会用 Claude Code', strength: 'desc', sourceType: 'said', state: 'active' },
    { id: 'f2', kind: 'bottom_line', text: '不做需要露脸的事', strength: 'hard', intentId: 'i2', sourceType: 'said', state: 'active' },
    { id: 'f3', kind: 'stage_limit', text: '这个月只有周末有空', strength: 'hard', validUntil: '2026-12-20', sourceType: 'said', state: 'active' },
    { id: 'f4', kind: 'preference', text: '更想要一个人做完的', strength: 'soft', sourceType: 'inferred', state: 'active' },
    { id: 'f5', kind: 'resource', text: '认识两位诊所前台', strength: 'desc', sourceType: 'said', state: 'retired' },
  ],
  directions: [],
  know: { known: ['做诊所前台工具', '会用 Claude Code'], gap: null },
  revisions: [{ id: 'r1', objectType: 'intent', objectId: 'i1', op: 'add', summary: '新增念头「学剪辑」', sourceType: 'user', createdAt: '2026-12-13T01:00:00Z', undoable: true }],
};

function renderMemory({ llm = true, invest = { hoursPerWeek: null, budgetPerMonth: 0 }, memory = MEMORY, portrait = null } = {}) {
  seed();
  const s = server();
  store.setServerState({ ...s, llm: { live: llm }, me: { ...s.me, portrait, pendingDiscoveries: [], conditions: { ...s.me.conditions, invest }, memory } });
  return renderToString(html`<${MePage} />`);
}
const renderPanel = (drawer, opts = {}) => {
  renderMemory(opts);
  store.patch('me', { drawer });
  return renderToString(html`<${MeDrawer} />`);
};

/* ---------- 纯函数 ---------- */

test('目标次序：你说优先的在前，推进在关注前；暂停与做成了的单独收起；没说优先就不假装知道', () => {
  const { current, resting } = model.goalGroups(MEMORY);
  assert.deepEqual(current.map((i) => i.id), ['i2', 'i3', 'i1']);
  assert.deepEqual(resting.map((i) => i.id).sort(), ['i4', 'i5']);
  assert.equal(model.priorityGoal(MEMORY).id, 'i2');
  assert.equal(model.priorityGoal({ ...MEMORY, intents: MEMORY.intents.map((i) => ({ ...i, priority: 0 })) }), null);
  assert.equal(model.waitingUnclear(MEMORY.intents[2]), true);
  assert.equal(model.waitingUnclear({ ...MEMORY.intents[2], waitingFor: '普通笔记本能免费离线转写' }), false);
  assert.equal(model.goalStatus(MEMORY.intents[0]).label, '先看看');
  assert.equal(model.goalStatus(MEMORY.intents[3]).label, '先放一放');
  assert.equal(model.goalStatus(MEMORY.intents[4]).label, '做成了');
});

test('投入：0 和「还没说」不一样，空输入传 null', () => {
  assert.deepEqual(model.investParts({ hoursPerWeek: null, budgetPerMonth: null }), { hours: null, budget: null, hoursText: '', budgetText: '' });
  assert.equal(model.investParts({ hoursPerWeek: 0, budgetPerMonth: 0 }).hoursText, '这阵子腾不出时间');
  assert.equal(model.investParts({ hoursPerWeek: 6, budgetPerMonth: 0 }).budgetText, '只用免费的');
  assert.equal(model.investText({ hoursPerWeek: 6, budgetPerMonth: 300 }), '每周约 6 小时 · 每月 300 元以内');
  assert.equal(model.parseInvestInput('', 80), null);
  assert.equal(model.parseInvestInput('0', 80), 0);
  assert.equal(model.parseInvestInput('120', 80), 80);
  assert.equal(model.parseInvestInput('-3', 80), null);
});

test('首次认识的投入不预选 8 小时和 300 元；填过才带上原值', () => {
  assert.deepEqual(investDefaults({ hours: null, budget: undefined }, { hoursPerWeek: 0, budgetPerMonth: null }), { hours: null, budget: undefined });
  assert.deepEqual(investDefaults({ hours: null, budget: undefined }, {}), { hours: null, budget: undefined });
  assert.equal(investDefaults({ hours: null, budget: undefined }, { hoursPerWeek: 5, budgetPerMonth: 100 }).hours, 5);
  assert.equal(investDefaults({ hours: 3, budget: null }, { hoursPerWeek: 5 }).budget, null);
});

test('对话：开场选项没有追问字段也能点；追问中带草稿照常可答，聊完出草稿或收尾后不再显示', () => {
  const open = { id: 's1', status: 'open', ask: '', options: ['做个小工具', '先看看别人怎么做'], messages: [{ id: 'm1', role: 'assistant', content: '最近在忙什么？' }] };
  assert.deepEqual(model.chatState(open).options, ['做个小工具', '先看看别人怎么做']);
  assert.deepEqual(model.chatState({ ...open, status: 'finished' }).options, []);
  // 边问边记：追问中带着草稿时照常能回答追问，草稿攒着等聊完一起确认。
  const asking = model.chatState({ ...open, ask: '卡点', draft: [{ field: '念头', value: 'x' }] });
  assert.deepEqual(asking.options, ['做个小工具', '先看看别人怎么做']);
  assert.equal(asking.hasDraft, false);
  assert.equal(asking.collected, 1);
  const drafted = model.chatState({ ...open, status: 'drafted', draft: [{ field: '念头', value: 'x' }] });
  assert.deepEqual(drafted.options, []);
  assert.equal(drafted.hasDraft, true);
  const out = renderToString(html`<${ChatLog} chat=${open} busy=${false} />`);
  assert.ok(out.includes('class="me-opt"') && out.includes('做个小工具'));
  assert.ok(!renderToString(html`<${ChatLog} chat=${open} busy=${true} />`).includes('class="me-opt"'), '小念在想时不给选项');
});

const DRAFT = [
  { row: 0, kind: 'intent', id: 't1', field: '念头', label: '念头', value: '做诊所前台工具' },
  { row: 1, kind: 'intent', id: 't1', field: '意愿', label: '意愿 · 做诊所前台工具', value: '想推进' },
  { row: 2, kind: 'intent', id: 't1', field: '优先', label: '优先 · 做诊所前台工具', value: '这件优先' },
  { row: 3, kind: 'intent', id: 't1', field: '成功标准', label: '成功标准 · 做诊所前台工具', value: '3 位前台愿意试用' },
  { row: 4, kind: 'intent', id: 't2', field: '念头', label: '念头', value: '一人做动画的流程' },
  { row: 5, kind: 'intent', id: 't2', field: '意愿', label: '意愿 · 一人做动画的流程', value: '先看看' },
  { row: 6, kind: 'fact', id: 't3', field: '底线', label: '底线', value: '不露脸', strength: 'hard' },
];

test('草稿：意愿 / 优先只在几个值里点选，成功标准能改字；label 带目标；一句话复述影响，不显示硬软标签', () => {
  assert.deepEqual(model.draftRowView(DRAFT[1]).choices, ['先看看', '想推进']);
  assert.deepEqual(model.draftRowView(DRAFT[2]).choices, ['这件优先', '取消优先']);
  assert.equal(model.draftRowView(DRAFT[3]).choices, null);
  assert.equal(model.draftSummary(DRAFT), '记下后，小念会先帮你找能推进「做诊所前台工具」的办法，「一人做动画的流程」有相关的变化就告诉你，按「不露脸」排除不合适的做法。');
  assert.equal(model.draftSummary([]), '');
  const out = renderToString(html`<${DraftReview} chat=${{ id: 's1', draft: DRAFT }} busy=${false} onCommit=${() => {}} />`);
  for (const text of ['意愿 · 做诊所前台工具', '成功标准 · 做诊所前台工具', '3 位前台愿意试用', 'role="radiogroup"', '这件优先', '取消优先', '记下后，小念会']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /aria-checked="true"[^>]*>想推进</);
  assert.ok(!out.includes('mem-str'), '不显示硬 / 软 / 描述标签');
});

test('今日卡依据：用最新的记忆内容；已不用的标出来；没有记忆时不算失效', () => {
  const why = { intentId: 'i2', intentText: '旧说法', facts: [{ id: 'f1', text: '会用 CC' }, { id: 'f5', text: '认识两位诊所前台' }], relation: 'direct', lens: '' };
  const items = model.whyRefItems(why, MEMORY);
  assert.deepEqual(items.map((i) => [i.label, i.text, i.gone]), [['目标', '做诊所前台工具', false], ['能力', '会用 Claude Code', false], ['资源', '认识两位诊所前台', true]]);
  assert.equal(model.whyRefItems(why, null).every((i) => !i.gone), true);
  assert.deepEqual(model.whyRefItems(null, MEMORY), []);
});

/* ---------- 「我」页：三块 ---------- */

test('我：沿用 B2 三块——小念眼里的你、目标（五个方向）、你的牌面；页头是「我知道 / 还不知道」', () => {
  const out = renderMemory({ memory: { ...MEMORY, know: { known: ['做诊所前台工具', '会用 Claude Code'], gap: { key: 'audience', intentId: 'i2', question: '你做这个，最想先帮谁？' } } } });
  const at = (t) => out.indexOf(t);
  for (const text of ['关于你', '我知道', '做诊所前台工具，会用 Claude Code。', '还不知道', '你做这个，最想先帮谁？', '说一句',
    '小念眼里的你', '目标', '你的牌面']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(at('小念眼里的你') < at('aria-label="目标"') && at('aria-label="目标"') < at('aria-label="你的牌面"'), '人设卡在前，目标其次，牌面最后');
  for (const old of ['懂你', '七个方向', '在琢磨的事', '小念记得的你', '怎么替你选']) assert.ok(!out.includes(old), `不该再有「${old}」`);
  assert.doesNotMatch(out, /style="/);
  assert.ok(renderMemory().includes('最近挺清楚的'), '没有缺口时不硬问');
});

test('目标：五个方向的格子直接列出里面的事，带优先 / 先看看 / 阶段；多个标签的按第一个放；空格子说怎么开始', () => {
  const board = me.goalBoard(MEMORY);
  assert.deepEqual(board.tiles.map((t) => t.name), ['作品与副业', '本职破局', '效率与工具', '学新本事', '远一点的念头']);
  assert.deepEqual(board.tiles.find((t) => t.id === 'works').current.map((i) => i.id), ['i2'], '多个标签只放进第一个方向');
  assert.deepEqual(board.tiles.find((t) => t.id === 'learn').current.map((i) => i.id), ['i1']);
  assert.deepEqual(board.loose.map((i) => i.id), ['i3'], '没有标签的单独列出');
  assert.equal(me.dirId('interest'), 'works', '旧七格的 id 并进新五格');
  assert.equal(me.goalStamp(MEMORY.intents[1]).label, '优先');
  assert.equal(me.goalStamp(MEMORY.intents[0]).label, '先看看');

  const out = renderMemory();
  assert.equal((out.match(/class="me-tile /g) || []).length, 6, '五个方向 + 不知道放哪');
  for (const text of ['作品与副业', '做诊所前台工具', '优先', '推进 1', '学新本事', '学剪辑', '先看看 1', '本职破局', '点一下，30 秒聊三句。',
    '不知道放哪', '直接跟小念说最近在琢磨什么', '这件还没放进方向，点一个就归进去：', '等离线转写免费']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(out.includes('还有 3 个方向空着'));
  const manual = renderMemory({ llm: false });
  assert.ok(manual.includes('点一下，写一句。') && manual.includes('先写一句想让小念盯的事') && manual.includes('补上') === false, '没接模型时格子改成写一句');
});

test('目标：同一方向只预览前两件，优先的在前，其余仍在方向面板里', () => {
  const others = Array.from({ length: 5 }, (_, n) => ({
    ...MEMORY.intents[0], id: `i${10 + n}`, text: `留意新工具第${n}件`, tags: ['works'],
  }));
  const memory = { ...MEMORY, intents: [...others, MEMORY.intents[1]] };
  const grid = renderToString(html`<${GoalGrid} memory=${memory} authenticated=${true} canChat=${true} />`);
  assert.match(grid, /作品与副业，6 件在盯/);
  assert.match(grid, /做诊所前台工具.*留意新工具第0件.*还有 4 件/s);
  assert.doesNotMatch(grid, /留意新工具第[1-4]件/);
  const panel = renderPanel({ mode: 'dir', dirId: 'works' }, { memory });
  for (const intent of memory.intents) assert.ok(panel.includes(intent.text));
});

test('人设卡：每一句指回一条记忆，点开说出处、作用和去哪改；没写过按记忆拼；展开是「小念记下的你」', () => {
  assert.deepEqual(me.refInfo(MEMORY, 'i2'), { kind: 'intent', id: 'i2', dirId: 'works', label: '目标 · 作品与副业', text: '做诊所前台工具', source: '你说的',
    effect: '挑卡时先找能推进它的变化，卡上的「为什么是你」会指回它。' });
  assert.equal(me.refInfo(MEMORY, 'f1').spot, 'have');
  assert.equal(me.refInfo(MEMORY, 'f4').label, '你的牌面 · 不碰的');
  assert.equal(me.refInfo(MEMORY, 'f5').gone, true, '收起的事实标出来');
  assert.equal(me.refInfo(MEMORY, 'nope'), null);

  const fallback = renderMemory({ invest: { hoursPerWeek: 6, budgetPerMonth: 0 } });
  for (const text of ['按你的记忆拼的', '一个想做诊所前台工具的人。', '正在推进「做诊所前台工具」，到了做验证这一步。', '想先看看「学剪辑」。',
    '手里的牌：会用 Claude Code。', '每周大概能挤出 6 小时。', '这个月只有周末有空。', '让小念写成一段话']) assert.ok(fallback.includes(text), `缺少「${text}」`);

  const portrait = { id: 'p1', headline: '一个想把诊所前台的活做轻的人。', tags: ['原型派'], writtenAt: '2026-12-13T01:00:00Z', stale: false,
    lines: [{ text: '你正在做诊所前台工具。', ref: 'i2' }, { text: '你会用 Claude Code。', ref: 'f1' }, { text: '以前认识两位前台。', ref: 'f5' }] };
  renderMemory({ portrait });
  store.patch('me', { refOpen: { index: 0 } });
  let out = renderToString(html`<${MePage} />`);
  for (const text of ['一个想把诊所前台的活做轻的人。', '原型派', '出处', '目标 · 作品与副业「做诊所前台工具」 · 你说的', '作用', '看这件事', '不对，跟小念说']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  store.patch('me', { refOpen: { index: 1 } });
  assert.ok(renderToString(html`<${MePage} />`).includes('去牌面上改「手里的牌」'));
  store.patch('me', { refOpen: { index: 2 } });
  assert.ok(renderToString(html`<${MePage} />`).includes('已经不用了'));

  store.patch('me', { refOpen: null, portraitOpen: true });
  const bg = { ...MEMORY, facts: [...MEMORY.facts, { id: 'f6', kind: 'background', text: '做了 6 年产品经理', strength: 'desc', sourceType: 'said', state: 'active' }] };
  store.setServerState({ ...server(), me: { ...server().me, memory: bg } });
  out = renderToString(html`<${MePage} />`);
  assert.ok(out.includes('小念记下的你') && out.includes('做了 6 年产品经理') && out.includes('收起'));
});

test('你的牌面：每条都是一条记忆——不碰的分「绝不 / 尽量不」，限制带期限，推测的标出来；只对某件事的不放这里', () => {
  const hand = me.handOf(MEMORY);
  assert.deepEqual(hand.have.map((f) => f.id), ['f1']);
  assert.deepEqual(hand.wont.map((f) => f.id), ['f4'], '只对某件事的底线不在牌面');
  assert.deepEqual(hand.limits.map((f) => f.id), ['f3']);
  assert.equal(hand.scoped, 1);

  const out = renderMemory();
  for (const text of ['手里的牌', '会用 Claude Code', '不碰的', '尽量不', '更想要一个人做完的', '小念补', '现实限制', '这个月只有周末有空', '到 12 月 20 日，到期就恢复',
    '另有 1 条只对某一件事生效', '还没填。说个大概的每周小时数', '只用免费的']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(!out.includes('认识两位诊所前台'), '收起的不显示');
  assert.ok(!out.includes('不做需要露脸的事'), '只对某件事的规则在那件事的卡上');
  assert.match(out, /aria-label="「更想要一个人做完的」现在是尽量不，点一下改成绝不"/);
  const zero = renderMemory({ invest: { hoursPerWeek: 0, budgetPerMonth: null } });
  assert.ok(zero.includes('这阵子腾不出时间，小念先不写新卡') && zero.includes('还没说'));
});

test('手里的牌：每张牌可选择能力或资源，保留归纳标识、编辑和移除入口', () => {
  const facts = [MEMORY.facts[0], { ...MEMORY.facts[4], state: 'active', sourceType: 'inferred' }];
  const out = renderMemory({ memory: { ...MEMORY, facts } });
  assert.match(out, /小念归纳/);
  assert.doesNotMatch(out, /下一页手牌/);
  for (const fact of facts) {
    const select = out.split(`aria-label="「${fact.text}」的类型"`)[1]?.split('</select>')[0];
    assert.match(select, /value="card"[^>]*>能力</);
    assert.match(select, /value="resource"[^>]*>资源</);
    assert.ok(out.includes(`aria-label="改「${fact.text}」"`));
    assert.ok(out.includes(`aria-label="拿掉「${fact.text}」"`));
  }
});

test('手里的牌：超过五张就分页，只渲染当前页，保留新增入口', () => {
  const facts = Array.from({ length: 13 }, (_, n) => ({ ...MEMORY.facts[0], id: `f${n + 1}`, text: `手牌${n + 1}` }));
  const out = renderMemory({ memory: { ...MEMORY, facts } });
  assert.equal((out.match(/class="me-pc"/g) || []).length, 5);
  assert.match(out, /改「手牌5」/);
  assert.doesNotMatch(out, /改「手牌6」/);
  assert.match(out, /上一页手牌.*1 \/ 3.*下一页手牌/s);
  assert.ok(out.includes('+ 一张'));
});

test('面板：打开一个方向，每件事直接在卡上改；只对这件事的规矩跟着它；镜头默认收起', () => {
  const out = renderPanel({ mode: 'dir', dirId: 'works' });
  for (const text of ['作品与副业', '聊聊这个方向', '做诊所前台工具', '先看看', '想推进', '找切口', '做验证', '最近进展', '试了离线转写，够准了', '12 月 10 日',
    '卡在', '联系不到第一位前台', '怎么算成', '3 位前台愿意试用一周', '+ 给谁', '取消优先', '只对这件事', '绝不', '不做需要露脸的事', '+ 再写一件']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /<details class="mem-how"><summary>小念会怎么找 · 1 个角度<\/summary>/);
  assert.match(out, /aria-checked="true"[^>]*>想推进</);
  assert.match(out, /aria-pressed="true"[^>]*>做验证</);
  assert.ok(!out.includes('mem-str') && !out.includes('镜头'), '不显示硬软标签和「镜头」');
  assert.doesNotMatch(out, /style="/);

  const loose = renderPanel({ mode: 'dir', dirId: null });
  for (const text of ['还没放进方向的事', '等离线转写免费', '还没说等什么，这件还没开始盯 · 补上', '先放一放和做成了的 · 2 件']) assert.ok(loose.includes(text), `缺少「${text}」`);

  const empty = renderPanel({ mode: 'dir', dirId: 'far' }, { llm: false });
  assert.ok(empty.includes('在「远一点的念头」里，想让小念盯什么？') && empty.includes('有没有一件你想做、但觉得现在还做不到的事？'));
  assert.match(empty, /aria-checked="true"[^>]*>先看看</, '新写的一件默认先看看');
  assert.ok(empty.includes('接上你自己的模型后，就能和小念聊这个方向') && !empty.includes('聊聊这个方向</button>'));

  const history = renderPanel({ mode: 'history' });
  assert.ok(history.includes('修改记录') && history.includes('新增念头「学剪辑」') && history.includes('撤销'));
  store.patch('me', { drawer: null });
  assert.equal(renderToString(html`<${MeDrawer} />`), '', '没打开就不渲染');
});

test('我：从今日过来顶上有回去的路；记忆空着时人设卡是白纸、卡组按五个方向快速认识', () => {
  assert.ok(!renderMemory().includes('回到今天的卡'));
  store.patch('memory', { returnTo: 'today' });
  assert.match(renderToString(html`<${MePage} />`), /<a class="mem-return" href="#\/today"/);
  store.patch('memory', { returnTo: null });

  const blank = renderMemory({ memory: { ...MEMORY, intents: [], facts: [], know: { known: [], gap: null }, revisions: [] } });
  assert.ok(blank.includes('还是一张白纸。') && blank.includes('快速认识') && blank.includes('聊三句 · 作品与副业') && blank.includes('你想自己做出点什么？'));
  assert.ok(!blank.includes('我知道'), '什么都不知道时页头不放空框');
  assert.equal(me.deckCards({ pendingDiscoveries: [], conditions: { invest: { hoursPerWeek: null } } }, { intents: [], facts: [] }).length, 6, '五个方向 + 每周时间');
});

/* ---------- 首次认识 ---------- */

function renderFirst(patch, first = {}) {
  seed();
  const s = server();
  store.setServerState({ ...s, profileReady: false, ...patch, me: { ...s.me, memory: { ...MEMORY, intents: [], facts: [], revisions: [] }, ...(patch.me || {}) } });
  store.patch('memory', { first: { ...store.slices.memory.peek().first, ...first } });
  return renderToString(html`<${OnboardingPage} />`);
}

test('首次认识：聊完没整理出草稿时不留死路，能自己写一句、选先看看、跳过或先逛信号', () => {
  store.resetSession();
  const out = renderFirst({ llm: { live: true } });
  store.patch('memory', { chat: { id: 's1', status: 'finished', draft: [], messages: [{ id: 'u1', role: 'user', content: '还没想好' }] } });
  const ended = renderToString(html`<${OnboardingPage} />`);
  assert.ok(out.includes('首次认识 · 第 1 / 3 步'));
  for (const text of ['这次没整理出要记的', '一句话说说最近最在琢磨的事', '先看看', '想推进', '记下，下一步', '还是和小念聊', '先跳过，看几条真实变化', '先逛逛信号']) {
    assert.ok(ended.includes(text), `缺少「${text}」`);
  }
});

test('首次认识：没模型也没额度时手写一句也能选意愿', () => {
  const out = renderFirst({ llm: { live: false }, firstMeet: { eligible: false } });
  assert.ok(out.includes('记下，下一步') && out.includes('role="radiogroup"') && out.includes('先看看') && out.includes('先逛逛信号'));
});

test('首次认识·投入：不预选，每周时间没填时不能进今日，但能先逛信号', () => {
  const out = renderFirst({ llm: { live: true }, me: { conditions: { invest: { hoursPerWeek: 0, budgetPerMonth: null } } } }, { step: 'invest', hours: null, budget: undefined });
  assert.ok(out.includes('最后，你的时间'));
  assert.ok(!out.includes('mem-chip is-on'), '不预选任何时间或预算');
  assert.ok(out.includes('还没想好') && out.includes('只用免费的'));
  assert.match(out, /<button[^>]*type="submit"[^>]*disabled/);
  assert.ok(out.includes('先逛逛信号，回来再填'));
  const picked = renderFirst({ llm: { live: true } }, { step: 'invest', hours: 5, budget: 0 });
  assert.match(picked, /mem-chip is-on[^>]*>5 小时/);
  assert.match(picked, /mem-chip is-on[^>]*>只用免费的/);
  assert.ok(!picked.includes('先逛逛信号，回来再填'));
});

/* ---------- 今日卡「为什么」 ---------- */

test('今日卡：「为什么是你」空着也露出依据的记忆，点一条就能在卡上改', () => {
  seed();
  const s = server();
  const base = s.today.cards.find((c) => c.slot === 'main') || s.today.cards[0];
  const card = { ...base, slot: 'main', decision: null, verdict: null, fit: [], against: ['要先找到愿意配合的前台'],
    why: { intentId: 'i2', intentText: '做诊所前台工具', facts: [{ id: 'f1', text: '会用 Claude Code' }], relation: 'unblock', lens: '' } };
  store.setServerState({ ...s, me: { ...s.me, memory: MEMORY }, today: { ...s.today, cards: [card] } });
  store.patch('today', { openSections: { [card.id]: 'why' } });
  const out = renderToString(html`<${DeckCard} card=${card} />`);
  for (const text of ['这张卡依据的记忆', '解开卡点', '目标：做诊所前台工具', '能力：会用 Claude Code', '不对点一下直接改']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /<button type="button" class="mem-why-ref" aria-expanded="false"/);
});
