import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { saveItemState, saveShiftState } from '../server/visibility.js';
import { openDb } from '../server/db.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { shiftDay } from '../server/util.js';
import { createServer, cardDraft, item, requestInProcess, seedItems, setup } from './helpers.js';

const DAY = '2026-11-27';
const AT = `${DAY}T02:00:00.000Z`;
const link = 'https://example.com/guide';
const bodyWithLinks = {
  signals: [{ text: '参考', url: link }, { text: '脚本链接', url: 'javascript:alert(1)' }],
  recipe: {
    tools: [{ name: 'Blender', role: '建模' }],
    references: [{ title: '指南', url: link }, { title: '本地文档', url: 'http://127.0.0.1/local' }],
  },
};

function fixture(t) {
  const { db, config } = setup({ tz: 'Asia/Shanghai' });
  t.after(() => {
    db.close();
    rmSync(config.dataDir, { recursive: true, force: true });
  });
  let day = DAY;
  const server = createServer({
    db, config, llm: createFixtureLlm({}), now: () => new Date(`${day}T02:00:00.000Z`),
    log: (message) => t.diagnostic(message),
  });
  const send = (url, method = 'GET', body) =>
    requestInProcess(server, url, body === undefined ? { method } : {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  const json = async (url, method, body) => {
    const response = await send(url, method, body);
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data.error));
    return data;
  };
  const write = (url, body) => json(url, 'POST', body);
  const badge = (state, name) => state.follow.achievements.find((entry) => entry.id === `ach-${name}`);
  return { db, send, json, write, badge, setDay: (newDay) => { day = newDay; } };
}

function seedCard(db, rank, extra = {}) {
  const id = `c${rank}`;
  const body = cardDraft(`S${rank}`, { signals: [], ...extra });
  db.run('INSERT INTO cards (user_id, id, day, rank, body, created_at) VALUES ($user,?, ?, ?, ?, ?)', id, DAY, rank, JSON.stringify(body), AT);
  return id;
}

function seedTrial(db, id, cardId = null) {
  db.run(`INSERT INTO trials (user_id, id, card_id, goal, title, steps, pass, stop, total_days, start_day)
    VALUES ($user,?, ?, '做内容', '独立试做', '[{"t":"独立步骤","done":false}]', '能发布', '超时即停', 7, ?)`, id, cardId, DAY);
}

