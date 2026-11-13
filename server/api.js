// 接口：前端（以及之后的小程序、原生 App）都只通过这些接口读写。
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as follow from './follow.js';
import { UserError } from './follow.js';
import { LlmError, LlmPending } from './llm/index.js';
import { publicSettings, saveSettings } from './llm/settings.js';
import { z } from 'zod';
import { getProfile, saveProfile, cleanProfile } from './profile.js';
import { runDaily } from './pipeline/run.js';
import { ProfileDraft } from './pipeline/schemas.js';
import { sourceFromText } from './pipeline/sources.js';
import { buildMorning, channels, sendAll } from './push.js';
import { buildState, listItems, listShifts } from './state.js';
import { clip, dayOf, nowIso, shiftDay } from './util.js';

const DRAFT_PROMPT = fs.readFileSync(new URL('./pipeline/prompts/profile-draft.md', import.meta.url), 'utf8');

export function createApi({ db, config, llm, ctx = {}, now = () => new Date() }) {
  const today = () => dayOf(now(), config.tz);
  const state = () => buildState({ db, config, llm, day: today() });
  let running = null; // 同一时间只跑一个日批

  const range = (q) => {
    const to = /^\d{4}-\d{2}-\d{2}$/.test(q.day || '') ? q.day : today();
    return { from: shiftDay(to, -(Math.min(30, Math.max(1, Number(q.range) || 1)) - 1)), to };
  };

  /** 路由表：[方法, 路径正则, 处理函数]。处理函数返回要序列化的对象。 */
  const routes = [
    ['GET', /^\/api\/state$/, () => state()],

    // 用户第一次看到当天的卡，用来算“今天用了多久”
    ['POST', /^\/api\/today\/seen$/, () => {
      const key = `seen:${today()}`;
      if (!db.kvGet(key)) db.kvSet(key, nowIso());
      return { ok: true };
    }],

    ['POST', /^\/api\/cards\/([\w-]+)\/decide$/, ([id], body) => { follow.decide(db, id, body.v, today()); return state(); }],
    ['POST', /^\/api\/cards\/([\w-]+)\/undo$/, ([id]) => { follow.undo(db, id); return state(); }],
    ['POST', /^\/api\/cards\/([\w-]+)\/reason$/, ([id], body) => { follow.setReason(db, id, String(body.reason || '')); return state(); }],
    ['POST', /^\/api\/trials\/([\w-]+)\/step$/, ([id], body) => { follow.setStep(db, id, Number(body.i), body.done); return state(); }],
    ['POST', /^\/api\/trials\/([\w-]+)\/result$/, ([id], body) => { follow.setTrialResult(db, id, body.r, today()); return state(); }],
    ['POST', /^\/api\/waits\/([\w-]+)\/drop$/, ([id]) => { follow.dropWait(db, id, today()); return state(); }],
    ['POST', /^\/api\/ledger\/([\w-]+)\/reopen$/, ([id]) => { follow.reopen(db, id, today()); return state(); }],

    // 信号：筛选过程的明细
    ['GET', /^\/api\/signals\/items$/, (_m, _b, q) => listItems(db, { ...range(q), fate: q.fate, source: q.source, shift: q.shift, q: q.q, limit: q.limit, offset: q.offset })],
    ['GET', /^\/api\/signals\/shifts$/, (_m, _b, q) => ({ shifts: listShifts(db, range(q)) })],
    // 捞回来：被略过的条目，用户觉得值得看。作为“丢给它”的内容，下一次优先处理。
    ['POST', /^\/api\/signals\/items\/(.+)\/rescue$/, ([rawId]) => {
      const it = db.get('SELECT * FROM items WHERE id = ?', decodeURIComponent(rawId));
      if (!it) throw new UserError('没有这一条', 404);
      if (!it.rescued) {
        db.tx(() => {
          db.run('UPDATE items SET rescued = 1 WHERE id = ?', it.id);
          db.run(`INSERT INTO drops (id, text, created_at, status) VALUES (?, ?, ?, 'new')`, crypto.randomUUID().slice(0, 8), `${it.title}${it.url ? ` ${it.url}` : ''}`, nowIso());
        });
      }
      return state();
    }],

    ['POST', /^\/api\/sources$/, (_m, body) => {
      const text = clip(String(body.text || ''), 300);
      if (text.length < 2) throw new UserError('贴一个账号、链接或关键词');
      const s = sourceFromText(text);
      db.run(
        'INSERT INTO sources (id, kind, name, descr, config, enabled, builtin, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
        `u-${crypto.randomUUID().slice(0, 8)}`, s.kind, s.name, s.descr, JSON.stringify(s.config), s.enabled, nowIso(),
      );
      return state();
    }],
    ['POST', /^\/api\/sources\/([\w-]+)\/toggle$/, ([id]) => {
      const s = db.get('SELECT kind, enabled FROM sources WHERE id = ?', id);
      if (!s) throw new UserError('没有这个信号源', 404);
      if (s.kind === 'x-account') throw new UserError('X 账号暂时还盯不了', 409);
      db.run('UPDATE sources SET enabled = ? WHERE id = ?', s.enabled ? 0 : 1, id);
      return state();
    }],
    ['DELETE', /^\/api\/sources\/([\w-]+)$/, ([id]) => {
      db.run('DELETE FROM sources WHERE id = ? AND builtin = 0', id);
      return state();
    }],

    ['POST', /^\/api\/drops$/, (_m, body) => {
      const text = clip(String(body.text || ''), 2000);
      if (!text) throw new UserError('贴一个链接，或者一段你看到的话');
      db.run(`INSERT INTO drops (id, text, created_at, status) VALUES (?, ?, ?, 'new')`, crypto.randomUUID().slice(0, 8), text, nowIso());
      return state();
    }],

    ['PUT', /^\/api\/profile$/, (_m, body) => { saveProfile(db, config, body); return state(); }],
    // 丢一段话，让模型起草档案。只返回草稿，不落库，由用户逐项确认。
    ['POST', /^\/api\/profile\/draft$/, async (_m, body) => {
      const text = clip(String(body.text || ''), 6000);
      if (text.length < 10) throw new UserError('多写几句，它才整理得出来');
      try {
        const out = await llm.json({ day: today(), step: 'profile-draft', model: config.llm.translateModel, effort: 'low', system: DRAFT_PROMPT, user: text, schema: ProfileDraft });
        return { draft: cleanProfile(out.data, getProfile(db, config)), questions: out.data.questions.slice(0, 3) };
      } catch (err) {
        if (err instanceof LlmPending) throw new UserError('还没接模型，这一步先手动填', 503);
        throw err;
      }
    }],

    // 模型配置：看当前用的是什么、改、试一下通不通。密钥只写不读。
    ['GET', /^\/api\/llm$/, () => publicSettings(config)],
    ['PUT', /^\/api\/llm$/, (_m, body) => {
      try {
        saveSettings(config, body);
      } catch (err) {
        throw new UserError(err.message);
      }
      llm.reload?.();
      return { ...publicSettings(config), state: state() };
    }],
    ['POST', /^\/api\/llm\/test$/, async () => {
      const started = Date.now();
      try {
        const out = await llm.json({
          day: today(), step: 'test', model: config.llm.translateModel, effort: 'low', maxTokens: 2000,
          system: '这是一次连通性测试。按要求的结构回答。', user: '把 ok 设为 true，在 say 里用中文说一句不超过 12 个字的问候。',
          schema: z.object({ ok: z.boolean(), say: z.string() }),
        });
        return { ok: true, say: out.data.say, model: out.model, ms: Date.now() - started };
      } catch (err) {
        if (err instanceof LlmPending || err instanceof LlmError) return { ok: false, error: err.message };
        throw err;
      }
    }],

    // 现在就刷一次（平时由定时器在推送时间前自动跑）
    ['POST', /^\/api\/run$/, async () => {
      if (!running) running = runDaily({ db, config, llm, day: today(), ctx }).finally(() => { running = null; });
      await running;
      return state();
    }],

    ['POST', /^\/api\/push\/test$/, async () => {
      if (!channels(config).length) throw new UserError('还没配置推送通道', 409);
      const day = today();
      const message = buildMorning(db, config, day).message || { title: '拍板', body: '这是一条测试消息。之后每天早上，它会这样先开口。', url: `${config.publicUrl}/#/today` };
      return { results: await sendAll({ db, config, day, message, fetchImpl: ctx.fetchImpl || fetch, test: true }) };
    }],
  ];

  return async function handle(method, pathname, query, body) {
    for (const [m, re, fn] of routes) {
      if (m !== method) continue;
      const match = pathname.match(re);
      if (match) return fn(match.slice(1), body || {}, query || {});
    }
    throw new UserError('没有这个接口', 404);
  };
}
