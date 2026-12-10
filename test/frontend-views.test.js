// 前端冒烟测试：不开浏览器，把 Preact 组件渲染成 HTML 字符串，检查关键文案、ARIA 与无内联样式。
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
const { SettingsDialog } = await web('features/settings/SettingsDialog.js');
const draft = await web('features/settings/model-draft.js');
const health = await web('features/settings/source-health.js');
const { createDemoBackend } = await web('dev/demo-api.js');
const { describeEmptyState } = await web('core/empty-state.js');
const { FollowPage } = await web('features/follow/FollowPage.js');
const { FollowDialogs } = await web('features/follow/FollowDialogs.js');
const followActions = await web('features/follow/actions.js');
const { SignalsPage } = await web('features/signals/SignalsPage.js');
const { RunEmptyState } = await web('features/shared/RunEmptyState.js');
const { MePage } = await web('features/me/MePage.js');
const { MeChatPane } = await web('features/me/MeChatPane.js');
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
    modelDevices: fx.devices,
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
  models: ['已连接', 'DeepSeek 连接', '使用中', 'DeepSeek · deepseek-v4-pro', '本机 Claude 订阅', '我的 MacBook（在线）', '+ 添加连接',
    '模型分工', '写卡', '归并', '先聊两句', '归纳', '本机订阅的电脑', '书房台式机', '解除配对', 'npm run device', '已经拿到授权码？'],
  sources: ['信号源管理', '订阅链接、X 账号、公众号文章链接、关键词或 RSSHub 路由', 'rsshub://github/trending/daily/any', 'RSSHub 路由大全', '导入 OPML', '导出 OPML', 'Hacker News', '近 7 天：看了', '正常 · ', '连续 3 次没取到 · 最近一次：对方拒绝访问（403）', '重试'],
  push: ['每日写卡', '公共信号每天 06:00 统一处理', '每天定时写卡', '写卡时间', '微信与推送通知', 'Server酱 SendKey', '已配置 (SCT29****8K)', '企业微信群机器人 Webhook', '推送时间', '保存推送设置',
    '更多通知方式', 'ntfy://nian****me', '添加通知地址', 'ntfy://你的主题', 'bark://设备 Key', 'schan://SendKey', '发送测试消息', '推送记录', '已推微信（Server酱）'],
  data: ['数据主权与本地访问范围', '导出我的数据（JSON）', '目前只能在这台电脑上打开'],
  account: ['当前账号', '@demo', '修改密码', '已登录会话（2）', '退出其他全部会话', '用户管理（2）', '小明', '退出当前账号'],
};

