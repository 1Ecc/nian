import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { visibleShifts, visibleItems, saveShiftState } from '../server/visibility.js';
import { LEGACY_USER, openDb } from '../server/db.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { SiftOutput, MeDialogOutput, LearnOutput } from '../server/pipeline/schemas.js';
import { siftDay } from '../server/pipeline/sift.js';
import { translateDay } from '../server/pipeline/translate.js';
import { dayOf, shiftDay } from '../server/util.js';
import { createServer, createApi, cardDraft, item, requestInProcess, seedItems, setup, TEST_USER } from './helpers.js';

const day = '2026-11-12';
const sifted = n => `${day}-s${n}-${TEST_USER.id}`;
const now = () => new Date(day + 'T04:00:00Z');
const signal = { title: '小团队做出短片', shift: '以前需多人，现在个人能做', who: '创作者', kind: '作品', items: [1] };
const preview = { ...signal, title: '预告原型', stage: 'emerging', kind: '工具', items: [2], missingEvidence: '缺一份实测' };

test('旧数据库原地升级并可重复打开，保留档案、守候、变化、条目和关联', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'nian-migration-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'v01.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE shifts (id TEXT PRIMARY KEY,day TEXT NOT NULL,title TEXT,shift TEXT,who TEXT,kind TEXT,item_count INTEGER,fate TEXT,fate_reason TEXT,card_id TEXT);
    INSERT INTO shifts VALUES ('s','2026-11-11','旧标题','旧内容','个人','作品',1,'card','','c');
    CREATE TABLE waits (id TEXT PRIMARY KEY,card_id TEXT,title TEXT,wait_for TEXT,start_day TEXT,status TEXT,status_day TEXT,hit INTEGER,closed_at TEXT);
    INSERT INTO waits VALUES ('w','c','旧守候','等案例','2026-11-11','在等',NULL,0,NULL);
    CREATE TABLE kv (k TEXT PRIMARY KEY,v TEXT NOT NULL);
    INSERT INTO kv VALUES ('profile','{"goals":["旧目标"],"hours":7}');
    CREATE TABLE items (id TEXT PRIMARY KEY,day TEXT,fate TEXT,shift_id TEXT);
    INSERT INTO items VALUES ('i','2026-11-11','shift','s')`);
  old.close();
  for (let i = 0; i < 2; i++) {
    const db = openDb(file);
    assert.deepEqual({ ...db.get('SELECT title,stage,card_id,days_seen,recipe_json FROM shifts') },
      { title: '旧标题', stage: 'formed', card_id: 'c', days_seen: 1, recipe_json: '{}' });
    assert.deepEqual({ ...db.get('SELECT id,wait_for,origin,ready_items_json FROM waits') },
      { id: 'w', wait_for: '等案例', origin: 'card', ready_items_json: '[]' });
    assert.equal(db.get('SELECT shift_id FROM items').shift_id, 's');
    assert.equal(db.forUser(LEGACY_USER).kvGet('profile').hours, 7);
    for (const table of ['feedback_events', 'me_dimensions', 'me_dimension_events', 'learned_proposals', 'me_dialog_sessions']) {
      assert.ok(db.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", table));
    }
    assert.equal(db.get('PRAGMA integrity_check').integrity_check, 'ok');
    db.close();
  }
});

test('三份模型结构支持两种适配器，v0.1 输出不自动增添字段', () => {
  for (const schema of [SiftOutput, MeDialogOutput, LearnOutput]) {
    assert.equal(zodOutputFormat(schema).type, 'json_schema');
    assert.equal(z.toJSONSchema(schema).type, 'object');
  }
  const old = { shifts: [signal], ignored: [] };
  assert.deepEqual(SiftOutput.parse(old), old);
  assert.equal(SiftOutput.safeParse({ shifts: [{ ...preview, missingEvidence: '' }], ignored: [] }).success, false);
});

async function radar() {
  const { db, config } = setup();
  seedItems(db, day, [
    item(1, { score: 99, summary: '用 Blender 建模，耗时两天，花费十元' }),
    item(2, { score: 90, url: 'javascript:alert(1)' }),
    item(3, { score: 80 }), item(4, { score: 10 }),
  ]);
  const llm = createFixtureLlm({
    sift: { shifts: [{ ...signal, stage: 'formed', recipe: { tools: [{ name: 'Blender', role: '建模' }, { name: '虚构工具', role: 'x' }],
      effort: '两天', cost: '编造的价格', references: [{ title: '假地址', url: 'https://invented.example/' }] } },
    preview, { ...signal, items: [3], title: '优先变化', kind: '规则' }], ignored: [] },
    translate: { cards: [cardDraft('S1', { signals: [999] })], skipped: [], waitChecks: [], emptyNote: '' },
  });
  await siftDay({ db, config, llm, day });
  const api = createApi({ db, config, llm, now });
  return { db, config, llm, api };
}

test('雷达按阶段、来源、关键词和分页核查；配方、原始依据与去向一致', async () => {
  const { api } = await radar();
  const formed = (await api('GET', '/api/signals/shifts')).shifts;
  assert.equal(formed.length, 2);
  const { shift } = await api('GET', '/api/signals/shifts/' + formed[0].id);
  assert.equal(shift.contrast, shift.shift);
  assert.deepEqual(shift.recipe, { tools: [{ name: 'Blender', role: '建模' }], effort: '两天', cost: '',
    references: [{ title: item(1).title, url: item(1).url }] });
  const all = (await api('GET', '/api/signals/shifts', { stage: 'all' })).shifts;
  assert.equal(all.length, 3);
  const [e] = (await api('GET', '/api/signals/shifts', { stage: 'emerging', kind: '工具' })).shifts;
  assert.deepEqual([e.missingEvidence, e.daysSeen, e.evidence[0].url], ['缺一份实测', 1, '']);
  assert.deepEqual(e.recipe.references, []);
  const scoped = await api('GET', '/api/signals/items', { day, range: 'week', source: 'aihot', fate: 'shift', shift: e.id, q: item(2).title });
  assert.equal(scoped.total, 1);
  assert.equal(scoped.items[0].sourceName, 'AIHOT');
  assert.deepEqual(scoped.items[0].shift, { id: e.id, title: e.title, kind: '工具', stage: 'emerging', fate: 'pool', reason: '' });
  const page = await api('GET', '/api/signals/items', { range: '7', limit: '1', offset: '2' });
  assert.equal(page.total, 4);
  assert.equal(page.items.length, 1);
  const s = await api('GET', '/api/state');
  assert.deepEqual(s.signals.funnel, s.funnel);
  assert.deepEqual(s.funnel.today.byFate, { shift: 3, offtopic: 0, dup: 0, weak: 1, new: 0 });
  assert.deepEqual([s.funnel.today.formed, s.funnel.today.emerging], [2, 1]);
});

test('优先变化排在写卡上下文首位，跨日复评，预告留在池中；卡片展示关联与拍板', async () => {
  const { db, config, llm, api } = await radar();
  const id = sifted(3);
  saveShiftState(db, id, { fate: 'skipped', fate_reason: '昨天没有名额' }, now().toISOString());
  assert.equal((await api('POST', `/api/signals/shifts/${id}/prioritize`, {}, { prioritized: true })).shift.prioritized, true);
  assert.equal((await api('POST', `/api/signals/shifts/${id}/prioritize`)).shift.fate, 'skipped');
  await api('POST', `/api/signals/shifts/${id}/prioritize`);
  db.run('UPDATE shifts SET day=? WHERE id=?', '2026-11-11', id);
  await api('PUT', '/api/me/dimensions/growth', {}, { about: '偏爱动手验证', summary: '动手', goals: ['先做一个样机'] });
  await api('PUT', '/api/me/conditions', {}, { limits: ['仅周末'] });
  await translateDay({ db, config, llm, day });
  const { shared, user } = llm.calls.at(-1);
  assert.match(shared, /S1 .*用户优先.*优先变化/);
  assert.ok(!shared.includes('预告原型'));
  for (const fact of ['偏爱动手验证', '先做一个样机', '仅周末']) assert.ok(user.includes(fact));
  await api('POST', '/api/cards/' + day + '-c1-' + TEST_USER.id + '/decide', {}, { v: 'wait' });
  const [card] = (await api('GET', '/api/signals/cards', { range: 'week' })).cards;
  assert.deepEqual([card.shiftId, card.shiftTitle, card.decision.v], [id, '优先变化', 'wait']);
  assert.equal(JSON.parse(db.get('SELECT body FROM cards').body).signals[0].url, item(3).url);
  assert.equal(db.get(`SELECT fate FROM ${visibleShifts} WHERE stage='emerging'`).fate, 'pool');
});

test('送入在等与捞回可以重试与撤销，事务记录对应反馈', async () => {
  const { api, db } = await radar();
  const route = '/api/signals/emerging/' + sifted(2) + '/promote';
  const [a, b] = await Promise.all([api('POST', route), api('POST', route)]);
  assert.equal(a.wait.id, b.shift.sentToWaitId);
  assert.deepEqual([a.wait.origin, a.wait.missingItems, a.wait.readyItems], ['wish', ['缺一份实测'], [item(2).title]]);
  assert.equal(a.state.waiting[0].id, a.wait.id);
  const rescue = '/api/signals/items/aihot%3Ae4/rescue';
  for (let i = 0; i < 2; i++) await api('POST', rescue);
  assert.equal(db.get('SELECT count(*) AS n FROM drops').n, 1);
  await api('POST', rescue, {}, { rescued: false });
  assert.equal(db.get('SELECT count(*) AS n FROM drops').n, 0);
  await api('POST', rescue, {}, { toggle: true });
  assert.equal(db.get(`SELECT rescued FROM ${visibleItems} WHERE id=?`, 'aihot:e4').rescued, 1);
  assert.deepEqual(db.all('SELECT event_type FROM feedback_events ORDER BY rowid').map(r => r.event_type),
    ['add_wish', 'rescue', 'rescue', 'rescue']);
});

test('雷达拒绝无效参数与不可取的链接；HTTP 写入核对同源和 JSON 类型', async () => {
  const { api, db, config, llm } = await radar();
  for (const [route, query] of [['items', { limit: '-1' }], ['shifts', { stage: 'bogus' }], ['items', { day: '2026-02-30' }],
    ['cards', { range: 'NaN' }], ['shifts', { kind: '新闻' }]]) {
    await assert.rejects(api('GET', '/api/signals/' + route, query), { status: 400 });
  }
  await assert.rejects(api('GET', '/api/signals/shifts/missing'), { status: 404 });
  await assert.rejects(api('POST', '/api/signals/emerging/' + sifted(1) + '/promote'), { status: 409 });
  for (const url of ['file:///etc/hosts', 'http://127.0.0.1/', 'https://user:pw@example.org/x', 'javascript:alert(1)']) {
    await assert.rejects(api('POST', '/api/drops', {}, { text: url }), { status: 400 });
  }
  const server = createServer({ db, config, llm, now });
  const post = async (origin, contentType, body) => (await requestInProcess(server, '/api/drops', {
    method: 'POST', body, encrypted: origin === 'https://localhost:4180', headers: { origin, 'content-type': contentType },
  })).status;
  assert.equal(await post('http://foreign.example', 'application/json', '{}'), 403);
  assert.equal(await post('https://localhost:4180', 'application/json', '{"text":"HTTPS 同源"}'), 200);
  assert.equal(await post('http://localhost:4180', 'application/jsonp', '{}'), 415);
  assert.equal(await post('http://localhost:4180', 'application/json', '[]'), 400);
  assert.equal(await post('http://localhost:4180', 'application/json', '{"text":"可核对的想法"}'), 200);
});

test('新证据补齐此前预告，守候和来源沿用原 ID，历史日仍可核查', async () => {
  const { api, db, config } = await radar();
  const id = sifted(2);
  const { wait } = await api('POST', '/api/signals/emerging/' + id + '/promote');
  const tomorrow = '2026-11-13';
  seedItems(db, tomorrow, [item(10)]);
  const llm = createFixtureLlm({ sift: req => {
    assert.ok(req.user.includes(id));
    return { shifts: [{ ...signal, continues: id, stage: 'formed', items: [1] }], ignored: [] };
  } });
  await siftDay({ db, config, llm, day: tomorrow });
  const { shift } = await api('GET', '/api/signals/shifts/' + id);
  assert.deepEqual([shift.stage, shift.daysSeen, shift.count, shift.sentToWaitId], ['formed', 2, 2, wait.id]);
  const yesterday = await api('GET', '/api/signals/shifts', { day, stage: 'emerging' });
  assert.equal(yesterday.shifts[0].evidence.length, 1);
  assert.equal(yesterday.shifts[0].missingEvidence, preview.missingEvidence);
  const week = await api('GET', '/api/signals/shifts', { day: tomorrow, range: 'week', stage: 'all' });
  assert.equal(week.shifts.filter(s => s.id === id).length, 1);
  assert.equal((await api('GET', '/api/state')).funnel.today.emerging, 1);
});

test('信号和状态显示 14 天预告，超过 7 天未续接且未送入在等的预告排在末尾', async (t) => {
  const { db, config } = setup();
  t.after(() => db.close());
  const current = new Date();
  const today = dayOf(current, config.tz);
  const llm = createFixtureLlm({ sift: ({ user }) => {
    assert.match(user, /续接预告/);
    assert.match(user, /公共预告/);
    return { shifts: [
      { ...preview, title: '补了一条线索', continues: 'resumed', items: [1] },
      { ...signal, title: '补齐了公共预告', continues: 'shared-preview', items: [2] },
    ] };
  } });
  for (const [id, age] of [['today', 0], ['seven', 7], ['eight', 8], ['old', 13], ['outside', 14], ['waiting', 10], ['resumed', 9]]) {
    db.run(`INSERT INTO shifts (id, day, title, shift, kind, stage, missing_evidence, owner_user_id, sift_scope)
      VALUES (?,?,?,'变化','工具','emerging','缺关键证据',$user,'public')`, id, shiftDay(today, -age), id === 'resumed' ? '续接预告' : id);
  }
  const publicDay = shiftDay(today, -11);
  db.run(`INSERT INTO shifts (id, day, title, shift, kind, stage, missing_evidence)
    VALUES ('shared-preview',?,'公共预告','变化','工具','emerging','缺关键证据')`, publicDay);
  seedItems(db, publicDay, [item(8)]);
  db.run("UPDATE items SET shift_id='shared-preview' WHERE id='aihot:e8'");
  const resumedDay = shiftDay(today, -4);
  seedItems(db, resumedDay, [item(3, { score: 99 }), item(4, { score: 90 })]);
  await siftDay({ db, config, llm, day: resumedDay });

  const api = createApi({ db, config, llm, now: () => current });
  const { shift: promoted } = await api('POST', '/api/signals/emerging/waiting/promote');
  assert.deepEqual([promoted.expired, promoted.expiredNote], [false, '']);
  const expected = [
    ['today', false], ['resumed', false], ['seven', false], ['waiting', false], ['shared-preview', false], ['eight', true], ['old', true],
  ];
  for (const range of ['today', 'week', '14']) {
    const { shifts } = await api('GET', '/api/signals/shifts', { range, stage: 'emerging' });
    assert.deepEqual(shifts.map(s => [s.id, s.expired]), expected);
    assert.ok(shifts.every(s => s.expiredNote === (s.expired ? '7 天内没等到关键证据' : '')));
    assert.equal(shifts.find(s => s.id === 'resumed').day, resumedDay);
  }
  const { shift: detail } = await api('GET', '/api/signals/shifts/eight');
  assert.deepEqual([detail.expired, detail.expiredNote], [true, '7 天内没等到关键证据']);
  const { signals } = await api('GET', '/api/state');
  assert.equal(signals.emerging, 1);
  assert.deepEqual(signals.emergingItems.map(s => [s.id, s.expired]), expected);

  const history = await api('GET', '/api/signals/shifts', { day: shiftDay(today, -9), stage: 'emerging' });
  assert.deepEqual(history.shifts.map(s => [s.id, s.expired]), [['resumed', false]]);
});

test('投喂的 DNS 检查拒绝内网解析并把检查过的地址直接交给连接层', async t => {
  const { default: dns } = await import('node:dns');
  const { publicLookup } = await import('../server/pipeline/drop-page.js');
  let addresses = ['93.184.216.34', '127.0.0.1'];
  t.mock.method(dns, 'lookup', (_host, options, callback) => {
    assert.deepEqual(options, { all: true, family: 4 });
    callback(null, addresses.map(address => ({ address, family: 4 })));
  });
  const resolve = all => new Promise((accept, reject) => publicLookup('news.example.org', { all }, (error, address) =>
    error ? reject(error) : accept(address)));
  await assert.rejects(resolve(true), /公网/);
  addresses = ['93.184.216.34'];
  assert.equal(await resolve(false), addresses[0]);
  assert.deepEqual(await resolve(true), [{ address: addresses[0], family: 4 }]);
});

test('私人单源连通测试可清除异常状态、记录失败，公共 X 仅返回 fxtwitter 试抓结果', async () => {
  const { db, config, llm } = await radar();
  let shouldFail = true;
  const api = createApi({
    db, config, llm, now,
    ctx: { fetchImpl: async () => shouldFail ? Promise.reject(new Error('network down')) : new Response('<rss><item><guid>1</guid><title>Test</title></item></rss>') },
  });
  await api('POST', '/api/sources', {}, { text: 'https://news.example.org/rss.xml' });
  await api('POST', '/api/sources', {}, { text: '@karpathy' });
  const list = (await api('GET', '/api/state')).sources;
  const rss = list.find(s => s.kind === 'rss' && s.origin === 'admin');
  const xSrc = list.find(s => s.kind === 'x-account');
  db.run('UPDATE sources SET owner_user_id=$user,builtin=0 WHERE id=?', rss.id);
  const xRes = await api('POST', `/api/sources/${xSrc.id}/test`, {});
  assert.equal(xRes.ok, false);
  assert.match(xRes.error, /fxtwitter 不可用/);
  assert.equal(xRes.state.sources.find(s => s.id === xSrc.id).error, null);
  const failRes = await api('POST', `/api/sources/${rss.id}/test`, {});
  assert.equal(failRes.ok, false);
  assert.match(failRes.error, /network down/);
  assert.match(failRes.state.sources.find(s => s.id === rss.id).error, /network down/);
  shouldFail = false;
  const okRes = await api('POST', `/api/sources/${rss.id}/test`, {});
  assert.equal(okRes.ok, true);
  assert.equal(okRes.count, 1);
  assert.equal(okRes.state.sources.find(s => s.id === rss.id).error, null);
});
