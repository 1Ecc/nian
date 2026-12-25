import assert from 'node:assert/strict';
import test from 'node:test';
import { createFixtureLlm } from '../server/llm/index.js';
import { ensureMe } from '../server/me.js';
import { decisionContext } from '../server/memory-context.js';
import { memoryRow, saveFact, saveIntent, syncMemoryWaits } from '../server/memory.js';
import { translateDay } from '../server/pipeline/translate.js';
import { saveItemState } from '../server/visibility.js';
import { cardDraft, item, seedItems, setup } from './helpers.js';

const day = '2026-12-07';
const at = `${day}T08:00:00.000Z`;
const empty = { waitChecks: [], skipped: [], emptyNote: '' };
const verification = (hours, yuan, prerequisites = []) => ({ hours, yuan, prerequisites });
const stored = db => db.all('SELECT body,refs_json FROM cards WHERE user_id=$user AND day=? ORDER BY rank', day)
  .map(row => ({ ...JSON.parse(row.body), refs: JSON.parse(row.refs_json) }));

function fixture(t, count, options = {}) {
  const context = setup(options);
  const { db, config } = context;
  t.after(() => db.close());
  db.kvSet('profile', { ...db.kvGet('profile'), goals: [] });
  ensureMe(db, config, day);
  for (let n = 1; n <= count; n++) {
    const shiftId = `shift-${n}`;
    db.run('INSERT INTO shifts (id,day,title,shift,owner_user_id) VALUES (?,?,?,?,?)', shiftId, day, `变化 ${n}`, '转写工具刚发布', db.userId);
    seedItems(db, day, [item(n, { summary: '普通笔记本可以免费离线转写' })]);
    saveItemState(db, `aihot:e${n}`, 'shift', '', shiftId);
  }
  return { ...context, day };
}

function rankPick(card) {
  const { shiftKey, slot, waitId, intentId, factIds, relation, lens } = card;
  return { shiftKey, slot, waitId, intentId, factIds, relation, lens, why: '这个变化可以验证' };
}

async function replay(context, cards, extra = {}) {
  const handlers = { rank: { ...empty, picks: cards.map(rankPick), ...extra }, translate: { ...empty, cards, ...extra } };
  const llm = createFixtureLlm(handlers);
  const stats = await translateDay({ ...context, llm });
  return { llm, stats };
}

