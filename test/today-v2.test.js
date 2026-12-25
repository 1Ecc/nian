import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import test from 'node:test';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { saveItemState, saveShiftState } from '../server/visibility.js';
import { decide, undo } from '../server/follow.js';
import { createFixtureLlm, LlmError, LlmPending } from '../server/llm/index.js';
import { seedDimensions } from '../server/db.js';
import { runDaily } from '../server/pipeline/run.js';
import { RankOutput, RankedTranslateOutput, TranslateOutput } from '../server/pipeline/schemas.js';
import { translateDay } from '../server/pipeline/translate.js';
import { buildMorning } from '../server/push.js';
import { buildState } from '../server/state.js';
import { shiftDay } from '../server/util.js';
import { createServer, cardDraft, item, requestInProcess, seedItems, setup, TEST_USER } from './helpers.js';

const DAY = '2026-11-27';
const SEEN = `${DAY}T01:00:00.000Z`;
const shiftId = (n) => `${DAY}-s${n}`;
const cardId = (rank, day = DAY) => `${day}-c${rank}-${TEST_USER.id}`;

function fixture(t, options) {
  const { db, config } = setup({ tz: 'Asia/Shanghai', ...options });
  t.after(() => {
    db.close();
    rmSync(config.dataDir, { recursive: true, force: true });
  });
  return { db, config, llm: createFixtureLlm({}), day: DAY };
}

function seedShifts(db, count, recipe = {}, withEvidence = true) {
  for (let n = 1; n <= count; n += 1) {
    db.run('INSERT INTO shifts (id, day, title, shift, recipe_json, owner_user_id) VALUES (?, ?, ?, ?, ?, $user)',
      shiftId(n), DAY, `变化 ${n}`, '以前不行，现在行了', JSON.stringify(recipe));
    if (withEvidence) {
      const evidence = item(n);
      seedItems(db, DAY, [evidence]);
      saveItemState(db, `aihot:${evidence.extId}`, 'shift', '', shiftId(n));
    }
  }
}

function seedWait(db, id, closedAt = null) {
  db.run('INSERT INTO waits (user_id, id, card_id, title, wait_for, start_day, closed_at) VALUES ($user,?, ?, ?, ?, ?, ?)',
    id, 'old-card', '等到工具成熟', '出现可用的开源工具', '2026-10-30', closedAt);
}

function seedCard(db, rank, slot, day = DAY) {
  const body = cardDraft(`S${rank}`, { slot });
  db.run('INSERT INTO cards (user_id, id, day, rank, shift_id, body, created_at) VALUES ($user,?, ?, ?, ?, ?, ?)',
    cardId(rank, day), day, rank, `${day}-s${rank}`, JSON.stringify(body), SEEN);
}

function seedTrial(db, id, total = 7) {
  db.run('INSERT INTO trials (user_id, id, goal, title, steps, pass, stop, total_days, start_day) VALUES ($user,?, ?, ?, ?, ?, ?, ?, ?)',
    id, '副业', '做一个样机', '[]', '可以运行', '超时就停', total, shiftDay(DAY, -6));
}

function seedRun(db, stage = 'done', note = '', error = null) {
  db.run('INSERT INTO user_runs (user_id, day, stage, started_at, stats, note, error) VALUES ($user,?, ?, ?, ?, ?, ?)',
    DAY, stage, SEEN, JSON.stringify({ scanned: 1284 }), note, error);
}

function translate(context, cards, waitChecks = []) {
  const llm = createFixtureLlm({ translate: { cards, waitChecks, skipped: [], emptyNote: '' } });
  return translateDay({ ...context, llm });
}

function storedCards(db) {
  return db.all('SELECT id, rank, shift_id AS shiftId, body FROM cards ORDER BY rank')
    .map((row) => ({ ...row, body: JSON.parse(row.body) }));
}

const noDrafts = { cards: [], skipped: [], waitChecks: [], emptyNote: '' };
const rankPick = (shiftKey, slot = 'main', waitId = '') => ({ shiftKey, slot, waitId, why: '现在能做小验证' });
const shiftKeys = (shared) => [...shared.matchAll(/^(S\d+) /gm)].map(match => match[1]);

test('恰好 8 个变化时仍用一次 translate，保留模型和默认落选理由', async (t) => {
  const context = fixture(t);
  context.db.kvSet('me_conditions', { wont: [{ text: '露脸' }] });
  seedShifts(context.db, 8);
  const llm = createFixtureLlm({ translate: {
    ...noDrafts, skipped: [{ shiftKey: 'S1', reason: '只在海外可用' }],
  } });
  const stats = await translateDay({ ...context, llm });
  assert.deepEqual(llm.calls.map(req => req.step), ['translate']);
  assert.equal(shiftKeys(llm.calls[0].shared).length, 8);
  assert.deepEqual([stats.ranked, stats.rankUsage, stats.skipped], [false, null, 8]);
  assert.equal(context.db.kvGet(`wont_hits:${DAY}`), null);
  assert.deepEqual(context.db.all('SELECT fate_reason FROM user_shift_states ORDER BY shift_id').map(r => r.fate_reason),
    ['只在海外可用', ...Array(7).fill('今天没有排进前 3')]);
});