test('跟进迁移可重复打开旧库并保留历史数据、补发旧作品编号', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'nian-follow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`
    CREATE TABLE trials (id TEXT PRIMARY KEY, card_id TEXT, goal TEXT NOT NULL DEFAULT '', title TEXT NOT NULL,
      steps TEXT NOT NULL, pass TEXT NOT NULL DEFAULT '', stop TEXT NOT NULL DEFAULT '', total_days INTEGER NOT NULL,
      start_day TEXT NOT NULL, result TEXT, result_at TEXT);
    CREATE TABLE ledger (id TEXT PRIMARY KEY, card_id TEXT, verdict TEXT NOT NULL, title TEXT NOT NULL,
      day TEXT NOT NULL, outcome TEXT NOT NULL DEFAULT '', tag TEXT NOT NULL DEFAULT '待对账',
      can_reopen INTEGER NOT NULL DEFAULT 0, reopened_at TEXT);
    INSERT INTO trials VALUES ('t-old','c-old','目标','旧试做','[]','成立','止损',7,'2026-11-19',NULL,NULL);
    INSERT INTO ledger VALUES
      ('l-old','c-old','pass','旧账目','2026-11-23','原始结果','放早了',1,'2026-11-25'),
      ('l-win','c-win','try','旧作品','2026-11-22','最早成功','试过，成了',0,NULL)
  `);
  old.close();
  const newCols = {
    trials: ['notes_json', 'serial', 'tier', 'weekly_hours'],
    ledger: ['badge', 'evidence_url', 'impact', 'saved_hours', 'serial', 'svg_icon'],
  };
  for (let i = 0; i < 2; i += 1) {
    const db = openDb(file);
    try {
      for (const [table, names] of Object.entries(newCols)) {
        const cols = db.all(`PRAGMA table_info(${table})`).map((column) => column.name);
        assert.deepEqual(cols.filter((name) => names.includes(name)).sort(), names);
      }
      assert.deepEqual({ ...db.get('SELECT card_id,title,steps,total_days,weekly_hours,notes_json,tier,serial FROM trials') }, {
        card_id: 'c-old', title: '旧试做', steps: '[]', total_days: 7, weekly_hours: 3, notes_json: '[]', tier: 'raw', serial: null,
      });
      assert.deepEqual({ ...db.get("SELECT card_id,outcome,can_reopen,reopened_at,evidence_url,impact,saved_hours,serial,svg_icon,badge FROM ledger WHERE id='l-old'") }, {
        card_id: 'c-old', outcome: '原始结果', can_reopen: 1, reopened_at: '2026-11-25', evidence_url: '', impact: '',
        saved_hours: 0, serial: null, svg_icon: '', badge: '',
      });
      assert.equal(db.get("SELECT serial FROM ledger WHERE id='l-win'").serial, '#01');
      assert.equal(db.get('PRAGMA integrity_check').integrity_check, 'ok');
    } finally {
      db.close();
    }
  }
});

test('三类详情返回业务字段和原卡快照，并清洗两类原文链接', async (t) => {
  const { db, json, send, write } = fixture(t);
  seedCard(db, 1, { ...bodyWithLinks, tier: 'blueprint', serial: '#NIAN-011', weeklyHours: 2.5 });
  seedCard(db, 2, bodyWithLinks);
  seedCard(db, 3, bodyWithLinks);
  await write('/api/cards/c1/decide', { v: 'try' });
  await write('/api/cards/c2/decide', { v: 'wait' });
  await write('/api/cards/c3/decide', { v: 'pass' });
  db.run("UPDATE ledger SET evidence_url='javascript:alert(1)' WHERE id='l-c3'");

  const trial = await json('/api/follow/items/trial/t-c1');
  assert.equal(trial.item.weeklyHours, 2.5);
  assert.equal(trial.item.tier, 'blueprint');
  assert.equal(trial.item.serial, '#NIAN-011');
  assert.equal(trial.item.result, null);
  assert.equal(trial.item.steps[0].done, false);
  const wait = await json('/api/follow/items/wait/w-c2');
  assert.equal(wait.item.origin, 'card');
  assert.deepEqual(wait.item.missingItems, [wait.item.waitFor]);
  const ledger = await json('/api/follow/items/ledger/l-c3');
  assert.equal(ledger.item.verdict, 'pass');
  assert.equal(ledger.item.day, DAY);
  assert.equal(ledger.item.evidenceUrl, '');

  for (const [detail, kind] of [[trial, 'trial'], [wait, 'wait'], [ledger, 'ledger']]) {
    assert.equal(detail.kind, kind);
    assert.deepEqual(detail.cardSnapshot.signals.map((ref) => ref.url), [link, '']);
    assert.deepEqual(detail.cardSnapshot.recipe.references.map((ref) => ref.url), [link, '']);
    assert.equal(detail.cardSnapshot.recipe.tools[0].name, 'Blender');
    assert.equal((await send(`/api/follow/items/${kind}/missing`)).status, 404);
  }
  assert.equal(JSON.parse(db.get("SELECT body FROM cards WHERE id='c1'").body).signals[1].url, 'javascript:alert(1)');
  const { wait: wish } = await write('/api/waits/wish', { title: '无原卡', waitFor: '条件' });
  assert.equal((await json(`/api/follow/items/wait/${wish.id}`)).cardSnapshot, null);
  seedTrial(db, 'orphan', 'missing-card');
  assert.equal((await json('/api/follow/items/trial/orphan')).cardSnapshot, null);
  assert.equal((await send('/api/follow/items/unknown-kind/c1')).status, 400);
  assert.equal((await send('/api/follow/items/%E0/c1')).status, 400);
});

test('随手记保存进度和卡点，最新在前并裁剪至 300 字', async (t) => {
  const { db, write, send, json } = fixture(t);
  seedTrial(db, 'note-trial');
  const first = await write('/api/trials/note-trial/note', { text: '  跑完样例  ' });
  const note = first.trial.notes[0];
  assert.match(note.id, /^[0-9a-f]{8}$/);
  assert.deepEqual(note, { id: note.id, at: DAY, kind: 'progress', text: '跑完样例' });
  const second = await write('/api/trials/note-trial/note', { text: '卡'.repeat(301), kind: 'blocker' });
  assert.equal(second.trial.notes[0].text, '卡'.repeat(299) + '…');
  assert.equal(second.trial.notes[0].kind, 'blocker');
  assert.deepEqual(second.trial.notes[1], note);
  assert.deepEqual(second.state.follow.trials[0].notes, second.trial.notes);
  assert.deepEqual((await json('/api/follow/items/trial/note-trial')).item.notes, second.trial.notes);
  for (const body of [{ text: '  ' }, { text: 5 }, { text: '已完成', kind: null }, { text: '已完成', kind: 'misc' }]) {
    assert.equal((await send('/api/trials/note-trial/note', 'POST', body)).status, 400);
  }
  assert.equal((await send('/api/trials/missing/note', 'POST', { text: '完成' })).status, 404);
});

test('主动种念头，清洗与编辑条件，关闭的守候拒绝修改', async (t) => {
  const { db, json, write, send, badge } = fixture(t);
  const { wait, state } = await write('/api/waits/wish', { title: '  做一本小册  ', waitFor: '  印刷渠道  ' });
  assert.match(wait.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(wait, {
    id: wait.id, title: '做一本小册', waitFor: '印刷渠道', origin: 'wish', readyItems: [], missingItems: ['印刷渠道'],
    status: '今天种下', hit: false, cardId: null, sinceDays: 0, lastChecked: null,
  });
  assert.deepEqual(state.follow.waits, [wait]);
  assert.equal(badge(state, 'plant-seed').sourceTitle, wait.title);
  assert.deepEqual({ ...db.get('SELECT event_type,entity_type,entity_id,payload_json FROM feedback_events') },
    { event_type: 'add_wish', entity_type: 'wait', entity_id: wait.id, payload_json: '{"title":"做一本小册"}' });
  assert.equal(db.get('SELECT status_day FROM waits').status_day, DAY);

  const route = `/api/waits/${wait.id}`;
  const updated = await json(route, 'PUT', {
    waitFor: '  一个样品 ', readyItems: [' 手稿 ', '', '印'.repeat(180), ...Array(21).fill('素材')], missingItems: [' 预算 '],
  });
  assert.equal(updated.wait.waitFor, '一个样品');
  assert.equal(updated.wait.readyItems[0], '手稿');
  assert.equal(updated.wait.readyItems[1].length, 160);
  assert.equal(updated.wait.readyItems.length, 20);
  assert.deepEqual(updated.wait.missingItems, ['预算']);
  assert.deepEqual(updated.state.follow.waits, [updated.wait]);
  const cleared = await json(route, 'PUT', { missingItems: [] });
  assert.deepEqual(cleared.wait.missingItems, []);
  assert.deepEqual(cleared.wait.readyItems, updated.wait.readyItems);
  const second = await write('/api/waits/wish', { title: '已有方案', waitFor: '验收', readyItems: [' 稿件 '], missingItems: [] });
  assert.deepEqual(second.wait.readyItems, ['稿件']);
  assert.deepEqual(second.wait.missingItems, []);
  for (const body of [{}, { title: '忽略的键' }, { waitFor: '' }, { missingItems: [2] }, { readyItems: '手稿' }]) {
    assert.equal((await send(route, 'PUT', body)).status, 400);
  }
  for (const body of [{ title: ' ', waitFor: '条件' }, { title: '标题' }, { title: '标题', waitFor: '条件', readyItems: null }]) {
    assert.equal((await send('/api/waits/wish', 'POST', body)).status, 400);
  }
  assert.equal((await send('/api/waits/missing', 'PUT', { waitFor: '条件' })).status, 404);
  const closed = await write(`${route}/drop`, {});
  assert.ok(!closed.follow.waits.some((entry) => entry.id === wait.id));
  assert.equal((await send(route, 'PUT', { waitFor: '条件' })).status, 409);
});

test('原卡与试做导出同一结构，试做使用自己的步骤，文件名和参考链接安全', async (t) => {
  const { db, json, write, send } = fixture(t);
  seedCard(db, 1, { ...bodyWithLinks, title: '../ 写作\\样例 : *? ', yours: '从一篇文章试起' });
  await write('/api/cards/c1/decide', { v: 'try' });
  db.run('UPDATE trials SET steps = ? WHERE id = ?', JSON.stringify([{ t: '试做的更新步骤', done: true }]), 't-c1');
  const card = await json('/api/follow/export/card/c1');
  const trial = await json('/api/follow/export/trial/t-c1');
  const required = [
    '## 目标与你的版本', '## 分步动作', '## 用到的东西', '## 成立标准与止损线', '## 明确不做',
  ];
  for (const result of [card, trial]) {
    assert.deepEqual(Object.keys(result).sort(), ['filename', 'markdown', 'title']);
    assert.ok(result.markdown.startsWith(`# ${result.title}\n`));
    assert.deepEqual(result.markdown.match(/^## .+$/gm), required);
    assert.equal(result.filename, '写作-样例.md');
    for (const expected of ['从一篇文章试起', 'Blender：建模', link, '有 10 个人看', '有风险']) {
      assert.ok(result.markdown.includes(expected), expected);
    }
    assert.doesNotMatch(result.markdown, /127\.0\.0\.1|javascript:/);
  }
  assert.match(card.markdown, /1\. 第一步/);
  assert.match(trial.markdown, /1\. 试做的更新步骤/);
  seedCard(db, 2, { title: '\\/**' });
  assert.equal((await json('/api/follow/export/card/c2')).filename, 'nian-plan.md');
  seedTrial(db, 'own');
  assert.match((await json('/api/follow/export/trial/own')).markdown, /独立步骤/);
  assert.equal((await send('/api/follow/export/wait/c1')).status, 400);
  assert.equal((await send('/api/follow/export/trial/missing')).status, 404);
  assert.equal((await send('/api/follow/export/card/missing')).status, 404);
});

