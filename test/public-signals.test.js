import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from '../server/index.js';
import { item, requestInProcess, seedItems, setup } from './helpers.js';

const day = '2026-12-10';
const weekFrom = '2026-12-04';
const beforeWeek = '2026-12-03';
const prefix = '/api/public/signals';
const now = () => new Date('2026-12-09T17:05:00Z');

function fixture(t) {
  const { db, config } = setup({ tz: 'Asia/Shanghai', webWatch: false });
  t.after(() => db.close());
  db.run("UPDATE sources SET enabled = 1, created_at = '2026-12-01' WHERE id = 'aihot'");
  db.run(`UPDATE sources SET created_at = '2026-12-02', last_ok_at = ?, last_error_at = ?,
    last_error = '暂时不可用', consecutive_failures = 2 WHERE id = 'hn'`, weekFrom, day);
  db.run("UPDATE sources SET created_at = '2026-12-03' WHERE id = 'github'");
  db.run("UPDATE sources SET created_at = '2026-12-04' WHERE id = 'ph'");
  db.run(`INSERT INTO sources (id, kind, name, owner_user_id, builtin, created_at) VALUES
    ('custom', 'rss', '个人订阅', $user, 0, ?), ('custom-builtin', 'rss', '私人内置源', $user, 1, ?),
    ('nonbuiltin', 'rss', '非内置源', NULL, 0, ?), ('drop', 'rss', '投递', NULL, 1, ?)`,
  day, day, day, day);

  const addShift = (id, { date = day, stage = 'formed', kind = '工具', owner = null, scope = 'public' } = {}) => db.run(
    `INSERT INTO shifts (id, day, stage, title, shift, who, kind, owner_user_id, sift_scope, item_count, missing_evidence,
      fate, fate_reason, prioritized, card_id, sent_to_wait_id, recipe_json)
    VALUES (?, ?, ?, ?, '现在可以验证', '创作者', ?, ?, ?, 99, '隐藏的缺证',
      'card', '私人旧去向', 1, '旧卡片', '旧守候', ?)`,
    id, date, stage, id, kind, owner, scope,
    JSON.stringify({ tools: [{ name: '工具甲', role: '验证' }], references: [{ url: 'https://private.example/' }] }),
  );
  addShift('formed');
  addShift('history');
  addShift('legacy', { date: beforeWeek, scope: null });
  addShift('private', { owner: db.userId, scope: 'private' });
  addShift('preview', { stage: 'emerging' });
  addShift('disabled-only');
  addShift('without-evidence');
  const snapshot = { id: 'history', kind: '作品', title: '历史已成形', shift: '当时的变化', who: '作者',
    recipe_json: '{}', days_seen: 2, fate_reason: '私人快照字段' };
  db.run("INSERT INTO shift_history VALUES ('history', ?, 'formed', ?), ('history', ?, 'emerging', ?)",
    weekFrom, JSON.stringify(snapshot), beforeWeek, JSON.stringify({ ...snapshot, title: '早期预告' }));

  seedItems(db, day, [
    item(1, { title: '公开工具', summary: '关键词可以从摘要找到', score: 99 }),
    item(2, { title: '关键词对应的预告条目', score: 80 }),
    item(3, { title: '待筛条目', score: 10 }),
    item(4, { title: '私人条目' }),
    item(10, { title: '关联私人变化的公开条目', score: 60 }),
  ]);
  seedItems(db, day, [item(5, { title: '个人投递条目' })], 'drop');
  seedItems(db, day, [item(6)], 'custom');
  seedItems(db, day, [item(7)], 'nonbuiltin');
  seedItems(db, day, [item(8), item(9)], 'hn');
  seedItems(db, day, [item(14)], 'custom-builtin');
  seedItems(db, weekFrom, [item(11), item(13)]);
  seedItems(db, beforeWeek, [item(12)]);
  db.run("UPDATE items SET owner_user_id = $user WHERE id = 'aihot:e4'");
  db.run("UPDATE items SET fate = 'dup', fate_reason = '旧去向', rescued = 1 WHERE id = 'aihot:e3'");
  db.run("UPDATE items SET shift_id = 'legacy' WHERE id = 'aihot:e12'");
  const link = (id, shiftId, { fate = 'shift', reason = '', observed = day } = {}) => db.run(
    'UPDATE items SET public_shift_id = ?, public_shift_day = ?, public_fate = ?, public_fate_reason = ? WHERE id = ?',
    shiftId, observed, fate, reason, id,
  );
  link('aihot:e1', 'formed', { reason: '公开筛选理由' });
  link('aihot:e2', 'preview');
  link('aihot:e4', 'formed');
  link('drop:e5', 'formed');
  link('custom:e6', 'formed');
  link('nonbuiltin:e7', 'formed');
  link('hn:e8', 'formed');
  link('hn:e9', 'disabled-only');
  link('aihot:e10', 'private', { fate: 'weak' });
  link('aihot:e11', 'history', { observed: weekFrom });
  link('aihot:e13', 'history');
  link('custom-builtin:e14', 'formed');

  db.run("INSERT INTO user_source_prefs VALUES ($user, 'aihot', 0, ?), ($user, 'hn', 1, ?)", day, day);
  db.run("INSERT INTO user_item_rescues VALUES ($user, 'aihot:e3', 1, ?)", day);
  db.run("INSERT INTO user_item_states VALUES ($user, 'aihot:e1', 'offtopic', '个人判定', 'private')");
  db.run("INSERT INTO user_shift_states VALUES ($user, 'formed', 'card', '个人去向', '个人卡片', 1, '个人守候', ?)", day);

  const serverDb = { ...db };
  const server = createServer({ db: serverDb, config, now });
  const privateTable = /\b(?:users|sessions|cards|decisions|trials|waits|ledger|drops|user_\w+|model_devices)\b/i;
  for (const method of ['all', 'get', 'run']) {
    serverDb[method] = (sql, ...args) => {
      assert.doesNotMatch(sql, privateTable);
      return db[method](sql, ...args);
    };
  }
  const request = (route, options) => requestInProcess(server, route, options);
  const get = async (route, status = 200) => {
    const response = await request(prefix + route);
    assert.equal(response.status, status, route);
    return response.json();
  };
  return { db, get, request };
}

