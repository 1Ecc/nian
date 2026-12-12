import assert from 'node:assert/strict';
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readPushSettings } from '../server/push.js';
import { userSecretsRoot } from '../server/secrets.js';
import { saveItemState } from '../server/visibility.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { connect } from '../server/llm/connections.js';
import { createServer, cardDraft, item, requestInProcess, seedItems, setup } from './helpers.js';

const DAY = '2026-11-27';
const AT = DAY + 'T00:00:00.000Z';
const sendKey = 'SCTsecret123456789XYZ';
const webhook = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=webhook-private-value';

function fixture(t, models = {}) {
  const { db, config } = setup({ pushEnabled: true });
  config.root = config.dataDir;
  const llm = createFixtureLlm(models);
  t.after(() => {
    db.close();
    rmSync(config.dataDir, { recursive: true, force: true });
  });
  const use = (adapter) => {
    const server = createServer({ db, config, llm: adapter, now: () => new Date(AT) });
    return async (url, body, method = body === undefined ? 'GET' : 'POST') => {
      const res = await requestInProcess(server, url, {
        method, ...(body !== undefined && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
      });
      return { status: res.status, body: await res.json() };
    };
  };
  return { db, config, llm, request: use(llm), use };
}

function addCard(db, id, rank, patch = {}) {
  const shiftId = `s-${id}`;
  const recipe = { tools: [{ name: '本机脚本', role: '验证' }], effort: '半天', cost: '¥0' };
  db.run('INSERT INTO shifts (id, day, title, shift, recipe_json) VALUES (?, ?, ?, ?, ?)', shiftId, DAY, '客观变化', '现在能验证', JSON.stringify(recipe));
  const body = { ...cardDraft('S1'), recipe, ...patch };
  db.run('INSERT INTO cards (user_id, id, day, rank, shift_id, body, created_at) VALUES ($user,?, ?, ?, ?, ?, ?)', id, DAY, rank, shiftId, JSON.stringify(body), AT);
  return body;
}

test('统一设置读取、枚举校验、双向同步、推送凭据只写和 0600 重启恢复', async t => {
  const { config, db, request } = fixture(t);
  const get = () => request('/api/settings');
  const save = settings => request('/api/settings', settings, 'PUT');
  const defaultSettings = {
    theme: 'light', accent: 'amber', pushTime: '08:00', language: 'zh-CN', autoDaily: false, dailyTime: '06:30', publicAt: '06:00',
    pushChannels: { serverchanConfigured: false, serverchanMask: '', wecomConfigured: false, webPushEnabled: false },
    pushLogs: [],
  };
  assert.deepEqual((await get()).body, defaultSettings);
  for (const input of [{ theme: 'blue' }, { accent: 'orange' }, { pushTime: '24:00' }, { pushTime: '7:05' },
    { language: 'en-US' }, { serverchanKey: '../x' }, { wecomWebhook: 'http://qyapi.weixin.qq.com/cgi-bin/webhook/send' },
    { wecomWebhook: 'https://qyapi.weixin.qq.com.bad.example/send' }, { wecomWebhook: 'https://user:pass@qyapi.weixin.qq.com/send' },
    { autoDaily: 'yes' }, { dailyTime: '6:30' }, { dailyTime: '05:59' }]) {
    assert.equal((await save(input)).status, 400, JSON.stringify(input));
  }
  assert.equal(db.kvGet('settings'), null);
  const saved = await save({ theme: 'dark', accent: 'teal', pushTime: '07:05', language: 'zh-CN', serverchanKey: sendKey, wecomWebhook: webhook });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.settings, saved.body.state.settings);
  assert.deepEqual(saved.body.settings.pushChannels, {
    serverchanConfigured: true, serverchanMask: 'SCTs****YZ', wecomConfigured: true, webPushEnabled: false,
  });
  assert.doesNotMatch(JSON.stringify(saved), /secret123456789|webhook-private-value/);
  const file = path.join(userSecretsRoot(config, db.userId), 'push.json');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { serverchanKey: sendKey, wecomWebhook: webhook });
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readPushSettings({ root: config.root }, db.user), { serverchanKey: sendKey, wecomWebhook: webhook });
  assert.deepEqual(db.kvGet('settings'), { theme: 'dark', accent: 'teal', pushTime: '07:05', language: 'zh-CN', autoDaily: false, dailyTime: '06:30' });
  const daily = await save({ autoDaily: true, dailyTime: '06:45' });
  assert.equal(daily.status, 200);
  assert.equal(daily.body.settings.autoDaily, true);
  assert.equal(daily.body.settings.dailyTime, '06:45');
  assert.equal(db.kvGet('settings').theme, 'dark');
  assert.match((await save({ dailyTime: '05:30' })).body.error, /06:00/);
  await save({ autoDaily: false, dailyTime: '06:30' });
  assert.equal(db.kvGet('profile').pushTime, '07:05');

  await request('/api/profile', { pushTime: '08:30' }, 'PUT');
  await save({ accent: 'indigo' });
  assert.equal((await get()).body.pushTime, '08:30');
  assert.equal(db.kvGet('settings').pushTime, '08:30');
  assert.deepEqual(readPushSettings(config, db.user), { serverchanKey: sendKey, wecomWebhook: webhook });
  await save({ serverchanKey: '' });
  assert.deepEqual(readPushSettings({ root: config.root }, db.user), { serverchanKey: '', wecomWebhook: webhook });
  await save({ wecomWebhook: '' });
  assert.deepEqual((await get()).body.pushChannels, defaultSettings.pushChannels);
});

