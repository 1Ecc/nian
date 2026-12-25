// 前端冒烟测试：不开浏览器，把 Preact 组件渲染成 HTML 字符串，检查关键文案、ARIA 与无内联样式。
import assert from 'node:assert/strict';
import './register-web.js';
import test from 'node:test';

const web = (p) => import(new URL(`../web/${p}`, import.meta.url).href);
const { renderToString } = await import('preact-render-to-string');
const { html } = await web('core/html.js');
const store = await web('core/store.js');
const { createDemoFixtures } = await web('dev/fixtures.js');
const { SettingsDialog } = await web('features/settings/SettingsDialog.js');
const { rowMenu } = await web('features/settings/SourcesPane.js');
const mv = await web('features/settings/model-view.js');
const health = await web('features/settings/source-health.js');
const { createDemoBackend } = await web('dev/demo-api.js');
const { describeEmptyState } = await web('core/empty-state.js');
const { FollowPage } = await web('features/follow/FollowPage.js');
const { FollowDialogs } = await web('features/follow/FollowDialogs.js');
const followActions = await web('features/follow/actions.js');
const followRecords = await web('features/follow/records.js');
const { SignalsPage } = await web('features/signals/SignalsPage.js');
const { humanReason, itemOrigin, splitShift } = await web('features/signals/parts.js');
const { RunEmptyState } = await web('features/shared/RunEmptyState.js');
const { MePage } = await web('features/me/MePage.js');
const { MeDrawer } = await web('features/me/MeDrawer.js');
const today = await web('features/today/model.js');
const todayActions = await web('features/today/actions.js');
const { TodayPage } = await web('features/today/TodayPage.js');
const { RefinePane } = await web('features/today/RefinePane.js');
const { OnboardingPage } = await web('features/onboarding/OnboardingPage.js');
const onboarding = await web('features/onboarding/actions.js');
const { AuthDialog, AuthView } = await web('features/auth/AuthView.js');
const { GuestPreviewDialog } = await web('features/auth/GuestGate.js');
const { DropDialog } = await web('features/drop/DropDialog.js');
const { Shell } = await web('features/shell/Shell.js');

/** 当前的后端整份数据（测试里改完再 setServerState 写回）。 */
const server = () => store.slices.server.peek();

function seed() {
  const fx = createDemoFixtures();
  store.resetSession();
  store.setServerState(fx.state);
  store.patch('session', { checked: true, authenticated: true, user: fx.user });
  store.patch('settings', {
    open: true,
    modelConfig: fx.modelConfig,
    account: { loading: false, sessions: fx.sessions, users: fx.users },
  });
  return fx;
}

function renderTab(tab) {
  store.patch('settings', { tab });
  return renderToString(html`<${SettingsDialog} />`);
}

const TAB_TEXTS = {
  appearance: ['外观与主题', '暖白亮色', '深邃暗色', '跟随系统', '强调色', '琥珀金', '靛蓝'],
  sources: ['信号源', '全站共用一个信源池', '公共池里的信源', '信源池', '公众号目录', '想多盯一个信源？', 'RSSHub 路由', '导入 OPML', '导出 OPML', 'Hacker News', '近 7 天看了', '正常 · ', '连续 3 次没取到 · 最近一次：对方拒绝访问（403）', '重试', 'role="switch"'],
  push: ['每日写卡', '公共信号每天 06:00 统一整理', '每天定时写卡', '写卡时间'],
  data: ['数据主权与本地访问范围', '导出我的数据（JSON）', '目前只能在这台电脑上打开'],
  account: ['当前账号', '@demo', '修改密码', '已登录会话（2）', '退出其他全部会话', '用户管理（2）', '小明', '退出当前账号'],
};