test('state.follow 字段完整、读取真实统计，并完整保留旧版顶层键和视图', async (t) => {
  const { db, json, write } = fixture(t);
  seedCard(db, 1, { weeklyHours: 0, cost: '每周四小时，约 ¥20' });
  seedCard(db, 2, { cost: '一个周末' });
  await write('/api/cards/c1/decide', { v: 'try' });
  await write('/api/cards/c2/decide', { v: 'pass' });
  seedItems(db, DAY, [item(1), item(2), item(3), item(4)]);
  for (const [n, fate] of [[1, 'dup'], [2, 'weak'], [3, 'offtopic'], [4, 'shift']]) {
    saveItemState(db, `aihot:e${n}`, fate, '');
  }
  db.run("INSERT INTO drops (user_id, id,text,created_at,status) VALUES ($user,'sample','一条线索',?,'new')", AT);
  db.run("UPDATE ledger SET tag='放对了', evidence_url=? WHERE id='l-c2'", link);
  const state = await json('/api/state');
  const legacy = ['day', 'maxCards', 'llm', 'profile', 'profileReady', 'profileMissing', 'run', 'cards', 'backlog', 'emptyNote', 'seenAt',
    'finishedAt', 'today', 'trying', 'waiting', 'ledger', 'sources', 'sourcesView', 'funnel', 'drops', 'signals', 'me', 'push'];
  const keys = (object) => Object.keys(object).sort();
  assert.deepEqual(keys(state), [...legacy, 'follow', 'brand', 'settings', 'firstMeet', 'firstRound'].sort());
  assert.deepEqual(keys(state.follow), ['achievements', 'drops', 'history', 'records', 'seals', 'slots', 'stats', 'trials', 'waits', 'works']);
  assert.deepEqual(state.follow.slots, {
    maxSlots: 1, usedSlots: 1, weeklyBudgetHours: 6, usedWeeklyHours: 4, remainingWeeklyHours: 2,
    allowOverCap: false, isFull: true,
  });
  assert.deepEqual(keys(state.follow.trials[0]),
    ['cardId', 'day', 'due', 'goal', 'id', 'notes', 'pass', 'serial', 'startDay', 'steps', 'stop', 'tier', 'title', 'total', 'weeklyHours'].sort());
  assert.deepEqual(keys(state.trying[0]), ['id', 'goal', 'title', 'day', 'total', 'steps', 'pass', 'stop', 'result', 'fromToday', 'due'].sort());
  const drop = { id: 'sample', text: '一条线索', status: '收到。读完后，下一次的卡里给你结论。' };
  assert.deepEqual(state.follow.drops, [{ ...drop, createdAt: AT }]);
  assert.deepEqual(state.drops[0], { ...drop, at: AT, dest: 'daily', quality: null, title: null, chars: null });
  assert.deepEqual(state.follow.stats, { worksCount: 0, decidedCount: 2, filteredNoise: 3, savedHours: 4 });
  assert.deepEqual(state.follow.records[0], {
    id: 'l-c2', cardId: 'c2', kind: 'pass', title: state.cards[1].title, date: DAY, outcome: state.ledger.entries[0].outcome,
    tag: '放对了', evidenceUrl: link, canReopen: false, reopened: false,
  });
  assert.deepEqual(state.follow.achievements.map((entry) => entry.id), [
    'ach-first-win', 'ach-one-night', 'ach-cut-4h', 'ach-prompt-launch', 'ach-good-pass', 'ach-five-pass', 'ach-clean-stop',
    'ach-reopen-pick', 'ach-plant-seed', 'ach-wait-wind', 'ach-promote-emerging', 'ach-cross-field', 'ach-wild-hunter', 'ach-dual-track',
  ]);
  assert.deepEqual(state.follow.achievements[0], {
    id: 'ach-first-win', family: '出手', name: '第一炮', rarity: '常规', desc: '完成第 1 件在试并成功收口',
    unlocked: false, unlockedAt: null, progress: 0, target: 1, sourceTitle: '',
  });
  db.kvSet('profile', { ...state.profile, hours: 0 });
  db.kvSet('me_conditions', { ...db.kvGet('me_conditions'), invest: { hoursPerWeek: 12 } });
  assert.equal((await json('/api/state')).follow.slots.weeklyBudgetHours, 12);
  db.kvSet('me_conditions', { ...db.kvGet('me_conditions'), invest: { hoursPerWeek: 0 } });
  assert.equal((await json('/api/state')).follow.slots.maxSlots, 2);
});