test('匿名概览按站点时区统计今天与近七天，并列出内置源状态', async t => {
  const { get } = fixture(t);
  const data = await get('/summary');
  assert.deepEqual({ brand: data.brand, day: data.day, run: data.run }, { brand: 'nian', day, run: { partial: false, note: '' } });
  assert.deepEqual(data.funnel.today, {
    from: day, to: day, scanned: 4, dup: 0, weak: 1, offtopic: 0, pending: 1, relevant: 2,
    shifts: 2, formed: 2, emerging: 0, cards: 0, byFate: { shift: 2, offtopic: 0, weak: 1, dup: 0, new: 1 },
  });
  assert.deepEqual(data.funnel.week, {
    ...data.funnel.today, from: weekFrom, scanned: 6, relevant: 4,
    byFate: { shift: 4, offtopic: 0, weak: 1, dup: 0, new: 1 },
  });
  assert.deepEqual(data.sources.map(s => s.id), ['aihot', 'hn', 'github', 'ph', 'drop']);
  assert.equal(data.sources[0].scanned, 6);
  assert.equal(data.sources.at(-1).scanned, 0);
  assert.deepEqual(data.sources[1], {
    id: 'hn', kind: 'hn', name: 'Hacker News', desc: 'Show HN 的新作品，和当天的高分讨论', on: false, builtin: true,
    runnable: true, scanned: 2, picked: 0, ratio: null, lastSuccessAt: weekFrom, lastErrorAt: day,
    consecutiveFailures: 2, error: '暂时不可用', websiteUrl: 'https://news.ycombinator.com/',
  });
});