test('槽位已满或时间用尽时照常挑卡写卡，并按超限偏好传入成本提示', async (t) => {
  const fullNote = '在试已满：照常挑卡写卡；建议试一下的卡在成本里提醒用户先收口一件在试或加时间';
  const allowedNote = '用户允许超出上限开新的在试';
  for (const { hours, weeklyHours, allowOverCap } of [
    { hours: 6, weeklyHours: 3, allowOverCap: false },
    { hours: 8, weeklyHours: 8, allowOverCap: false },
    { hours: 8, weeklyHours: 8, allowOverCap: true },
  ]) {
    const context = fixture(t);
    const { db } = context;
    db.kvSet('profile', { ...db.kvGet('profile'), hours });
    db.kvSet('me_conditions', { invest: { allowOverCap } });
    seedTrial(db, 'open');
    db.run("UPDATE trials SET weekly_hours=? WHERE user_id=$user AND id='open'", weeklyHours);
    seedShifts(db, 9);
    const llm = createFixtureLlm({
      rank: { picks: [rankPick('S1')], skipped: [], waitChecks: [], emptyNote: '' },
      translate: { cards: [cardDraft('S1')], emptyNote: '' },
    });
    const stats = await translateDay({ ...context, llm });
    assert.equal(stats.cards, 1);
    assert.deepEqual(llm.calls.map(req => req.step), ['rank', 'translate']);
    for (const { user } of llm.calls) {
      const lines = user.split('\n');
      const occupied = lines.findIndex(line => line.startsWith('在试占用：'));
      assert.equal(lines[occupied + 1], allowOverCap ? allowedNote : fullNote);
      assert.ok(!lines.includes(allowOverCap ? fullNote : allowedNote));
    }
  }
});

test('挑卡按当前不做的逐条记录，每个候选最多记一次且同一天重跑覆盖', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 9);
  db.kvSet('me_conditions', { wont: [{ text: '露脸' }, { text: '重运营、重销售' }] });
  const key = `wont_hits:${DAY}`;
  const rank = { waitChecks: [], skipped: [], emptyNote: '' };
  const llm = createFixtureLlm({
    rank: ({ user }) => {
      assert.match(user, /必须满足（硬限制）[\s\S]*f\d+ 重运营、重销售\nf\d+ 露脸/);
      return {
        ...rank, picks: [rankPick('S1')], wontHits: [
          { shiftKey: 'S1', wont: '露脸' },
          { shiftKey: 'S2', wont: '重运营' },
          { shiftKey: 'S2', wont: '  露脸  ' },
          { shiftKey: 'S2', wont: '重运营、重销售' },
          { shiftKey: 'S3', wont: '露脸' },
          { shiftKey: 'S4', wont: '重运营、重销售' },
          { shiftKey: 'S5', wont: '用个人账号露脸' },
          { shiftKey: 'S6', wont: 1 },
          { shiftKey: 'S99', wont: '露脸' },
          null,
        ],
      };
    },
    translate: { cards: [cardDraft('S1')], emptyNote: '' },
  });
  await translateDay({ ...context, llm });
  assert.deepEqual(db.kvGet(key), { 露脸: 3, '重运营、重销售': 1 });
  assert.equal(storedCards(db).length, 0, '违反底线的候选即使被误选也必须排除');
  assert.equal(db.systemDb().kvGet(key), null);

  const rerun = async (result) => {
    db.run("UPDATE user_shift_states SET fate='pool' WHERE user_id=$user");
    await translateDay({ ...context, llm: createFixtureLlm({ rank: { ...rank, picks: [], ...result } }) });
  };
  await rerun({ wontHits: [{ shiftKey: 'S2', wont: '重运营、重销售' }] });
  assert.deepEqual(db.kvGet(key), { '重运营、重销售': 1 });
  await rerun({});
  assert.deepEqual(db.kvGet(key), {});

  db.kvDelete(key);
  db.run("UPDATE me_facts SET state='retired' WHERE user_id=$user AND kind='bottom_line'");
  await rerun({ wontHits: [{ shiftKey: 'S2', wont: '露脸' }] });
  assert.equal(db.kvGet(key), null);
});