test('设置弹窗：通用标签渲染关键文案，且标签栏符合 ARIA', () => {
  seed();
  for (const [tab, texts] of Object.entries(TAB_TEXTS)) {
    const out = renderTab(tab);
    for (const text of texts) assert.ok(out.includes(text), `${tab} 缺少「${text}」`);
    assert.match(out, /role="tablist"/);
    assert.match(out, new RegExp(`id="settings-tab-${tab}"[^>]*aria-selected="true"`));
    assert.match(out, new RegExp(`role="tabpanel" id="settings-panel-${tab}"`));
    for (const label of ['外观与时间', '模型连接', '信号源', '写卡时间', '数据与隐私', '账号与安全']) assert.ok(out.includes(label));
    assert.doesNotMatch(out, /style="/, `${tab} 不应有内联样式`);
  }
});

test('信号源健康：人话文案、重试按钮、导入结果汇总', () => {
  const { sourceHealth, agoText, plainReason, importSummary } = health;
  const now = Date.parse('2026-12-08T10:00:00Z');
  assert.equal(agoText('2026-12-08T08:00:00Z', now), '2 小时前');
  assert.equal(agoText('2026-12-08T09:59:30Z', now), '刚刚');
  assert.equal(agoText('2026-12-05T10:00:00Z', now), '3 天前');
  assert.deepEqual(sourceHealth({ on: true, lastSuccessAt: '2026-12-08T08:00:00Z' }, now), { tone: 'ok', text: '正常 · 2 小时前更新', failing: false });
  assert.equal(sourceHealth({ on: true }, now).text, '正常 · 还没抓过');
  const bad = sourceHealth({ on: true, consecutiveFailures: 3, error: 'AIHOT 连接失败（TIMEOUT）' }, now);
  assert.deepEqual([bad.tone, bad.failing, bad.text], ['warn', true, '连续 3 次没取到 · 最近一次：超时']);
  assert.equal(sourceHealth({ on: true, consecutiveFailures: 1, error: 'x' }, now).text, '上次没取到 · 最近一次：x');
  assert.equal(sourceHealth({ on: false, consecutiveFailures: 5, error: 'x' }, now).text, '已停用');
  assert.equal(plainReason('HTTP 404'), '地址不存在（404）');
  assert.doesNotMatch(plainReason('fetch failed'), /fetch/);
  assert.equal(importSummary({ added: 2, skipped: 1, invalid: [{}], overLimit: 0 }), '导入完成：新增 2 个，1 个已有，跳过，1 个没能导入');

  seed();
  const out = renderTab('sources');
  assert.match(out, /sig-health-dot warn/);
  assert.match(out, /source-row-health warn/);
  assert.match(out, /<button[^>]*class="btn primary sm"[^>]*>重试<\/button>/);
  assert.ok(out.includes('正常 · '));
  assert.ok(!/error-?stack|monospace/.test(out));
  assert.ok(!out.includes('近期异常'));

  store.patch('settings', { sourceImport: { added: 2, skipped: 1, invalid: [{ url: 'http://127.0.0.1/x', reason: '请使用公开的链接' }], overLimit: 0 } });
  const done = renderTab('sources');
  assert.ok(done.includes('导入完成：新增 2 个，1 个已有，跳过，1 个没能导入'));
  assert.ok(done.includes('http://127.0.0.1/x'));
  assert.ok(done.includes('知道了'));
});

test('演示接口：导入 OPML 在内存里生效，导出带上订阅，重试后恢复正常', async () => {
  const backend = createDemoBackend();
  const call = backend;
  const before = (await call('GET', '/api/state')).sources;
  assert.ok(before.some((s) => s.consecutiveFailures >= 3) && before.some((s) => s.consecutiveFailures === 0));
  const res = await call('POST', '/api/sources/import-opml', {
    opml: '<opml><body><outline text="Demo 博客" xmlUrl="https://demo.example/feed"/><outline text="x" xmlUrl="http://127.0.0.1/f"/></body></opml>',
  });
  assert.deepEqual([res.added, res.skipped, res.invalid.length], [1, 0, 1]);
  assert.ok(res.state.sources.some((s) => s.name === 'Demo 博客'));
  const again = await call('POST', '/api/sources/import-opml', { opml: '<opml><body><outline text="Demo 博客" xmlUrl="https://demo.example/feed"/></body></opml>' });
  assert.equal(again.skipped, 1);
  assert.match((await call('GET', '/api/sources/export.opml')).opml, /Demo 博客/);
  const failing = before.find((s) => s.consecutiveFailures >= 3);
  const healed = (await call('POST', `/api/sources/${failing.id}/test`, {})).state.sources.find((s) => s.id === failing.id);
  assert.equal(healed.consecutiveFailures, 0);
  assert.equal(healed.error, null);
});

test('设置弹窗：强调色只给选中项打勾，推送时间只出现在推送通知', () => {
  seed();
  const appearance = renderTab('appearance');
  assert.equal(appearance.split('accent-check').length - 1, 1);
  assert.match(appearance, /data-accent="amber"[^>]*aria-pressed="true"/);
  assert.ok(!appearance.includes('推送时间'));
  assert.ok(renderTab('push').includes('type="time"'));
});

test('设置弹窗：关闭时不渲染内容', () => {
  seed();
  store.patch('settings', { open: false });
  assert.doesNotMatch(renderToString(html`<${SettingsDialog} />`), /外观与主题/);
});

test('模型连接 v3：状态横幅、连接卡片、默认模型、预设与分工；不再出现本机订阅', () => {
  const fx = seed();
  store.patch('settings', { modelUsage: fx.modelUsage, connect: null, routingOpen: false });
  let out = renderTab('models');
  for (const text of ['小念正常工作中', '写卡用', 'Claude Sonnet 5.5', '2 条连接正常', '近 7 天', '模型连接', 'DeepSeek', 'Anthropic',
    'sk-ant-••••a3f9', '连接正常', '添加连接', '粘贴 Key，自动认出是哪家', '用哪个模型', '省钱', '均衡', '效果优先', '/ 月', '自定义分工', '不会再完整显示']) {
    assert.ok(out.includes(text), `模型连接缺少：${text}`);
  }
  assert.doesNotMatch(out, /本机订阅|npm run device|授权码|使用中/);
  assert.match(out, /aria-label="DeepSeek 的操作"/);
  assert.match(out, /role="radiogroup" aria-label="预设"/);
  // 分工展开：每项可跟随默认模型
  store.patch('settings', { routingOpen: true });
  out = renderTab('models');
  for (const text of ['写卡', '归并', '先聊两句', '归纳', '跟随默认模型', '约 $']) assert.ok(out.includes(text), `分工缺少：${text}`);
  // 一条连接出错：横幅给原因和「重新检查」，卡片标红写下一步
  const cfg = structuredClone(fx.modelConfig);
  cfg.connections[1].check = { ...cfg.connections[1].check, ok: false, code: 'insufficient_balance' };
  store.patch('settings', { modelConfig: cfg });
  out = renderTab('models');
  assert.ok(out.includes('账户余额不足') && out.includes('重新检查') && out.includes('到服务商控制台充值后再检查一次'));
});

test('模型连接 v3：没有连接时直接摆出粘贴框，服务商小卡带推荐，用哪个模型灰着', () => {
  const fx = seed();
  const empty = { ...structuredClone(fx.modelConfig), connections: [], routing: { default: null, write: null, sift: null, refine: null, learn: null }, effective: { write: null, sift: null, refine: null, learn: null }, live: false };
  store.patch('settings', { modelConfig: empty, modelUsage: null, connect: { key: '', providerId: '', baseUrl: '', phase: 'idle', stage: 0, session: 1 } });
  let out = renderTab('models');
  for (const text of ['还没连上模型', '粘贴一把 Key', '粘贴 API Key', '还没有 Key？', 'OpenRouter', '荐', '连上之后再选', '走代理或中转？']) {
    assert.ok(out.includes(text), `空状态缺少：${text}`);
  }
  assert.doesNotMatch(out, /aria-label="收起"/, '一条都没有时不能收起粘贴框');
  // 认出 Anthropic 的 Key、失败与成功三种状态
  store.patch('settings', { connect: { key: 'sk-ant-api03-xxxxxxxx', providerId: '', baseUrl: '', phase: 'bad', stage: 1, session: 1, error: mv.errorOf({ code: 'invalid_key' }) } });
  out = renderTab('models');
  assert.ok(out.includes('认出来了：这是 <b>Anthropic</b> 的 Key') && out.includes('Key 不对') && out.includes('验证 Key'));
  store.patch('settings', { modelConfig: fx.modelConfig, connect: { key: '', providerId: 'openai', baseUrl: '', phase: 'ok', stage: 3, session: 2, count: 3, autoRouted: true } });
  out = renderTab('models');
  assert.ok(out.includes('连上了 OpenAI') && out.includes('已替你选好') && out.includes('完成'));
});

test('模型连接 v3：纯函数（识别 Key、预设、花费、实际生效的模型）', () => {
  const fx = createDemoFixtures();
  const cfg = fx.modelConfig;
  assert.deepEqual(mv.detectProvider('sk-ant-api03-abc'), { id: 'anthropic', sure: true });
  assert.equal(mv.detectProvider('sk-or-v1-abc').id, 'openrouter');
  assert.equal(mv.detectProvider('sk-proj-abc').id, 'openai');
  assert.equal(mv.detectProvider(`${'a'.repeat(32)}.${'B'.repeat(16)}`).id, 'zhipu');
  assert.equal(mv.detectProvider('sk-abc').sure, false);
  assert.equal(mv.detectProvider(''), null);
  assert.equal(mv.presetOf(cfg), 'custom', '演示数据的默认是 DeepSeek Flash，比最便宜的 Haiku 贵，不算任何预设');
  assert.equal(mv.presetOf({ ...cfg, effective: undefined, routing: mv.presetRouting(cfg, 'balanced') }), 'balanced');
  const save = mv.presetRouting(cfg, 'save');
  assert.ok(save.default && !save.write && !save.sift, '省钱：只设默认');
  const best = mv.presetRouting(cfg, 'best');
  assert.equal(mv.resolveRef(cfg, best.default).id, 'claude-sonnet-5-5');
  assert.ok(mv.routingCost(cfg, save) < mv.routingCost(cfg, mv.presetRouting(cfg, 'balanced')));
  assert.ok(mv.routingCost(cfg, mv.presetRouting(cfg, 'balanced')) <= mv.routingCost(cfg, best));
  assert.equal(mv.formatMoney(0.004), '不到 $0.01');
  assert.equal(mv.formatMoney(12.4), '$12');
  assert.equal(mv.monthlyCost({ inputCostPerM: 2, outputCostPerM: 10 }, 0.5), 7);
  assert.equal(mv.monthlyCost({}), null);
  // 没有后端 effective 时：覆盖项所在连接暂停了就回退默认
  const paused = structuredClone(cfg);
  delete paused.effective;
  paused.connections.find((c) => c.providerId === 'anthropic').enabled = false;
  assert.equal(mv.effectiveRef(paused, 'write').model, 'deepseek-flash');
  assert.deepEqual(Object.keys(mv.routingPayload({ default: { connectionId: 'a', model: 'm', extra: 1 } })), ['default', 'write', 'sift', 'refine', 'learn']);
});

test('写卡时间：推送通知已下线，不再出现推送渠道', () => {
  seed();
  const out = renderTab('push');
  for (const gone of ['微信与推送通知', 'Server酱', '推送记录', '发送测试消息']) assert.ok(!out.includes(gone), `不应出现「${gone}」`);
});

test('store：resetSession 从同一个工厂重置，登录态保留；applyServerState 认得包了一层的返回', () => {
  seed();
  store.patch('today', { todayIndex: 3 });
  store.patch('session', { error: '需要重新登录' });
  assert.equal(store.slices.today.peek().todayIndex, 3);
  assert.ok(!('ui' in store) && !('state' in store), '旧版兼容层已删除');

  store.resetSession();
  const fresh = store.createInitialState();
  for (const name of ['shell', 'today', 'onboarding', 'follow', 'signals', 'me', 'settings']) {
    assert.deepEqual(store.slices[name].peek(), fresh[name], name);
  }
  assert.equal(server().bootstrapped, false);
  assert.equal(store.slices.session.peek().error, '需要重新登录');

  const fx = createDemoFixtures();
  assert.equal(store.applyServerState({ state: fx.state }), true);
  assert.equal(server().bootstrapped, true);
  assert.equal(server().today.cards.length, fx.state.today.cards.length);
  assert.equal(store.applyServerState({ ok: true }), false, '不是整份 state 的返回值不吃');
});

test('空状态文案：没连模型时引导去配置', () => {
  const s = describeEmptyState({ run: null, llm: { live: false } }, {}, { scope: 'signals' });
  assert.equal(s.kind, 'idle');
  assert.deepEqual(s.actions[0], { label: '去配置模型', action: 'open-settings-tab', tab: 'models', primary: true });
});

/* ---------- 跟进 ---------- */

const renderFollow = (tab) => {
  store.patch('follow', { followTab: tab });
  return renderToString(html`<${FollowPage} />`);
};
const renderFollowDialogs = () => renderToString(html`<${FollowDialogs} />`);

test('跟进·在试：周历（本周、跨周虚线边、已排时间）+ 活页（步骤、算成立 / 止损线、随手记、结算）', () => {
  const fx = seed();
  const out = renderFollow('trials');
  assert.match(out, /role="tablist"[^>]*aria-label="跟进分类"/);
  assert.ok(out.includes('拍过的板，小念替你') && out.includes('今天有'));
  for (const text of ['在试', '在等', '战绩', 'TRYING']) assert.ok(out.includes(text), `页签缺少「${text}」`);
  // 周历：演示的今天是 11-27（周五），本周 11-23 起；mcp 跨到下周，播客从上周开始
  for (const text of ['11 月 23 日 – 29 日', '本周', '已排', '还余', '今天验收', '30 日验收 →', '← 21 日起']) {
    assert.ok(out.includes(text), `周历缺少「${text}」`);
  }
  assert.match(out, /class="fl-bar[^"]*cont-r/);
  assert.match(out, /class="fl-bar[^"]*is-due[^"]*cont-l/);
  assert.match(out, /aria-label="只看 11-27 那天在做的"/);
  // 活页：步骤全摊开，规则、随手记、三面页签都在
  for (const text of ['桌面文件与会议纪要语义索引本地 MCP 工具', '2 / 4', '让 2 位同事试用自然语言提问找出上周遗留风险', '整理耗时对比与准确率录屏汇报',
    '算成立', '止损线', 'PDF 扫描件解析偏慢', '记一句进展或卡点，回车记进展', '进展', '当初为什么', '开工指令', '还剩 3 天', '停掉', '成了',
    '试满 7 天 · 该验收了', '再试几天', '本周在试']) {
    assert.ok(out.includes(text), `在试缺少「${text}」`);
  }
  assert.match(out, /role="tablist"[^>]*aria-label="《桌面文件与会议纪要语义索引本地 MCP 工具》的三面"/);
  assert.doesNotMatch(out, /style="/);
  assert.equal(fx.state.follow.trials[0].notes[0].at > fx.state.follow.trials[0].notes[1].at, true, '日志最新的在前');
});

test('跟进·在试：翻到过往周看收尾的事，点日期 / 横条就是筛选', () => {
  seed();
  store.patch('follow', { week: '2026-11-09' });
  const past = renderFollow('trials');
  for (const text of ['11 月 9 日 – 15 日', '回到本周', '这一周做了 2 件 · 成 1 · 止 1', '团队周报自动拆解出跨部门卡点雷达', '全自动小红书图文批量起号脚本', '这一周收尾的事', '15 日收尾', '去「战绩」看复盘']) {
    assert.ok(past.includes(text), `过往周缺少「${text}」`);
  }
  assert.match(past, /class="fl-bar[^"]*is-done[^"]*cont-r/, '跨到下周的已结算横条');
  assert.ok(!past.includes('桌面文件与会议纪要语义索引本地 MCP 工具'), '那一周还没开始的事不出现');

  store.patch('follow', { week: null, calFilter: { type: 'day', day: '2026-11-23' } });
  const day = renderFollow('trials');
  assert.ok(day.includes('那天在做的 · 1 件') && day.includes('看全部'));
  assert.ok(day.includes('把长播客切成 AI 短视频') && !day.includes('id="leaf-trial-mcp-bridge"'));
  assert.match(day, /class="fl-wk has-filter/);

  store.patch('follow', { calFilter: { type: 'item', id: 'trial-mcp-bridge' } });
  const item = renderFollow('trials');
  assert.ok(item.includes('id="leaf-trial-mcp-bridge"') && !item.includes('id="leaf-trial-podcast"'));
  assert.match(item, /class="fl-leaf[^"]*is-flash/);
});

test('跟进·在试：活页三面——当初为什么搬来今日卡的全部信息，开工指令可复制下载', () => {
  const fx = seed();
  const snap = fx.snapshots['trial:trial-mcp-bridge'];
  store.patch('follow', { faces: { 'trial-mcp-bridge': 'why' }, snaps: { 'trial:trial-mcp-bridge': { loading: false, data: snap } } });
  const why = renderFollow('trials');
  for (const text of ['因为', snap.hook, '要投入', snap.suggest ? '它的建议' : '你拍的板', '你的版本', '发生了什么', '为什么是你', '反方意见', '更省的做法']) {
    assert.ok(why.includes(text), `当初为什么缺少「${text}」`);
  }
  store.patch('follow', { faces: { 'trial-mcp-bridge': 'launch' } });
  const launch = renderFollow('trials');
  for (const text of ['一键复制指令', '下载', '.md', '分享长图', '## 分步动作']) assert.ok(launch.includes(text), `开工指令缺少「${text}」`);
  assert.doesNotMatch(launch, /style="/);
});

test('跟进·在试：没有在试的事时用统一空状态说明原因', () => {
  seed();
  store.setServerState({ ...server(), follow: { ...server().follow, trials: [], history: [] }, llm: { live: false } });
  const out = renderFollow('trials');
  assert.match(out, /data-empty-kind="idle"/);
  assert.ok(out.includes('手头还没有在试的事') && out.includes('去今日看看') && out.includes('接上我的模型'));
  assert.ok(!out.includes('大模型'), '空态不提「大模型」这种说法');
});

test('跟进·在等：便签、筛选条、搜索框、种念头入口、当初为什么等', () => {
  seed();
  const out = renderFollow('waits');
  for (const text of ['小念在盯', '我种下的', '随手丢的', '+ 种一个念头', '一个人做一款 3D 叙事独立游戏 Demo', '还差：', '已备 3/5', '租房自带的杂牌智能家居',
    '当初为什么等', '你种下时写的', '改条件', '扫过']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /type="search"[^>]*aria-label="搜念头或条件"/);
  assert.doesNotMatch(out, /style="/);
  store.patch('follow', { waitQuery: '不存在的念头' });
  const empty = renderToString(html`<${FollowPage} />`);
  assert.match(empty, /data-empty-kind="filtered"/);
  assert.ok(empty.includes('没有搜到匹配的念头'));
});

test('跟进·战绩：印谱、汇总、藏书票、勋章、过往记录与可捡回', () => {
  seed();
  const out = renderFollow('ledger');
  for (const text of ['印谱 · 最近五周', '做成作品', '认真拍板', '藏书票', 'EX LIBRIS', '下一件作品的位置', '团队周报自动拆解出跨部门卡点雷达',
    '成就勋章 · 已点亮', '离点亮最近的', '看全部', '只看可捡回', '做成了', '停掉了', '放过了', '捡回来', '生成战绩长图']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /class="fl-mini-seal v-try"/, '印谱里有「试」');
  const recs = followRecords.buildFollowRecords(server());
  assert.ok(recs.some((r) => r.kind === 'win') && recs.some((r) => r.kind === 'stop'), '成了 / 停掉的记录按后端的 kind 归类');
  assert.doesNotMatch(out, /style="/);
  store.patch('follow', { recordOnlyReopen: true });
  const only = renderToString(html`<${FollowPage} />`);
  assert.ok(only.includes('基于浏览器插件的个人网页片段知识图谱') && !only.includes('第 2 天发现平台限流特征明显'));
});

test('跟进·详情弹窗：清单、成立标准、时间线（最新一条可见）、原卡上下文收在详情里', () => {
  const fx = seed();
  store.patch('follow', { detail: { kind: 'trial', id: 'trial-mcp-bridge', loading: false, data: { cardSnapshot: fx.snapshots['trial:trial-mcp-bridge'] } } });
  const out = renderFollowDialogs();
  for (const text of ['算成立：', '止损线：', '阶段节点', '进展记录', 'PDF 扫描件解析偏慢', '卡点', '展开更早 1 条', '开工指令', '成了', '再试几天', '停掉', '当初为什么做这个', '为什么是你']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /<dialog[^>]*class="ui-dialog follow-detail-dialog"/);
  assert.doesNotMatch(out, /style="/);

  store.patch('follow', { detail: { kind: 'wait', id: 'wait-smb-bot', loading: true, data: null } });
  const wait = renderFollowDialogs();
  assert.ok(wait.includes('还在等的条件') && wait.includes('放掉不养了') && wait.includes('已就绪（2）') && wait.includes('正在读取原卡上下文'));
});

test('跟进·弹窗：到期验收、开工指令、勋章、种念头、分享长图', () => {
  seed();
  store.patch('follow', { dueId: 'trial-podcast' });
  const due = renderFollowDialogs();
  assert.ok(due.includes('试了 7 天，结果怎样？') && due.includes('成立标准') && due.includes('没成，停掉'));

  store.patch('follow', { dueId: null, launch: { cardId: 'trial-mcp-bridge', kind: 'trial', loading: false, data: null } });
  const launch = renderFollowDialogs();
  for (const text of ['开工指令', '一键复制指令', '分享长图', '## 分步动作', '完成']) assert.ok(launch.includes(text), `缺少「${text}」`);
  assert.ok(!launch.includes('开始试做'), '已在试的事不再问「放入在试」');
  const card = followActions.findLaunchSourceCard('card-unknown');
  assert.equal(card.title, server().today.cards[0].title);

  store.patch('follow', { launch: null, badgeId: server().follow.achievements[0].id });
  assert.ok(renderFollowDialogs().includes(server().follow.achievements[0].name));

  store.patch('follow', { badgeId: null, wishOpen: true });
  const wish = renderFollowDialogs();
  assert.ok(wish.includes('种一个念头') && wish.includes('还在等的关键积木') && wish.includes('种进「在等」'));
});

/* ---------- 信号 ---------- */

function seedSignals(extra = {}) {
  const fx = seed();
  store.patch('shell', { route: 'signals' });
  store.patch('signals', {
    signalsData: {
      key: 'loaded', loading: false, loadingMore: false,
      items: fx.signals.items, itemsTotal: fx.signals.items.length + 20,
      shifts: fx.signals.shifts, emerging: fx.signals.emerging, cards: fx.signals.cards, shiftCache: {},
    },
    ...extra,
  });
  return fx;
}
const renderSignals = (tab) => {
  store.patch('signals', { signalTab: tab });
  return renderToString(html`<${SignalsPage} />`);
};

test('信号·报头与版面目录：时间范围、信号源入口、四格数字即页签、导语收进小标识', () => {
  seedSignals();
  const out = renderSignals('shifts');
  for (const text of ['THE DAILY SIFT', '每一条都能查', '今天', '近 7 天', '信号源 ', '今天它刷了', '筛出的变化', '写成卡交给你', '预告', '一句话读懂今天', '小念的导语', '金色是留下的']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /role="tablist"[^>]*aria-label="信号筛选阶段"/);
  assert.match(out, /id="signals-tab-shifts"[^>]*aria-selected="true"/);
  assert.match(out, /role="tabpanel" id="signals-panel-shifts"/);
  assert.match(out, /<svg class="sig-sieve"/, '第一格下面是筛子条');
  assert.match(out, /aria-expanded="false" aria-controls="sig-brief-pop"/, '导语默认收起');
  assert.doesNotMatch(out, /style="/);
});

test('信号·变化：头版、另外成卡的、五类杠杆带数量、未成卡写清理由', () => {
  const fx = seedSignals();
  const out = renderSignals('shifts');
  const lead = fx.signals.shifts.find((x) => x.fate === 'card' && x.cardId);
  assert.ok(out.includes('头版') && out.includes(lead.title), '头版是写成卡的那个变化');
  assert.ok(out.includes('写成了你的第 1 张卡') && out.includes('配方 · '));
  assert.ok(out.includes('按“行动的杠杆从哪来”分五栏'));
  assert.match(out, /role="group" aria-label="按行动杠杆分类"/);
  assert.match(out, /全部 <b>\d+<\/b>/);
  assert.match(out, /<button[^>]*class="sig-open"/);
  assert.match(out, /class="sig-kind sig-k-[^"]+ sig-tip" data-tip="/, '类别悬停出一句人话');
  if (fx.signals.shifts.some((x) => x.fate !== 'card')) assert.ok(out.includes('未成卡'));

  const kind = fx.signals.shifts.find((x) => x.kind)?.kind;
  store.patch('signals', { shiftFilter: kind });
  const filtered = renderToString(html`<${SignalsPage} />`);
  assert.ok(filtered.includes(`${kind}版`) && !filtered.includes('头版'), '选了一类就不放头版');
  store.patch('signals', { shiftFilter: '规则', signalsData: { ...store.slices.signals.peek().signalsData, shifts: fx.signals.shifts.filter((x) => x.kind !== '规则') } });
  assert.match(renderToString(html`<${SignalsPage} />`), /data-empty-kind="filtered"/);
  store.patch('signals', { shiftFilter: 'all' });
});

test('信号·变化：没有数据时按原因给空状态与下一步', () => {
  seedSignals();
  store.setServerState({ ...server(), llm: { live: false } });
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, shifts: [] } });
  const out = renderSignals('shifts');
  assert.match(out, /data-empty-kind="idle"/);
  assert.ok(out.includes('去配置模型'));
  const direct = renderToString(html`<${RunEmptyState} scope="signals" />`);
  assert.ok(direct.includes('还没接上你自己的模型'));
});

test('信号·来稿登记簿：去向筛选带数量、搜索框、去向印与人话理由、捞回和加载更多', () => {
  const fx = seedSignals();
  const out = renderSignals('items');
  for (const text of ['归进变化', '和你无关', '分量不够', '别处说过', '去向与理由', '捞回来', '加载更多（已显示 ']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /type="search"[^>]*aria-label="搜标题或来源"/);
  assert.match(out, /class="sig-fate is-(shift|offtopic|weak|dup) sig-tip"/);
  assert.match(out, /class="sig-note-to/, '归进变化的条目直接点到那个变化');
  assert.ok(out.includes(fx.signals.items[0].title));
  const withSummary = fx.signals.items.find((x) => x.summary);
  if (withSummary) {
    store.patch('signals', { openExcerpts: { [withSummary.id]: true } });
    assert.ok(renderToString(html`<${SignalsPage} />`).includes('aria-label="收起摘要"'));
  }
  const skipped = fx.signals.items.find((x) => x.fate !== 'shift');
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, items: [{ ...skipped, rescued: true }] } });
  const rescued = renderToString(html`<${SignalsPage} />`);
  assert.ok(rescued.includes('已捞回 · 明早重筛') && rescued.includes('放回去'));
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, items: [], itemsTotal: 0 }, itemQuery: 'zzz' });
  const empty = renderToString(html`<${SignalsPage} />`);
  assert.match(empty, /data-empty-kind="filtered"/);
  assert.ok(empty.includes('没有符合当前条件的条目'));
  assert.doesNotMatch(empty, /加载更多/);
});