test('推送配置文件写入失败时，外观与档案的同一次更新回滚', async t => {
  const { config, db, request } = fixture(t);
  writeFileSync(path.join(config.root, '.secrets'), '无法作为目录');
  const response = await request('/api/settings', { theme: 'dark', pushTime: '07:30', serverchanKey: sendKey }, 'PUT');
  assert.equal(response.status, 500);
  assert.equal(db.kvGet('settings'), null);
  assert.equal(db.kvGet('profile').pushTime, '08:00');
  assert.deepEqual(config.push, { serverchanKey: '', wecomWebhook: '' });
});

test('设置返回最近十条脱敏推送，业务导出排除配置密钥、旧错误与业务文本中的凭据', async t => {
  const { config, db, request } = fixture(t);
  await request('/api/settings', { serverchanKey: sendKey, wecomWebhook: webhook }, 'PUT');
  const modelKey = 'inactive-model-credential';
  await connect({ ...config, user: db.user }, { providerId: 'deepseek', apiKey: modelKey }, { fetchImpl: async () => Response.json({ data: ['m'] }) });
  addCard(db, 'card', 1, {
    yours: `业务描述 ${modelKey} ${sendKey}`,
    signals: [{ url: 'https://public.example/story' }],
    recipe: { references: [{ url: 'https://user:legacy-pass@public.example/story' }], apiKey: 'historic-model-secret' },
  });
  db.run("INSERT INTO drops (user_id, id, text, created_at, status) VALUES ($user,'d', ?, ?, 'new')", `资料 ${webhook} token=drop-secret`, AT);
  db.run("UPDATE sources SET config = ? WHERE id = 'ph'",
    JSON.stringify({ url: 'https://example.org/feed?q=feed&access_token=rss-secret', headers: { Authorization: 'Bearer header-secret' } }));
  for (let i = 0; i < 11; i++) {
    db.run("INSERT INTO pushes (user_id, day, channel, title, body, sent_at, ok, error) VALUES ($user,?, 'wecom', '小念', ?, ?, 0, ?)",
      DAY, '业务推送 ' + i, `${AT}/${i}`, `企业微信返回 400：${webhook} SCTunrelatedSecret1234`);
  }
  const { body: settings } = await request('/api/settings');
  assert.equal(settings.pushLogs.length, 10);
  assert.equal(settings.pushLogs[0].sentAt, `${AT}/10`);
  assert.equal(settings.pushLogs[0].error, '企业微信返回 400');
  assert.equal(settings.pushLogs.at(-1).sentAt, `${AT}/1`);
  const state = (await request('/api/state')).body;
  assert.equal(state.push.last.error, '企业微信返回 400');
  assert.deepEqual(state.settings, settings);
  const { status, body: out } = await request('/api/settings/export');
  assert.equal(status, 200);
  assert.equal(out.brand, 'nian');
  assert.deepEqual(Object.keys(out).sort(), ['brand', 'cardChats', 'cards', 'decisions', 'dialogs', 'dimensionEvents', 'discoveries', 'drops',
    'exportedAt', 'feedback', 'itemRescues', 'itemStates', 'items', 'ledger', 'me', 'preferences', 'profile', 'pushes', 'runs',
    'settings', 'shiftHistory', 'shiftStates', 'shifts', 'sourcePreferences', 'sources', 'trials', 'waits']);
  assert.equal(out.cards[0].body.signals[0].url, 'https://public.example/story');
  assert.match(out.cards[0].body.yours, /业务描述/);
  for (const secret of [webhook, 'webhook-private-value', sendKey, modelKey, 'historic-model-secret', 'SCTunrelatedSecret', 'legacy-pass', 'rss-secret', 'header-secret', 'drop-secret']) {
    assert.ok(!JSON.stringify(out).includes(secret), secret);
  }
});

