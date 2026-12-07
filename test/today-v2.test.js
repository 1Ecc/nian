import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import test from 'node:test';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { saveItemState } from '../server/visibility.js';
import { decide, undo } from '../server/follow.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { runDaily } from '../server/pipeline/run.js';
import { TranslateOutput } from '../server/pipeline/schemas.js';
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
    day: DAY, scannedCount: 1284, qualifiedCount: 2, status: 'done', statusReason: '日批说明', emptyNote: '',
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