test('设置弹窗：六个标签各自渲染出关键文案，且标签栏符合 ARIA', () => {
  seed();
  for (const [tab, texts] of Object.entries(TAB_TEXTS)) {
    const out = renderTab(tab);
    for (const text of texts) assert.ok(out.includes(text), `${tab} 缺少「${text}」`);
    assert.match(out, /role="tablist"/);
    assert.match(out, new RegExp(`id="settings-tab-${tab}"[^>]*aria-selected="true"`));
    assert.match(out, new RegExp(`role="tabpanel" id="settings-panel-${tab}"`));
    for (const label of ['外观与时间', '模型连接', '信号源', '写卡与推送', '数据与隐私', '账号与安全']) assert.ok(out.includes(label));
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

test('模型连接：草稿纯函数（选服务商、默认名、请求体、候选模型与说明、授权码）', () => {
  const fx = createDemoFixtures();
  const cfg = fx.modelConfig;
  const byok = draft.draftForChoice(cfg, fx.devices, 'openrouter');
  assert.equal(byok.baseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(draft.defaultConnName(cfg, 'byok', 'openrouter'), 'OpenRouter 连接');
  const sub = draft.draftForChoice(cfg, fx.devices, draft.SUBSCRIPTION);
  assert.deepEqual([sub.mode, sub.deviceId], ['subscription', 'dev-macbook']);
  assert.equal(draft.defaultConnName(cfg, 'subscription', 'anthropic'), 'Claude 订阅');

  const payload = draft.draftToPayload({ ...byok, name: '  ', apiKey: '', translateModel: 'x' }, cfg);
  assert.equal(payload.name, 'OpenRouter 连接');
  assert.ok(!('apiKey' in payload) && !('deviceId' in payload));
  assert.deepEqual(draft.modelsRequest({ ...byok, apiKey: ' k ' }), { providerId: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'k' });
  const editing = draft.draftFromConnection(cfg.connections[0]);
  assert.deepEqual(draft.modelsRequest(editing), { connectionId: 'conn-deepseek' }, '编辑时没填新 Key 用已保存的');
  assert.equal(editing.siftModel, 'deepseek-v4-flash');
  assert.equal(editing.refineModel, '', '跟随写卡的留空');

  const choices = draft.modelChoices(cfg, 'deepseek', null, ['my-own-model']);
  assert.equal(choices[0].id, 'my-own-model', '已选但不在目录里的也列出来');
  assert.ok(choices.some((m) => m.id === 'deepseek-v4-pro'));
  assert.deepEqual(draft.filterModels(choices, 'FLASH').map((m) => m.id), ['deepseek-v4-flash', 'deepseek-flash']);
  assert.deepEqual(draft.modelFacts(cfg.providers[2].modelInfo['deepseek-v4-flash']),
    ['上下文 1M', '每百万 token 输入 $0.15 · 输出 $0.6', '支持结构化输出']);
  assert.match(draft.modelFacts({ structuredOutput: false }).join(), /不支持结构化输出/);
  assert.equal(draft.normalizeUserCode('wdjb mjht'), 'WDJB-MJHT');
  assert.equal(draft.deviceCommand('http://localhost:4180'), 'npm run device');
  assert.equal(draft.deviceCommand('https://nian.example.com'), 'npm run device -- https://nian.example.com');
});

const IDLE_FETCH = { status: 'idle', models: [], code: '', error: '' };
function renderWizard(wizard) {
  store.patch('settings', { tab: 'models', wizard: { fetch: IDLE_FETCH, query: '', test: null, testing: false, saving: false, ...wizard } });
  return renderToString(html`<${SettingsDialog} />`);
}

test('添加连接·第一步：服务商卡片（OpenRouter 推荐）与本机订阅', () => {
  seed();
  const out = renderWizard({ step: 'provider', draft: null });
  assert.match(out, /<dialog[^>]*class="ui-dialog conn-wizard"/);
  for (const text of ['添加模型连接', '选服务商', 'OpenAI', 'Anthropic', 'DeepSeek', '通义千问', 'Kimi', '智谱', 'OpenRouter', '一个 Key 用多家模型', '推荐', '自定义接口', '本机订阅']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /aria-current="step"[^>]*>.*?选服务商/);
  assert.doesNotMatch(out, /style="/);
});

test('添加连接·第二步：Key、高级里的接口地址、按错误码说人话；编辑时 Key 可留空', () => {
  const fx = seed();
  let out = renderWizard({ step: 'setup', draft: draft.draftForChoice(fx.modelConfig, fx.devices, 'deepseek'), fetch: { ...IDLE_FETCH, status: 'error', code: 'invalid_key' } });
  for (const text of ['API Key', '粘贴你的 API Key', '高级', '接口地址', '检查并获取模型', '跳过，手动填模型', 'Key 不对', '是不是这家服务商的 Key']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /role="alert"/);

  out = renderWizard({ step: 'setup', draft: draft.draftForChoice(fx.modelConfig, fx.devices, 'custom') });
  assert.ok(!out.includes('<summary>高级</summary>'), '自定义接口直接填地址');
  assert.match(out, /type="url"[^>]*required/);

  out = renderWizard({ step: 'setup', draft: draft.draftFromConnection(fx.modelConfig.connections[0]) });
  assert.ok(out.includes('编辑「DeepSeek 连接」') && out.includes('已保存，留空不修改'));
  assert.ok(!out.includes('换一家'));

  out = renderWizard({ step: 'setup', draft: draft.draftForChoice(fx.modelConfig, fx.devices, draft.SUBSCRIPTION) });
  for (const text of ['选电脑', '用哪个订阅', 'ChatGPT / Codex', 'Claude', '在哪台电脑上运行', '我的 MacBook · 在线']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.doesNotMatch(out, /style="/);
});

test('添加连接·第三步：模型列表带上下文、单价、结构化输出，可搜索、手填，保存并使用', () => {
  const fx = seed();
  const d = { ...draft.draftForChoice(fx.modelConfig, fx.devices, 'openrouter'), apiKey: 'k', translateModel: 'openai/gpt-6.2-sol' };
  const models = draft.catalogModels(fx.modelConfig, 'openrouter');
  const out = renderWizard({ step: 'model', draft: d, fetch: { status: 'ok', models, code: '', error: '' } });
  for (const text of ['选模型', `拿到 ${models.length} 个可用模型`, '搜索模型', '上下文 400K', '每百万 token 输入 $2.5', '支持结构化输出', '不支持结构化输出',
    '列表里没有？手动填写模型名', '连接名称', 'OpenRouter 连接', '试一下', '保存并使用', '上一步']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /role="radiogroup"/);
  assert.match(out, /value="openai\/gpt-6.2-sol" checked/);
  assert.doesNotMatch(out, /style="/);
});

test('模型分工：给使用中的连接按工作选模型，留空跟随写卡；没有使用中的连接时提示先启用', () => {
  const fx = seed();
  let out = renderTab('models');
  assert.ok(out.includes('正在使用「DeepSeek 连接」'));
  assert.ok(out.includes('跟随写卡（deepseek-v4-pro）'));
  assert.match(out, /<option selected value="deepseek-v4-flash"/);
  assert.ok(out.includes('保存分工'));
  store.patch('settings', { modelConfig: { ...fx.modelConfig, activeConnectionId: null } });
  out = renderTab('models');
  assert.ok(out.includes('先在上面启用一条连接'));
  assert.ok(out.includes('现在没有在用的连接'));
});

test('删除先从列表拿掉，原位留「撤销」；通知地址同样', () => {
  seed();
  store.patch('settings', { pendingRemovals: { 'conn:conn-claude-sub': '本机 Claude 订阅', 'notify:ntfy-3fa9c1': 'ntfy ntfy://nian****me' } });
  let out = renderTab('models');
  assert.ok(out.includes('已移除「本机 Claude 订阅」') && out.includes('撤销'));
  out = renderTab('push');
  assert.ok(out.includes('已移除「ntfy ntfy://nian****me」'));
});

test('电脑授权弹窗：核对名称、地址、时间后明确点允许或拒绝；错误与输入授权码', async () => {
  seed();
  const { DeviceAuthDialog } = await web('features/settings/models/DeviceAuthDialog.js');
  const request = { userCode: 'WDJB-MJHT', name: 'ecc-mbp', ip: '203.0.113.24', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 9 * 60e3).toISOString() };
  store.patch('settings', { deviceAuth: { code: 'WDJB-MJHT', status: 'ready', request, error: '' } });
  let out = renderToString(html`<${DeviceAuthDialog} />`);
  for (const text of ['允许电脑接入', 'ecc-mbp', 'WDJB-MJHT', '203.0.113.24', '发起时间', '还剩约 9 分钟', '允许', '拒绝']) assert.ok(out.includes(text), `缺少「${text}」`);
  store.patch('settings', { deviceAuth: { code: 'BBBB-BBBB', status: 'error', request: null, error: '授权码无效或已过期。' } });
  out = renderToString(html`<${DeviceAuthDialog} />`);
  assert.ok(out.includes('输入电脑终端上显示的 8 位授权码') && out.includes('授权码无效或已过期'));
  store.patch('settings', { deviceAuth: { code: 'WDJB-MJHT', status: 'approved', request, error: '' } });
  out = renderToString(html`<${DeviceAuthDialog} />`);
  assert.ok(out.includes('已允许「ecc-mbp」接入') && out.includes('去模型连接'));
  assert.doesNotMatch(out, /style="/);
});

test('#/devices?code=… 只查看授权请求，绝不自动允许；无效码与试错过多给人话', async () => {
  seed();
  const api = await web('core/api.js');
  const { createDemoBackend } = await web('dev/demo-api.js');
  const { syncRouteFromHash } = await web('features/shell/routing.js');
  const actions = await web('features/settings/actions.js');
  const calls = [];
  const demo = createDemoBackend({ onboarding: '', auth: '' });
  api.setTransport((method, path, body) => { calls.push(path); return demo(method, path, body); });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  globalThis.location = { hash: '#/devices?code=wdjb-mjht', search: '', origin: 'http://localhost:4180' };
  try {
    syncRouteFromHash();
    await settle();
    const auth = store.slices.settings.peek().deviceAuth;
    assert.equal(auth.status, 'ready');
    assert.equal(auth.request.userCode, 'WDJB-MJHT');
    assert.deepEqual(calls, ['/api/model-devices/authorize/lookup']);

    await actions.decideDeviceAuth('approve');
    assert.equal(store.slices.settings.peek().deviceAuth.status, 'approved');

    actions.openDeviceAuth('BBBB-BBBB');
    await settle();
    assert.match(store.slices.settings.peek().deviceAuth.error, /无效或已过期/);
    actions.openDeviceAuth('zzzz zzzz');
    await settle();
    assert.match(store.slices.settings.peek().deviceAuth.error, /15 分钟/);
  } finally {
    delete globalThis.location;
    api.setTransport(null);
  }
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

test('跟进·在试：卡片只露标题、进度、下一步和剩几天（UX-08），不再平铺清单和日志', () => {
  const fx = seed();
  const out = renderFollow('trials');
  assert.ok(out.includes('在试 (2)') && out.includes('在等 (') && out.includes('战绩'));
  assert.ok(out.includes('桌面文件与会议纪要语义索引本地 MCP 工具'));
  assert.ok(out.includes('2/4 步'), '进度');
  assert.ok(out.includes('让 2 位同事试用自然语言提问找出上周遗留风险'), '下一步');
  assert.ok(out.includes('还剩 3 天') && out.includes('到期了，该验收'));
  assert.ok(out.includes('验收结果') && out.includes('详情 ›'));
  assert.ok(out.includes('这周在试') && out.includes('还余'));
  for (const hidden of ['算成立', '止损线', 'PDF 扫描件解析偏慢', '记一笔', '开工指令']) assert.ok(!out.includes(hidden), `卡片不该露出「${hidden}」`);
  assert.match(out, /<progress[^>]*aria-label="完成进度"/);
  assert.match(out, /role="tablist"[^>]*aria-label="跟进分类"/);
  assert.doesNotMatch(out, /style="/);
  assert.equal(fx.state.follow.trials[0].notes[0].at > fx.state.follow.trials[0].notes[1].at, true, '日志最新的在前');
});

test('跟进·在试：没有在试的事时用统一空状态说明原因', () => {
  seed();
  store.setServerState({ ...server(), follow: { ...server().follow, trials: [] }, llm: { live: false } });
  const out = renderFollow('trials');
  assert.match(out, /data-empty-kind="idle"/);
  assert.ok(out.includes('还没连上大模型') && out.includes('去配置模型'));
});

test('跟进·在等：筛选条、搜索框、种念头入口和三类来源', () => {
  seed();
  const out = renderFollow('waits');
  for (const text of ['小念在盯', '我种下的', '随手丢的', '+ 种一个念头', '一个人做一款 3D 叙事独立游戏 Demo', '还在等：', '已备 3/5', '租房自带的杂牌智能家居']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.match(out, /type="search"[^>]*aria-label="搜念头或条件"/);
  store.patch('follow', { waitQuery: '不存在的念头' });
  const empty = renderToString(html`<${FollowPage} />`);
  assert.match(empty, /data-empty-kind="filtered"/);
  assert.ok(empty.includes('没有搜到匹配的念头'));
});

test('跟进·战绩：汇总、卡册分页、过往记录与可捡回', () => {
  seed();
  const out = renderFollow('ledger');
  for (const text of ['做成作品', '认真拍板', '我的卡册', '成就勋章', '作品卡册', '已点亮', '只看可捡回', '做成了', '停掉了', '放过了', '捡回来', '生成战绩长图', '第 1 页']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  store.patch('follow', { albumTab: 'works' });
  assert.ok(renderToString(html`<${FollowPage} />`).includes('团队周报自动拆解出跨部门卡点雷达'));
  store.patch('follow', { recordOnlyReopen: true });
  const only = renderToString(html`<${FollowPage} />`);
  assert.ok(only.includes('基于浏览器插件的个人网页片段知识图谱') && !only.includes('全自动小红书图文批量起号脚本'));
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

test('信号·页头与漏斗：时间范围、信号源入口、四格数字用标签栏', () => {
  seedSignals();
  const out = renderSignals('shifts');
  for (const text of ['它替你刷的地方', '今天', '近 7 天', '信号源 ', '今天它刷了', '筛出的变化', '写成卡交给你', '预告']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /role="tablist"[^>]*aria-label="信号筛选阶段"/);
  assert.match(out, /id="signals-tab-shifts"[^>]*aria-selected="true"/);
  assert.match(out, /role="tabpanel" id="signals-panel-shifts"/);
  assert.doesNotMatch(out, /style="/);
  assert.doesNotMatch(out, /class="[^"]*\bmono\b/, '数字不再用等宽字体（VIS-03）');
});

test('信号·变化：分类筛选、整卡可点的标题按钮、状态与配方', () => {
  seedSignals();
  const out = renderSignals('shifts');
  assert.ok(out.includes('按行动杠杆分类') && out.includes('AI 结合局域网探测，已可零接线逆向私有设备并重构控制界面'));
  assert.ok(out.includes('已写进今日卡') && out.includes('条依据') && out.includes('用到的：'));
  assert.match(out, /<button[^>]*class="sig-card-open"/);
  store.patch('signals', { shiftFilter: '能力' });
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, shifts: [] } });
  assert.match(renderToString(html`<${SignalsPage} />`), /data-empty-kind="filtered"/);
});

test('信号·变化：没有数据时按原因给空状态与下一步', () => {
  seedSignals();
  store.setServerState({ ...server(), llm: { live: false } });
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, shifts: [] } });
  const out = renderSignals('shifts');
  assert.match(out, /data-empty-kind="idle"/);
  assert.ok(out.includes('去配置模型'));
  const direct = renderToString(html`<${RunEmptyState} scope="signals" />`);
  assert.ok(direct.includes('还没连上大模型'));
});

test('信号·原始条目：去向筛选带数量、搜索框、略过原因、捞回和加载更多', () => {
  const fx = seedSignals();
  const out = renderSignals('items');
  for (const text of ['入了变化', '无关', '低分', '重复', '略过：', '归入变化：', '捞', '加载更多（已显示 ']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /type="search"[^>]*aria-label="搜标题或来源"/);
  assert.ok(out.includes(fx.signals.items[0].title));
  store.patch('signals', { openExcerpts: { [fx.signals.items[0].id]: true } });
  assert.ok(renderToString(html`<${SignalsPage} />`).includes('收起摘要'));
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, items: [], itemsTotal: 0 }, itemQuery: 'zzz' });
  const empty = renderToString(html`<${SignalsPage} />`);
  assert.match(empty, /data-empty-kind="filtered"/);
  assert.ok(empty.includes('没有符合当前条件的条目'));
  assert.doesNotMatch(empty, /加载更多/);
});

test('信号·写成卡与预告：拍板状态、还缺什么', () => {
  seedSignals();
  const cards = renderSignals('cards');
  assert.ok(cards.includes('译自变化：') && cards.includes('小念建议：'));
  assert.ok(cards.includes('已拍：') || cards.includes('待拍板'));
  const em = renderSignals('emerging');
  assert.ok(em.includes('观察第 3 天') && em.includes('还差：') && em.includes('还缺证据'));
  store.patch('signals', { signalsData: { ...store.slices.signals.peek().signalsData, emerging: [], cards: [] } });
  assert.ok(renderToString(html`<${SignalsPage} />`).includes('暂时没有需要提前留意的弱苗头'));
  assert.ok(renderSignals('cards').includes('这段时间没有写出新卡'));
});

test('信号·详情弹窗：变化依据与配方、预告缺口、历史卡预览', () => {
  const fx = seedSignals();
  const shift = fx.signals.shifts.find((x) => x.cardId) || fx.signals.shifts[0];
  store.patch('signals', { shiftDialogId: shift.id });
  let out = renderToString(html`<${SignalsPage} />`);
  for (const text of ['什么变得可能了', '用到的东西', '原始依据（', '去看这张卡']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /<dialog[^>]*class="ui-dialog sig-detail-dialog"/);
  const plain = fx.signals.shifts.find((x) => !x.cardId);
  if (plain) {
    store.patch('signals', { shiftDialogId: plain.id });
    out = renderToString(html`<${SignalsPage} />`);
    assert.ok(out.includes('这条我想看，明天优先'));
  }
  store.patch('signals', { shiftDialogId: null, emergingDialogId: fx.signals.emerging[0].id });
  out = renderToString(html`<${SignalsPage} />`);
  for (const text of ['还缺的关键拼图', '已攒到的零星线索', '替我盯着这个']) assert.ok(out.includes(text), `缺少「${text}」`);
  store.patch('signals', { emergingDialogId: null, cardPreviewId: fx.signals.cards[0].id });
  out = renderToString(html`<${SignalsPage} />`);
  assert.ok(out.includes('小念当时建议') && out.includes('你的拍板') && out.includes('去「跟进」看记录'));
  assert.doesNotMatch(out, /style="/);
});

/* ---------- 我 ---------- */

function seedMe() {
  const fx = seed();
  store.patch('shell', { route: 'me' });
  return fx;
}
const renderMe = () => renderToString(html`<${MePage} />`);

test('我·页面：确认条、点亮的维度在前、条件四行', () => {
  seedMe();
  const out = renderMe();
  for (const text of ['让它更懂你。', '小念有个新发现', '记下', '不用', '方向维度', '从反馈找新认识', '我的条件', '聊聊更新', '能投入的', '每周约 10 小时', '每月 ¥500 以内', '你有的', '不做的', '限制的', '痴迷独立游戏与 AI 叙事创作']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.ok(out.indexOf('痴迷独立游戏') < out.indexOf('me-group-divider'), '点亮的维度排在分隔线前');
  assert.match(out, /<button[^>]*class="me-dim-row is-lit/);
  assert.doesNotMatch(out, /style="/);
  store.patch('me', { busySummarize: true });
  assert.ok(renderMe().includes('归纳中…'));
});

test('我·条件为空时提示去补充，没有新发现时不出确认条', () => {
  seedMe();
  store.setServerState({
    ...server(),
    me: { ...server().me, pendingDiscoveries: [], conditions: { invest: { hoursPerWeek: 0, budgetPerMonth: 0 }, have: [], wont: [], limits: [] } },
  });
  const out = renderMe();
  assert.ok(out.includes('还没填每周能投入多少时间') && out.includes('未填写 · 点此补充你手里的牌'));
  assert.doesNotMatch(out, /me-confirm-bar/);
  assert.match(out, /class="me-cond-val is-empty"/);
});

test('我·维度详情弹窗：关于你、目标、动态（可撤回）与菜单', () => {
  seedMe();
  store.patch('me', { dimDialog: { dimId: 'interest', menuOpen: true, editing: false } });
  const out = renderMe();
  for (const text of ['关于你', '目标', '动态', '今天', '11月24日', '不对', '继续聊聊', '手动编辑内容', '清空并重新聊']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /<dialog[^>]*class="ui-dialog me-detail-dialog"/);
  assert.match(out, /aria-haspopup="menu"[^>]*aria-expanded="true"/);
  store.patch('me', { dimDialog: { dimId: 'interest', menuOpen: false, editing: true } });
  const edit = renderMe();
  assert.ok(edit.includes('目标（每行一条，可留空）') && edit.includes('列表 1 行摘要') && edit.includes('保存修改'));
  assert.ok(!edit.includes('继续聊聊'));
  assert.doesNotMatch(edit, /style="/);
});

test('我·条件弹窗：投入表单带预设，列表可增删', () => {
  seedMe();
  store.patch('me', { condDialog: 'invest' });
  const invest = renderMe();
  for (const text of ['每周能腾出的时间（小时）', '每月愿意投入的预算（¥）', '4h', '14h', '¥1200', '保存']) assert.ok(invest.includes(text), `缺少「${text}」`);
  store.patch('me', { condDialog: 'have' });
  const have = renderMe();
  assert.ok(have.includes('小念归纳') && have.includes('加上') && have.includes('例如：熟悉 Python'));
  assert.match(have, /aria-label="移除「/);
  store.patch('me', { condDialog: 'wont' });
  store.setServerState({ ...server(), me: { ...server().me, conditions: { ...server().me.conditions, wont: [] } } });
  assert.ok(renderMe().includes('还没有写条目，在下面加一条就行。'));
});

test('我·对话栏：消息、快捷回答、预览与提交；无模型时提示去配置', () => {
  seedMe();
  const dimChat = {
    id: 's1', mode: 'dimension', dimId: 'interest', round: 1, savedRound: -1,
    messages: [
      { role: 'assistant', content: '你最近最想做成什么？', options: ['做个小游戏', '拍短片'] },
      { role: 'user', content: '做个小游戏' },
      { role: 'assistant', content: '明白了，先从最小的切口开始。', options: ['好的'] },
    ],
    draft: { about: '喜欢独立游戏', goals: ['做出 Demo'], summary: '想做小游戏' },
  };
  store.patch('me', { meChat: dimChat });
  const out = renderToString(html`<${MeChatPane} />`);
  for (const text of ['小念 · 聊聊「兴趣」', '不限轮次，聊透再记下来', '你最近最想做成什么？', '明白了，先从最小的切口开始。', '「兴趣」小念理解预览', '喜欢独立游戏', '做出 Demo', '更新这张卡']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(out.includes('>好的<') && !out.includes('>拍短片<'), '只有最后一条小念的回复带快捷回答');
  assert.match(out, /type="submit" aria-label="发送"/);
  assert.doesNotMatch(out, /style="/);

  store.patch('me', { meChat: { ...dimChat, savedRound: 1 }, busyMeChat: true });
  const saved = renderToString(html`<${MeChatPane} />`);
  assert.ok(saved.includes('已点亮并同步左侧 ✓') && saved.includes('小念在整理回应…') && !saved.includes('>好的<'));

  store.patch('me', { busyMeChat: false, meChat: { id: 's2', mode: 'conditions', round: 1, savedRound: -1, messages: [], draft: { hoursPerWeek: 12, addWont: ['不露脸'] } } });
  store.setServerState({ ...server(), llm: { provider: 'none', live: false } });
  const cond = renderToString(html`<${MeChatPane} />`);
  for (const text of ['小念 · 更新我的条件', '整理好的条件调整', '每周约 12 小时', '新增「不做的」', '确认更新条件', '对话生成需要启用大模型', '去配置']) assert.ok(cond.includes(text), `缺少「${text}」`);

  store.patch('shell', { route: 'today' });
  assert.equal(renderToString(html`<${MeChatPane} />`), '', '离开「我」页后不渲染');
});

/* ---------- 今日 ---------- */

const renderToday = () => renderToString(html`<${TodayPage} />`);
const decideAllCore = (v = 'try') => {
  const cards = server().today.cards.map((c) => (c.slot === 'wild' ? c : { ...c, decision: { v, reason: '', at: '' } }));
  store.setServerState({ ...server(), today: { ...server().today, cards } });
};

test('今日·卡组：紧凑页头、到期一行、圆点与「1 / N」、横向卡片带 ARIA 标签', () => {
  seed();
  const out = renderToday();
  assert.match(out, /今天 <span class="today-accent">3<\/span> 件值得拍板/);
  assert.ok(out.includes('怎么筛的') && out.includes('替你看了 284 条'));
  assert.ok(!out.includes('等的 1 件有动静'), '「等的事有动静了」只在卡片眉标上说');
  assert.ok(out.includes('你等了 28 天的事有动静了'));
  assert.match(out, /《[^》]+》试了 7 天，结果怎样？/);
  assert.equal(out.split('class="deck-dot ').length - 1, 4);
  assert.match(out, /aria-current="step"/);
  assert.ok(out.includes('1 / 4'));
  assert.equal(out.split('aria-roledescription="卡片"').length - 1, 4);
  assert.ok(out.includes('aria-label="第 1 / 4 张：趁角色一致性插件上线，周末试做 30 秒 3D 样片"'));
  assert.equal(out.split(' inert').length - 1, 3, '只有当前这张可交互');
  for (const text of ['试一下', '再等等', '不做', '先聊两句', '概览', '怎么做', '为什么', '要投入', '怎么算成', '它的建议']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /disabled aria-label="上一张"/);
  assert.ok(!out.includes('做一支 90 秒《山海经》异兽竖屏短片'), '核心卡没拍完前不放出野卡');
  assert.doesNotMatch(out, /style="/);
});

test('今日·翻面「怎么做」「为什么」，改稿高亮', () => {
  seed();
  const id = 'card-awaken-3d';
  todayActions.toggleSection(id, 'how');
  let out = renderToday();
  for (const text of ['你可以这样做', '步骤', '✓ 算成立', '✕ 止损线', '更省的做法', '原作者是怎么做的', '投入与花费：']) assert.ok(out.includes(text), `缺少「${text}」`);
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
  for (const text of ['已拍板：再等等', '好，继续替你盯着，有新动静再叫你。', '留一句理由（可以跳过）', '证据还不够', '改主意', '今天的 4 件事拍完了。', '三张拍完了。还有一张野的', '不看了', '做一支 90 秒《山海经》异兽竖屏短片', '今日拍板完成', '去看跟进 →', '前几天没拍的（1 件）', '用本地 Whisper + Claude']) {
    assert.ok(out.includes(text), `缺少「${text}」`);
  }
  assert.ok(out.includes('aria-label="第 6 / 6 张：收尾页"'));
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
  assert.equal(head(empty, { runningNow: true }).lead, '正在替你翻今天的信源…');
  assert.equal(head({ ...empty, run: { stage: 'failed', error: '超时' } }).lead, '今天看了 120 条，整理时卡住了。');
  assert.equal(head({ ...empty, llm: { live: false } }).lead, '先连上大模型，才能替你写卡。');
  assert.equal(head(empty).lead, '今天替你看了 120 条，没有够格打扰你的事。');

  store.setServerState({ ...empty, llm: { live: false }, run: { stage: 'failed', error: '超时' } });
  const out = renderToday();
  for (const text of ['上次运行未完成：超时', '重试一次', '还没有启用的模型连接', '配置模型', '去配置模型', '去信号页看看']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.ok(!out.includes('立即扫描今天'), '跑失败时只给「重试一次」');
  assert.ok(!out.includes('deck-track'));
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
  assert.match(renderToday(), /class="btn ghost today-refine-btn is-active"/, '卡片上的「先聊两句」显示为开着');

  store.setServerState({ ...server(), llm: { live: false } });
  out = renderToString(html`<${RefinePane} />`);
  assert.ok(out.includes('「先聊两句」需要先连上大模型'));
  assert.match(out, /class="chat-input"[^>]*disabled/);
});

/* ---------- 首次建档 ---------- */

test('首次建档：只缺投入时间时直接到补全页，否则三步表单', () => {
  seed();
  store.setServerState({ ...server(), profileReady: false, profileMissing: ['hours'], profile: { goals: ['做出小游戏'] } });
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
  assert.ok(out.includes('每天什么时候叫醒你') && out.includes('type="time"'));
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

test('外壳：导航当前项带 aria-current、角标、账号入口；对话栏随「先聊两句」打开', () => {
  seed();
  store.patch('shell', { route: 'today' });
  let out = renderToString(html`<${Shell} />`);
  assert.match(out, /class="nav-item active" href="#\/today" aria-current="page"/);
  assert.match(out, /class="mobile-tab active" href="#\/today" aria-current="page"/);
  assert.equal(out.split('aria-current="page"').length - 1, 2);
  assert.match(out, /class="nav-badge"[^>]*>4</);
  for (const text of ['丢给小念', '设置', '演示用户', '管理员', '今日', '跟进', '信号', '我']) assert.ok(out.includes(text), `缺少「${text}」`);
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
  for (const text of ['丢给小念', '刷到一条线索', '放入明天早上自动筛选优先评估', '直接放进「跟进 → 在等」替我守着条件', '丢进去', '取消']) assert.ok(out.includes(text), `缺少「${text}」`);
  assert.match(out, /type="radio" name="dest" value="daily" checked/);
  assert.doesNotMatch(out, /style="/);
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
  for (const text of ['guest-preview-guard', '方向维度', '我的条件', '聊聊更新']) assert.ok(meOut.includes(text), `未登录我缺少「${text}」`);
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
  for (const text of ['公共信号源', '今天它刷了', '筛出的变化', '查看配方 ›']) assert.ok(sigOut.includes(text), `未登录信号缺少「${text}」`);
  assert.match(sigOut, /sig-funnel-num">─|sig-funnel-num">—/);

  store.patch('signals', { signalTab: 'cards' });
  sigOut = renderToString(html`<${SignalsPage} />`);
  assert.ok(sigOut.includes('登录后查看写成给你的卡'));

  store.patch('signals', { signalTab: 'emerging' });
  sigOut = renderToString(html`<${SignalsPage} />`);
  assert.ok(sigOut.includes('登录后查看早期预告'));

  store.patch('settings', { open: true, tab: 'appearance' });
  let setOut = renderToString(html`<${SettingsDialog} />`);
  for (const text of ['外观与主题', '公共信号源', '登录账号']) assert.ok(setOut.includes(text), `未登录设置缺少「${text}」`);
  for (const hidden of ['模型连接', '写卡与推送', '数据与隐私']) assert.ok(!setOut.includes(hidden), `未登录设置不应露出「${hidden}」`);

  store.patch('settings', { open: true, tab: 'sources' });
  setOut = renderToString(html`<${SettingsDialog} />`);
  assert.ok(setOut.includes('登录管理自定义源'));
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