test('9 个变化先挑卡再写卡，过滤未知、重复和超限变化，保留挑选槽位与在等检查', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedDimensions(db);
  db.kvSet('me_conditions', { wont: [{ text: '露脸' }, { text: 'NONE。' }], limits: [{ text: '只能周末' }, { text: '无限制。' }] });
  db.kvSet('profile', { ...db.kvGet('profile'), have: ['会写代码', ' N/A. '],
    learned: [{ t: '已否认的推断', off: true }, ...Array.from({ length: 9 }, (_, i) => ({ t: `推断-${i + 1}` }))] });
  db.run("UPDATE me_dimensions SET lit=1, about=?, goals_json=? WHERE id='career' AND user_id=$user",
    '熟悉医疗产品' + '背'.repeat(230) + '超出范围', JSON.stringify(['暂无。', '验证诊所需求']));
  db.run("UPDATE me_dimensions SET lit=1, about=?, goals_json=? WHERE id='health' AND user_id=$user",
    '没有。', JSON.stringify(['没！']));
  seedShifts(db, 9);
  db.run('UPDATE shifts SET kind=?, item_count=1', '工具');
  db.run('UPDATE shifts SET shift=?, who=?, item_count=7 WHERE id=?', '变'.repeat(140), '人'.repeat(60), shiftId(2));
  saveShiftState(db, shiftId(2), { prioritized: 1 }, SEEN);
  for (let n = 10; n <= 15; n += 1) {
    seedItems(db, DAY, [item(n, { summary: `完整依据 ${n}` })]);
    saveItemState(db, `aihot:e${n}`, 'shift', '', shiftId(2));
  }
  for (const id of ['w1', 'w2', 'w3']) seedWait(db, id);
  const yesterday = shiftDay(DAY, -1);
  seedCard(db, 1, 'main', yesterday);
  seedCard(db, 2, 'main', yesterday);
  db.run('INSERT INTO decisions (user_id, card_id, verdict, reason, decided_at) VALUES ($user,?,?,?,?)',
    cardId(1, yesterday), 'pass', '拍板原理由', SEEN);

  const expected = ['S1', 'S2', 'S3', 'S5', 'S6', 'S8'];
  const titles = ['整理素材', '生成字幕', '校对文案', '试用录音工具', '导出音频', '制作片头'];
  const llm = createFixtureLlm({
    rank: ({ shared, user, schema, parse }) => {
      assert.equal(schema, RankOutput);
      assert.equal(zodOutputFormat(schema).type, 'json_schema');
      assert.equal(typeof parse, 'function');
      assert.equal(shiftKeys(shared).length, 9);
      assert.match(shared, /S1 〔工具〕变化 2 \| 变化：变{119}… \| 对谁有用：人{39}… \| 依据：7 条 \| 用户优先：是/);
      assert.doesNotMatch(shared, /完整依据/);
      for (const fact of ['副业：做内容', '6 小时', '¥300', '会写代码', '只能周末', '熟悉医疗产品',
        '验证诊所需求', '推断-8', '必须满足（硬限制）', '在试占用', 'waitId=w1', '出现可用的开源工具', '《做一件事 S1》不做']) {
        assert.ok(user.includes(fact), fact);
      }
      assert.doesNotMatch(user, /已否认的推断|暂无|无限制|health：|NONE|N\/A|已具备|拍板原理由|做一件事 S2/);
      return {
        picks: [
          rankPick('S99'), rankPick('S4', 'unknown'), rankPick('S1'), rankPick('S2'), rankPick('S1', 'wild'), rankPick('S3'), rankPick('S4'),
          rankPick('S5', 'awaken', 'w1'), rankPick('S6', 'awaken', 'w2'), rankPick('S7', 'awaken', 'w3'),
          rankPick('S8', 'wild'), rankPick('S9', 'wild'),
        ],
        waitChecks: [{ waitId: 'w1', hit: true, note: '开源工具已出现' }, { waitId: 'w2', hit: true, note: '条件已齐' }],
        skipped: [{ shiftKey: 'S4', reason: '超'.repeat(30) }], emptyNote: '',
      };
    },
    translate: ({ shared, user, schema }) => {
      assert.deepEqual(shiftKeys(shared), expected);
      assert.equal(schema, RankedTranslateOutput);
      assert.equal(zodOutputFormat(schema).type, 'json_schema');
      for (let n = 10; n <= 15; n += 1) assert.ok(shared.includes(`完整依据 ${n}`));
      for (const fact of ['会写代码', '拍板原理由', '已具备', '已选定的变化与槽位', 'S5 · awaken · waitId="w1" · 入选理由：现在能做小验证']) {
        assert.ok(user.includes(fact), fact);
      }
      assert.doesNotMatch(user, /^- S(?:4|7|9) ·/m);
      return {
        cards: [...expected.toReversed(), 'S4'].map(key => cardDraft(key, { title: titles[expected.indexOf(key)] ?? '落选变化' })),
        waitChecks: [{ waitId: 'w1', hit: false, note: '模型误报' }], emptyNote: '',
      };
    },
  });
  const json = llm.json.bind(llm);
  llm.json = async req => ({ ...await json(req), usage: req.step === 'rank'
    ? { input: 15, output: 5, cacheRead: 2, cacheWrite: 0 }
    : { input: 40, output: 10, cacheRead: 3, cacheWrite: 2 } });
  const stats = await translateDay({ ...context, llm });
  assert.deepEqual(llm.calls.map(req => req.step), ['rank', 'translate']);
  assert.deepEqual([stats.ranked, stats.cards, stats.skipped, stats.invalid, stats.waitHits], [true, 6, 3, 1, 2]);
  assert.deepEqual(stats.rankUsage, { input: 15, output: 5, cacheRead: 2, cacheWrite: 0 });
  assert.deepEqual(stats.usage, { input: 55, output: 15, cacheRead: 5, cacheWrite: 2 });
  assert.deepEqual(storedCards(db).filter(c => c.id.startsWith(DAY)).map(c => [c.body.title, c.body.slot, c.body.waitId ?? '']),
    titles.map((title, i) => [title, i < 3 ? 'main' : i < 5 ? 'awaken' : 'wild', i === 3 ? 'w1' : i === 4 ? 'w2' : '']));
  assert.equal(db.get("SELECT status FROM waits WHERE id='w1'").status, '开源工具已出现');
  assert.deepEqual(db.all("SELECT fate_reason FROM user_shift_states WHERE fate='skipped' ORDER BY shift_id").map(r => r.fate_reason),
    ['超'.repeat(24) + '…', '今天没排进前 6', '今天没排进前 6']);
});

test('挑卡上下文控制长背景体积并保留硬限制和投入', async t => {
  const context = fixture(t);
  const { db } = context;
  seedDimensions(db);
  seedShifts(db, 9);
  const profile = db.kvGet('profile');
  db.kvSet('profile', { ...profile, have: Array(20).fill('资源'.repeat(20)),
    learned: Array.from({ length: 12 }, () => ({ t: '推断'.repeat(40) })) });
  db.kvSet('me_conditions', { limits: Array.from({ length: 40 }, () => ({ text: '限制'.repeat(100) })) });
  db.run('UPDATE me_dimensions SET lit=1,about=?,goals_json=? WHERE user_id=$user', '背景'.repeat(1500),
    JSON.stringify(Array(20).fill('目标'.repeat(100))));
  const llm = createFixtureLlm({ rank: { picks: [], skipped: [], waitChecks: [], emptyNote: '' } });
  await translateDay({ ...context, llm });
  const user = llm.calls[0].user;
  const contextText = user.split('在试占用：')[0];
  assert.match(contextText, /念头 i\d+：目标/);
  assert.match(contextText, /必须满足（硬限制）/);
  assert.match(contextText, /每周能投入 6 小时/);
  assert.ok(contextText.length <= 1200);
});