test('结算编号递增、重试稳定，停掉计入省时，捡回更新勋章与反馈', async (t) => {
  const { db, write, badge, json, setDay } = fixture(t);
  seedCard(db, 1, { impact: '完成首篇复盘', goal: '内容' });
  seedCard(db, 2, { slot: 'wild', goal: '工具' });
  seedCard(db, 3, { weeklyHours: 0.5, goal: '组织' });
  seedCard(db, 4, { cost: '一个周末' });
  for (const n of [1, 2, 3]) await write(`/api/cards/c${n}/decide`, { v: 'try' });
  await write('/api/cards/c4/decide', { v: 'pass' });
  assert.equal((await json('/api/state')).follow.trials[0].weeklyHours, 3);
  setDay(shiftDay(DAY, 1));
  let state = await write('/api/trials/t-c1/result', { r: 'go' });
  assert.equal(state.follow.works[0].serial, '#01');
  assert.equal(state.follow.works[0].impact, '完成首篇复盘');
  // 周历要翻回去看的已结算试做，按拍板当天（上海时区）算日子
  assert.deepEqual(state.follow.history, [{ id: 't-c1', title: state.follow.history[0].title, startDay: DAY, endDay: shiftDay(DAY, 1), result: 'go' }]);
  assert.equal(state.follow.trials.find((x) => x.id === 't-c2').startDay, DAY);
  assert.deepEqual(state.follow.seals.flatMap((x) => x.verdicts).sort(), ['pass', 'try', 'try', 'try'], '印谱：四次拍板');
  assert.ok(state.follow.seals.every((x) => x.day <= shiftDay(DAY, 1)));
  assert.equal(badge(state, 'first-win').unlocked, true);
  assert.equal(badge(state, 'first-win').unlockedAt, shiftDay(DAY, 1));
  assert.equal(badge(state, 'one-night').unlocked, true);
  assert.equal(badge(state, 'cross-field').progress, 3);
  await write('/api/trials/t-c1/result', { r: 'go' });
  state = await write('/api/trials/t-c2/result', { r: 'go' });
  assert.deepEqual(state.follow.works.map((work) => work.serial), ['#02', '#01']);
  assert.deepEqual(state.follow.works[0], {
    id: 'l-t-c2', ledgerId: 'l-t-c2', cardId: 'c2', serial: '#02', title: state.follow.works[0].title, date: shiftDay(DAY, 1),
    impact: '有 10 个人看', svgIcon: '',
  });
  assert.equal(db.get("SELECT badge FROM ledger WHERE id='l-t-c2'").badge, '做成作品');
  assert.equal(badge(state, 'dual-track').unlocked, true);
  assert.equal(badge(state, 'wild-hunter').unlocked, true);
  state = await write('/api/trials/t-c3/result', { r: 'stop' });
  assert.deepEqual(state.follow.trials, []);
  assert.equal(state.follow.stats.savedHours, 1);
  assert.equal(db.get("SELECT saved_hours FROM ledger WHERE id='l-t-c3'").saved_hours, 1);
  assert.equal(badge(state, 'clean-stop').sourceTitle, state.follow.records.find((record) => record.kind === 'stop').title);
  assert.equal((await json('/api/follow/items/trial/t-c3')).item.result, 'stop');
  state = await write('/api/ledger/l-c4/reopen', {});
  assert.equal(badge(state, 'reopen-pick').unlocked, true);
  assert.equal(state.follow.records.find((record) => record.id === 'l-c4').reopened, true);
  assert.equal(state.follow.trials[0].id, 't-reopen-l-c4');
  assert.deepEqual(state.follow.trials[0].steps.map(step => step.t), ['第一步', '第二步', '第三步']);
  assert.deepEqual((await write('/api/ledger/l-c4/reopen', {})).follow.trials, state.follow.trials);
  assert.deepEqual(db.all('SELECT event_type FROM feedback_events ORDER BY rowid').map((e) => e.event_type),
    ['decide', 'decide', 'decide', 'decide', 'ledger_win', 'ledger_win', 'ledger_stop', 'reopen']);
  assert.equal(db.get("SELECT payload_json FROM feedback_events WHERE event_type='reopen'").payload_json, '{}');
  await write('/api/trials/t-c2/result', { r: 'stop' });
  seedCard(db, 5, { impact: '卡片里的预计成果' });
  await write('/api/cards/c5/decide', { v: 'try' });
  state = await write('/api/trials/t-c5/result', { r: 'go', impact: '  交付了一个样机  ' });
  assert.deepEqual(state.follow.works.map((work) => work.serial), ['#03', '#01']);
  assert.equal(state.follow.works[0].impact, '交付了一个样机');
});

