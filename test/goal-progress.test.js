import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixtureLlm } from '../server/llm/index.js';
import { decisionContext } from '../server/memory-context.js';
import { memoryRow, saveIntent } from '../server/memory.js';
import { createApi, setup, cardDraft } from './helpers.js';

const day = '2026-12-13';
function app(t, handlers = {}) {
  const { db, config } = setup();
  t.after(() => db.close());
  db.kvSet('profile', { confirmed: true, hours: 4, goals: [] });
  const llm = createFixtureLlm(handlers);
  const api = createApi({ db, config, llm, now: () => new Date(day + 'T04:00:00Z') });
  const call = (route, body = {}, method = 'POST') => api(method, '/api/' + route, {}, body);
  const seed = (intentId = 'i1', id = 'card1', lens = '') => db.run(
    'INSERT INTO cards(user_id,id,day,rank,body,refs_json,created_at) VALUES ($user,?,?,?,?,?,?)',
    id, day, 1, JSON.stringify(cardDraft('S1', { title: '验证邀请办法' })), JSON.stringify({ intentId, lens }), day);
  return { db, call, seed, llm };
}
const row = (id, field, value, quote = value, scope) => ({ id, field, value, source: 'u1', quote, ...(scope && { scope }) });
const draft = (...draft) => ({ reply: '整理好了。', ask: '', draft, lenses: [], options: [] });

test('一句话同时得到关注、重点目标、成功标准、背景和局部规则，取消所属目标时不能误写全局', async t => {
  const msg = '我是产品经理。先看看剪辑。优先做预约助手，有三位用户愿意试就成。预约助手绝不直播。';
  const { call, db } = app(t, { 'me-dialog': draft(
    row('+3', '底线', '绝不直播', '预约助手绝不直播', '+2'),
    row('+1', '念头', '剪辑', '先看看剪辑'),
    row('+2', '念头', '预约助手'), row('+2', '优先', '这件优先', '优先做预约助手'),
    row('+2', '成功标准', '三位用户愿意试'),
    row('+4', '背景', '产品经理', '我是产品经理'),
  ) });
  const { session } = await call('me/dialog', { scene: 'me', message: msg });
  assert.equal(session.status, 'drafted');
  assert.match(session.draft[0].label, /预约助手/);
  await assert.rejects(call('me/dialog/commit', { sessionId: session.id, accept: ['+3'] }), { status: 400 });
  assert.equal(db.all('SELECT * FROM me_facts WHERE user_id=$user').length, 0);
  const result = await call('me/dialog/commit', { sessionId: session.id, accept: session.draft.map(r => r.row) });
  const { intents, facts } = result.me.memory;
  assert.equal(intents[0].success, '三位用户愿意试');
  assert.equal(intents[0].priority, 1);
  assert.equal(intents[1].mode, 'watch');
  assert.equal(facts.find(f => f.kind === 'bottom_line').intentId, intents[0].id);
  assert.equal(facts.find(f => f.kind === 'background').intentId, null);
  assert.deepEqual(result.state.profile.wont, []);
  assert.match(decisionContext(db, day).text, /三位用户愿意试/);
});

test('本人稳定兴趣可以记作背景，不把兴趣变成任务或职业', async t => {
  const msg = '我对动画幕后制作感兴趣';
  const { call } = app(t, { 'me-dialog': draft(row('+1', '背景', msg)) });
  const { session } = await call('me/dialog', { scene: 'me', message: msg });
  const { me } = await call('me/dialog/commit', { sessionId: session.id, accept: ['+1'] });
  assert.equal(me.memory.intents.length, 0);
  assert.equal(me.memory.facts[0].kind, 'background');
  assert.equal(me.memory.facts[0].text, msg);
});

test('手写未知、每月零元、清除投入三个状态不同，不能用默认数覆盖', async t => {
  const { call, db } = app(t);
  await call('me/intents', { text: '关注新工具', mode: 'watch' });
  const save = invest => call('me/conditions', { invest }, 'PUT');
  await save({ hoursPerWeek: 1.5, budgetPerMonth: null });
  await call('profile', { confirmed: true }, 'PUT');
  assert.match(decisionContext(db, day).text, /1.5 小时；每月预算未知/);
  await save({ budgetPerMonth: 0 });
  assert.match(decisionContext(db, day).text, /¥0/);
  const out = await save({ budgetPerMonth: null, hoursPerWeek: null });
  assert.deepEqual(out.me.conditions.invest, {});
  assert.deepEqual(out.state.profileMissing, ['hours']);
});