test('多卡截断后逐张写，单张失败仍保留其余卡和每次可取得的用量', async (t) => {
  const context = fixture(t);
  seedShifts(context.db, 9);
  seedWait(context.db, 'w1');
  const llm = createFixtureLlm({
    rank: { picks: [rankPick('S1'), rankPick('S2'), rankPick('S3', 'awaken', 'w1')], skipped: [],
      waitChecks: [{ waitId: 'w1', hit: true, note: '条件已齐' }], emptyNote: '' },
    translate: ({ shared, user }) => {
      const keys = shiftKeys(shared);
      if (keys.length > 1) throw new LlmError('本次输出截断', { code: 'truncated', meta: { usage: { prompt_tokens: 20, completion_tokens: 8 } } });
      const [key] = keys;
      assert.deepEqual([...user.matchAll(/^- (S\d+) ·/gm)].map(match => match[1]), [key]);
      if (key === 'S2') throw new LlmError('单张写作失败', { code: 'invalid' });
      return { cards: [cardDraft(key)], emptyNote: '' };
    },
  });
  const json = llm.json.bind(llm);
  llm.json = async req => ({ ...await json(req), usage: { input: 3, output: 2 } });
  const stats = await translateDay({ ...context, llm });
  assert.deepEqual(llm.calls.map(req => [req.step, shiftKeys(req.shared)]).slice(1),
    [['translate', ['S1', 'S2', 'S3']], ['translate', ['S1']], ['translate', ['S2']], ['translate', ['S3']]]);
  assert.deepEqual([stats.cards, stats.invalid, stats.skipped], [2, 1, 7]);
  assert.deepEqual(stats.usage, { input: 29, output: 14, cacheRead: 0, cacheWrite: 0 });
  assert.deepEqual(storedCards(context.db).map(c => [c.shiftId, c.body.waitId]), [[shiftId(1), undefined], [shiftId(3), 'w1']]);
  assert.equal(context.db.get('SELECT fate_reason FROM user_shift_states WHERE shift_id=?', shiftId(2)).fate_reason, '今天没能写成卡');
});

test('多卡截断且拆分后都失败时抛错，变化留待重试', async (t) => {
  const context = fixture(t);
  seedShifts(context.db, 9);
  const llm = createFixtureLlm({
    rank: { picks: [rankPick('S1'), rankPick('S2')], skipped: [], waitChecks: [], emptyNote: '' },
    translate: ({ shared }) => {
      if (shiftKeys(shared).length > 1) throw new LlmError('本次输出截断', { code: 'truncated' });
      if (shiftKeys(shared)[0] === 'S1') return { cards: [cardDraft('S2')], emptyNote: '' };
      throw new LlmError('单张写作失败', { code: 'invalid' });
    },
  });
  await assert.rejects(translateDay({ ...context, llm }), /没有写出 S1 的卡片/);
  assert.deepEqual(llm.calls.map(req => req.step), ['rank', 'translate', 'translate', 'translate']);
  assert.equal(context.db.get('SELECT count(*) AS n FROM user_shift_states').n, 0);
});

test('挑选为空跳过写作，保存 emptyNote、在等检查和前 10 条落选理由', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 12);
  seedWait(db, 'w1');
  const llm = createFixtureLlm({ rank: {
    picks: [], waitChecks: [{ waitId: 'w1', hit: false, note: '还缺一份实测' }], emptyNote: '今天还没有值得试的事。',
    skipped: [4, 1, 3, 2, 5, 6, 7, 8, 9, 10, 11, 12].map(i => ({ shiftKey: `S${i}`, reason: '验证成本仍高' })),
  } });
  const stats = await translateDay({ ...context, llm });
  assert.deepEqual(llm.calls.map(req => req.step), ['rank']);
  assert.deepEqual([stats.cards, stats.skipped, stats.ranked], [0, 12, true]);
  assert.equal(db.kvGet(`empty:${DAY}`), '今天还没有值得试的事。');
  assert.equal(db.get("SELECT status FROM waits WHERE id='w1'").status, '还缺一份实测');
  assert.deepEqual(db.all('SELECT fate_reason, COUNT(*) AS n FROM user_shift_states GROUP BY fate_reason ORDER BY n').map(r => r.n), [2, 10]);
  // 候选按字符串 ID 排序，S1/S2/S3/S4 分别是变化 1/10/11/12。
  const near = [12, 1, 11].map(i => ({ shiftId: shiftId(i), title: `变化 ${i}`, reason: '验证成本仍高' }));
  assert.deepEqual(db.kvGet(`near:${DAY}`), near);
  const today = () => buildState(context).today;
  assert.deepEqual(today().nearMisses, near);
  seedCard(db, 10, 'wild');
  assert.deepEqual(today().nearMisses, near);
  seedCard(db, 11, 'main');
  assert.deepEqual(today().nearMisses, []);
});

