import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createFixtureLlm, createLlm, LlmPending } from '../server/llm/index.js';
import { runDaily } from '../server/pipeline/run.js';
import { siftDay } from '../server/pipeline/sift.js';
import { item, seedItems, setup } from './helpers.js';

const day = '2026-11-12';
const yesterday = '2026-11-11';
const change = { title: '能力变化', shift: '现在可以做到了', who: '个人', kind: '能力', items: [1] };
const noCards = { cards: [], skipped: [], waitChecks: [], emptyNote: '' };

test('公共归并只见内建信源，私人投递、未知信源和混合旧预告留在私人归并', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  db.run(`INSERT INTO shifts (id,day,title,shift,stage,missing_evidence)
          VALUES ('old-mixed',?,'私人旧预告','变化','emerging','私人旧条件')`, yesterday);
  seedItems(db, yesterday, [item(2)]);
  seedItems(db, yesterday, [item(3)], 'drop');
  db.run("UPDATE items SET shift_id='old-mixed',fate='shift' WHERE day=?", yesterday);

  seedItems(db, day, [item(1), item(4, { score: 10 })]);
  db.run("UPDATE items SET rescued=1 WHERE id='aihot:e4'");
  seedItems(db, day, [item(5, { url: item(1).url, summary: '私人订阅摘要' })], 'unrecognized-source');
  db.run("INSERT INTO drops (id,text,created_at,status) VALUES ('d','私人投递附言',?,'new')", day);

  const llm = createFixtureLlm({
    sift: req => {
      if (req.scope === 'public') {
        assert.match(req.user, /摘要 1/);
        assert.doesNotMatch(req.user, /私人|old-mixed|摘要 4/);
        return { shifts: [{ ...change, continues: 'old-mixed' }], ignored: [] };
      }
      assert.equal(req.scope, 'private');
      assert.match(req.user, /私人投递附言/);
      assert.match(req.user, /私人订阅摘要/);
      assert.match(req.user, /old-mixed/);
      assert.doesNotMatch(req.user, /摘要 1/);
      return { shifts: [{ ...change, continues: 'old-mixed' }], ignored: [] };
    },
    translate: noCards,
  });

  const run = await runDaily({ db, config, llm, day });
  assert.equal(run.stage, 'done', run.error || run.note);
  assert.deepEqual(llm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'translate']);
  assert.equal(db.get("SELECT shift_id FROM items WHERE id='aihot:e1'").shift_id, day + '-s1');
  assert.equal(db.get("SELECT fate FROM items WHERE id='aihot:e4'").fate, 'weak');
  assert.equal(db.get("SELECT shift_id FROM items WHERE id='drop:d'").shift_id, 'old-mixed');
  assert.equal(run.stats.siftPrivate.candidates, 2);
});

test('私人归并等待模型时保留公共结果，续跑只调用未完成的步骤', async t => {
  const { db, config } = setup();
  t.after(() => db.close());
  seedItems(db, day, [item(1)]);
  seedItems(db, day, [item(8), item(9, { url: item(8).url })], 'custom');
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
  assert.equal(db.get("SELECT fate FROM items WHERE id='custom:e9'").fate, 'new');

  const done = await runDaily(options);
  assert.equal(done.stage, 'done', done.error || done.note);
  assert.equal(done.stats.sift.shifts, 1);
  assert.equal(done.stats.siftPrivate.dup, 1);
  assert.deepEqual(llm.calls.map(req => req.scope ?? req.step), ['public', 'private', 'private', 'translate']);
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
  for (const scope of ['public', 'private']) {
    await assert.rejects(siftDay({ db, config, llm, day, scope }), err =>
      err instanceof LlmPending && err.detail.request.includes(`/sift-${scope}-`));
  }
  assert.equal(db.get('SELECT COUNT(*) AS n FROM shifts').n, 0);
});