test('state 用同一规则清洗两类卡片链接，信号源只按最近七天算产出比', async t => {
  const { db, request } = fixture(t);
  const card = addCard(db, 'card', 1, {
    signals: [{ url: 'http://127.0.0.1/private' }, { url: 'https://books.example/reference' }],
    recipe: { references: [{ url: 'https://user:pass@example.org/' }, { url: 'https://books.example/reference' }] },
  });
  seedItems(db, DAY, [item(1), item(2), item(3)]);
  seedItems(db, '2026-11-20', [item(4)]);
  seedItems(db, '2026-11-28', [item(5)]);
  for (const id of ['aihot:e1', 'aihot:e2']) saveItemState(db, id, 'shift', '', 's-card');
  await request('/api/cards/card/decide', { v: 'try' });
  const state = (await request('/api/state')).body;
  assert.equal(state.brand, 'nian');
  assert.equal(state.emptyNote, state.today.emptyNote);
  const source = state.sources.find(s => s.id === 'aihot');
  assert.deepEqual([source.scanned, source.picked, source.ratio], [3, 1, 33.3]);
  assert.equal(state.sources.find(s => s.id === 'hn').ratio, null);
  assert.deepEqual(state.sources, state.signals.sources);
  const snapshot = (await request('/api/follow/items/trial/t-card')).body.cardSnapshot;
  assert.deepEqual(state.cards[0].signals, snapshot.signals);
  assert.deepEqual(state.cards[0].recipe, snapshot.recipe);
  assert.deepEqual(snapshot.signals.map(s => s.url), ['', card.signals[1].url]);
  assert.deepEqual(snapshot.recipe.references.map(s => s.url), ['', card.recipe.references[1].url]);
});

test('改一改逐轮保存合法补丁与预设，定稿合并原卡、分配编号并幂等记录反馈', async t => {
  const { db, config, llm, request } = fixture(t, {
    refine: ({ user }) => {
      const { messages } = JSON.parse(user);
      if (messages.length === 1) {
        return { reply: '减到 3 小时', draftPatch: { yours: '先做一个样机', cost: '3 小时', title: '不能改标题', test: { days: 3, steps: ['做一个样机'] } } };
      }
      return { reply: '现场测一次', draftPatch: { cheaper: '用现成样本', test: { pass: '真实样本跑通' } } };
    },
  });
  config.llm.refineModel = 'reviser';
  const original = addCard(db, 'a', 1);
  const other = addCard(db, 'b', 2);
  const call = (id, body) => request(`/api/cards/${id}/refine`, body);
  assert.equal((await call('a', {})).status, 400);
  assert.equal((await call('a', { message: ' ' })).status, 400);
  assert.equal((await call('a', { preset: 'bad' })).status, 400);
  assert.equal((await call('unknown', { preset: 'critique' })).status, 404);
  const first = await call('a', { preset: 'cut_4h' });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.draftPatch, { yours: '先做一个样机', cost: '3 小时', test: { days: 3, steps: ['做一个样机'] } });
  assert.deepEqual([first.body.round, first.body.messages.length, first.body.card.title], [1, 2, original.title]);
  assert.equal(JSON.parse(llm.calls[0].user).recipe.tools[0].name, '本机脚本');
  assert.equal(JSON.parse(llm.calls[0].user).profile.goals[0], '副业：做内容');
  assert.equal(llm.calls[0].model, 'reviser');

  config.llm.refineModel = '';
  const second = await call('a', { message: '怎么检验', preset: null });
  assert.equal(llm.calls[1].model, 'm');
  assert.deepEqual(JSON.parse(llm.calls[1].user).messages.slice(0, 2), first.body.messages);
  assert.deepEqual([second.body.round, second.body.messages.length], [2, 4]);
  assert.deepEqual(second.body.draftPatch.test, { days: 3, steps: ['做一个样机'], pass: '真实样本跑通' });
  assert.equal(JSON.parse(db.get("SELECT body FROM cards WHERE id = 'a'").body).yours, original.yours);
  assert.deepEqual(JSON.parse(db.get("SELECT presets_json FROM card_chats WHERE card_id = 'a'").presets_json), ['cut_4h']);
  await call('b', { message: '先看看可怎么改' });

  const forge = (id, body = {}) => request(`/api/cards/${id}/forge`, body);
  assert.equal((await forge('a', { applyPatch: 'yes' })).status, 400);
  assert.equal((await forge('unknown')).status, 404);
  const [a, b] = await Promise.all([forge('a'), forge('b', { applyPatch: false })]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.deepEqual([a.body.card.serial, b.body.card.serial], ['#NIAN-001', '#NIAN-002']);
  assert.deepEqual(a.body.card.test, { ...original.test, days: 3, steps: ['做一个样机'], pass: '真实样本跑通' });
  assert.equal(a.body.card.tier, 'blueprint');
  assert.deepEqual(a.body.card.blueprint, {
    serial: '#NIAN-001', coreBet: '先做一个样机', mvpScope: ['做一个样机'], nonGoals: ['验证结束前不扩大范围'],
    recipe: original.recipe.tools, steps: ['做一个样机'], passLine: '真实样本跑通', stopLine: original.test.stop,
  });
  assert.deepEqual(b.body.card.test, other.test);
  assert.equal(b.body.card.yours, other.yours);
  assert.deepEqual(a.body.state.today.cards.find(c => c.id === 'a'), a.body.card);
  assert.deepEqual((await forge('a')).body.card, a.body.card);
  assert.equal((await call('a', { message: '再改' })).status, 409);
  assert.deepEqual(db.all('SELECT event_type FROM feedback_events ORDER BY rowid').map(r => r.event_type), ['forge', 'cut_4h', 'forge']);
  const decided = await request('/api/cards/a/decide', { v: 'try' });
  assert.equal(decided.body.follow.trials[0].serial, '#NIAN-001');
  assert.equal(decided.body.follow.trials[0].total, 3);
});

