import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../server/db.js';
import { createFixtureLlm } from '../server/llm/index.js';
import { MEMORY_SCHEMA, effectiveMemory, lowerLensWeight, memoryRow, portraitFingerprint, saveFact, saveIntent } from '../server/memory.js';
import { createApi, setup } from './helpers.js';

const day = '2026-12-13';
function app(t) {
  const { db, config } = setup();
  t.after(() => db.close());
  db.kvSet('profile', { confirmed: true, goals: [], hours: 6 });
  const api = createApi({ db, config, llm: createFixtureLlm({}), now: () => new Date(day + 'T04:00:00Z') });
  const post = (path, body = {}) => api('POST', '/api/me/' + path, {}, body);
  const patch = (path, body) => api('PATCH', '/api/me/' + path, {}, body);
  const get = async () => (await api('GET', '/api/me')).memory;
  const invest = values => api('PUT', '/api/me/conditions', {}, { invest: values });
  return { db, post, patch, get, invest };
}

test('创建顺序在负反馈、修改、删镜头后保持稳定，只有主动指定才显示重点', async t => {
  const { db, post, patch, get } = app(t);
  const first = (await post('intents', { text: '学剪辑' })).me.memory;
  assert.equal(first.know.gap.key, 'blocker');
  assert.equal(first.intents[0].priority, 0);
  assert.equal(first.intents[0].progress, null);
  await post('intents', { text: '做诊所前台工具', success: '找到三位愿意试用的前台' });
  await post('intents', { text: '动画技术', mode: 'watch' });
  const order = async () => (await get()).intents.map(i => i.id);
  assert.deepEqual(await order(), ['i2', 'i1', 'i3']);
  const basis = portraitFingerprint(effectiveMemory(db, day));
  const lens = '新手剪辑技巧';
  db.tx(() => {
    saveIntent(db, 'i1', { lenses: [{ text: lens, weight: 1 }] }, { by: 'system' });
    lowerLensWeight(db, 'c1', { intentId: 'i1', lens }, day);
  });
  await post('intents/i1/lenses/remove', { text: lens });
  assert.equal(portraitFingerprint(effectiveMemory(db, day)), basis);
  await patch('intents/i1', { blocker: '字幕太慢' });
  assert.deepEqual(await order(), ['i2', 'i1', 'i3']);
  await patch('intents/i1', { priority: 1 });
  const switched = await patch('intents/i2', { priority: 1 });
  const focused = async () => (await get()).intents.filter(i => i.priority).map(i => i.id);
  assert.deepEqual(await focused(), ['i2']);
  await patch('intents/i1', { text: '学习剪字幕' });
  const reversed = await post('revisions/' + switched.me.memory.revisions[0].id + '/undo');
  assert.deepEqual(await focused(), ['i1']);
  assert.equal(reversed.me.memory.intents[0].text, '学习剪字幕');
  await post('revisions/' + reversed.me.memory.revisions[0].id + '/undo');
  assert.deepEqual(await focused(), ['i2']);
  await patch('intents/i2', { mode: 'watch' });
  assert.deepEqual(await focused(), []);
  await assert.rejects(patch('intents/i2', { priority: 2 }), { status: 400 });
  await assert.rejects(patch('intents/i2', { completed: 'false' }), { status: 400 });
});

test('仅关注不催问，条件为空时不追踪，暂停、完成及恢复同步等待和局部规则', async t => {
  const { db, post, patch } = app(t);
  const watch = await post('intents', { text: '关注本地转写技术', mode: 'watch' });
  assert.equal(watch.me.memory.know.gap, null);
  const waiting = await patch('intents/i1', { stage: '在等' });
  assert.equal(waiting.me.memory.know.gap.key, 'waitingFor');
  assert.deepEqual(waiting.state.waiting, []);
  const valid = await patch('intents/i1', { waitingFor: '笔记本可离线转写' });
  assert.equal(valid.me.memory.intents[0].progress.kind, 'wait');
  const fact = await post('facts', { kind: 'bottom_line', text: '绝不上传录音', intentId: 'i1' });
  assert.deepEqual(fact.me.conditions.wont, []);
  for (const changes of [{ state: 'paused' }, { completed: true }]) {
    const stopped = await patch('intents/i1', changes);
    assert.deepEqual(stopped.state.waiting, []);
    assert.equal(stopped.me.memory.intents[0].waitId, null);
    assert.equal(stopped.me.memory.intents[0].completed, Boolean(changes.completed));
    assert.deepEqual(effectiveMemory(db, day).facts, []);
    const restored = await post('revisions/' + stopped.me.memory.revisions[0].id + '/undo');
    assert.equal(restored.state.waiting.length, 1);
    assert.equal(effectiveMemory(db, day).facts[0].intent_id, 'i1');
  }
  const empty = await patch('intents/i1', { waitingFor: '' });
  assert.deepEqual(empty.state.waiting, []);
  assert.equal(empty.me.memory.intents[0].waitId, null);
  const forgotten = await post('intents/i1/forget');
  assert.deepEqual(forgotten.me.memory.facts, []);
  assert.deepEqual(forgotten.state.profile.wont, []);
  await assert.rejects(post('revisions/' + fact.me.memory.revisions[0].id + '/undo'), { status: 409 });
});

