import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays, calendarItems, inkByDay, layoutWeek, matchesFilter, mondayOf, normalizeDay, weekRange, weekTitle,
} from '../web/features/follow/calendar.js';

test('周历日期：周一、跨月标题、只有月日的日期补年份', () => {
  assert.equal(mondayOf('2026-12-10'), '2026-12-07');
  assert.equal(mondayOf('2026-12-07'), '2026-12-07');
  assert.equal(mondayOf('2026-12-13'), '2026-12-07');
  assert.equal(addDays('2026-11-30', 3), '2026-12-03');
  assert.equal(weekTitle('2026-12-07'), '12 月 7 日 – 13 日');
  assert.equal(weekTitle('2026-11-30'), '11 月 30 日 – 12 月 6 日');
  assert.equal(normalizeDay('12-04', '2026-12-10'), '2026-12-04');
  assert.equal(normalizeDay('12-28', '2027-01-02'), '2026-12-28', '跨年往前推');
  assert.equal(normalizeDay('2026-12-04T08:00:00Z', '2026-12-10'), '2026-12-04');
});

test('周历横条：裁到这一周、两头跨周有标记、不重叠的事共用一行', () => {
  const items = [
    { id: 'a', title: 'A', startDay: '2026-12-04', endDay: '2026-12-10' },
    { id: 'b', title: 'B', startDay: '2026-12-09', endDay: '2026-12-15' },
    { id: 'c', title: 'C', startDay: '2026-12-11', endDay: '2026-12-12' },
    { id: 'd', title: 'D', startDay: '2026-12-01', endDay: '2026-12-05' },
  ];
  const { bars, lanes, hidden } = layoutWeek(items, '2026-12-07');
  const by = Object.fromEntries(bars.map((b) => [b.id, b]));
  assert.ok(!by.d, '上一周就收尾的不出现');
  assert.deepEqual([by.a.colStart, by.a.colEnd, by.a.contLeft, by.a.contRight], [1, 5, true, false]);
  assert.deepEqual([by.b.colStart, by.b.colEnd, by.b.contLeft, by.b.contRight], [3, 8, false, true]);
  assert.equal(by.c.lane, by.a.lane, 'A 在 12-10 收尾，C 12-11 才开始，接在同一行');
  assert.equal(lanes, 2);
  assert.equal(hidden, 0);

  const many = Array.from({ length: 7 }, (_, i) => ({ id: `m${i}`, title: `M${i}`, startDay: '2026-12-08', endDay: '2026-12-09' }));
  const crowded = layoutWeek(many, '2026-12-07');
  assert.equal(crowded.lanes, 5, '最多 5 行');
  assert.equal(crowded.hidden, 2);
});

test('周历数据：在试按总天数算收尾日，已结算的带成 / 止，筛选与墨点', () => {
  const follow = {
    trials: [
      { id: 't1', title: '在试', startDay: '2026-12-09', total: 7, day: 2, steps: [{ t: 'a', done: true }, { t: 'b' }], notes: [{ at: '2026-12-10' }, { at: '12-10' }, { at: '12-09' }] },
      { id: 't2', title: '没有开始日', total: 3, day: 3, due: true, steps: [] },
    ],
    history: [{ id: 'h1', title: '成了的', startDay: '2026-11-11', endDay: '2026-11-18', result: 'go' }],
  };
  const items = calendarItems(follow, '2026-12-10');
  const by = Object.fromEntries(items.map((x) => [x.id, x]));
  assert.deepEqual([by.t1.endDay, by.t1.done, by.t1.total, by.t1.live], ['2026-12-15', 1, 2, true]);
  assert.deepEqual([by.t2.startDay, by.t2.endDay, by.t2.due], ['2026-12-08', '2026-12-10', true], '没有开始日按第几天倒推');
  assert.deepEqual([by.h1.live, by.h1.result], [false, 'win']);
  assert.ok(matchesFilter(by.t1, { type: 'day', day: '2026-12-12' }));
  assert.ok(!matchesFilter(by.t2, { type: 'day', day: '2026-12-12' }));
  assert.ok(matchesFilter(by.h1, { type: 'item', id: 'h1' }));
  assert.deepEqual(inkByDay(follow, '2026-12-10'), { '2026-12-10': 2, '2026-12-09': 1 });
  const range = weekRange(items, '2026-12-10');
  assert.deepEqual(range, { thisWeek: '2026-12-07', min: '2026-11-09', max: '2026-12-14' });
});

test('没收尾的事过了计划结束日，仍延到今天、留在这一周', async () => {
  const { calendarItems, overlapsWeek, mondayOf } = await import('../web/features/follow/calendar.js');
  const [item] = calendarItems({ trials: [{ id: 't1', title: '超期', startDay: '2026-12-01', total: 7 }] }, '2026-12-14');
  assert.equal(item.endDay, '2026-12-14');
  assert.ok(overlapsWeek(item, mondayOf('2026-12-14')));
});