test('成员的私人运行按读取、挑选、写卡推进，状态端点如实返回阶段', async t => {
  const context = fixture(t);
  const { db, config } = context;
  const user = { id: 'member', role: 'member' };
  db.run("INSERT INTO users(id,username,role,password_hash,created_at) VALUES ('member','member','member','x',?)", DAY);
  const member = db.forUser(user);
  member.kvSet('profile', db.kvGet('profile'));
  seedShifts(member, 9);
  db.systemDb().kvSet(`public_sift:${DAY}`, { ready: true });
  db.run(`INSERT INTO sources (id,kind,name,config,enabled,created_at,owner_user_id)
    VALUES ('own-feed','rss','自己的源',?,1,?,?)`, JSON.stringify({ url: 'https://own.example/feed' }), DAY, user.id);
  const stages = [];
  const stage = () => buildState({ db: member, config, day: DAY, llm }).run.stage;
  let outcome = 'failed';
  const llm = createFixtureLlm({
    rank: () => {
      stages.push(stage());
      if (outcome === 'failed') throw new LlmError('暂时无法挑卡');
      if (outcome === 'pending') throw new LlmPending('模型还在等');
      return { picks: [rankPick('S1')], skipped: [], waitChecks: [], emptyNote: '' };
    },
    translate: () => {
      stages.push(stage());
      return { cards: [cardDraft('S1')], emptyNote: '' };
    },
    portrait: { headline: '周末动手做内容', tags: [], lines: [{ text: '你想做自己的内容', ref: 'other' }] },
  });
  const fetchImpl = async () => {
    stages.push(stage());
    return new Response('<rss><channel></channel></rss>');
  };
  const options = { db: member, config, day: DAY, llm, ctx: { fetchImpl } };
  assert.equal((await runDaily(options)).stage, 'failed');
  assert.equal(stage(), 'failed');
  outcome = 'pending';
  assert.equal((await runDaily(options)).stage, 'wait_model');
  assert.equal(stage(), 'wait_model');
  outcome = 'success';
  const run = await runDaily(options);
  assert.equal(run.stage, 'done', run.error);
  assert.equal(stage(), 'done');
  assert.deepEqual(stages, ['reading', 'ranking', 'ranking', 'ranking', 'writing']);
});

test('第 4 张主卡截掉，保留模型前 3 张和略过理由', async (t) => {
  const context = fixture(t, { maxCards: 8 });
  const { db } = context;
  seedShifts(db, 4);
  const stats = await translate(context, [3, 2, 4, 1].map((n) => cardDraft(`S${n}`)));
  assert.equal(stats.invalid, 1);
  assert.deepEqual(storedCards(db).map((c) => [c.id, c.rank, c.shiftId, c.body.slot]),
    [3, 2, 4].map((n, i) => [cardId(i + 1), i + 1, shiftId(n), 'main']));
  assert.equal(db.get('SELECT fate_reason FROM user_shift_states WHERE user_id=$user AND shift_id=?', shiftId(1)).fate_reason, '今天没有排进前 3');
});

test('按当日已写槽位续接配额，同一变化不跨槽重复出卡', async (t) => {
  const context = fixture(t, { maxCards: 2 });
  const { db } = context;
  seedShifts(db, 4);
  seedCard(db, 1);
  const stats = await translate(context, [
    cardDraft('S1', { slot: 'wild' }), cardDraft('S2'), cardDraft('S3'),
    cardDraft('S2', { slot: 'wild' }), cardDraft('S4', { slot: 'wild' }),
  ]);
  assert.equal(stats.invalid, 3);
  assert.deepEqual(storedCards(db).map((c) => [c.rank, c.shiftId, c.body.slot]),
    [[1, shiftId(1), undefined], [2, shiftId(2), 'main'], [3, shiftId(4), 'wild']]);
});

test('野卡最多一张，野心类型由入库代码设为 wildcard', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 2);
  const stats = await translate(context, [1, 2].map((n) => cardDraft(`S${n}`, { slot: 'wild', ambitionType: 'depth' })));
  assert.equal(stats.invalid, 1);
  assert.equal(stats.cards, 1);
  const [card] = storedCards(db);
  assert.deepEqual([card.shiftId, card.body.slot, card.body.ambitionType], [shiftId(1), 'wild', 'wildcard']);
});

test('缺失、已关闭或本轮未命中的守候降级，主卡满后计为无效', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 6);
  seedWait(db, 'closed', SEEN);
  seedWait(db, 'unchecked');
  seedWait(db, 'missed');
  db.run("UPDATE waits SET hit = 1 WHERE id = 'missed'");
  const stats = await translate(context,
    ['missing', 'closed', 'unchecked', 'missed', 'missing', 'unchecked']
      .map((waitId, i) => cardDraft(`S${i + 1}`, { slot: 'awaken', waitId })),
    [{ waitId: 'closed', hit: true, note: '命中' }, { waitId: 'missed', hit: false, note: '缺少证据' }]);
  assert.deepEqual([stats.cards, stats.invalid, stats.waitHits], [3, 3, 0]);
  assert.deepEqual(storedCards(db).map((c) => [c.body.slot, c.body.waitId ?? '', c.body.waitedDays]),
    Array.from({ length: 3 }, () => ['main', '', undefined]));
  assert.equal(db.get("SELECT hit FROM waits WHERE id = 'missed'").hit, 0);
  assert.equal(db.get('SELECT COUNT(awakened_card_id) AS n FROM waits').n, 0);
});

test('两个叫醒名额独立于 3 张主卡，写卡与本轮检查同步关联原守候', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 7);
  const waitChecks = [1, 2, 3].map((n) => ({ waitId: `wait-${n}`, hit: true, note: `条件 ${n} 已出现` }));
  for (const { waitId } of waitChecks) seedWait(db, waitId);
  const stats = await translate(context, [
    cardDraft('S1', { slot: 'awaken', waitId: 'wait-1' }), cardDraft('S2'),
    cardDraft('S3', { slot: 'awaken', waitId: 'wait-2' }), cardDraft('S4'), cardDraft('S5'),
    cardDraft('S6', { slot: 'awaken', waitId: 'wait-3' }), cardDraft('S7', { slot: 'wild' }),
  ], waitChecks);
  const cards = storedCards(db);
  assert.deepEqual([stats.cards, stats.invalid, stats.waitHits], [6, 1, 3]);
  assert.deepEqual(cards.map((c) => [c.id, c.body.slot]),
    ['awaken', 'main', 'awaken', 'main', 'main', 'wild'].map((slot, i) => [cardId(i + 1), slot]));
  for (const [i, rank] of [1, 3].entries()) {
    const body = cards[rank - 1].body;
    const wait = db.get('SELECT * FROM waits WHERE id = ?', waitChecks[i].waitId);
    assert.deepEqual([body.waitId, body.waitedDays, body.waitFor], [wait.id, 28, wait.wait_for]);
    assert.deepEqual([wait.awakened_card_id, wait.hit, wait.status, wait.status_day], [cardId(rank), 1, waitChecks[i].note, DAY]);
    assert.ok(Number.isFinite(Date.parse(wait.last_checked_at)));
  }
  assert.equal(db.get("SELECT awakened_card_id FROM waits WHERE id = 'wait-3'").awakened_card_id, null);
});