test('信号·略过理由翻成人话、来源拆成出处与作者', () => {
  assert.equal(humanReason('超过今日处理上限（220 条），暂未处理'), '今天排在第 220 条之后，没轮上细看');
  assert.equal(humanReason('来源评分 30，低于 40'), '来源打分 30，没过 40 分线');
  assert.equal(humanReason('今天没排进前 6'), '今天排在第 6 名之后，没轮上');
  assert.equal(humanReason('偏运营技巧'), '偏运营技巧');
  assert.deepEqual(itemOrigin({ source: 'x', from: 'X：某人 (@someone)', sourceName: 'X' }), { src: 'X', by: '@someone' });
  assert.deepEqual(itemOrigin({ source: 'drop', from: '' }), { src: '你丢的', by: '', drop: true });
  assert.deepEqual(splitShift('以前要整队人；现在一个人一晚'), ['要整队人', '一个人一晚']);
  assert.deepEqual(splitShift('没有前后对照'), [null, '没有前后对照']);
});

test('信号·致你的信与下期预告：译、拍板印、还差什么、替我盯着', () => {
  seedSignals();
  const cards = renderSignals('cards');
  assert.ok(cards.includes('封信') && cards.includes('译') && cards.includes('小念建议'));
  assert.ok(/class="sig-seal is-md[^"]*"/.test(cards) || cards.includes('待你拍板'));
  const em = renderSignals('emerging');
  assert.ok(em.includes('下期预告') && em.includes('观察第 3 天') && em.includes('还差：') && em.includes('替我盯着'));
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, emerging: [], cards: [] } });
  assert.ok(renderToString(html`<${SignalsPage} />`).includes('暂时没有需要提前留意的弱苗头'));
  assert.ok(renderSignals('cards').includes('这段时间没有写出新卡'));
});