test('有期限才默认硬限制，能力始终是软限制，改范围不降级旧库已确认硬限制', async t => {
  const { db, post, patch } = app(t);
  await post('intents', { text: '做字幕工具' });
  const saved = await post('facts', { kind: 'stage_limit', text: '最近比较忙' });
  assert.equal(saved.me.memory.facts[0].strength, 'soft');
  const fact = () => memoryRow(db, 'fact', 'f1');
  await patch('facts/f1', { validUntil: day });
  assert.equal(fact().strength, 'hard');
  await patch('facts/f1', { validUntil: null });
  assert.equal(fact().strength, 'soft');
  db.run("UPDATE me_facts SET strength='hard' WHERE user_id=$user AND id='f1'");
  await patch('facts/f1', { intentId: 'i1' });
  assert.equal(fact().strength, 'hard');
  db.tx(() => saveFact(db, null, { kind: 'stage_limit', text: '最近比较忙' }, { by: 'dialog' }));
  assert.equal(memoryRow(db, 'fact', 'f2').strength, 'soft');
  await patch('facts/f1', { text: '不会写代码', validUntil: day });
  assert.equal(fact().strength, 'soft');
  assert.equal(effectiveMemory(db, '2026-12-14').facts.length, 1);
  assert.equal(db.forUser('other').get('SELECT COUNT(*) AS n FROM me_facts WHERE user_id=$user').n, 0);
});

test('手动纠正推测立即移除旧镜头调权，撤销可恢复，推测不能覆盖本人明确陈述', async t => {
  const { db, post, patch } = app(t);
  await post('intents', { text: '学剪辑' });
  const lens = { intentId: 'i1', text: '工具操作演示', factor: 0.8 };
  db.tx(() => saveFact(db, null, { kind: 'preference', text: '不爱看工具演示', intentId: 'i1' },
    { sourceType: 'inferred', by: 'inferred', refs: [{ lens }] }));
  const corrected = await patch('facts/f1', { text: '愿意看工具演示' });
  const refs = () => JSON.parse(memoryRow(db, 'fact', 'f1').source_refs_json);
  assert.deepEqual(refs(), []);
  assert.throws(() => db.tx(() => saveFact(db, 'f1', { text: '不爱看演示' }, { sourceType: 'inferred' })), { status: 409 });
  await post('revisions/' + corrected.me.memory.revisions[0].id + '/undo');
  assert.deepEqual(refs(), [{ lens }]);
});

test('已有结构化记忆的数据库升级保留原念头，不猜测重点，唯一重点按账号隔离', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nian-goals-'));
  const file = path.join(dir, 'old.sqlite');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const old = new DatabaseSync(file);
  old.exec(MEMORY_SCHEMA);
  old.exec(`INSERT INTO me_intents (user_id,id,text,state,source_type,created_at,updated_at,revision)
    VALUES ('a','i1','旧目标','active','said','2026-12-01','2026-12-02',1)`);
  old.close();
  const root = openDb(file);
  t.after(() => root.close());
  const a = root.forUser('a');
  const b = root.forUser('b');
  const [row] = effectiveMemory(a, day).intents;
  assert.deepEqual([row.text, row.mode, row.priority, row.completed, row.success], ['旧目标', 'pursue', 0, 0, null]);
  root.tx(() => {
    saveIntent(a, 'i1', { priority: 1 });
    saveIntent(b, null, { text: '另一个账号的目标', priority: 1 });
  });
  assert.equal(memoryRow(a, 'intent', 'i1').priority, 1);
  assert.equal(memoryRow(b, 'intent', 'i1').priority, 1);
});

test('清空投入保留未知，明确零小时和免费预算可撤销恢复', async t => {
  const { post, invest } = app(t);
  const zero = { hoursPerWeek: 0, budgetPerMonth: 0 };
  assert.deepEqual((await invest(zero)).me.conditions.invest, zero);
  const cleared = await invest({ hoursPerWeek: null, budgetPerMonth: null });
  assert.deepEqual(cleared.me.conditions.invest, {});
  assert.equal(cleared.state.follow.slots.weeklyBudgetHours, null);
  assert.equal(cleared.state.follow.slots.remainingWeeklyHours, null);
  const restored = await post('revisions/' + cleared.me.memory.revisions[0].id + '/undo');
  assert.deepEqual(restored.me.conditions.invest, zero);
  assert.equal(restored.state.follow.slots.weeklyBudgetHours, 0);
});