test('叫醒卡按开放守候去重，提示词包含守候条件与在试占用', async t => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 5);
  for (const id of ['day-hit', 'old-hit', 'new-hit']) seedWait(db, id);
  db.run("UPDATE waits SET ready_items_json = '[\"已有脚本\"]', missing_items_json = '[\"还缺产出样本\"]' WHERE id = 'new-hit'");
  seedTrial(db, 'in-progress');
  seedCard(db, 1, 'awaken');
  seedCard(db, 1, 'awaken', shiftDay(DAY, -1));
  db.run("UPDATE cards SET body = json_set(body, '$.waitId', 'day-hit') WHERE day = ?", DAY);
  db.run("UPDATE waits SET awakened_card_id = ? WHERE id = 'old-hit'", cardId(1, shiftDay(DAY, -1)));
  const llm = createFixtureLlm({ translate: ({ user }) => {
    assert.match(user, /waitId=new-hit.*已有脚本.*还缺产出样本/);
    assert.match(user, /1\/1 个槽位，每周已占 3\/6 小时，剩余 3 小时/);
    return {
      cards: ['day-hit', 'old-hit', 'new-hit', 'new-hit'].map((waitId, n) => cardDraft(`S${n + 2}`, { slot: 'awaken', waitId })),
      waitChecks: ['day-hit', 'old-hit', 'new-hit'].map(waitId => ({ waitId, hit: true, note: '条件已具备' })),
      skipped: [], emptyNote: '',
    };
  } });
  const stats = await translateDay({ ...context, llm });
  assert.deepEqual([stats.cards, stats.invalid], [1, 3]);
  assert.equal(db.get("SELECT awakened_card_id FROM waits WHERE id = 'new-hit'").awakened_card_id, cardId(2));
  assert.deepEqual(db.all('SELECT shift_id FROM cards WHERE day = ? ORDER BY rank', DAY).map(c => c.shift_id),
    [shiftId(1), shiftId(4)]);
});

test('配方读取所属变化，只带本卡最多三条可用原文链接', async (t) => {
  const context = fixture(t);
  const { db } = context;
  const recipe = { tools: [{ name: 'Blender', role: '建模' }], effort: '两小时', cost: '¥0' };
  seedShifts(db, 4, { ...recipe, references: [{ title: '其他资料', url: 'https://example.com/other' }] }, false);
  const items = [item(1), item(2, { title: '长'.repeat(130) }), item(3), item(4),
    item(5, { url: 'file:///example' }), item(6), item(7, { url: 'http://localhost/story' }), item(8)];
  seedItems(db, DAY, items.map((it, i) => ({ ...it, score: 90 - i })));
  for (const [i, n] of [1, 1, 1, 1, 2, 2, 3, 4].entries()) {
    saveItemState(db, `aihot:${items[i].extId}`, 'shift', '', shiftId(n));
  }
  const stats = await translate(context, [
    cardDraft('S1', { signals: [5, 2, 1, 4, 3], cheaper: '省'.repeat(210) }),
    cardDraft('S2', { signals: [5, 6] }), cardDraft('S3', { signals: [7] }), cardDraft('S4', { signals: [8] }),
  ]);
  const [first, second, third] = storedCards(db).map((c) => c.body);
  assert.deepEqual(first.recipe, { ...recipe, references: [
    { title: `${'长'.repeat(119)}…`, url: items[1].url },
    { title: items[0].title, url: items[0].url }, { title: items[3].title, url: items[3].url },
  ] });
  assert.equal(first.signals.length, 4);
  assert.equal(first.cheaper, `${'省'.repeat(199)}…`);
  assert.deepEqual(second.recipe, { ...recipe, references: [{ title: items[5].title, url: items[5].url }] });
  assert.equal(stats.invalid, 1);
  assert.ok(!db.get('SELECT 1 FROM cards WHERE shift_id = ?', shiftId(3)));
  assert.deepEqual(third.recipe, { ...recipe, references: [{ title: items[7].title, url: items[7].url }] });
});

