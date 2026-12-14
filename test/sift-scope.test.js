import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { openDb } from '../server/db.js';
import { createFixtureLlm, createLlm, createSwitchableLlm, LlmError, LlmPending } from '../server/llm/index.js';
import { runPublicDay } from '../server/pipeline/public-sift.js';
import { getRun, runDaily, seedSources } from '../server/pipeline/run.js';
import { siftDay } from '../server/pipeline/sift.js';
import { saveItemState, saveRescue, visibleItems, visibleShifts } from '../server/visibility.js';
import { cardDraft, item, seedItems, seedPrivateItems, setup } from './helpers.js';

const day = '2026-11-12';
const yesterday = '2026-11-11';
const change = { title: '能力变化', shift: '现在可以做到了', who: '个人', kind: '能力', items: [1] };
const noCards = { cards: [], skipped: [], waitChecks: [], emptyNote: '' };
const portrait = { headline: '一个习惯动手的人。', tags: [], lines: [{ text: '你在尝试做样机或内容', ref: 'other' }] };

test('公共归并只见内建信源，私人投递、未知信源和混合旧预告留在私人归并', async t => {
  const { db: fixtureDb, config } = setup();
  fixtureDb.close();
  const db = openDb(':memory:');
  t.after(() => db.close());
  seedSources(db);
  db.run('UPDATE sources SET enabled=0');
  db.kvSet('profile', { confirmed: true, goals: ['做样机'], hours: 4 });
  db.run(`INSERT INTO shifts (id,day,title,shift,stage,missing_evidence,owner_user_id)
          VALUES ('old-mixed',?,'私人旧预告','变化','emerging','私人旧条件',$user)`, yesterday);
  seedItems(db, yesterday, [item(2)]);
  seedItems(db, yesterday, [item(3)], 'drop');
  db.run("UPDATE items SET owner_user_id=$user WHERE id='drop:e3'");
  saveItemState(db, 'aihot:e2', 'shift', '', 'old-mixed');
  saveItemState(db, 'drop:e3', 'shift', '', 'old-mixed');

  seedItems(db, day, [item(1), item(4, { score: 10 }), item(6, { score: 10 })]);
  saveRescue(db, 'aihot:e6', true, day);
  seedItems(db, day, [item(5, { url: item(1).url, summary: '私人订阅摘要' })], 'unrecognized-source');
  db.run("UPDATE items SET owner_user_id=$user WHERE id='unrecognized-source:e5'");
  db.run("INSERT INTO drops (id,text,created_at,status,user_id) VALUES ('d','私人投递附言',?,'new',$user)", day);

  const llm = createFixtureLlm({
    sift: req => {
      if (req.scope === 'public') {
        assert.match(req.user, /摘要 1/);
        assert.doesNotMatch(req.user, /私人|old-mixed|摘要 [46]/);
        return { shifts: [{ ...change, continues: 'old-mixed' }], ignored: [] };
      }
      assert.equal(req.scope, 'private');
      assert.match(req.user, /私人投递附言/);
      assert.match(req.user, /私人订阅摘要/);
      assert.match(req.user, /old-mixed/);
      assert.match(req.user, /摘要 6/);
      assert.doesNotMatch(req.user, /摘要 1/);
      const drop = Number(req.user.match(/^\[(\d+)\].*私人投递附言/m)[1]);
      return { shifts: [{ ...change, items: [drop], continues: 'old-mixed' }], ignored: [] };
    },
    translate: noCards, portrait,
  });

  await runPublicDay({ db, config, day, scheduleAt: Date.parse(day + 'T08:00Z'), ctx: { publicLlm: llm } });
  const run = await runDaily({ db, config, llm, day });
  assert.equal(run.stage, 'done', run.error || run.note);
  assert.deepEqual(llm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'translate', 'portrait']);
  const state = id => db.get(`SELECT fate,shift_id FROM ${visibleItems} WHERE id=?`, id);
  assert.equal(state('aihot:e1').shift_id, db.get("SELECT public_shift_id AS id FROM items WHERE id='aihot:e1'").id);
  assert.equal(state('aihot:e4').fate, 'weak');
  assert.equal(state('drop:d').shift_id, 'old-mixed');
  assert.equal(run.stats.siftPrivate.candidates, 3);
});

