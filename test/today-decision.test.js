import assert from 'node:assert/strict';
import './register-web.js';
import test from 'node:test';

const web = (p) => import(new URL(`../web/${p}`, import.meta.url).href);
const { renderToString } = await import('preact-render-to-string');
const { html } = await web('core/html.js');
const store = await web('core/store.js');
const { client } = await web('core/api.js');
const { toastMessage } = await web('core/toast.js');
const { CardFoot } = await web('features/today/DeckCard.js');
const { decide, undoDecide, setReason, decideBacklog, clearAutoAdvance } = await web('features/today/actions.js');
const { slices, resetSession } = store;
const foot = () => renderToString(html`<${CardFoot} card=${{ id: 'a' }} />`);
const state = { today: { cards: [{ id: 'a', decision: 'try' }] } };

// 演示模式不会在拍板后安排依赖浏览器 DOM 的 Star 弹窗。
test.before(() => { globalThis.location = { search: '?demo=1' }; });
test.after(() => { delete globalThis.location; });
test.afterEach(() => {
  clearAutoAdvance();
  resetSession();
});

test('拍板立即反馈，确认前不盖章、不并发写入', async (t) => {
  const request = Promise.withResolvers();
  const write = t.mock.method(client, 'decideCard', () => request.promise);
  const undo = t.mock.method(client, 'undoCard');
  const reason = t.mock.method(client, 'setCardReason');
  const pending = decide('a', 'try');
  assert.match(foot(), /aria-busy="true"/);
  assert.equal(foot().match(/提交中/g)?.length, 1);
  assert.equal(foot().match(/ disabled/g)?.length, 4);
  assert.ok(!slices.today.peek().freshStampId);
  await Promise.all([decide('a', 'pass'), undoDecide('a'), setReason('a', 'x'), decideBacklog('b', 'wait')]);
  assert.equal(write.mock.callCount(), 1);
  assert.equal(undo.mock.callCount() + reason.mock.callCount(), 0);
  request.resolve({ state });
  await pending;
  assert.equal(slices.today.peek().freshStampId, 'a');
  assert.doesNotMatch(foot(), /提交中| disabled/);
});

test('明确失败后解锁，网络不确定只读回一次', async (t) => {
  const write = t.mock.method(client, 'decideCard', async () => { throw Object.assign(new Error('不能拍板'), { status: 400 }); });
  const read = t.mock.method(client, 'getState', async () => state);
  await decide('a', 'try');
  assert.equal(toastMessage.peek().text, '不能拍板');
  assert.equal(read.mock.callCount(), 0);
  write.mock.mockImplementation(async () => { throw new Error('断网'); });
  await decide('a', 'try');
  assert.equal(write.mock.callCount(), 2);
  assert.equal(read.mock.callCount(), 1);
  assert.equal(slices.server.peek().today, state.today);
  assert.doesNotMatch(foot(), /提交中| disabled/);
});

test('重登后旧请求不能覆盖新会话或释放新请求', async (t) => {
  const old = Promise.withResolvers();
  const next = Promise.withResolvers();
  const write = t.mock.method(client, 'decideCard', () => old.promise);
  const pending = decide('a', 'try');
  resetSession();
  write.mock.mockImplementation(() => next.promise);
  const current = decide('a', 'pass');
  const before = toastMessage.peek();
  old.resolve(state);
  await pending;
  assert.equal(toastMessage.peek(), before);
  assert.equal(slices.server.peek().today.cards.length, 0);
  assert.equal(slices.today.peek().pendingDecision.action, 'pass');
  next.resolve({ today: { cards: [{ id: 'a', decision: 'pass' }] } });
  await current;
});

test('断网核对期间登出，读回的旧状态和提示都作废', async (t) => {
  const started = Promise.withResolvers();
  const read = Promise.withResolvers();
  t.mock.method(client, 'undoCard', async () => { throw new Error('断网'); });
  t.mock.method(client, 'getState', () => {
    started.resolve();
    return read.promise;
  });
  const pending = undoDecide('a');
  await started.promise;
  resetSession();
  const before = toastMessage.peek();
  read.resolve(state);
  await pending;
  assert.equal(toastMessage.peek(), before);
  assert.equal(slices.server.peek().today.cards.length, 0);
  assert.equal(slices.today.peek().pendingDecision, null);
});
