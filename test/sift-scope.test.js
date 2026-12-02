import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { openDb } from '../server/db.js';
import { createFixtureLlm, createLlm, createSwitchableLlm, LlmError, LlmPending } from '../server/llm/index.js';
import { getRun, runDaily, seedSources } from '../server/pipeline/run.js';
import { siftDay } from '../server/pipeline/sift.js';
import { saveItemState, saveRescue, visibleItems, visibleShifts } from '../server/visibility.js';
import { item, seedItems, setup } from './helpers.js';

const day = '2026-11-12';
const yesterday = '2026-11-11';
const change = { title: '能力变化', shift: '现在可以做到了', who: '个人', kind: '能力', items: [1] };
const noCards = { cards: [], skipped: [], waitChecks: [], emptyNote: '' };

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
    translate: noCards,
  });

  const run = await runDaily({ db, config, llm, day });
  assert.equal(run.stage, 'done', run.error || run.note);
  assert.deepEqual(llm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'translate']);
  const state = id => db.get(`SELECT fate,shift_id FROM ${visibleItems} WHERE id=?`, id);
  assert.equal(state('aihot:e1').shift_id, `${day}-s1-${db.userId}`);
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
    translate: noCards,
  });

  const options = { db, config, llm, day };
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
  assert.deepEqual(llm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'private', 'translate']);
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
    translate: noCards,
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
  });
  const fetchImpl = async () => new Response('<rss><channel></channel></rss>');
  const options = { config, day, ctx: { fetchImpl } };
  const a = await runDaily({ ...options, db: owner, llm: ownerLlm });
  assert.equal(a.stage, 'done', a.error || a.note);
  const b = await runDaily({ ...options, db: member, llm: memberLlm });
  assert.equal(b.stage, 'done', b.error || b.note);
  assert.deepEqual(ownerLlm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'translate']);
  assert.deepEqual(memberLlm.calls.map(req => req.scope ?? req.step), ['public', 'translate']);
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
  fs.writeFileSync(response, JSON.stringify({ shifts: [change], ignored: [] }));
  await assert.rejects(calls(member), err => {
    assert.ok(err instanceof LlmPending);
    assert.match(err.detail.response.split(path.sep).join('/'), new RegExp(`/users/${member.id}/llm/${day}/sift-public-`));
    assert.equal(path.basename(err.detail.response), path.basename(response));
    return true;
  });
  assert.equal((await calls(owner)).shifts, 1);
});

test('分批归并支持跨批合并、断点续跑、截断对半拆批与单条预告容错', async t => {
  const { db, config } = setup({ siftBatchSize: 3, siftBatchChars: 16000 });
  t.after(() => db.close());
  seedItems(db, day, Array.from({ length: 6 }, (_, i) => item(i + 1)));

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
  assert.equal(getRun(db, day).stats.siftProgress.public.batches.filter(Boolean).length, 1);

  const resumed = await runDaily({ db, config, llm, day });
  assert.equal(resumed.stage, 'done', resumed.error || resumed.note);
  assert.equal(siftCalls, 3, '续跑只重跑第二批，不重复跑第一批');
  assert.equal(resumed.stats.sift.batches, 2);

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