test('匿名条目支持筛选、搜索及分页，关联变化和去向只取公开信息', async t => {
  const { db, get } = fixture(t);
  const { total, items } = await get('/items?range=today');
  assert.equal(total, 4);
  assert.deepEqual(items.map(i => [i.id, i.fate, i.reason, i.rescued, i.shiftId, i.shiftTitle]), [
    ['aihot:e1', 'shift', '公开筛选理由', false, 'formed', 'formed'],
    ['aihot:e2', 'shift', '', false, null, null],
    ['aihot:e10', 'weak', '', false, null, null],
    ['aihot:e3', 'new', '', false, null, null],
  ]);
  assert.deepEqual(items[0].shift, { id: 'formed', stage: 'formed', kind: '工具', title: 'formed', fate: 'pool', reason: '' });
  assert.ok(items.slice(1).every(i => i.shift === null));
  const page = await get('/items?range=week&source=aihot&fate=shift&q=关键词&limit=1&offset=1');
  assert.deepEqual(page, { total: 2, items: [items[1]] });
  assert.deepEqual(await get('/items?shift=formed&q=AIHOT'), { total: 1, items: [items[0]] });
  for (const query of ['shift=preview', 'shift=private', 'source=hn', 'source=drop', 'source=custom']) {
    assert.deepEqual(await get('/items?' + query), { total: 0, items: [] });
  }
  assert.equal((await get('/items?range=8')).total, 7);
  assert.deepEqual((await get('/items?day=' + beforeWeek)).items.map(i => i.shiftId), ['legacy']);

  seedItems(db, day, Array.from({ length: 205 }, (_, j) => item(j + 100)));
  assert.equal((await get('/items')).items.length, 60);
  assert.equal((await get('/items?limit=300')).items.length, 200);
});

test('匿名变化仅显示已成形观察与允许的依据，详情清除个人状态', async t => {
  const { get } = fixture(t);
  const { shifts } = await get('/shifts?range=week&stage=formed&kind=工具');
  assert.deepEqual(shifts.map(s => s.id), ['history', 'formed']);
  const { shift } = await get('/shifts/formed');
  assert.deepEqual(shift, shifts[1]);
  assert.deepEqual(
    [shift.fate, shift.reason, shift.prioritized, shift.cardId, shift.cardTitle, shift.sentToWaitId, shift.missingEvidence],
    ['pool', '', false, null, '', null, ''],
  );
  assert.equal(shift.count, 1);
  assert.deepEqual(shift.evidence, [{
    id: 'aihot:e1', title: '公开工具', url: item(1).url, from: '测试源', source: 'aihot', at: item(1).publishedAt,
  }]);
  assert.deepEqual(shift.recipe.references, [{ title: '公开工具', url: item(1).url }]);

  const history = await get('/shifts?day=' + weekFrom + '&kind=作品');
  assert.deepEqual(history.shifts.map(s => [s.id, s.day, s.title, s.stage, s.daysSeen, s.evidence.map(i => i.id)]),
    [['history', weekFrom, '历史已成形', 'formed', 2, ['aihot:e11']]]);
  assert.deepEqual((await get('/shifts?day=' + beforeWeek)).shifts.map(s => s.id), ['legacy']);
  for (const id of ['preview', 'private', 'disabled-only', 'without-evidence', 'missing']) {
    assert.deepEqual(await get('/shifts/' + id, 404), { error: '没有这条变化' });
  }
});

test('公开白名单仅放行四条 GET 和 HEAD 路径，拒绝非法参数', async t => {
  const { get, request } = fixture(t);
  for (const route of ['/summary', '/items', '/shifts', '/shifts/formed']) {
    const response = await request(prefix + route, { method: 'HEAD' });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '');
  }
  const withCookie = await request(prefix + '/summary', { headers: { cookie: 'nian_session=' + 'a'.repeat(43) } });
  assert.equal(withCookie.status, 200);
  assert.equal(withCookie.headers.get('set-cookie'), null);
  for (const path of [
    prefix + '/shifts/formed/prioritize', prefix + '/shifts/formed%2Fprivate', prefix + '/items/', prefix + '/cards',
    '/api/state', '/api/signals/items', '/api/signals/shifts', '/api/me/dimensions/growth', '/api/settings', '/api/drops',
  ]) {
    const response = await request(path);
    assert.equal(response.status, 401, path);
    assert.deepEqual(await response.json(), { error: '请先登录' });
  }
  for (const method of ['POST', 'PUT', 'OPTIONS']) {
    assert.equal((await request(prefix + '/items', { method })).status, 401);
  }
  for (const query of ['day=2026-02-30', 'range=0', 'range=31', 'range=1.5', 'fate=unknown', 'limit=0', 'offset=-1']) {
    await get('/items?' + query, 400);
  }
  await get('/shifts?kind=新闻', 400);
  for (const stage of ['emerging', 'all', '']) {
    assert.deepEqual(await get('/shifts?stage=' + stage, 400), { error: '未登录仅支持查看已成形变化' });
  }
});