for (const count of [8, 9]) {
  test(`${count} 条回放只拦违规目标，保留另一目标的机会和有依据的解释`, async t => {
    const context = fixture(t, count);
    const { db } = context;
    const a = saveIntent(db, null, { text: '做诊所前台工具' });
    const b = saveIntent(db, null, { text: '办亲子小课' });
    const watch = saveIntent(db, null, { text: '留意个人动画案例', mode: 'watch' });
    const scoped = saveFact(db, null, { kind: 'bottom_line', text: '绝不做直播', intentId: a.id });
    const global = saveFact(db, null, { kind: 'bottom_line', text: '绝不使用录音' });
    const expired = saveFact(db, null, { kind: 'stage_limit', text: '不接任何课程', validUntil: '2026-12-01' });
    const factA = saveFact(db, null, { kind: 'resource', text: '能联系前台', intentId: a.id });
    const factB = saveFact(db, null, { kind: 'resource', text: '有一间教室', intentId: b.id });
    const { stats, llm } = await replay(context, [
      cardDraft('S1', { intentId: a.id, title: '直播卖产品' }),
      cardDraft('S2', { intentId: b.id, title: '直播开一节课程', factIds: [factA.id, factB.id, 'f404'], fit: ['你擅长直播', '你能联系前台', '你有一间教室'] }),
      cardDraft('S3', { intentId: 'i404', title: '凭空绑定念头' }),
      cardDraft('S4', { intentId: watch.id, title: '误把关注当投入' }),
      cardDraft('S5', { intentId: a.id, title: '做超时验证', verification: verification(7, 0) }),
      cardDraft('S6', { intentId: '', slot: 'wild', title: '整理现成的录音', verification: verification(1, 0, ['使用录音文件']) }),
    ], { wontHits: [{ shiftKey: 'S2', factId: scoped.id, intentId: a.id }, { shiftKey: 'S2', factId: expired.id }] });
    assert.deepEqual(llm.calls.map(call => call.step), count === 8 ? ['translate'] : ['rank', 'translate']);
    assert.equal(stats.cards, 1);
    const [card] = stored(db);
    assert.equal(card.refs.intentId, b.id);
    assert.deepEqual(card.refs.facts, [{ id: factB.id, text: factB.text }]);
    assert.deepEqual(card.fit, ['你有一间教室']);
    assert.deepEqual(db.kvGet(`wont_hits:${day}`), { [scoped.text]: 1, [global.text]: 1 });
    assert.equal(db.get('SELECT fate_reason FROM user_shift_states WHERE shift_id=?', 'shift-5')?.fate_reason, '最小验证超过每周总时间');
    if (count === 9) assert.doesNotMatch(llm.calls[1].shared, /^S(?:3|4) /m);
  });

  test(`${count} 条回放区分免费、费用未知、越界和可做的小验证`, async t => {
    const context = fixture(t, count);
    const { db } = context;
    const watch = saveIntent(db, null, { text: '先关注前台改约', mode: 'watch' });
    db.kvSet('me_conditions', { invest: { hoursPerWeek: 2, budgetPerMonth: 0 } });
    await replay(context, [
      cardDraft('S1', { intentId: watch.id, title: '做免费验证', cost: '正式版另需 ¥900', verification: verification(0.5, 0) }),
      cardDraft('S2', { intentId: watch.id, title: '把未知费用写成免费', cost: '免费', verification: verification(1, null) }),
      cardDraft('S3', { intentId: watch.id, title: '高价验证', cost: '约 ¥1,200', verification: verification(1, 0) }),
      cardDraft('S4', { intentId: '', slot: 'wild', title: '超时验证', cost: '三至四小时' }),
    ]);
    assert.deepEqual(stored(db).map(card => [card.title, card.cost]), [['做免费验证', '约 0.5 小时，¥0，每月预算 ¥0']]);
    const reason = n => db.get('SELECT fate_reason FROM user_shift_states WHERE shift_id=?', `shift-${n}`)?.fate_reason;
    assert.equal(reason(2), '还不能确认可以零费用验证');
    assert.equal(reason(3), '最小验证超过每月预算');
    assert.equal(reason(4), '最小验证超过每周总时间');
  });

  test(`${count} 条回放仅以命中的同一变化唤醒等待目标`, async t => {
    const context = fixture(t, count);
    const { db } = context;
    const intent = saveIntent(db, null, { text: '做诊所前台工具', stage: '在等', waitingFor: '普通笔记本可以免费离线转写' });
    syncMemoryWaits(db, day);
    const waitId = memoryRow(db, 'intent', intent.id).wait_id;
    const drafts = [
      cardDraft('S1', { intentId: '', title: '误把等待当推进' }),
      cardDraft('S2', { slot: 'awaken', waitId, intentId: intent.id, waitEvidence: [{ signal: 1, quote: '云端工具永久免费' }] }),
    ];
    const checks = { waitChecks: [{ waitId, shiftKey: 'S2', hit: true, note: '条件已齐' }] };
    await replay(context, drafts, checks);
    assert.equal(stored(db).length, 0);
    assert.equal(db.get('SELECT hit FROM waits WHERE user_id=$user AND id=?', waitId).hit, 0);
    db.run("UPDATE user_shift_states SET fate='pool' WHERE user_id=$user");
    drafts[1].waitEvidence = [{ signal: count === 8 ? 2 : 1, quote: '普通笔记本可以免费离线转写' }];
    await replay(context, drafts, checks);
    assert.deepEqual(stored(db).map(card => [card.slot, card.waitId, card.refs.intentId]), [['awaken', waitId, intent.id]]);
  });
}

test('明确重点优先占位，同一次试做的新结果重编译具体目标的上下文', async t => {
  const context = fixture(t, 2, { maxCards: 1 });
  const { db } = context;
  const a = saveIntent(db, null, { text: '做诊所前台工具', priority: 1, success: '前台能复述三个改约步骤' });
  const b = saveIntent(db, null, { text: '做亲子课程' });
  const before = decisionContext(db, day);
  assert.match(before.text, /用户指定优先[\s\S]*成功标准：前台能复述三个改约步骤/);
  await replay(context, [cardDraft('S1', { intentId: b.id }), cardDraft('S2', { intentId: a.id, title: '文字模拟改约' })]);
  assert.deepEqual(stored(db).map(card => card.refs.intentId), [a.id]);
  const card = db.get('SELECT id FROM cards WHERE user_id=$user AND day=?', day);
  db.run(`INSERT INTO trials (user_id,id,card_id,title,steps,total_days,start_day,result,result_at)
    VALUES ($user,'t-replay',?,'文字模拟改约','[]',4,?,'go',?)`, card.id, day, at);
  db.run(`INSERT INTO ledger (user_id,id,card_id,verdict,title,day,impact)
    VALUES ($user,'l-t-replay',?,'go','文字模拟改约',?,'确认要补通知给接班人')`, card.id, day);
  const after = decisionContext(db, day);
  assert.notEqual(after.fingerprint, before.fingerprint);
  assert.match(after.text, /最近进展：试成了「文字模拟改约」 · 确认要补通知给接班人/);
  assert.equal(decisionContext(db, day).fingerprint, after.fingerprint);
});