test('试做、卡点、结算按引用回到原目标与下轮上下文。仅确认后改写旧卡点', async t => {
  const { db, call, seed, llm } = app(t, { learn: { discoveries: [
    { tier: 'heavy', evidenceIds: ['blocker:t-card1'], text: '卡点发生变化',
      change: { op: 'update_blocker', id: 'i1', text: '找不到愿意试用的人' } },
    { tier: 'heavy', evidenceIds: ['blocker:t-card1'], text: '另一个目标也卡住了',
      change: { op: 'update_blocker', id: 'i2', text: '不该被覆盖的卡点' } },
  ] } });
  await call('me/intents', { text: '预约助手', blocker: '还没做出原型', priority: 1 });
  await call('me/intents', { text: '视频剪辑' });
  seed();
  const context = () => decisionContext(db, day).text;
  assert.doesNotMatch(context(), /验证邀请办法/);
  let state = await call('cards/card1/decide', { v: 'try' });
  assert.equal(state.me.memory.intents[0].progress.kind, 'trial');
  assert.match(context(), /验证邀请办法/);
  await call('trials/t-card1/step', { i: 0, done: true });
  assert.match(context(), /1\/3/);
  await call('trials/t-card1/note', { text: '找不到愿意试用的人', kind: 'blocker' });
  assert.match(context(), /找不到愿意试用的人/);
  state = await call('trials/t-card1/result', { r: 'stop' });
  assert.equal(state.me.memory.intents[0].progress.kind, 'stop');
  assert.equal(state.me.memory.intents[1].progress, null);
  assert.match(context(), /试过后停了/);
  assert.equal(llm.calls.length, 0);
  const { proposals } = await call('me/discoveries/summarize');
  assert.equal(proposals.length, 1);
  assert.equal(memoryRow(db, 'intent', 'i1').blocker, '还没做出原型');
  await call('me/discoveries/' + proposals[0].id + '/confirm');
  assert.equal(memoryRow(db, 'intent', 'i1').blocker, '找不到愿意试用的人');
  assert.equal(memoryRow(db, 'intent', 'i1').completed, 0);
  await call('me/intents/i1/forget');
  assert.doesNotMatch(context(), /预约助手|试用的人|邀请办法/);
});

test('改理由、改拍、撤销仅抵消当前卡的降权，保留后来的修改，忙碌不跨周', async t => {
  const { call, db, seed } = app(t);
  await call('me/intents', { text: '学剪辑' });
  const lens = '视频自动配音';
  saveIntent(db, 'i1', { lenses: [{ text: lens, weight: 1 }] });
  const weight = () => JSON.parse(memoryRow(db, 'intent', 'i1').lenses_json)[0].weight;
  seed('i1', 'c', lens);
  await call('cards/c/decide', { v: 'pass' });
  const reason = reason => call('cards/c/reason', { reason });
  await reason('方向不对路');
  assert.equal(weight(), 0.5);
  await call('me/intents/i1', { success: '发布一条短片' }, 'PATCH');
  await reason('本周精力顾不上');
  assert.equal(weight(), 1);
  assert.match(decisionContext(db, day).text, /本周只考虑/);
  assert.doesNotMatch(decisionContext(db, '2026-12-14').text, /本周只考虑/);
  await reason('方向不对路');
  assert.equal(weight(), 0.5);
  await call('cards/c/decide', { v: 'wait' });
  assert.equal(weight(), 1);
  await call('cards/c/decide', { v: 'pass' });
  await reason('方向不对路');
  assert.equal(weight(), 0.5);
  const after = await call('cards/c/undo');
  assert.equal(weight(), 1);
  assert.equal(after.me.memory.intents[0].success, '发布一条短片');
  assert.equal(after.me.memory.intents[0].progress, null);
});