test('today 投影按槽位与 rank 排序，完成时间按叫醒卡和主卡计算', (t) => {
  const context = fixture(t);
  const { db } = context;
  seedRun(db, 'done', '日批说明', '旧错误');
  db.kvSet(`seen:${DAY}`, SEEN);
  seedCard(db, 5, 'awaken');
  seedCard(db, 4, 'main');
  seedCard(db, 1, 'wild');
  seedCard(db, 2);
  seedCard(db, 3, 'awaken');
  seedCard(db, 1, 'main', shiftDay(DAY, -3));
  seedCard(db, 1, 'main', shiftDay(DAY, -4));
  seedTrial(db, 'due');
  seedTrial(db, 'later', 8);
  const s = buildState(context);
  assert.deepEqual(s.today, {
    day: DAY, learned: [], scannedCount: 1284, qualifiedCount: 2, nearMisses: [], status: 'done', statusReason: '日批说明', emptyNote: '', emptyReason: null,
    seenAt: SEEN, finishedAt: null,
    cards: [3, 5, 2, 4, 1].map((rank) => {
      const c = s.cards[rank - 1];
      return { ...c, slot: rank === 2 ? 'main' : c.slot };
    }),
    dueTrials: [{ id: 'due', title: '做一个样机', goal: '副业', day: 7, total: 7, pass: '可以运行', stop: '超时就停' }],
    backlogCards: s.backlog, awakenedWaits: [],
  });
  assert.equal(s.backlog.length, 1);
  assert.deepEqual(s.cards.map((c) => c.id), [1, 2, 3, 4, 5].map(rank => cardId(rank)));
  assert.deepEqual(s.today.cards.map((c) => [c.shiftId, c.decision]), [3, 5, 2, 4, 1].map((rank) => [shiftId(rank), null]));
  for (const key of ['day', 'maxCards', 'llm', 'profile', 'profileReady', 'profileMissing', 'run', 'cards', 'backlog', 'emptyNote', 'seenAt', 'finishedAt',
    'trying', 'waiting', 'ledger', 'sources', 'funnel', 'drops', 'signals', 'me', 'push']) assert.ok(Object.hasOwn(s, key), key);

  const recordDecision = (rank, minutes) => db.run("INSERT INTO decisions (user_id, card_id, verdict, decided_at) VALUES ($user,?, 'pass', ?)",
    cardId(rank), `${DAY}T01:0${minutes}:00.000Z`);
  recordDecision(5, 3);
  recordDecision(4, 2);
  recordDecision(3, 4);
  assert.equal(buildState(context).today.finishedAt, null, '旧主卡也需要拍板');
  recordDecision(2, 1);
  assert.equal(buildState(context).today.finishedAt, `${DAY}T01:04:00.000Z`);
  assert.equal(buildState(context).finishedAt, null, '旧顶层完成时间仍按全部卡片计算');
  recordDecision(1, 6);
  const finished = buildState(context);
  assert.equal(finished.today.finishedAt, `${DAY}T01:04:00.000Z`);
  assert.equal(finished.finishedAt, `${DAY}T01:06:00.000Z`);
  assert.equal(finished.ledger.stats[1].n, '6 分钟');
  db.run('DELETE FROM cards WHERE day = ? AND rank != 1', DAY);
  db.run("UPDATE user_runs SET stage = 'failed', note = '' WHERE day = ?", DAY);
  const wildOnly = buildState(context).today;
  assert.deepEqual([wildOnly.qualifiedCount, wildOnly.finishedAt, wildOnly.status, wildOnly.statusReason], [0, null, 'failed', '旧错误']);
});

test('叫醒卡试一下、再等等、不做和撤销均沿用原守候', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 1);
  seedWait(db, 'original');
  await translate(context, [cardDraft('S1', { slot: 'awaken', waitId: 'original' })],
    [{ waitId: 'original', hit: true, note: '条件已出现' }]);
  const id = cardId(1);
  const wait = () => db.get("SELECT * FROM waits WHERE id = 'original'");
  const assertOriginal = () => {
    assert.equal(db.get('SELECT COUNT(*) AS n FROM waits').n, 1);
    assert.deepEqual([wait().card_id, wait().awakened_card_id, wait().start_day], ['old-card', id, '2026-10-30']);
    assert.equal(db.get('SELECT id FROM waits WHERE id = ?', `w-${id}`), undefined);
  };
  const assertUndone = () => {
    undo(db, id);
    assertOriginal();
    assert.deepEqual([wait().closed_at, wait().hit], [null, 1]);
    assert.equal(db.get('SELECT id FROM trials WHERE card_id = ?', id), undefined);
    assert.equal(db.get('SELECT id FROM ledger WHERE card_id = ?', id), undefined);
    assert.equal(buildState(context).today.cards[0].decision, null);
  };

  decide(db, id, 'try', DAY);
  assertOriginal();
  assert.ok(Number.isFinite(Date.parse(wait().closed_at)));
  assert.deepEqual([wait().status, wait().status_day], ['接住了，开始试', DAY]);
  assert.equal(db.get('SELECT id FROM trials WHERE card_id = ?', id).id, `t-${id}`);
  assertUndone();

  decide(db, id, 'wait', DAY);
  assertOriginal();
  assert.deepEqual([wait().closed_at, wait().hit, wait().status, wait().status_day], [null, 0, '又等一阵', DAY]);
  assert.equal(db.get('SELECT id FROM trials WHERE card_id = ?', id), undefined);
  assert.equal(db.get('SELECT id FROM ledger WHERE card_id = ?', id), undefined);
  assertUndone();

  decide(db, id, 'pass', DAY);
  assertOriginal();
  assert.ok(Number.isFinite(Date.parse(wait().closed_at)));
  assert.deepEqual([wait().status, wait().status_day], ['这次不做了', DAY]);
  assert.deepEqual({ ...db.get('SELECT verdict, tag FROM ledger WHERE card_id = ?', id) }, { verdict: 'pass', tag: '待对账' });
  assertUndone();

  decide(db, id, 'try', DAY);
  decide(db, id, 'wait', DAY);
  assertOriginal();
  assert.deepEqual([wait().closed_at, wait().hit], [null, 0]);
  assert.equal(db.get('SELECT id FROM trials WHERE card_id = ?', id), undefined);
});

