// 接口：前端（以及之后的小程序、原生 App）都只通过这些接口读写。
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as follow from './follow.js';
import { UserError } from './follow.js';
import { clientIp } from './auth.js';
import { createLlm, LlmError, LlmPending } from './llm/index.js';
import { publicSettings, saveSettings } from './llm/settings.js';
import { activateConnection, hasConnectionsFile, prepareConnection, publicConnections, removeConnection, saveConnection } from './llm/connections.js';
import { listProviderModels } from './llm/model-list.js';
import { userContext, userModels } from './user-context.js';
import { visibleSources } from './visibility.js';
import { z } from 'zod';
import { getProfile, saveProfile, cleanProfile } from './profile.js';
import { runDailyForUser } from './pipeline/run.js';
import { ProfileDraft } from './pipeline/schemas.js';
import { SOURCE_KINDS, resolveWechatSource, sourceContext, sourceFeedUrl, sourceFromText, sourceRunnable, sourceWebsite } from './pipeline/sources.js';
import { recordSourceFailure, recordSourceSuccess } from './pipeline/source-health.js';
import { buildOpml, parseOpml } from './opml.js';
import { buildMorning, channels, PUSH_TITLE, sendAll } from './push.js';
import { buildState } from './state.js';
import { exportData, getSettings, saveSettings as saveAppSettings } from './settings.js';
import { forgeCard, refineCard } from './card-refine.js';
import { listItems, listShifts, listCards, getShift, prioritize, rescue, promote } from './signals.js';
import { dimension, ensureMe, getMe, storeDimension, storeConditions, updateMe, revokeEvent, resetDimension } from './me.js';
import { dialog, commitDialog } from './me-dialog.js';
import { resolveDiscovery, summarize } from './discoveries.js';
import { clip, dayOf, isPublicHttpUrl, nowIso, shiftDay } from './util.js';

const DRAFT_PROMPT = fs.readFileSync(new URL('./pipeline/prompts/profile-draft.md', import.meta.url), 'utf8');

/** 路由返回它，表示整个响应不是 JSON（如文件下载）：{ type, filename, body }。 */
export const RAW_RESPONSE = Symbol('raw-response');
const MAX_OPML_IMPORT = 100;
const feedKey = (url) => String(url).trim().toLowerCase().replace(/\/+$/, '');

function pathParam(value) {
  try { return decodeURIComponent(value); } catch { throw new UserError('路径参数无效'); }
}

export function createApi({ db, config, llm, ctx = {}, now = () => new Date() }) {
  const base = { db, config, llm: userModels(config, llm, ctx.llmDeps) };
  return async (method, pathname, query, body, { user, req } = {}) => {
    if (!user) throw new UserError('请先登录', 401);
    const ip = req ? clientIp(req, config) : '';
    return userApi({ ...userContext(base, user), ctx, now, ip })(method, pathname, query, body);
  };
}