test('其余勋章读取真实事件和守候状态，放早的记录会中断连续避坑', async (t) => {
  const { db, badge, json } = fixture(t);
  db.run(`INSERT INTO waits (user_id, id,title,wait_for,start_day,status_day,hit)
    VALUES ($user,'w','等到协议发布','协议',?,?,1)`, shiftDay(DAY, -3), DAY);
  db.run("INSERT INTO shifts (id,day,title,shift) VALUES ('s',?,'方案成熟','新证据')", DAY);
  saveShiftState(db, 's', { sent_to_wait_id: 'w' }, AT);
  for (const type of ['cut_4h', 'prompt_launch']) {
    db.run('INSERT INTO feedback_events (user_id,id,event_type,entity_type,entity_id,payload_json,created_at) VALUES ($user,?,?,?,?,?,?)', type, type, 'card', 'c1', '{"title":"做一个样机"}', AT);
  }
  for (let n = 0; n < 6; n += 1) {
    db.run("INSERT INTO ledger (user_id, id,verdict,title,day,tag) VALUES ($user,?,'pass',?,?,?)",
      `p${n}`, `回看 ${n}`, shiftDay(DAY, n - 7), n === 1 ? '放早了' : '放对了');
  }
  let state = await json('/api/state');
  for (const id of ['cut-4h', 'prompt-launch', 'wait-wind', 'promote-emerging', 'good-pass']) {
    assert.equal(badge(state, id).unlocked, true, id);
    assert.ok(badge(state, id).sourceTitle, id);
  }
  assert.equal(badge(state, 'five-pass').progress, 4);
  assert.equal(badge(state, 'five-pass').unlockedAt, null);
  db.run("INSERT INTO ledger (user_id, id,verdict,title,day,tag) VALUES ($user,'last','pass','第五次',?,'放对了')", DAY);
  state = await json('/api/state');
  assert.equal(badge(state, 'five-pass').sourceTitle, '第五次');
  assert.equal(badge(state, 'five-pass').unlockedAt, DAY);
  assert.equal(state.follow.stats.savedHours, 24);
});