test('私人归并等待模型时保留公共结果，续跑只调用未完成的步骤', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  seedItems(db, day, [item(1)]);
  seedItems(db, day, [item(8), item(9, { url: item(8).url })], 'custom');
  db.run("UPDATE items SET owner_user_id=$user WHERE source_id='custom'");
  let privatePrompt;
  const llm = createFixtureLlm({
    sift: req => {
      if (req.scope === 'public') return { shifts: [change], ignored: [] };
      if (privatePrompt === undefined) {
        privatePrompt = req.user;
        throw new LlmPending('私人模型暂不可用');
      }
      assert.equal(req.user, privatePrompt);
      return { shifts: [], ignored: [] };
    },
    translate: noCards, portrait,
  });

  const options = { db, config, llm, day };
  await runPublicDay({ ...options, scheduleAt: Date.parse(day + 'T08:00Z'), ctx: { publicLlm: llm } });
  const waiting = await runDaily(options);
  assert.equal(waiting.stage, 'awaiting-llm');
  assert.equal(waiting.stats.sift.shifts, 1);
  assert.equal(getRun(db, day).stats.sift.shifts, 1);
  assert.equal(getRun(db, day).stats.siftPrivate, undefined);
  assert.equal(db.get(`SELECT fate FROM ${visibleItems} WHERE id='custom:e9'`).fate, 'new');

  const done = await runDaily(options);
  assert.equal(done.stage, 'done', done.error || done.note);
  assert.equal(done.stats.sift.shifts, 1);
  assert.equal(done.stats.siftPrivate.dup, 1);
  assert.equal(db.get(`SELECT fate FROM ${visibleItems} WHERE id='custom:e9'`).fate, 'dup');
  assert.deepEqual(llm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'private', 'translate', 'portrait']);
});

test('一人的捞回、投递和自建信源只进入自己的私人归并', async t => {
  const { db: owner, config } = setup();
  t.after(() => owner.close());
  owner.run(`INSERT INTO users (id,username,role,password_hash,created_at)
    VALUES ('test-member','test-member','member','unused',?)`, day);
  const member = owner.forUser('test-member');
  member.kvSet('profile', owner.kvGet('profile'));
  seedItems(owner, day, [item(1), item(4, { score: 10, summary: '低分捞回材料' })]);
  saveRescue(owner, 'aihot:e4', true, day);
  owner.run(`INSERT INTO sources (id,kind,name,owner_user_id,enabled,created_at)
    VALUES ('custom','rss','自建源',$user,0,?)`, day);
  seedItems(owner, day, [item(5, { summary: '主人自建源材料' })], 'custom');
  owner.run("UPDATE sources SET enabled=1 WHERE id='custom' AND owner_user_id=$user");
  owner.run("UPDATE items SET owner_user_id=$user WHERE source_id='custom'");
  owner.run(`INSERT INTO drops (id,text,created_at,status,user_id)
    VALUES ('owner-drop','主人私有投递',?,'new',$user)`, day);

  const privateContent = /低分捞回材料|主人私有投递|主人自建源材料|主人私人预告/;
  const ownerLlm = createFixtureLlm({
    sift: req => {
      if (req.scope === 'public') {
        assert.match(req.user, /摘要 1/);
        assert.doesNotMatch(req.user, privateContent);
        return { shifts: [change], ignored: [] };
      }
      assert.equal(req.scope, 'private');
      for (const expected of ['低分捞回材料', '主人私有投递', '主人自建源材料']) assert.ok(req.user.includes(expected));
      const number = Number(req.user.match(/^\[(\d+)\].*低分捞回材料/m)[1]);
      return { shifts: [{ ...change, title: '主人私人预告', stage: 'emerging', items: [number], missingEvidence: '缺实测' }], ignored: [] };
    },
    translate: noCards, portrait,
  });
  const memberLlm = createFixtureLlm({
    sift: req => {
      assert.equal(req.scope, 'public');
      assert.doesNotMatch(req.user, privateContent);
      return { shifts: [change], ignored: [] };
    },
    translate: req => {
      assert.doesNotMatch(req.shared + req.user, privateContent);
      return noCards;
    },
    portrait,
  });
  const fetchImpl = async () => new Response('<rss><channel></channel></rss>');
  const options = { config, day, ctx: { fetchImpl } };
  await runPublicDay({ ...options, db: owner, scheduleAt: Date.parse(day + 'T08:00Z'), ctx: { fetchImpl, publicLlm: ownerLlm } });
  const a = await runDaily({ ...options, db: owner, llm: ownerLlm });
  assert.equal(a.stage, 'done', a.error || a.note);
  const b = await runDaily({ ...options, db: member, llm: memberLlm });
  assert.equal(b.stage, 'done', b.error || b.note);
  assert.deepEqual(ownerLlm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'translate', 'portrait']);
  assert.deepEqual(memberLlm.calls.map(req => req.scope ?? req.step), ['translate', 'portrait']);
  assert.equal(b.stats.siftPrivate.candidates, 0);
  const state = db => db.get(`SELECT fate,rescued FROM ${visibleItems} WHERE id='aihot:e4'`);
  assert.deepEqual({ ...state(owner) }, { fate: 'shift', rescued: 1 });
  assert.deepEqual({ ...state(member) }, { fate: 'weak', rescued: 0 });
  assert.equal(owner.get("SELECT owner_user_id FROM items WHERE id='aihot:e4'").owner_user_id, null);
  assert.equal(member.get(`SELECT COUNT(*) AS n FROM ${visibleItems} WHERE source_id IN ('custom','drop')`).n, 0);
  assert.equal(member.get(`SELECT COUNT(*) AS n FROM ${visibleShifts} WHERE owner_user_id<>$user`).n, 0);

  // 预告的来源范围在写入时确定，用户撤销捞回后也不能把私人预告送进公共提示。
  saveRescue(owner, 'aihot:e4', false, day);
  const tomorrow = '2026-11-13';
  seedItems(owner, tomorrow, [item(10)]);
  seedItems(owner, tomorrow, [item(11)], 'custom');
  owner.run("UPDATE items SET owner_user_id=$user WHERE id='custom:e11'");
  const previews = createFixtureLlm({ sift: req => {
    if (req.scope === 'public') assert.doesNotMatch(req.user, privateContent);
    else assert.match(req.user, /主人私人预告/);
    return { shifts: [], ignored: [] };
  } });
  await siftDay({ db: owner, config, llm: previews, day: tomorrow, scope: 'public' });
  await siftDay({ db: owner, config, llm: previews, day: tomorrow, scope: 'private' });
  await siftDay({ db: member, config, llm: memberLlm, day: tomorrow, scope: 'public' });
});