function userApi({ db, config, llm, ctx, now, user, ip }) {
  const today = () => dayOf(now(), config.tz);
  const state = () => buildState({ db, config, llm, day: today() });
  const sourceCtx = { ...sourceContext(config, ctx), allowFakeIp: !config.allowRemote };

  const range = (q) => {
    const to = q.day ?? today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to) || !Number.isFinite(Date.parse(to)) || shiftDay(to, 0) !== to) throw new UserError('日期无效');
    const days = q.range === 'week' ? 7 : q.range === 'today' ? 1 : Number(q.range ?? 1);
    if (!Number.isInteger(days) || days < 1 || days > 30) throw new UserError('请选择 1 到 30 天');
    return { from: shiftDay(to, 1 - days), to };
  };

  const meContext = () => ({ db, config, llm, day: today() });
  const meResult = (extra = {}) => {
    const snapshot = state();
    return { ...extra, me: snapshot.me, state: snapshot };
  };
  const editDimension = (id, edit) => {
    updateMe(db, config, edit);
    return meResult({ dimension: dimension(db, id) });
  };

  const modelAction = (fn) => {
    try { return fn(); } catch (err) { if (err instanceof UserError) throw err; throw new UserError(err.message); }
  };

  /** 路由表：[方法, 路径正则, 处理函数]。处理函数返回要序列化的对象。 */
  const routes = [
    ['GET', /^\/api\/state$/, () => state()],
    ['GET', /^\/api\/model-devices$/, () => ({ devices: config.deviceModels.list(user.id) })],
    // 设备授权：电脑终端显示短码，本人在网页上查看并允许或拒绝。
    ['POST', /^\/api\/model-devices\/authorize\/(lookup|approve|deny)$/, ([action], body) =>
      config.deviceModels.review(action, user.id, ip, body.userCode)],
    ['DELETE', /^\/api\/model-devices\/([\w-]+)$/, ([id]) => config.deviceModels.revoke(user.id, id)],
    ['GET', /^\/api\/settings$/, () => getSettings(db, config)],
    ['PUT', /^\/api\/settings$/, (_m, body) => {
      saveAppSettings(db, config, body);
      const snapshot = state();
      return { settings: snapshot.settings, state: snapshot };
    }],
    ['GET', /^\/api\/settings\/export$/, () => exportData(db, config)],

    // 用户第一次看到当天的卡，用来算“今天用了多久”
    ['POST', /^\/api\/today\/seen$/, () => {
      const key = `seen:${today()}`;
      if (!db.kvGet(key)) db.kvSet(key, nowIso());
      return { ok: true };
    }],

    ['POST', /^\/api\/cards\/([\w-]+)\/decide$/, ([id], body) => { follow.decide(db, id, body.v, today()); return state(); }],
    ['POST', /^\/api\/cards\/([\w-]+)\/undo$/, ([id]) => { follow.undo(db, id); return state(); }],
    ['POST', /^\/api\/cards\/([\w-]+)\/reason$/, ([id], body) => { follow.setReason(db, id, String(body.reason || '')); return state(); }],
    ['POST', /^\/api\/cards\/([^/]+)\/refine$/, ([id], body) => refineCard({ db, config, llm, day: today() }, pathParam(id), body)],
    ['POST', /^\/api\/cards\/([^/]+)\/forge$/, ([id], body) => {
      const card = forgeCard(db, pathParam(id), body);
      return { card, state: state() };
    }],
    ['POST', /^\/api\/trials\/([\w-]+)\/step$/, ([id], body) => { follow.setStep(db, id, Number(body.i), body.done); return state(); }],
    ['POST', /^\/api\/trials\/([\w-]+)\/result$/, ([id], body) => { follow.setTrialResult(db, id, body.r, today(), body.impact); return state(); }],
    ['POST', /^\/api\/waits\/([\w-]+)\/drop$/, ([id]) => { follow.dropWait(db, id, today()); return state(); }],
    ['POST', /^\/api\/ledger\/([\w-]+)\/reopen$/, ([id]) => { follow.reopen(db, id, today()); return state(); }],
    ['GET', /^\/api\/follow\/items\/([^/]+)\/([^/]+)$/, ([kind, id]) => follow.getItem(db, pathParam(kind), pathParam(id), today())],
    ['POST', /^\/api\/trials\/([^/]+)\/note$/, ([id], b) => {
      const trial = follow.addTrialNote(db, pathParam(id), b, today());
      return { trial, state: state() };
    }],
    ['POST', /^\/api\/waits\/wish$/, (_m, b) => {
      const wait = follow.addWish(db, b, today());
      return { wait, state: state() };
    }],
    ['PUT', /^\/api\/waits\/([^/]+)$/, ([id], b) => {
      const wait = follow.editWait(db, pathParam(id), b, today());
      return { wait, state: state() };
    }],
    ['GET', /^\/api\/follow\/export\/([^/]+)\/([^/]+)$/, ([kind, id]) => follow.exportPlan(db, pathParam(kind), pathParam(id))],
    ['POST', /^\/api\/follow\/export\/([^/]+)\/([^/]+)\/launch$/, ([kind, id]) => {
      follow.recordLaunch(db, pathParam(kind), pathParam(id));
      return { ok: true, state: state() };
    }],

    // 信号：筛选过程的明细
    ['GET', /^\/api\/signals\/items$/, (_m, _b, q) => listItems(db, { ...q, ...range(q) })],
    ['GET', /^\/api\/signals\/shifts$/, (_m, _b, q) => ({ shifts: listShifts(db, { ...q, ...range(q) }) })],
    ['GET', /^\/api\/signals\/shifts\/([\w-]+)$/, ([id]) => ({ shift: getShift(db, id) })],
    ['GET', /^\/api\/signals\/cards$/, (_m, _b, q) => ({ cards: listCards(db, range(q)) })],
    ['POST', /^\/api\/signals\/shifts\/([\w-]+)\/prioritize$/, ([id], b) => ({ shift: prioritize(db, id, b.prioritized), state: state() })],
    ['POST', /^\/api\/signals\/emerging\/([\w-]+)\/promote$/, ([id]) => ({ ...promote(db, id, today()), state: state() })],
    ['POST', /^\/api\/signals\/items\/(.+)\/rescue$/, ([id], b) => { rescue(db, id, b); return state(); }],

    ['GET', /^\/api\/me$/, () => getMe(db, config)],
    ['GET', /^\/api\/me\/dimensions\/([\w-]+)$/, ([id]) => { ensureMe(db, config); return { dimension: dimension(db, id) }; }],
    ['PUT', /^\/api\/me\/dimensions\/([\w-]+)$/, ([id], b) => editDimension(id, () =>
      storeDimension(db, id, b, { day: today(), kind: 'manual', title: '手动微调了内容' }))],
    ['POST', /^\/api\/me\/dimensions\/([\w-]+)\/reset$/, ([id]) => editDimension(id, () => resetDimension(db, id))],
    ['POST', /^\/api\/me\/dimensions\/([\w-]+)\/timeline\/([\w-]+)\/revoke$/, ([id, event]) =>
      editDimension(id, () => revokeEvent(db, id, event))],
    ['PUT', /^\/api\/me\/conditions$/, (_m, b) => {
      updateMe(db, config, () => storeConditions(db, b));
      return meResult({ conditions: db.kvGet('me_conditions') });
    }],
    ['POST', /^\/api\/me\/dialog$/, async (_m, b) => ({ session: await dialog(meContext(), b), me: getMe(db, config) })],
    ['POST', /^\/api\/me\/dialog\/commit$/, (_m, b) => meResult({ session: commitDialog(meContext(), b) })],
    ['POST', /^\/api\/(?:me\/discoveries|learn)\/summarize$/, async () => meResult({ proposals: await summarize(meContext()) })],
    ['POST', /^\/api\/(?:me\/discoveries|learn)\/([\w-]+)\/(confirm|dismiss)$/, ([id, action]) => {
      resolveDiscovery(meContext(), id, action);
      return meResult();
    }],

    ['POST', /^\/api\/sources$/, async (_m, body) => {
      const text = clip(String(body.text || ''), 300);
      if (text.length < 2) throw new UserError('贴一个账号、链接或关键词');
      const parsed = sourceFromText(text, config);
      const s = parsed.kind === 'wechat-mp' ? await resolveWechatSource(parsed, sourceCtx) : parsed;
      db.run(
        'INSERT INTO sources (id, kind, name, descr, config, enabled, builtin, created_at, owner_user_id) VALUES (?, ?, ?, ?, ?, ?, 0, ?, $user)',
        `u-${crypto.randomUUID()}`, s.kind, s.name, s.descr, JSON.stringify(s.config), s.enabled, nowIso(),
      );
      return state();
    }],
    ['GET', /^\/api\/sources\/export\.opml$/, () => {
      const feeds = db.all(`SELECT * FROM ${visibleSources} WHERE kind='rss' ORDER BY builtin DESC, created_at`).map((s) => {
        const cfg = JSON.parse(s.config);
        return { title: s.name, xmlUrl: sourceFeedUrl(cfg), htmlUrl: sourceWebsite(s, cfg) };
      });
      return { [RAW_RESPONSE]: true, type: 'text/x-opml; charset=utf-8', filename: `nian-sources-${today()}.opml`, body: buildOpml(feeds, { now: now() }) };
    }],
    ['POST', /^\/api\/sources\/import-opml$/, (_m, body) => {
      const found = parseOpml(body.opml);
      if (!found.length) throw new UserError('文件里没有找到订阅源');
      const known = new Set(db.all(`SELECT config FROM ${visibleSources} WHERE kind='rss'`).map((r) => feedKey(sourceFeedUrl(JSON.parse(r.config)))));
      let added = 0;
      let skipped = 0;
      const invalid = [];
      db.tx(() => {
        for (const f of found.slice(0, MAX_OPML_IMPORT)) {
          let s;
          try {
            s = sourceFromText(clip(f.xmlUrl, 300));
            if (s.kind !== 'rss') throw new UserError('不是订阅地址');
            if (f.htmlUrl && isPublicHttpUrl(f.htmlUrl)) s.config.htmlUrl = f.htmlUrl;
          } catch (err) {
            invalid.push({ url: clip(f.xmlUrl, 200), reason: err instanceof UserError ? err.message : '无法识别' });
            continue;
          }
          const key = feedKey(sourceFeedUrl(s.config));
          if (known.has(key)) { skipped += 1; continue; }
          known.add(key);
          db.run(
            'INSERT INTO sources (id, kind, name, descr, config, enabled, builtin, created_at, owner_user_id) VALUES (?, ?, ?, ?, ?, 1, 0, ?, $user)',
            `u-${crypto.randomUUID()}`, s.kind, clip(f.title, 60) || s.name, '从 OPML 导入的订阅', JSON.stringify(s.config), nowIso(),
          );
          added += 1;
        }
      });
      return { added, skipped, invalid, overLimit: Math.max(0, found.length - MAX_OPML_IMPORT), state: state() };
    }],
    ['POST', /^\/api\/sources\/([\w-]+)\/toggle$/, ([id]) => {
      db.tx(() => {
        const s = db.get(`SELECT kind, enabled, owner_user_id, config FROM ${visibleSources} WHERE id = ?`, id);
        if (!s) throw new UserError('没有这个信号源', 404);
        if (!s.enabled && !sourceRunnable({ ...s, config: JSON.parse(s.config) }, config)) {
          throw new UserError('这个信号源暂时无法启用，请查看站点的信号源配置', 409);
        }
        if (s.owner_user_id) db.run('UPDATE sources SET enabled=? WHERE id=? AND owner_user_id=$user', Number(!s.enabled), id);
        else db.run(`INSERT INTO user_source_prefs VALUES ($user,?,?,?) ON CONFLICT(user_id,source_id)
          DO UPDATE SET enabled=excluded.enabled,updated_at=excluded.updated_at`, id, Number(!s.enabled), nowIso());
      });
      return state();
    }],
    ['POST', /^\/api\/sources\/([\w-]+)\/test$/, async ([id]) => {
      const s = db.get(`SELECT * FROM ${visibleSources} WHERE id = ?`, id);
      if (!s) throw new UserError('没有这个信号源', 404);
      const source = { ...s, config: JSON.parse(s.config) };
      if (!sourceRunnable(source, config)) {
        throw new UserError('这个信号源暂不支持在线抓取测试', 409);
      }
      const started = Date.now();
      try {
        const items = await SOURCE_KINDS[s.kind](
          source,
          {
            ...sourceCtx,
            sinceIso: new Date(Date.now() - 24 * 3600 * 1000).toISOString(), maxPages: 1,
          },
        );
        db.tx(() => {
          recordSourceSuccess(db, s);
          if (s.owner_user_id === null) {
            const system = db.systemDb();
            const sharedKey = `shared:${today()}`;
            const shared = system.kvGet(sharedKey);
            if (shared?.bySource?.[s.id]?.error) {
              shared.bySource[s.id] = { fetched: items.length, fresh: shared.bySource[s.id].fresh || 0 };
              system.kvSet(sharedKey, shared);
            }
          }
        });
        return { ok: true, count: items.length, ms: Date.now() - started, state: state() };
      } catch (err) {
        const msg = clip(err?.message || String(err), 160);
        recordSourceFailure(db, s, msg);
        return { ok: false, error: msg, ms: Date.now() - started, state: state() };
      }
    }],
    ['DELETE', /^\/api\/sources\/([\w-]+)$/, ([id]) => {
      const deleted = db.run('DELETE FROM sources WHERE id=? AND builtin=0 AND owner_user_id=$user', id);
      if (!deleted.changes) throw new UserError('没有可删除的信号源', 404);
      return state();
    }],

    ['POST', /^\/api\/drops$/, (_m, body) => {
      const text = clip(String(body.text || ''), 2000);
      const urls = text.match(/(?:[a-z][\w+.-]*:\/\/|javascript:|data:|file:)[^\s"'<>）)]+/gi) || [];
      if (urls.some(url => !isPublicHttpUrl(url))) throw new UserError('请使用公开的 HTTP 或 HTTPS 链接');
      if (!text) throw new UserError('贴一个链接，或者一段你看到的话');
      db.run(`INSERT INTO drops (user_id, id, text, created_at, status) VALUES ($user,?, ?, ?, 'new')`, crypto.randomUUID(), text, nowIso());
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

    // 连接的保存、测试和启用分开：测试草稿绝不切换正在运行的连接。
    ['GET', /^\/api\/model-config$/, () => publicConnections(config)],
    ['PUT', /^\/api\/model-config\/connections$/, (_m, body) => modelAction(() => {
      const id = saveConnection(config, body);
      llm.reload?.();
      return { ...publicConnections(config), savedId: id, state: state() };
    })],
    ['PUT', /^\/api\/model-config\/active$/, (_m, body) => modelAction(() => {
      if (body.id !== null && typeof body.id !== 'string') throw new Error('请选择连接，或传入 null 暂停');
      activateConnection(config, body.id);
      llm.reload?.();
      return { ...publicConnections(config), state: state() };
    })],
    ['DELETE', /^\/api\/model-config\/connections\/([\w-]+)$/, ([id]) => modelAction(() => {
      removeConnection(config, id);
      return publicConnections(config);
    })],
    // 拉取服务商的可用模型：草稿 {providerId, baseUrl, apiKey} 或 {connectionId}；永不返回密钥。
    ['POST', /^\/api\/model-config\/models$/, (_m, body) => listProviderModels(config, body, { fetchImpl: ctx.llmDeps?.fetchImpl })],
    ['POST', /^\/api\/model-config\/test$/, async (_m, body) => {
      const runtime = modelAction(() => prepareConnection(config, body));
      const candidate = createLlm({ ...config, llm: runtime }, ctx.llmDeps || {});
      const started = Date.now();
      const checks = [];
      const models = new Map();
      for (const [purpose, name] of [['写卡', runtime.translateModel], ['归并', runtime.siftModel], ['改一改', runtime.refineModel], ['归纳', runtime.learnModel]]) {
        const model = name || runtime.translateModel;
        const purposes = models.get(model) ?? [];
        purposes.push(purpose);
        models.set(model, purposes);
      }
      for (const [model, purposes] of models) {
        const purpose = purposes.join('与');
        try {
          const out = await candidate.json({ day: today(), step: 'test', model, effort: 'low', maxTokens: 2000,
            system: '这是一次连通性测试。只按给定结构返回 JSON。', user: '把 ok 设为 true。', schema: z.object({ ok: z.literal(true) }) });
          checks.push({ purpose, model: out.model, ok: out.data.ok === true });
        } catch (err) {
          // 不把服务商返回的原文、CLI 日志或凭据带回页面。
          checks.push({ purpose, model, ok: false, error: err instanceof LlmError ? err.message.replaceAll(runtime.apiKey || '\0', '***') : '连接测试失败，请检查接口地址、密钥或订阅登录状态' });
        }
      }
      return { ok: checks.every((c) => c.ok), checks, ms: Date.now() - started };
    }],

    // 兼容旧客户端；新连接落盘后拒绝旧写入，避免产生两套配置。
    ['GET', /^\/api\/llm$/, () => publicSettings(config)],
    ['PUT', /^\/api\/llm$/, (_m, body) => {
      if (hasConnectionsFile(config)) throw new UserError('请使用新版模型连接配置', 409);
      try {
        saveSettings(config, body);
      } catch (err) {
        if (err instanceof UserError) throw err;
        throw new UserError(err.message);
      }
      llm.reload?.();
      return { ...publicSettings(config), state: state() };
    }],
    ['POST', /^\/api\/llm\/test$/, async (_m, body) => {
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
      await runDailyForUser({ db, config, user, llm, day: today(), ctx });
      return state();
    }],

    ['POST', /^\/api\/push\/test$/, async () => {
      if (!channels(config).length) throw new UserError('还没配置推送通道', 409);
      const day = today();
      const message = buildMorning(db, config, day).message || { title: PUSH_TITLE, body: '这是一条测试消息。之后每天早上，它会这样先开口。', url: `${config.publicUrl}/#/today` };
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