test('重复试做保留进度和身份，结算后拒绝改拍或续期', async t => {
  const { db, write, send, setDay } = fixture(t);
  seedCard(db, 1, { tier: 'blueprint', serial: '#NIAN-017', cost: '2 小时' });
  seedCard(db, 2);
  await write('/api/cards/c1/decide', { v: 'try' });
  await write('/api/cards/c1/reason', { reason: '用已有技能验证' });
  await write('/api/trials/t-c1/step', { i: 0, done: true });
  await write('/api/trials/t-c1/note', { text: '验证到第一步' });
  await write('/api/trials/t-c1/result', { r: 'extend' });
  const trial = () => db.get("SELECT * FROM trials WHERE id = 't-c1'");
  const progress = trial();
  setDay(shiftDay(DAY, 1));
  await write('/api/cards/c1/decide', { v: 'try' });
  assert.deepEqual(trial(), progress);
  assert.equal(db.get("SELECT reason FROM decisions WHERE card_id = 'c1'").reason, '用已有技能验证');
  await write('/api/trials/t-c1/result', { r: 'go' });
  const settled = trial();
  const undo = await send('/api/cards/c1/undo', 'POST', {});
  assert.equal(undo.status, 409);
  assert.match((await undo.json()).error, /已经结算/);
  for (const v of ['try', 'wait', 'pass']) {
    const result = await send('/api/cards/c1/decide', 'POST', { v });
    assert.equal(result.status, 409);
    assert.equal((await result.json()).error, '该试做已结算，不能重新打开');
  }
  assert.equal((await send('/api/trials/t-c1/result', 'POST', { r: 'extend' })).status, 409);
  assert.deepEqual(trial(), settled);
  assert.equal(db.get("SELECT verdict FROM decisions WHERE card_id = 'c1'").verdict, 'try');
  await write('/api/cards/c2/decide', { v: 'wait' });
  await write('/api/waits/w-c2/drop', {});
  assert.deepEqual(db.all('SELECT event_type FROM feedback_events ORDER BY rowid').map(e => e.event_type),
    ['decide', 'reason', 'decide', 'ledger_win', 'decide', 'drop_wait']);
});