test('信号·详情侧页：以前 / 现在、配方、依据、底栏动作；预告缺口；历史卡预览', () => {
  const fx = seedSignals();
  const shift = fx.signals.shifts.find((x) => x.cardId) || fx.signals.shifts[0];
  store.patch('signals', { shiftDialogId: shift.id });
  let out = renderToString(html`<${SignalsPage} />`);
  for (const text of ['什么变得可能了', '别人怎么拼出来的', '原始依据', '写成了你的卡']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /<dialog[^>]*class="ui-dialog sig-sheet"/);
  const plain = fx.signals.shifts.find((x) => !x.cardId);
  if (plain) {
    store.patch('signals', { shiftDialogId: plain.id });
    out = renderToString(html`<${SignalsPage} />`);
    assert.ok(out.includes('这条我想看，明天优先') || out.includes('明天先看它'));
  }
  store.patch('signals', { shiftDialogId: null, emergingDialogId: fx.signals.emerging[0].id });
  out = renderToString(html`<${SignalsPage} />`);
  for (const text of ['还缺的那块拼图', '攒到的线索', '替我盯着']) assert.ok(out.includes(text), `缺少「${text}」`);
  store.patch('signals', { emergingDialogId: null, cardPreviewId: fx.signals.cards[0].id });
  out = renderToString(html`<${SignalsPage} />`);
  assert.ok(out.includes('小念当时建议') && out.includes('你的拍板') && out.includes('去「跟进」看记录'));
  assert.doesNotMatch(out, /style="/);
  store.patch('signals', { cardPreviewId: null });
});

/* ---------- 我 ---------- */

function seedMe() {
  const fx = seed();
  store.patch('shell', { route: 'me' });
  return fx;
}
const renderMe = () => renderToString(html`<${MePage} />`);

test('我·页面：我知道 / 还不知道、人设卡、新认识默认收起、目标（五个方向）与牌面（ADR-0019）', () => {
  seedMe();
  store.patch('me', { deckMode: 'auto' });
  const out = renderMe();
  for (const text of ['关于你', '我知道', '还不知道', '「靠 AI 视觉短片做出个人作品」做到什么程度算成？', '说一句',
    '小念眼里的你', '一个想用 AI 亲手把念头做出来的产品人。', '原型派', '展开全部', '认识你的天数', '聊过的次数', '看过你的拍板',
    '这周的新认识', '条待看', '展开', '不想看这个', '对的话记下，不对就划掉',
    '目标', '作品与副业', '靠 AI 视觉短片做出能拿到真实口碑的个人作品', '本职破局', '用可运行原型在公司里推出 2 个 AI 新物种样板', '优先',
    '效率与工具', '先看看', '学新本事', '点一下，30 秒聊三句。', '不知道放哪',
    '你的牌面', '跟小念聊聊更新', '能投入的', '小时 / 周', '够同时开', '在试满了也让我开新的', '每月愿意为尝试花',
    '手里的牌', '+ 一张', '不碰的', '绝不', '尽量不', '本周替你挡掉 22 条', '挡 12', '现实限制', '到哪天？', '+ 加一条', '另有 1 条只对某一件事生效']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  for (const old of ['懂你', '七个方向', '把握', '圈越满']) assert.ok(!out.includes(old), `不该再有「${old}」`);
  assert.ok(out.indexOf('小念眼里的你') < out.indexOf('作品与副业') && out.indexOf('作品与副业') < out.indexOf('你的牌面'), '三块的次序');
  assert.match(out, /class="me-ref[^"]*" data-ref-index="0"/);
  assert.match(out, /class="me-deck-peek"/, '有新认识时默认收起成一行');
  assert.doesNotMatch(out, /me-kcard/);
  assert.doesNotMatch(out, /me-p-mark/, '人设卡不放 logo');
  assert.equal((out.match(/class="me-day[ "]/g) || []).length, 7, '能投入的按一周七天拆');
  assert.match(out, /aria-label="改「8 年互联网产品与技术架构判断力」"/, '手里的牌点字就地改');
  assert.match(out, /aria-label="删掉「纯信息差搬运 \/ 矩阵洗稿起号」"/);
  assert.doesNotMatch(out, />改</, '不再有单独的「改」按钮');
  assert.doesNotMatch(out, /style="/);
});

test('我·人设卡：没让小念写过时按记忆拼一段并提示重写；过时会提醒；记忆空着是白纸', () => {
  seedMe();
  const me = server().me;
  store.setServerState({ ...server(), me: { ...me, portrait: null } });
  const fallback = renderMe();
  assert.ok(fallback.includes('做了 8 年互联网产品，现在负责核心产品与创新探索。'), '有背景就用第一条背景当标题');
  assert.ok(fallback.includes('按你的记忆拼的') && fallback.includes('让小念写成一段话'));
  assert.ok(fallback.includes('正在推进「用可运行原型在公司里推出 2 个 AI 新物种样板」，到了做验证这一步。'));
  assert.equal(fallback.split('做了 8 年互联网产品，现在负责核心产品与创新探索。').length - 1, 1, '标题那句不在下面重复');
  store.setServerState({ ...server(), me: { ...me, portrait: { ...me.portrait, stale: true } } });
  assert.ok(renderMe().includes('你的记忆有了变化，这一段可能过时了'));
  store.patch('me', { deckMode: 'auto' });
  store.setServerState({ ...server(), me: { ...me, portrait: null, pendingDiscoveries: [], memory: { ...me.memory, intents: [], facts: [] } } });
  const blank = renderMe();
  assert.ok(blank.includes('还是一张白纸。') && blank.includes('在下面的「目标」里和小念聊一个方向'));
  assert.ok(blank.includes('快速认识') && blank.includes('聊三句 · 作品与副业') && blank.includes('你想自己做出点什么？'), '记忆空着时卡组展开，五个方向各问一句');
  assert.match(blank, /class="me-kcard pos-0/);
});

test('我·新认识卡组：展开、不看时人设卡上留提醒、没有新认识就整块不显示', () => {
  seedMe();
  store.patch('me', { deckMode: 'open' });
  const open = renderMe();
  for (const text of ['1 / ', '收起', '从你的拍板里看出来的', '对，记下', '不太对', '跳过', '记下后', '加进「你的牌面 · 不碰的」']) assert.ok(open.includes(text), `缺少「${text}」`);
  assert.match(open, /class="me-kcard pos-0 is-disc"/);
  store.patch('me', { deckMode: 'hidden' });
  const hidden = renderMe();
  assert.doesNotMatch(hidden, /这周的新认识/);
  assert.match(hidden, /class="me-newchip"/);
  assert.ok(hidden.includes('2 条新认识'));
  store.patch('me', { deckMode: 'open', deckEnd: 'done' });
  assert.ok(renderMe().includes('这一轮认识完了'));
  store.patch('me', { deckEnd: 'gone' });
  assert.doesNotMatch(renderMe(), /me-deck-sec/);
  store.patch('me', { deckEnd: null, deckMode: 'auto' });
  const me = server().me;
  store.setServerState({
    ...server(),
    me: { ...me, pendingDiscoveries: [], conditions: { ...me.conditions, invest: { hoursPerWeek: null, budgetPerMonth: null } },
      memory: { ...me.memory, facts: me.memory.facts.filter((f) => f.kind === 'background') } },
  });
  const empty = renderMe();
  assert.doesNotMatch(empty, /me-deck-sec|这周的新认识/, '没有新认识就不显示');
  assert.ok(empty.includes('还没填。说个大概的每周小时数') && empty.includes('写下不想碰的'));
  assert.doesNotMatch(empty, /style="/);
});

test('我·牌面：自己拆过的一周按天显示，允许超出上限时勾上', () => {
  seedMe();
  const me = server().me;
  store.setServerState({ ...server(), me: { ...me, conditions: { ...me.conditions, invest: { hoursPerWeek: 9, budgetPerMonth: 0, days: [0, 2, 0, 2, 0, 5, 0], allowOverCap: true } } } });
  const out = renderMe();
  assert.ok(out.includes('按你拆的来') && out.includes('改回自动分'));
  assert.ok(out.includes('周六 5 小时'));
  assert.match(out, /<input type="checkbox" checked/);
});

test('我·面板：点方向在右侧打开这个方向里的事，直接在卡上改；聊天在同一个位置打开', () => {
  seedMe();
  store.patch('me', { drawer: { mode: 'dir', dirId: 'career' } });
  const detail = renderToString(html`<${MeDrawer} />`);
  for (const text of ['本职破局', '聊聊这个方向', '用可运行原型在公司里推出 2 个 AI 新物种样板', '优先', '取消优先', '最近进展', '周报卡点雷达 #NIAN-009 获产品线认可', '去跟进看看',
    '卡在', '第二个样板还没找到合适的业务切口', '怎么算成', '给谁', '公司产品线负责人', '只对这件事', '不拿公司真实客户数据做演示',
    '小念会怎么找 · 2 个角度', '+ 再写一件']) assert.ok(detail.includes(text), `缺少「${text}」`);
  assert.match(detail, /class="me-drawer" role="dialog"/);
  assert.doesNotMatch(detail, /style="/);

  store.patch('me', { drawer: { mode: 'dir', dirId: 'works', focusId: 'i2', field: 'success' } });
  const focused = renderToString(html`<${MeDrawer} />`);
  assert.match(focused, /class="me-gc is-focus"/, '从「还不知道」或人设卡过来的那件闪一下');
  assert.match(focused, /placeholder="比如：有 3 位前台愿意试用一周"/, '直接打开要补的那一栏');

  store.patch('me', { drawer: null });
  store.patch('memory', { chatOpen: true, ctx: { scene: 'me', direction: 'career' },
    chat: { id: 's1', scene: 'me', direction: 'career', status: 'open', ask: '', options: ['有件重复的活'], draft: [],
      messages: [{ id: 'm1', role: 'assistant', content: '工作里有什么事，你觉得用 AI 能做得完全不一样？' }] } });
  const chat = renderMe();
  assert.ok(chat.includes('从「本职破局」聊起') && chat.includes('工作里有什么事') && chat.includes('有件重复的活'), '和小念的对话挂在「我」页上');
  store.patch('memory', { chatOpen: false, chat: null, ctx: null });
  assert.equal(renderToString(html`<${MeDrawer} />`), '', '没打开就不渲染');
});

/* ---------- 今日 ---------- */

const renderToday = () => renderToString(html`<${TodayPage} />`);
const decideAllCore = (v = 'try') => {
  const cards = server().today.cards.map((c) => (c.slot === 'wild' ? c : { ...c, decision: { v, reason: '', at: '' } }));
  store.setServerState({ ...server(), today: { ...server().today, cards } });
};

test('今日·空态按角色：远程成员不显示扫描，没模型时有一次首轮卡；本机可扫描（ADR-0015/0016）', () => {
  const fx = seed();
  const empty = { ...server(), today: { ...server().today, cards: [] }, run: null };
  store.patch('session', { allowRemote: true, user: { ...fx.user, role: 'member' } });
  store.setServerState({ ...empty, llm: { live: false }, firstRound: { eligible: true, used: false } });
  let out = renderToday();
  assert.ok(out.includes('新账号送你一次：今天的卡，小念请客。') && out.includes('用这次免费写卡') && out.includes('这次不算用掉'));
  assert.ok(out.includes('接上我的模型') && !out.includes('立即扫描今天'));

  store.setServerState({ ...empty, llm: { live: false }, firstRound: { eligible: true, used: true } });
  out = renderToday();
  assert.ok(out.includes('接上你自己的模型，小念每天替你写卡。') && !out.includes('用这次免费写卡') && !out.includes('立即扫描今天'));

  store.setServerState({ ...empty, llm: { live: true }, settings: { ...empty.settings, dailyTime: '07:10' } });
  out = renderToday();
  assert.ok(out.includes('今天的卡会在 07:10 写好。') && out.includes('改写卡时间') && !out.includes('立即扫描今天'));

  store.patch('session', { allowRemote: false });
  out = renderToday();
  assert.ok(out.includes('立即扫描今天'), '本机模式保留手动扫描');
});

test('今日·卡组：紧凑页头、到期一行、页码进度、并排滑卡带 ARIA 标签', () => {
  seed();
  const out = renderToday();
  assert.match(out, /今天 <span class="today-accent">3<\/span> 件值得拍板/);
  assert.ok(out.includes('怎么筛的') && out.includes('替你看了 284 条'));
  assert.ok(!out.includes('等的 1 件有动静'), '「等的事有动静了」只在卡片眉标上说');
  assert.ok(out.includes('你等了 28 天的事有动静了'));
  assert.match(out, /《[^》]+》试了 7 天，结果怎样？/);
  assert.equal(out.match(/class="deck-pi(?: [^"]*)?"/g).length, 4);
  assert.match(out, /class="deck-pi is-current"[^>]*aria-current="step">01</);
  assert.ok(out.includes('No.<b>01</b>') && out.includes('/ 04'));
  assert.equal(out.split('aria-roledescription="卡片"').length - 1, 4);
  assert.ok(out.includes('aria-label="第 1 / 4 张：趁角色一致性插件上线，周末试做 30 秒 3D 样片"'));
  assert.equal(out.split(' inert').length - 1, 3, '只有当前这张可交互');
  for (const text of ['试一下', '再等等', '不做', '先聊两句', '概览', '怎么做', '为什么', '要投入', '怎么算成', '它的建议']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /<em class="today-en" aria-hidden="true">COST<\/em>要投入/, '小标签是「英文小字 + 中文」');
  assert.match(out, /class="today-verdict-btn is-suggested">试一下</, '建议的那个是主按钮');
  assert.match(out, /disabled aria-label="上一张"/);
  assert.ok(!out.includes('做一支 90 秒《山海经》异兽竖屏短片'), '核心卡没拍完前不放出野卡');
  assert.doesNotMatch(out, /style="/);
});

test('今日·翻面「怎么做」「为什么」，改稿高亮', () => {
  seed();
  const id = 'card-awaken-3d';
  todayActions.toggleSection(id, 'how');
  let out = renderToday();
  for (const text of ['你可以这样做', '步骤', '算成立', '止损线', '更省的做法', '原作者是怎么做的', '投入与花费：']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /aria-selected="true"[^>]*>\s*怎么做/);
  todayActions.toggleSection(id, 'why');
  out = renderToday();
  for (const text of ['发生了什么', '什么变得可能了', '为什么是你', '反方意见', '开源角色一致性锁定插件发布 v1.0']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(!out.includes('你可以这样做'), '一次只展示一面');

  todayActions.setCardFace(id, 'overview');
  store.patch('today', { refineSessions: { [id]: { messages: [], draftPatch: { cost: '半天 · ¥0' }, round: 1 } } });
  assert.match(renderToday(), /class="today-metric-v diff-mark">半天 · ¥0/);
});

test('今日·拍板后：印章、理由、改主意；核心卡拍完放出野卡和收尾页', () => {
  seed();
  decideAllCore('wait');
  store.patch('today', { freshStampId: 'card-awaken-3d' });
  const deck = today.getTodayDeck(server());
  assert.equal(deck.coreAllDecided, true);
  assert.deepEqual(deck.slides.map((s) => s.type), ['card', 'card', 'card', 'card', 'card', 'closing']);
  const out = renderToday();
  assert.match(out, /class="stamp stamp-in" role="img" aria-label="已拍板：再等等"/);
  for (const text of ['已拍板：再等等', '好，继续替你盯着，有新动静再叫你。', '留一句理由（可以跳过）', '证据还不够', '改主意', '今天的 4 件事拍完了。', '三张拍完了。还有一张野的', '不看了', '做一支 90 秒《山海经》异兽竖屏短片', '收尾', '去看跟进 →', '前几天没拍的（1 件）', '用本地 Whisper + Claude']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.ok(out.includes('aria-label="第 6 / 6 张：收尾页"'));
  assert.match(out, /class="today-mini-seal v-wait"[^>]*>等</, '收尾页逐件回顾今天怎么拍的');
  assert.doesNotMatch(out, /style="/);
});

test('今日·卡组纯函数：野卡强制放出、自动翻页找下一张、角标与切口', () => {
  const fx = seed();
  const forced = today.getTodayDeck(fx.state, { wildForceOpen: true });
  assert.equal(forced.slides.length, 5);
  assert.equal(forced.slides.at(-1).card.slot, 'wild');
  assert.equal(today.pendingTodayCount(fx.state), 4);

  const slides = today.getTodayDeck(fx.state).slides;
  const decided = slides.map((s, i) => (i <= 1 ? { ...s, card: { ...s.card, decision: { v: 'try' } } } : s));
  assert.equal(today.nextUndecidedIndex(decided, 1), 2);
  assert.equal(today.nextUndecidedIndex(decided.map((s) => ({ ...s, card: { ...s.card, decision: { v: 'try' } } })), 1), -1);

  assert.equal(today.getRefineCapsules({ weeklyHours: 3.5 })[0].label, '压到 1 小时最小验证');
  assert.equal(today.getRefineCapsules({ weeklyHours: 8 })[0].label, '砍到周末 4 小时');
  assert.equal(today.formatDuration(95_000), '1 分 35 秒');
  assert.equal(today.formatTodayShortDate('2026-11-27'), '11 月 27 日 · 周五');
});

test('今日·没有卡时按原因给页头与下一步：扫描中 / 跑失败 / 没连模型 / 确实没有', () => {
  seed();
  const empty = { ...server(), today: { ...server().today, cards: [], dueTrials: [], scannedCount: 120 }, follow: { ...server().follow, trials: [] } };
  const head = (s, ui = {}) => today.describeTodayHead(s, ui);
  assert.equal(head(empty, { runningNow: true }).lead, '正在按你的情况写今天的卡…');
  assert.equal(head({ ...empty, run: { stage: 'failed', error: '超时' } }).lead, '今天看了 120 条，整理时卡住了。');
  assert.equal(head({ ...empty, llm: { live: false } }).lead, '接上你自己的模型，小念每天替你写卡。');
  assert.equal(head(empty).lead, '今天替你看了 120 条，没有直接打中你的事。');

  store.setServerState({ ...empty, llm: { live: false }, run: { stage: 'failed', error: '超时' } });
  let out = renderToday();
  for (const text of ['上次运行未完成：超时', '重试一次', '接上我的模型', '去信号页看看']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(!out.includes('立即扫描今天'), '跑失败时只给「重试一次」');
  assert.ok(!out.includes('deck-track'));

  // 扫描中、还没有卡：整块换成扫描进度纸（三步 + 已看条数 + 信源清单），不再叠横幅和空卡
  store.setServerState({ ...empty, run: { stage: 'sifting', scanned: 120, startedAt: '2026-11-27T00:00:00Z' } });
  out = renderToday();
  for (const text of ['正在替你翻今天的信源…', '抓取', '筛选', '写卡', '条信号已经过眼', '刷新状态', '先去看原始信号 →']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /class="scan-step is-on" aria-current="step"><span class="scan-step-dot">2</);
  assert.ok(!out.includes('小念正在扫描并整理今天的信号'), '扫描态不再叠横幅');
  assert.ok(!out.includes('立即扫描今天'), '扫描态不再叠空卡');
  assert.doesNotMatch(out, /style="/);
});

test('今日·在试满了：没卡时给三条路（加时间 / 换掉一个 / 照样开），允许超出后不再拦', () => {
  seed();
  const trials = Array.from({ length: 3 }, (_, i) => ({ id: `t${i}`, title: `在试 ${i}`, weeklyHours: 3 }));
  const full = {
    ...server(),
    today: { ...server().today, cards: [], dueTrials: [], scannedCount: 80, emptyNote: '今天没有够格的变化。' },
    follow: { ...server().follow, trials, slots: { ...server().follow.slots, maxSlots: 3 } },
    me: { ...server().me, conditions: { ...server().me.conditions, invest: { hoursPerWeek: 8, budgetPerMonth: 0 } } },
  };
  store.setServerState(full);
  const out = renderToday();
  for (const text of ['这周在试的 3/3 个都占着', '每周加 2 小时', '现在 8 小时', '换掉一个在试', '照样开', '立即扫描今天']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /href="#\/follow"/);
  store.setServerState({ ...full, me: { ...full.me, conditions: { ...full.me.conditions, invest: { hoursPerWeek: 8, budgetPerMonth: 0, allowOverCap: true } } } });
  assert.ok(!renderToday().includes('每周加 2 小时'), '允许超出上限后不再提示');
});

test('今日·「先聊两句」对话栏：预览、快捷切口、消息与定稿；没连模型时锁住输入', () => {
  seed();
  const id = 'card-device-proto';
  assert.equal(renderToString(html`<${RefinePane} />`), '', '没打开时不渲染');
  store.patch('today', {
    todayRefineId: id,
    refineSessions: { [id]: { round: 1, draftPatch: { yours: '只做一台设备的 60 秒演示' }, messages: [{ role: 'user', content: '再小一点' }, { role: 'assistant', content: '压成一台设备试试。' }] } },
  });
  let out = renderToString(html`<${RefinePane} />`);
  for (const text of ['先聊两句', '用一晚做个『一句话控两台设备』录屏 Demo', '改完的样子', '只做一台设备的 60 秒演示', '再小一点', '压成一台设备试试。', '压到 1 小时最小验证', '换个切口', '泼泼冷水', '就这么定']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /class="chat-preview-v diff-mark"/);
  assert.match(out, /type="submit" aria-label="发送"/);
  assert.doesNotMatch(out, /style="/);
  assert.match(renderToday(), /class="today-refine-btn is-active"/, '卡片上的「先聊两句」显示为开着');

  store.setServerState({ ...server(), llm: { live: false } });
  out = renderToString(html`<${RefinePane} />`);
  assert.ok(out.includes('「先聊两句」要用你自己的模型'));
  assert.match(out, /class="chat-input"[^>]*disabled/);
});

/* ---------- 首次建档 ---------- */

test('首次建档：只缺投入时间时直接到补全页，否则三步表单（没有记忆的旧数据）', () => {
  seed();
  const { memory, ...legacyMe } = server().me;
  store.setServerState({ ...server(), me: legacyMe, profileReady: false, profileMissing: ['hours'], profile: { goals: ['做出小游戏'] } });
  let out = renderToString(html`<${OnboardingPage} />`);
  for (const text of ['还差一步：每周大概能投入多少时间？', '（做出小游戏）', '每周能腾出几小时', '好了，进入今日']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(renderToday().includes('还差一步'), '今日页没建档时显示建档');

  store.setServerState({ ...server(), profileMissing: ['direction', 'hours'] });
  out = renderToString(html`<${OnboardingPage} />`);
  assert.ok(out.includes('首次认识 · 第 1 / 3 步') && out.includes('先选 1–3 个你最想推进的方向'));
  assert.match(out, /class="ob-dim-chip active" aria-pressed="true"/);
  assert.ok(out.includes('已选 '));
  assert.doesNotMatch(out, /style="/);

  onboarding.toggleDim('career');
  const dims = onboarding.onboardingValues(server()).dims;
  onboarding.goStep(2);
  out = renderToString(html`<${OnboardingPage} />`);
  for (const text of ['告诉小念你的现实边界', '每月尝试预算（¥）', '明确不做的事（分号隔开）', '上一步']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.doesNotMatch(out, /style="/);

  onboarding.saveBounds({ hours: '5', budget: '100', haveText: '会剪辑', wontText: '', limitsText: '' });
  out = renderToString(html`<${OnboardingPage} />`);
  assert.ok(out.includes('每天几点写好今天的卡') && out.includes('type="time"'));
  assert.ok(out.includes('每周约 5 小时 · 每月 ¥100 以内'));
  assert.ok(out.includes(dims.map((d) => ({ career: '职业', interest: '兴趣' }[d] || d)).filter(Boolean)[0]));
  assert.ok(out.includes('完成建档，进入今日'));
});

/* ---------- 登录 ---------- */

test('登录屏：登录 / 注册两种表单、错误提示、关闭注册时不给入口', () => {
  seed();
  store.patch('session', { authenticated: false, mode: 'login', registrationOpen: true, error: '账号或密码不对' });
  let out = renderToString(html`<${AuthView} />`);
  for (const text of ['登录 Nian', '账号名 / 邮箱', 'autocomplete="current-password"', '在这个设备上保持登录（30 天）', '注册账号']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /class="auth-error" role="alert">账号或密码不对/);
  assert.doesNotMatch(out, /style="/);

  store.patch('session', { mode: 'register', error: '', submitting: true });
  out = renderToString(html`<${AuthView} />`);
  for (const text of ['注册 Nian', '怎么称呼你（可选）', 'autocomplete="new-password"', '正在注册…', '已有账号？返回登录']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /aria-busy="true"/);

  store.patch('session', { mode: 'register', registrationOpen: false, submitting: false });
  out = renderToString(html`<${AuthView} />`);
  assert.ok(out.includes('登录 Nian') && !out.includes('注册账号'), '关闭注册时退回登录');
});

/* ---------- 外壳与「丢给小念」 ---------- */

test('外壳：导航当前项带 aria-current、角标、账号菜单（设置收进菜单）；对话栏随「先聊两句」打开', () => {
  seed();
  store.patch('shell', { route: 'today' });
  let out = renderToString(html`<${Shell} />`);
  assert.match(out, /class="nav-item active" href="#\/today" aria-current="page"/);
  assert.match(out, /class="mobile-tab active" href="#\/today" aria-current="page"/);
  assert.equal(out.split('aria-current="page"').length - 1, 2);
  assert.match(out, /class="nav-badge"[^>]*>4</);
  for (const text of ['丢给小念', '演示用户 的账号菜单', '管理员', '今日', '跟进', '信号', '我']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(!out.includes('chat-open'));
  assert.doesNotMatch(out, /style="/);

  store.patch('today', { todayRefineId: 'card-device-proto' });
  out = renderToString(html`<${Shell} />`);
  assert.match(out, /class="shell chat-open"/);
  assert.ok(out.includes('改完的样子'));

  store.patch('shell', { route: 'signals' });
  out = renderToString(html`<${Shell} />`);
  assert.match(out, /class="shell is-sig-route"/);
  assert.match(out, /href="#\/signals" aria-current="page"/);
});

test('丢给小念：弹窗用原生 dialog，含说明、输入框和两个去处', () => {
  seed();
  assert.doesNotMatch(renderToString(html`<${DropDialog} />`), /丢进去/);
  store.patch('shell', { dropOpen: true });
  const out = renderToString(html`<${DropDialog} />`);
  assert.match(out, /<dialog[^>]*class="ui-dialog is-narrow"/);
  for (const text of ['丢给小念', '刷到一条线索', '明早优先评估', '放进明天早上的筛选', '放进「在等」', '替你守着条件', '丢进去', '取消']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /type="radio" name="dest" value="daily" checked/);
  assert.doesNotMatch(out, /style="/);
});

test('信号源 v3：站长看到审核页签和 X 桥中断横幅（含自建 RSSHub 步骤），成员只看到我的申请和灰度提示', () => {
  const fx = seed();
  const view = (canManage) => ({
    canManage, bridges: { x: { via: 'fxtwitter', ok: false, since: new Date(Date.now() - 3600e3).toISOString(), error: 'fxtwitter 不可用（404）' } },
    requests: { pending: canManage ? 1 : 0, mine: canManage ? [] : [{ id: 'r1', kind: 'rss', name: 'n.example', raw: 'https://n.example/feed', status: 'rejected', reason: '更新太少', at: new Date().toISOString() }],
      review: canManage ? [{ id: 'r2', who: '小李', kind: 'x-account', name: '@someone', raw: '@someone', why: '常发小工具', status: 'pending', at: new Date().toISOString(), preview: { lines: [{ tone: 'ok', text: '试抓：读到 3 条' }] } }] : [] },
    catalog: { total: 395, enabled: 2 },
  });
  const sources = [...fx.state.sources, { id: 'x1', kind: 'x-account', name: '@karpathy', on: true, public: true, origin: 'admin', watch: 3, spark: [1, 0, 2, 0, 1, 0, 3], scanned: 7, picked: 1, removable: true,
    funnel: { got: 20, rt: 6, reply: 9, old: 3, keep: 2, via: 'fxtwitter' } }];
  store.setServerState({ ...fx.state, sources, sourcesView: view(true) });
  let out = renderTab('sources');
  for (const text of ['审核', 'X 账号今天抓不到', '自建 RSSHub', 'NIAN_X_BRIDGE=rsshub', '再试一次', '「@karpathy」的更多操作', '395']) assert.ok(out.includes(text), `站长缺少「${text}」`);
  assert.match(out, /sp-cnt is-hot[^>]*>1</);
  store.patch('settings', { sourcesTab: 'req' });
  out = renderTab('sources');
  for (const text of ['待审核', '小李', '常发小工具', '试抓：读到 3 条', '通过，加入公共池', 'AI 预审']) assert.ok(out.includes(text), `审核页缺少「${text}」`);

  store.setServerState({ ...fx.state, sources: sources.map((s) => ({ ...s, removable: false })), sourcesView: view(false) });
  out = renderTab('sources');
  for (const text of ['我的申请', 'n.example', '没通过', '原因：更新太少', '站长已收到提醒']) assert.ok(out.includes(text), `成员缺少「${text}」`);
  assert.ok(!out.includes('NIAN_X_BRIDGE'), '成员看不到部署步骤');
  assert.ok(!out.includes('通过，加入公共池'));
  store.patch('settings', { sourcesTab: 'pool' });
  const labels = (src) => rowMenu(src).map((m) => m.label);
  assert.deepEqual(labels({ id: 'x1', public: true, removable: false }), ['测试一下'], '成员的公共源只能测试');
  assert.deepEqual(labels({ id: 'x1', public: true, removable: true }), ['测试一下', '移出公共池']);
  assert.deepEqual(labels({ id: 'p1', public: false, removable: true }), ['测试一下', '删除这个订阅']);
});

test('信号源 v3.1：今早这一轮漏斗、看了/用上/进卡、已在池里的申请、设置导航待审角标', () => {
  const fx = seed();
  const day = fx.state.day;
  const sources = [{ id: 'x1', kind: 'x-account', name: '@karpathy', on: true, public: true, origin: 'admin', watch: 3, spark: [1, 0, 2, 0, 1, 0, 3], scanned: 70, used: 9, cards: 2, picked: 2, removable: true }];
  const sourcesView = {
    canManage: true, bridges: { x: { via: 'fxtwitter', ok: true } },
    requests: { pending: 2, mine: [], review: [{ id: 'r1', who: '阿青', kind: 'x-account', name: '@karpathy', raw: '@karpathy', status: 'pending', inPool: true, at: new Date().toISOString(), preview: { lines: [] } }] },
    catalog: { total: 395, enabled: 2 },
    round: { day, at: `${day}T07:38:00+08:00`, fetched: 1872, deduped: 1204, shifts: 86, cards: 4 },
  };
  store.setServerState({ ...fx.state, sources, sourcesView });
  let out = renderTab('sources');
  for (const text of ['今早', '这一轮', '1,872', '1,204', '去重后', '筛进变化', '张卡', '用上 <b>9</b>', '进卡 <b>2</b>']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /settings-menu-badge[^>]*>2</);
  store.patch('settings', { sourcesTab: 'req' });
  out = renderTab('sources');
  for (const text of ['通过（已在池里）', '已经在公共池里']) assert.ok(out.includes(text), `缺少「${text}」`);
  store.patch('settings', { sourcesTab: 'pool' });

  store.setServerState({ ...fx.state, sources, sourcesView: { ...sourcesView, round: null } });
  out = renderTab('sources');
  assert.ok(out.includes('近 7 天') && out.includes('次进卡'), '没有 round 时退回近 7 天');
  assert.doesNotMatch(out, /style="/);
});

test('丢给小念 v3.1：没贴链接时列出最近丢的，读到全文的标「全文」', () => {
  const fx = seed();
  store.setServerState({ ...fx.state, drops: [
    { id: 'd1', text: 'https://mp.weixin.qq.com/s/x', title: 'Agent 记忆的三种做法', quality: 'full', chars: 5956, dest: 'daily', status: 'new', at: new Date().toISOString() },
    { id: 'd2', text: '一个念头', title: null, quality: null, dest: 'daily', status: '读完了，没有写成卡：太泛', at: new Date().toISOString() },
  ] });
  store.patch('shell', { dropOpen: true });
  const out = renderToString(html`<${DropDialog} />`);
  for (const text of ['最近丢的', 'Agent 记忆的三种做法', '全文', '念头', '等明早筛选', '读完了，没有写成卡：太泛']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.doesNotMatch(out, /style="/);
});

test('丢给小念 v3：成员贴链接时提示灰度并禁止提交；纯念头照常', () => {
  seed();
  store.patch('session', { user: { id: 'm', role: 'member' } });
  store.patch('shell', { dropOpen: true });
  const out = renderToString(html`<${DropDialog} />`);
  assert.ok(out.includes('贴一段你看到的话'));
  assert.ok(!out.includes('链接读取在灰度中'), '没贴链接时不提示');
});

test('无账号模式：默认今日/跟进/我清晰展示示例，点击弹示例预览弹窗，信号只开两格、设置只露三项', () => {
  const fx = seed();
  store.patch('session', { checked: true, authenticated: false, user: null, authDialogOpen: false, authPrompt: '', guestPreviewModal: null });
  store.patch('shell', { route: 'today' });

  const shellOut = renderToString(html`<${Shell} />`);
  for (const text of ['未登录', '去登录', '登录', 'guest-preview-guard', '趁角色一致性插件上线']) {
    assert.ok(shellOut.includes(text), `未登录外壳/今日缺少「${text}」`);
  }
  assert.doesNotMatch(shellOut, /class="nav-badge"/);
  assert.doesNotMatch(shellOut, /style="/);

  const followOut = renderToString(html`<${FollowPage} />`);
  for (const text of ['guest-preview-guard', '在试', '在等', '战绩']) assert.ok(followOut.includes(text), `未登录跟进缺少「${text}」`);
  assert.doesNotMatch(followOut, /style="/);

  const meOut = renderToString(html`<${MePage} />`);
  for (const text of ['guest-preview-guard', '关于你', '小念眼里的你', '目标', '作品与副业', '你的牌面']) assert.ok(meOut.includes(text), `未登录我缺少「${text}」`);
  assert.doesNotMatch(meOut, /style="/);

  store.patch('session', {
    guestPreviewModal: {
      eyebrow: '示例预览',
      title: '登录后，每天为你筛出 ≤3 张决定卡',
      desc: '小念会结合你的方向与精力边界，每天为你挑出 1–3 件最值得拍板的事。',
      ctaLabel: '登录 / 注册，开启我的今日',
      secondaryLabel: '先看今天的公共信号 →',
      secondaryHref: '#/signals',
    },
  });
  const previewOut = renderToString(html`<${GuestPreviewDialog} />`);
  assert.match(previewOut, /<dialog[^>]*class="ui-dialog guest-preview-dialog is-narrow"/);
  for (const text of ['示例预览', '登录后，每天为你筛出 ≤3 张决定卡', '登录 / 注册，开启我的今日', '先看今天的公共信号 →']) {
    assert.ok(previewOut.includes(text), `示例预览弹窗缺少「${text}」`);
  }
  assert.doesNotMatch(previewOut, /style="/);
  store.patch('session', { guestPreviewModal: null });

  store.patch('signals', { signalTab: 'shifts', signalsData: { ...store.slices.signals.peek().signalsData, shifts: fx.signals.shifts } });
  let sigOut = renderToString(html`<${SignalsPage} />`);
  for (const text of ['公共信号源', '今天它刷了', '筛出的变化', '配方 · ', '登录后可见']) assert.ok(sigOut.includes(text), `未登录信号缺少「${text}」`);
  assert.match(sigOut, /sig-toc-n">—/);
  assert.doesNotMatch(sigOut, /未成卡/, '未登录不提「没写成你的卡」');

  store.patch('signals', { signalTab: 'cards' });
  sigOut = renderToString(html`<${SignalsPage} />`);
  assert.ok(sigOut.includes('登录后查看写成给你的卡'));

  store.patch('signals', { signalTab: 'emerging' });
  sigOut = renderToString(html`<${SignalsPage} />`);
  assert.ok(sigOut.includes('登录后查看下期预告'));

  store.patch('settings', { open: true, tab: 'appearance' });
  let setOut = renderToString(html`<${SettingsDialog} />`);
  for (const text of ['外观与主题', '公共信号源', '登录账号']) assert.ok(setOut.includes(text), `未登录设置缺少「${text}」`);
  for (const hidden of ['模型连接', '写卡与推送', '数据与隐私']) assert.ok(!setOut.includes(hidden), `未登录设置不应露出「${hidden}」`);

  store.patch('settings', { open: true, tab: 'sources' });
  setOut = renderToString(html`<${SettingsDialog} />`);
  assert.ok(setOut.includes('登录管理信源'));
  assert.ok(!setOut.includes('导入 OPML'));

  store.patch('settings', { open: true, tab: 'account' });
  setOut = renderToString(html`<${SettingsDialog} />`);
  assert.ok(setOut.includes('登录或注册账号'));

  store.patch('session', { authDialogOpen: true, authPrompt: '登录后可捞回略过的条目' });
  const authOut = renderToString(html`<${AuthDialog} />`);
  assert.match(authOut, /<dialog[^>]*class="ui-dialog auth-dialog is-narrow"/);
  assert.ok(authOut.includes('登录后可捞回略过的条目'));
  assert.doesNotMatch(authOut, /style="/);
});

test('今日·只有野卡：没有主卡和叫醒卡时野卡直接露出，页头说明离你最近（ADR-0002，记忆重设计 P0）', () => {
  seed();
  const base = server();
  const wild = { ...(base.today.cards.find((c) => c.slot === 'wild') || base.today.cards[0]), slot: 'wild', decision: null, verdict: null };
  const s = { ...base, today: { ...base.today, cards: [wild] } };
  const deck = today.getTodayDeck(s);
  assert.equal(deck.wildOnly, true);
  assert.equal(deck.slides.length, 1);
  assert.equal(today.pendingTodayCount({ ...s, profileReady: true }), 1);
  assert.equal(today.describeTodayHead(s).lead, '你盯的方向今天没有直接新进展，这张离你最近。');
});

test('今日·空卡日列出最接近的几条与一个问题；首轮不可用给原因（记忆重设计 P0）', () => {
  seed();
  const base = server();
  store.setServerState({ ...base, llm: { live: true }, run: { stage: 'done', finishedAt: '2026-11-27T01:00:00Z' },
    today: { ...base.today, cards: [], nearMisses: [{ shiftId: 's1', title: '某大厂发布医疗大模型', reason: '要机构资质，碰了底线' }] } });
  const out = renderToday();
  assert.ok(out.includes('离入选最近的几条') && out.includes('某大厂发布医疗大模型') && out.includes('要机构资质，碰了底线'));
  assert.ok(out.includes('今天没挑到，可能是我还不知道：「靠 AI 视觉短片做出个人作品」做到什么程度算成？') && out.includes('说一句'));
  const { memory, ...legacyMe } = base.me;
  store.setServerState({ ...server(), me: legacyMe });
  assert.ok(renderToday().includes('去「我」说一句'), '没有记忆时去「我」');
  assert.equal(today.firstRoundNote({ eligible: false, reason: 'degraded_public' }).includes('明天再来'), true);
  assert.equal(today.firstRoundNote({ eligible: true, reason: 'ok' }), '');
});

const MEMORY_FIXTURE = {
  intents: [{ id: 'i1', text: '想做个医疗产品', stage: '找切口', audience: null, blocker: '不知道从哪个场景切入', waitingFor: null,
    tags: ['works'], lenses: [{ text: '语音转写成病历', weight: 1 }, { text: '被冷冻的镜头', weight: 0.1 }], state: 'active', sourceType: 'said' }],
  facts: [
    { id: 'f1', kind: 'card', text: '会用 Claude Code', strength: 'desc', sourceType: 'said', state: 'active' },
    { id: 'f2', kind: 'bottom_line', text: '不碰需要医疗器械资质的东西', strength: 'hard', sourceType: 'said', state: 'active' },
    { id: 'f3', kind: 'stage_limit', text: '我不会写代码', strength: 'soft', capability: true, sourceType: 'said', state: 'active' },
    { id: 'f4', kind: 'preference', text: '以前的偏好', strength: 'soft', sourceType: 'inferred', state: 'retired' },
  ],
  directions: [],
  know: { known: ['你想做个医疗产品', '会用 Claude Code'], gap: { key: 'audience', intentId: 'i1', question: '你做这个，最想先帮谁？' } },
  revisions: [{ id: 'r1', objectType: 'fact', objectId: 'f1', op: 'add', summary: '记下：会用 Claude Code', sourceType: 'said', createdAt: '2026-12-13T01:00:00Z', undoable: true }],
};

test('我·记忆版：我知道 / 还不知道、目标按方向放、能力限制会复核（ADR-0018）', () => {
  seedMe();
  const s = server();
  store.setServerState({ ...s, llm: { live: true }, me: { ...s.me, memory: MEMORY_FIXTURE, portrait: null } });
  const out = renderMe();
  for (const text of ['我知道', '你想做个医疗产品，会用 Claude Code。', '还不知道', '你做这个，最想先帮谁？', '说一句',
    '作品与副业', '想做个医疗产品', '找切口', '会用 Claude Code', '不碰需要医疗器械资质的东西', '过段时间问问你还是不是这样',
    '本职破局', '效率与工具', '学新本事', '远一点的念头']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(!out.includes('懂你'), '不再显示「懂你几分」');
  assert.ok(!out.includes('被冷冻的镜头'), '镜头不上页面');
  assert.ok(!out.includes('以前的偏好'), '撤回的事实不显示');
});

test('我·记忆版：没有模型也能写目标、改牌面，缺口直接带去补', () => {
  seedMe();
  const s = server();
  store.setServerState({ ...s, llm: { live: false }, me: { ...s.me, memory: MEMORY_FIXTURE } });
  const out = renderMe();
  assert.ok(out.includes('>补上<') && !out.includes('>说一句<'), '没接模型时「还不知道」直接去补');
  assert.ok(out.includes('点一下，写一句。') && out.includes('先写一句想让小念盯的事'));
  assert.ok(!out.includes('跟小念聊聊更新'));
  for (const text of ['+ 一张', '+ 加一条', '绝不']) assert.ok(out.includes(text));
});

test('首次认识：记忆就绪时代替旧三步表单；没有模型也没有平台额度时退回自己写一句（ADR-0018）', () => {
  seed();
  const s = server();
  store.setServerState({ ...s, profileReady: false, llm: { live: false }, firstMeet: { eligible: false, reason: 'no_platform_key' },
    me: { ...s.me, memory: { ...MEMORY_FIXTURE, intents: [], facts: [] } } });
  const out = renderToString(html`<${OnboardingPage} />`);
  assert.ok(out.includes('首次认识 · 第 1 / 3 步') && out.includes('最近在琢磨什么？'));
  assert.ok(out.includes('一句话说说最近最在琢磨的事') && out.includes('记下，下一步'));
  assert.ok(!out.includes('先选 1–3 个你最想推进的方向'));
  assert.match(out, /先逛逛信号/);
  assert.match(out, /先看看/);
});

test('今日·空卡原因：按 emptyReason 说清楚为什么没卡；缺口焦点带上 factId（ADR-0018）', async () => {
  assert.match(today.emptyReasonLead('blocked_by_bottom_line').lead, /底线/);
  assert.match(today.emptyReasonLead('over_budget_time').lead, /时间/);
  assert.match(today.emptyReasonLead('daily_token_limit').lead, /上限/);
  assert.match(today.emptyReasonLead('no_match', 42).lead, /42 条/);
  const { gapFocus } = await web('features/memory/model.js');
  assert.deepEqual(gapFocus({ key: 'capability_review', intentId: null, factId: 'f3', question: 'q' }), { key: 'capability_review', factId: 'f3' });
});

/* ---------- 12-25 异常场景测试修复 ---------- */

test('今日·没接模型时「先聊两句」不装作可用：标出接模型后可用', () => {
  seed();
  store.setServerState({ ...server(), llm: { live: false } });
  let out = renderToday();
  assert.ok(out.includes('接模型后可用'), '没模型时入口标明要先接模型');
  store.setServerState({ ...server(), llm: { live: true } });
  out = renderToday();
  assert.ok(!out.includes('接模型后可用'));
});

test('空状态：成员私人写卡阶段按写卡说明，并给出真实预计时长', () => {
  for (const stage of ['reading', 'ranking', 'writing']) {
    const s = describeEmptyState({ run: { stage }, llm: { live: true } }, {}, { scope: 'signals' });
    assert.equal(s.kind, 'running');
    assert.ok(s.title.includes('写今天的卡') && s.body.includes('1~2 分钟'), stage);
  }
  const fetch = describeEmptyState({ run: { stage: 'fetching' }, llm: { live: true } }, {}, { scope: 'signals' });
  assert.ok(fetch.title.includes('翻今天的信源'));
});

test('写卡轮询覆盖成员写卡阶段', async () => {
  const { RUNNING_STAGES } = await web('features/shared/run.js');
  for (const stage of ['fetching', 'sifting', 'translating', 'reading', 'ranking', 'writing']) assert.ok(RUNNING_STAGES.includes(stage), stage);
});

test('丢给小念：去掉链接只交文字', async () => {
  const { stripUrls } = await web('features/drop/actions.js');
  assert.equal(stripUrls('这段话很好 https://example.com/a?b=1 值得记下'), '这段话很好 值得记下');
  assert.equal(stripUrls('https://example.com'), '');
});

test('网关错误页不把 HTML 原文给用户看；成功状态拿到 HTML 也按失败处理', async () => {
  const { api, setTransport } = await web('core/api.js');
  setTransport(null);
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('<html><head><title>502 Bad Gateway</title></head><body><center><h1>502</h1></center></body></html>',
      { status: 502, headers: { 'content-type': 'text/html' } });
    await assert.rejects(api('POST', '/api/first-round'), (err) => !err.message.includes('<') && err.message.includes('暂时没响应'));
    globalThis.fetch = async () => new Response('<!doctype html><p>请先登录 Wi-Fi</p>', { status: 200, headers: { 'content-type': 'text/html' } });
    await assert.rejects(api('GET', '/api/state'), (err) => !err.message.includes('<'));
    globalThis.fetch = async () => new Response('用户名已被占用', { status: 409, headers: { 'content-type': 'text/plain' } });
    await assert.rejects(api('POST', '/api/x'), (err) => err.message === '用户名已被占用');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('我·最近从你的决定里学到：一句人话、来自哪张卡、可撤销', () => {
  seed();
  const me = { ...(server().me || {}), learned: [
    { id: 'l1', at: '2026-12-25T03:00:00.000Z', text: '你更想先做不用写代码的事', source: { cardId: 'c1', cardTitle: '用 AI 批量写口播稿', action: 'pass' }, revisionId: 'r1', undoable: true },
    { id: 'l2', at: '2026-12-24T03:00:00.000Z', text: '每周 6 小时够做一个小试验', source: { cardId: 'c2', cardTitle: '做个简历小项目', action: 'try' }, revisionId: 'r2', undoable: false },
  ] };
  store.setServerState({ ...server(), me });
  const out = renderToString(html`<${MePage} />`);
  assert.ok(out.includes('最近从你的决定里学到') && out.includes('你更想先做不用写代码的事') && out.includes('来自「用 AI 批量写口播稿」 · 不做'));
  assert.equal((out.match(/学错了，撤销/g) || []).length, 1, '只有可撤销的那条给撤销');
  assert.ok(!/ style=/.test(out), '「我」页不带内联样式');
});

test('我·没让小念写画像时的标题：自述改第二人称、长句引用原话，不再拼出「一个想我是…的人」', async () => {
  const { intentHeadline } = await web('features/me/portrait.js');
  assert.equal(intentHeadline('我是一个独立开发者，白天上班'), '你是一个独立开发者，白天上班。');
  assert.equal(intentHeadline('最近想做个医疗产品'), '一个想做个医疗产品的人。');
  assert.equal(intentHeadline('做个记账小工具'), '一个想做个记账小工具的人。');
  assert.ok(intentHeadline('用 AI 帮自己做美妆和 vlog 的选题、文案和视频剪辑，还想顺便试试直播').startsWith('最近在琢磨：「'));
  assert.ok(!/一个想我/.test(intentHeadline('我想做小红书')));
});

test('今日·已结算的试做不再给「改主意」，说明结果在战绩里', () => {
  const fx = seed();
  const card = server().today.cards.find((c) => c.slot !== 'wild');
  const cards = server().today.cards.map((c) => (c.id === card.id ? { ...c, decision: { v: 'try', reason: '', at: '' } } : c));
  const follow = { ...server().follow, records: [{ id: 'r1', cardId: card.id, kind: 'win', title: card.title, date: '2026-12-25' }] };
  store.setServerState({ ...server(), today: { ...server().today, cards }, follow });
  const settled = today.settledOf(cards.find((c) => c.id === card.id), server());
  assert.equal(settled, 'win');
  assert.equal(today.afterDecisionText(card, { settled }), '试成了，结果已记进战绩。');
  assert.ok(fx);
});

test('今日·没接模型时「再等等」如实说先记在在等里', () => {
  const card = { id: 'c', decision: { v: 'wait' }, waitFor: '官方开放 API' };
  assert.ok(today.afterDecisionText(card, { hasModel: false }).includes('接上你自己的模型后'));
  assert.equal(today.afterDecisionText(card), '等到“官方开放 API”再叫你。');
  assert.ok(!today.afterDecisionText({ ...card, waitFor: '' }).includes('条件更成熟'));
});