test('归并结果、去向和断点统计在同一事务提交', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  seedItems(db, day, [item(1), item(4, { score: 10 })]);
  const llm = createFixtureLlm({ sift: { shifts: [change], ignored: [] } });
  await assert.rejects(siftDay({ db, config, llm, day, onComplete: stats => {
    assert.equal(stats.shifts, 1);
    assert.equal(stats.weak, 1);
    throw new Error('断点保存失败');
  } }), /断点保存失败/);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM shifts').n, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM user_item_states WHERE user_id=$user').n, 0);
});

test('账号模型续接旧公共预告时保留共享原记录', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  db.run(`INSERT INTO shifts (id,day,title,shift,stage,missing_evidence,item_count)
    VALUES ('old-public',?,'公开预告','客观变化','emerging','缺实测',1)`, yesterday);
  seedItems(db, yesterday, [item(2)]);
  db.run("UPDATE items SET shift_id='old-public' WHERE id='aihot:e2'");
  seedItems(db, day, [item(1)]);
  const llm = createFixtureLlm({ sift: req => {
    assert.match(req.user, /old-public/);
    return { shifts: [{ ...change, continues: 'old-public' }], ignored: [] };
  } });
  assert.equal((await siftDay({ db, config, llm, day })).shifts, 1);
  const resumed = db.get('SELECT id,item_count,owner_user_id FROM shifts WHERE day=?', day);
  assert.equal(resumed.item_count, 2);
  assert.equal(resumed.owner_user_id, db.userId);
  assert.equal(db.get("SELECT stage FROM shifts WHERE id='old-public'").stage, 'emerging');
  assert.equal(db.get(`SELECT shift_id FROM ${visibleItems} WHERE id='aihot:e2'`).shift_id, resumed.id);
  assert.equal(db.forUser('other-account').get(`SELECT id FROM ${visibleShifts} WHERE id=?`, resumed.id), undefined);
});