test('捡回无原卡记录创建默认试做，保留历史结果并复用开放试做', async t => {
  const { db, write, setDay } = fixture(t);
  db.run("INSERT INTO ledger (user_id, id, verdict, title, day) VALUES ($user,'orphan', 'pass', '早期念头', ?)", DAY);
  const route = '/api/ledger/orphan/reopen';
  let state = await write(route, {});
  const oldId = 't-reopen-orphan';
  const old = state.follow.trials.find(t => t.id === oldId);
  assert.deepEqual(old.steps, [{ t: '用新方案跑通最小验证', done: false }]);
  assert.equal(old.total, 7);
  setDay(shiftDay(DAY, 1));
  assert.equal((await write(route, {})).follow.trials.length, 1);
  assert.equal(db.get("SELECT reopened_at FROM ledger WHERE id = 'orphan'").reopened_at, DAY);
  await write(`/api/trials/${oldId}/result`, { r: 'stop' });
  state = await write(route, {});
  assert.equal(state.follow.trials[0].id, oldId + '-r2');
  assert.equal(db.get('SELECT result FROM trials WHERE id = ?', oldId).result, 'stop');

  seedCard(db, 3);
  await write('/api/cards/c3/decide', { v: 'try' });
  db.run("INSERT INTO ledger (user_id, id, card_id, verdict, title, day) VALUES ($user,'existing', 'c3', 'pass', '另一个回看条目', ?)", DAY);
  state = await write('/api/ledger/existing/reopen', {});
  assert.deepEqual(state.follow.trials.filter(t => t.cardId === 'c3').map(t => t.id), ['t-c3']);
});