test('每周时间的未知和明确零值产生不同决定', async t => {
  for (const [hoursPerWeek, expected] of [[undefined, 1], [0, 0]]) {
    const context = fixture(t, 1);
    saveIntent(context.db, null, { text: '留意前台改约案例', mode: 'watch' });
    const intentId = context.db.get('SELECT id FROM me_intents WHERE user_id=$user').id;
    context.db.kvSet('me_conditions', { invest: { hoursPerWeek } });
    const { llm, stats } = await replay(context, [cardDraft('S1', { intentId, verification: verification(0.5, null) })]);
    assert.match(llm.calls[0].user, hoursPerWeek === 0 ? /每周能投入 0 小时/ : /每周能投入的时间未知/);
    assert.equal(stats.cards, expected);
    if (expected) assert.match(stored(context.db)[0].cost, /费用待核实/);
    else assert.equal(stats.emptyReason, 'over_budget_time');
  }
});

test('写卡回包不能把挑中的主卡改写成另一推进目标', async t => {
  const context = fixture(t, 9);
  const a = saveIntent(context.db, null, { text: '做诊所前台工具' });
  const b = saveIntent(context.db, null, { text: '做亲子课程' });
  const writing = cardDraft('S1', { intentId: b.id });
  const llm = createFixtureLlm({
    rank: { ...empty, picks: [rankPick({ ...writing, intentId: a.id })] },
    translate: { ...empty, cards: [writing] },
  });
  assert.equal((await translateDay({ ...context, llm })).cards, 0);
  assert.deepEqual(llm.calls.map(call => call.step), ['rank', 'translate']);
});

for (const count of [8, 9]) {
  test(`${count} 条候选合并同一模型发布，保留其他产品，低价值建议不做`, async t => {
    const context = fixture(t, count);
    const { db } = context;
    const intent = saveIntent(db, null, { text: '做美妆视频' });
    saveFact(db, null, { kind: 'background', text: '没写过代码的美妆博主' });
    for (const [i, title] of ['混元 Hy4.1 Flash 开源', '用 HY4.1-flash 做表格', '字幕工具上线'].entries()) {
      db.run('UPDATE shifts SET title=? WHERE id=?', title, 'shift-' + (i + 1));
    }
    db.run("UPDATE items SET title='用 GLB 和 PBR 展示商品' WHERE id='aihot:e1'");
    const base = { intentId: intent.id, verification: verification(1, 15), cost: '$2' };
    await replay(context, [
      cardDraft('S1', { ...base, title: '用 API 做商品展示' }),
      cardDraft('S2', { ...base, title: '做表格' }),
      cardDraft('S3', { ...base, title: '做字幕', against: ['只是复刻官方教程，价值很低'] }),
    ]);
    const cards = stored(db);
    assert.deepEqual(cards.map(c => c.title), ['用 软件接口 做商品展示', '做字幕']);
    assert.doesNotMatch(cards[0].signals[0].text, /GLB|PBR/);
    assert.match(cards[0].cost, /¥15.*预算 ¥300/);
    assert.equal(cards[1].suggest, 'pass');
    assert.doesNotMatch(cards[1].cost, /\$/);
  });
}

test('反方否认行动或收益时不建议试，正文和验证标准不露变化编号，预算不重复', async t => {
  const context = fixture(t, 3);
  const intent = saveIntent(context.db, null, { text: '做记账产品' });
  const base = { intentId: intent.id };
  const first = cardDraft('S1', { ...base, title: '理解变化', cost: '费用待核实。',
    against: ['对个人没有可落地的动作，主要影响的是对 S12 的解读'] });
  first.test.pass = '说出它改变了你对S12的哪句判断';
  await replay(context, [first,
    cardDraft('S2', { ...base, title: '减少打扰', cost: '在每月 ¥300 预算内。', against: ['不会直接带来记账产品的收入'] }),
    cardDraft('S3', { ...base, title: '查账', suggestWhy: '没有直接价值' })]);
  const cards = stored(context.db);
  assert.deepEqual(cards.map(c => c.suggest), ['pass', 'pass', 'pass']);
  assert.doesNotMatch(JSON.stringify(cards), /S12/);
  assert.deepEqual(cards.slice(0, 2).map(c => c.cost), ['费用待核实，每月预算 ¥300', '在每月 ¥300 预算内。']);
});