test('手动模式按范围和输入生成文件名，旧结果不会被误用', async t => {
  const { db, config } = setup();
  t.after(() => {
    db.close();
    fs.rmSync(config.dataDir, { recursive: true, force: true });
  });
  seedItems(db, day, [item(1)]);
  seedItems(db, day, [item(2)], 'custom');
  const llm = createLlm({ ...config, llm: { provider: 'manual' } });
  const dir = `${config.dataDir}/llm/${day}`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(`${dir}/sift.response.json`, JSON.stringify({ shifts: [change], ignored: [] }));
  const pending = async scope => {
    let response;
    await assert.rejects(siftDay({ db, config, llm, day, scope }), err => {
      assert.ok(err instanceof LlmPending);
      assert.match(err.detail.request.split(path.sep).join('/'), new RegExp(`/sift-${scope}-[a-f0-9]{20}\\.request\\.md$`));
      response = err.detail.response;
      return true;
    });
    return response;
  };
  const oldPublic = await pending('public');
  await pending('private');
  fs.writeFileSync(oldPublic, JSON.stringify({ shifts: [change], ignored: [] }));
  seedItems(db, day, [item(3)]);
  assert.notEqual(await pending('public'), oldPublic);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM shifts').n, 0);
});

test('手动模式的同一范围和输入在不同账号使用独立文件', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  seedItems(db, day, [item(1)]);
  const owner = db.user;
  const member = { id: 'manual-member', role: 'member' };
  const models = createSwitchableLlm({ ...config, llm: { provider: 'manual' } });
  const calls = user => siftDay({ db: db.forUser(user), config, llm: models.forUser(user), day });
  let response;
  await assert.rejects(calls(owner), err => {
    assert.ok(err instanceof LlmPending);
    response = err.detail.response;
    assert.match(response.split(path.sep).join('/'), new RegExp(`/users/${owner.id}/llm/${day}/sift-public-`));
    return true;
  });
  fs.writeFileSync(response, JSON.stringify({ shifts: [{ ...change, items: ['1'], kind: '能力/工具' }, { items: [1] }] }));
  await assert.rejects(calls(member), err => {
    assert.ok(err instanceof LlmPending);
    assert.match(err.detail.response.split(path.sep).join('/'), new RegExp(`/users/${member.id}/llm/${day}/sift-public-`));
    assert.equal(path.basename(err.detail.response), path.basename(response));
    return true;
  });
  const stats = await calls(owner);
  assert.equal(stats.shifts, 1);
  assert.equal(stats.dropped, 1);
});

test('分批归并支持跨批合并、断点续跑、截断对半拆批与单条预告容错', async t => {
  const { db, config } = setup({ siftBatchSize: 3, siftBatchChars: 16000 });
  t.after(() => db.close());
  seedPrivateItems(db, day, Array.from({ length: 6 }, (_, i) => item(i + 1)));

  let failSecondBatch = true;
  let siftCalls = 0;
  const llm = createFixtureLlm({
    sift: () => {
      siftCalls += 1;
      if (siftCalls === 1) {
        return {
          shifts: [
            { title: '开源语音工具链降本上线', shift: '一批发现可本地运行', who: '独立开发者', kind: '工具', items: [1] },
            { title: '缺少说明的弱预告', shift: '只有一条线索', who: '个人', kind: '能力', stage: 'emerging', items: [2, 3, 2], missingEvidence: '' },
          ],
          ignored: [],
        };
      }
      if (failSecondBatch) {
        failSecondBatch = false;
        throw new LlmPending('第二批等待恢复');
      }
      return {
        shifts: [
          { title: '开源语音工具链降本上线了', shift: '二批补充更多实测', who: '独立开发者', kind: '工具', items: [1] },
        ],
        ignored: [{ reason: '纯热度', items: [2, 3] }],
      };
    },
    translate: noCards,
  });

  const paused = await runDaily({ db, config, llm, day });
  assert.equal(paused.stage, 'awaiting-llm');
  assert.equal(getRun(db, day).stats.siftProgress.private.batches.filter(Boolean).length, 1);

  const resumed = await runDaily({ db, config, llm, day });
  assert.equal(resumed.stage, 'done', resumed.error || resumed.note);
  assert.equal(siftCalls, 3, '续跑只重跑第二批，不重复跑第一批');
  assert.equal(resumed.stats.siftPrivate.batches, 2);

  const savedShifts = db.all(`SELECT * FROM ${visibleShifts} WHERE day=? ORDER BY id`, day);
  assert.equal(savedShifts.length, 2, '跨批同事件自动合并');
  const mergedTool = savedShifts.find((s) => s.kind === '工具');
  assert.equal(mergedTool.item_count, 2);
  const repairedEmerging = savedShifts.find((s) => s.stage === 'emerging');
  assert.equal(repairedEmerging.item_count, 2, '预告最多保留两条线索而不炸掉整批');
  assert.ok(repairedEmerging.missing_evidence.length > 0);

  // 截断自动对半拆批
  const splitDay = '2026-11-14';
  seedItems(db, splitDay, Array.from({ length: 10 }, (_, i) => item(100 + i)));
  const splitCalls = [];
  const splitLlm = createFixtureLlm({
    sift: (req) => {
      const count = (req.user.match(/^\[\d+\]/gm) || []).length;
      splitCalls.push(count);
      if (count === 10) throw new LlmError('模型输出被截断（sift）', { code: 'truncated' });
      return { shifts: [{ ...change, items: [1] }], ignored: [] };
    },
    translate: noCards,
  });
  const splitStats = await siftDay({ db, config: { ...config, siftBatchSize: 20 }, llm: splitLlm, day: splitDay });
  assert.deepEqual(splitCalls, [10, 5, 5]);
  assert.equal(splitStats.splits, 1);
  assert.equal(splitStats.shifts, 2);
});