test('改一改未接模型返回 503，并发回合和途中拍板不会覆盖新状态', async t => {
  const gate = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const { db, request, use } = fixture(t, { refine: async ({ user }) => {
    if (JSON.parse(user).messages.at(-1).content === '慢请求') {
      entered.resolve();
      await gate.promise;
    }
    return { reply: '调整完成', draftPatch: {} };
  } });
  addCard(db, 'a', 1);
  addCard(db, 'b', 2);
  const edit = id => `/api/cards/${id}/refine`;
  const offline = use({ live: false, name: 'none' });
  assert.equal((await offline(edit('a'), { message: '先改一下' })).status, 503);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM card_chats').n, 0);
  const slow = request(edit('a'), { message: '慢请求' });
  await entered.promise;
  assert.equal((await request(edit('a'), { message: '快请求' })).status, 200);
  gate.resolve();
  assert.equal((await slow).status, 409);
  assert.equal(db.get("SELECT round FROM card_chats WHERE card_id = 'a'").round, 1);

  const pause = Promise.withResolvers();
  const enteredAgain = Promise.withResolvers();
  const slowModel = use(createFixtureLlm({ refine: async () => {
    enteredAgain.resolve();
    await pause.promise;
    return { reply: '旧结果', draftPatch: { cost: '1 小时' } };
  } }));
  const waitForModel = slowModel(edit('b'), { message: '这张也改' });
  await enteredAgain.promise;
  assert.equal((await request('/api/cards/b/decide', { v: 'pass' })).status, 200);
  pause.resolve();
  assert.equal((await waitForModel).status, 409);
  assert.equal((await request(edit('b'), { message: '再改' })).status, 409);
  assert.equal((await request('/api/cards/b/forge', {})).status, 409);
  assert.equal(db.get("SELECT round FROM card_chats WHERE card_id = 'b'"), undefined);
});

test('开工记录核对卡片与试做，按类型与 ID 分别幂等', async t => {
  const { db, request } = fixture(t);
  addCard(db, 'same', 1);
  db.run("INSERT INTO trials (user_id, id, title, steps, total_days, start_day) VALUES ($user,'same', '独立试做', '[]', 7, ?)", DAY);
  const launch = (kind, id) => request(`/api/follow/export/${kind}/${id}/launch`, {});
  assert.equal((await launch('wait', 'same')).status, 400);
  assert.equal((await launch('card', 'missing')).status, 404);
  assert.equal((await launch('trial', 'missing')).status, 404);
  for (const kind of ['card', 'trial']) {
    const out = await Promise.all([launch(kind, 'same'), launch(kind, 'same')]);
    for (const { status, body } of out) {
      assert.equal(status, 200);
      assert.equal(body.ok, true);
      assert.equal(body.state.follow.achievements.find(a => a.id === 'ach-prompt-launch').unlocked, true);
    }
  }
  assert.deepEqual(db.all("SELECT entity_type, entity_id FROM feedback_events WHERE event_type = 'prompt_launch' ORDER BY rowid").map(row => ({ ...row })),
    [{ entity_type: 'card', entity_id: 'same' }, { entity_type: 'trial', entity_id: 'same' }]);
});