test('最近五条回写可单独撤销，原拍板、随手记与战绩保留', async t => {
  const { db, write, json, send } = fixture(t);
  seedCard(db, 1);
  seedCard(db, 2);
  await write('/api/cards/c1/decide', { v: 'pass' });
  const state = await write('/api/cards/c1/reason', { reason: '方向不对路' });
  const [reason] = state.me.learned;
  assert.match(reason.text, /方向不对路/);
  assert.equal(reason.source.cardId, 'c1');
  const path = '/api/me/revisions/' + reason.revisionId + '/undo';
  assert.equal((await write(path, {})).me.learned.length, 1);
  assert.equal((await send(path, 'POST', {})).status, 409);
  assert.equal(db.get("SELECT reason FROM decisions WHERE card_id='c1'").reason, '方向不对路');
  await write('/api/cards/c2/decide', { v: 'try' });
  await write('/api/trials/t-c2/note', { text: '找不到访谈对象', kind: 'blocker' });
  await write('/api/trials/t-c2/result', { r: 'stop' });
  const { learned } = await json('/api/me');
  assert.deepEqual(learned.map(r => r.source.action), ['stop', 'blocker', 'try', 'pass']);
  assert.match(learned[1].text, /找不到访谈对象/);
  await write('/api/me/revisions/' + learned[0].revisionId + '/undo', {});
  assert.equal(db.get("SELECT result FROM trials WHERE id='t-c2'").result, 'stop');
  seedCard(db, 3);
  await write('/api/cards/c3/decide', { v: 'try' });
  await write('/api/trials/t-c3/result', { r: 'go' });
  seedCard(db, 4);
  const last = await write('/api/cards/c4/decide', { v: 'wait' });
  assert.deepEqual(last.me.learned.map(r => r.source.action), ['wait', 'go', 'try', 'blocker', 'try']);
});