test('筛选截断可以把四条再拆成两批，累计宽容解析丢弃数', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  seedItems(db, day, Array.from({ length: 8 }, (_, i) => item(i + 1)));
  const llm = createFixtureLlm({
    sift: req => {
      const count = req.user.match(/^\[\d+\]/gm).length;
      if (count >= 4) throw new LlmError('模型输出被截断', { code: 'truncated' });
      return { shifts: [{ ...change, items: ['1'] }, { items: [2] }] };
    },
  });
  const stats = await siftDay({ db, config, llm, day });
  assert.deepEqual(llm.calls.map(req => req.user.match(/^\[\d+\]/gm).length), [8, 4, 4, 2, 2, 2, 2]);
  assert.equal(stats.splits, 3);
  assert.equal(stats.dropped, 4);
  assert.equal(stats.unsifted, 0);
  assert.equal(stats.inShifts, 4);
});

test('失败批保留待筛，补筛仅处理仍为 new 的失败候选并保留当天卡片', async t => {
  const { db, config } = setup({ siftBatchSize: 2 });
  t.after(() => db.close());
  const source = seedPrivateItems(db, day, [1, 2, 3, 4].map(n => item(n)));
  let recovering = false;
  const llm = createFixtureLlm({
    sift: req => {
      if (req.user.includes('摘要 3')) {
        if (!recovering) throw new LlmError('第二批暂时失败', { code: 'invalid' });
        assert.doesNotMatch(req.user, /摘要 [1245]/);
        return { shifts: [{ ...change, kind: '工具', title: '补筛后的工具变化' }] };
      }
      return { shifts: [change] };
    },
    translate: { ...noCards, cards: [cardDraft('S1')] }, portrait,
  });
  const options = { db, config, llm, day };
  const first = await runDaily(options);
  assert.equal(first.stage, 'done');
  assert.equal(first.stats.partial, true);
  assert.equal(first.stats.siftPrivate.unsifted, 2);
  assert.equal(first.note, '有 2 条今天没筛完，稍后会自动再试');
  assert.deepEqual(getRun(db, day).stats.siftRetry.private.failedIds, [source + ':e3', source + ':e4']);
  assert.match(first.stats.siftRetry.private.fingerprint, /^[a-f\d]{16}$/);
  assert.equal(first.stats.siftProgress, undefined);
  const fate = id => db.get(`SELECT fate FROM ${visibleItems} WHERE id=?`, id).fate;
  assert.deepEqual([1, 2, 3, 4].map(n => fate(`${source}:e${n}`)), ['shift', 'offtopic', 'new', 'new']);
  const cards = db.all('SELECT * FROM cards WHERE user_id=$user');
  assert.equal(cards.length, 1);
  const calls = db.all("SELECT step,scope,outcome,error_code FROM llm_calls WHERE user_id=$user AND scope IS NOT 'budget' ORDER BY id")
    .map(row => Object.values(row));
  assert.deepEqual(calls.slice(0, 2).sort(), [['sift', 'private', 'error', 'invalid'], ['sift', 'private', 'ok', null]]);
  assert.deepEqual(calls.slice(2), [['translate', null, 'ok', null], ['portrait', null, 'ok', null]]);

  const stillPartial = await runDaily(options);
  assert.equal(stillPartial.stage, 'done');
  assert.equal(stillPartial.stats.partial, true);
  assert.equal(stillPartial.stats.siftPrivate.unsifted, 2);

  saveItemState(db, source + ':e4', 'offtopic', '已经处理');
  seedPrivateItems(db, day, [item(5)]);
  recovering = true;
  const resumed = await runDaily(options);
  assert.equal(resumed.stage, 'done');
  assert.equal(resumed.stats.partial, undefined);
  assert.equal(getRun(db, day).stats.siftRetry, undefined);
  assert.equal(resumed.stats.siftPrivate.unsifted, 0);
  assert.equal(resumed.stats.siftPrivate.shifts, 2);
  assert.match(resumed.note, /已补筛.*卡片没有重写/);
  assert.deepEqual([3, 4, 5].map(n => fate(`${source}:e${n}`)), ['shift', 'offtopic', 'new']);
  assert.deepEqual(db.all('SELECT * FROM cards WHERE user_id=$user'), cards);
  assert.deepEqual(llm.calls.map(req => req.step), ['sift', 'sift', 'translate', 'portrait', 'sift', 'sift']);
});