test('旧叫醒卡的改拍与撤销保留新叫醒卡已接管的守候状态', async t => {
  const context = fixture(t);
  const { db } = context;
  seedWait(db, 'original');
  const oldDay = shiftDay(DAY, -1);
  const oldId = cardId(1, oldDay);
  seedCard(db, 1, 'awaken', oldDay);
  seedCard(db, 1, 'awaken');
  db.run("UPDATE cards SET body = json_set(body, '$.waitId', 'original')");
  db.run("UPDATE waits SET awakened_card_id = ? WHERE id = 'original'", oldId);
  decide(db, oldId, 'wait', oldDay);
  db.run("UPDATE waits SET awakened_card_id = ? WHERE id = 'original'", cardId(1));
  decide(db, cardId(1), 'pass', DAY);
  const owned = db.get("SELECT * FROM waits WHERE id = 'original'");
  assert.equal(owned.awakened_card_id, cardId(1));
  assert.ok(owned.closed_at);
  for (const verdict of ['try', 'wait', 'pass']) {
    decide(db, oldId, verdict, DAY);
    assert.deepEqual(db.get("SELECT * FROM waits WHERE id = 'original'"), owned);
  }
  undo(db, oldId);
  assert.deepEqual(db.get("SELECT * FROM waits WHERE id = 'original'"), owned);
});

test('试做结果接口支持续期和 60 天上限，非法结果返回 400', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedTrial(db, 'trial', 50);
  db.run('UPDATE trials SET start_day = ? WHERE id = ?', shiftDay(DAY, -49), 'trial');
  const server = createServer({ ...context, now: () => new Date(SEEN) });
  const post = (r, id = 'trial') => requestInProcess(server, `/api/trials/${id}/result`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ r }),
  });
  assert.equal(buildState(context).today.dueTrials.length, 1);
  for (const expected of [57, 60, 60]) {
    const response = await post('extend');
    assert.equal(response.status, 200);
    const state = await response.json();
    assert.deepEqual([state.trying[0].total, state.trying[0].result, state.trying[0].due], [expected, null, false]);
    assert.deepEqual(state.today.dueTrials, []);
    assert.deepEqual(state.ledger.entries, []);
    assert.deepEqual({ ...db.get('SELECT total_days, result, result_at FROM trials') },
      { total_days: expected, result: null, result_at: null });
  }
  assert.equal((await post('unknown')).status, 400);
  assert.equal((await post(undefined)).status, 400);
  assert.equal((await post('extend', 'missing')).status, 404);
});

test('晨间消息按主卡、叫醒卡和到期在试触发', (t) => {
  const { db, config } = fixture(t);
  const morning = () => buildMorning(db, config, DAY);
  seedRun(db);
  seedCard(db, 1, 'wild');
  assert.equal(morning().message, null);
  assert.match(morning().why, /没有够格的事/);

  seedCard(db, 2, 'awaken');
  assert.equal(morning().message.body, '早。今天没有新的事要拍板。你等的 1 件事有动静了。');

  seedCard(db, 3, 'awaken');
  seedCard(db, 4, 'main');
  seedCard(db, 5);
  seedTrial(db, 'due');
  seedTrial(db, 'later', 9);
  assert.equal(morning().message.body,
    '早。从昨晚到现在替你看了 1,284 条，值得你拍板的有 2 件。你等的 2 件事有动静了。另有 1 件试做到期了，等你说结果。');

  db.run('DELETE FROM cards WHERE rank > 1');
  assert.equal(morning().message.body, '早。今天没有新的事要拍板。有 1 件试做到期了，等你说结果。');
  db.run("UPDATE user_runs SET stage = 'translating' WHERE day = ?", DAY);
  assert.equal(morning().message, null);
});

test('信号卡片索引包含槽位，旧卡默认 main', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedCard(db, 1, 'wild');
  seedCard(db, 2, 'awaken');
  seedCard(db, 3);
  const server = createServer({ ...context, now: () => new Date(SEEN) });
  const response = await requestInProcess(server, '/api/signals/cards');
  assert.equal(response.status, 200);
  const { cards } = await response.json();
  assert.deepEqual(cards.map((c) => [c.id, c.slot]), ['wild', 'awaken', 'main'].map((slot, i) => [cardId(i + 1), slot]));
});

test('TranslateOutput 支持两种 JSON Schema 适配器，新字段全部必填', () => {
  const wrapped = zodOutputFormat(TranslateOutput);
  assert.equal(wrapped.type, 'json_schema');
  const draft = cardDraft('S1');
  for (const schema of [wrapped.schema, z.toJSONSchema(TranslateOutput)]) {
    const cardSchema = schema.properties.cards.items;
    for (const field of ['slot', 'waitId', 'ambitionType', 'cheaper']) {
      assert.ok(cardSchema.required.includes(field));
      const incomplete = { ...draft };
      delete incomplete[field];
      assert.equal(TranslateOutput.safeParse({ cards: [incomplete], skipped: [], waitChecks: [], emptyNote: '' }).success, false);
    }
    assert.equal(cardSchema.properties.recipe, undefined);
  }
  assert.deepEqual(TranslateOutput.parse({ cards: [draft], skipped: [], waitChecks: [], emptyNote: '' }).cards, [draft]);
});

test('强制重跑清理被删除的叫醒卡关联，原守候保留', async (t) => {
  const context = fixture(t);
  const { db } = context;
  seedShifts(db, 1);
  seedWait(db, 'original');
  await translate(context, [cardDraft('S1', { slot: 'awaken', waitId: 'original' })],
    [{ waitId: 'original', hit: true, note: '条件已出现' }]);
  assert.equal(db.get('SELECT awakened_card_id FROM waits').awakened_card_id, cardId(1));
  seedRun(db);
  const run = await runDaily({ ...context, force: true, llm: createFixtureLlm({ sift: { shifts: [], ignored: [] } }) });
  assert.equal(run.stage, 'done', run.error);
  assert.deepEqual(storedCards(db), []);
  assert.deepEqual({ ...db.get('SELECT id, closed_at, awakened_card_id FROM waits') },
    { id: 'original', closed_at: null, awakened_card_id: null });
});