test('补筛时撤销捞回的公共条目回到公共待筛池', async t => {
  const { db, config } = setup({ siftBatchSize: 1 });
  t.after(() => db.close());
  seedItems(db, day, [item(2)]);
  seedPrivateItems(db, day, [item(1)]);
  saveRescue(db, 'aihot:e2', true, day);
  const llm = createFixtureLlm({
    sift: req => {
      assert.equal(req.scope, 'private');
      if (req.user.includes('摘要 2')) throw new LlmError('这一批失败');
      return { shifts: [] };
    },
  });
  const options = { db, config, llm, day };
  assert.equal((await runDaily(options)).stats.partial, true);
  saveRescue(db, 'aihot:e2', false, day);
  const completed = await runDaily(options);
  assert.equal(completed.stats.partial, undefined);
  assert.equal(completed.stats.siftPrivate.unsifted, 0);
  assert.equal(llm.calls.length, 2);
  assert.equal(db.get("SELECT public_fate AS fate FROM items WHERE id='aihot:e2'").fate, null);
});

test('公共归并失败仍能写私人信号，私人失败只报告自己的错误', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  seedItems(db, day, [item(1)]);
  seedPrivateItems(db, day, [item(2)], 'custom');
  const firstError = new LlmError('公共批失败');
  let privateWorks = false;
  const llm = createFixtureLlm({
    sift: req => {
      if (req.scope === 'public') throw firstError;
      if (!privateWorks) throw new LlmError('私人批失败');
      return { shifts: [change] };
    },
    translate: noCards,
  });
  const options = { db, config, llm, day };
  const progress = [];
  await assert.rejects(siftDay({ ...options, onProgress: result => { progress.push(result); } }), err => err === firstError);
  assert.deepEqual(progress[0].batches, [{ failed: true, error: firstError.message }]);
  await runPublicDay({ ...options, scheduleAt: Date.parse(day + 'T08:00Z'), ctx: { publicLlm: llm } });
  const failed = await runDaily(options);
  assert.equal(failed.stage, 'failed');
  assert.equal(failed.error, '私人批失败');
  privateWorks = true;
  const partial = await runDaily(options);
  assert.equal(partial.stage, 'done');
  assert.equal(partial.stats.sift.publicPending, true);
  assert.equal(partial.stats.siftPrivate.inShifts, 1);
  assert.equal(partial.stats.siftRetry, undefined);
});

test('筛选提示只带最近二十条预告的 id、标题和最多六十字的缺口', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  seedItems(db, day, [item(1)]);
  for (let i = 0; i < 22; i += 1) {
    db.run(`INSERT INTO shifts (id,day,title,shift,stage,missing_evidence,owner_user_id,sift_scope)
      VALUES (?,?,?,'完整变化','emerging',?,$user,'public')`, `preview-${i}`, i < 20 ? yesterday : '2026-11-10', `预告 ${i}`, '缺'.repeat(100));
  }
  const llm = createFixtureLlm({ sift: { shifts: [] } });
  await siftDay({ db, config, llm, day });
  const previews = JSON.parse(llm.calls[0].user.split('\n')[0].split('：')[1]);
  assert.equal(previews.length, 20);
  assert.ok(previews.every(p => Object.keys(p).join(',') === 'id,title,missing_evidence' && p.missing_evidence.length === 60));
  assert.ok(!previews.some(p => ['preview-20', 'preview-21'].includes(p.id)));
});
