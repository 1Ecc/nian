// 接口：前端（以及之后的小程序、原生 App）都只通过这些接口读写。
import { firstRoundStatus, startFirstRound } from './first-round.js';
import { memberSignals } from './signal-cache.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as follow from './follow.js';
import { UserError } from './follow.js';
import { LlmError, LlmPending } from './llm/index.js';
import { publicSettings, saveSettings } from './llm/settings.js';
import { connect, checkConnection, hasConnectionsFile, patchConnection, publicConnections, removeConnection, setRouting } from './llm/connections.js';
import { modelUsage } from './llm/usage.js';
import { withCallLog } from './llm/calls.js';
import { userContext, userModels } from './user-context.js';
import { visibleSources } from './visibility.js';
import { z } from 'zod';
import { getProfile, saveProfile, cleanProfile } from './profile.js';
import { runDailyForUser } from './pipeline/run.js';
import { ProfileDraft } from './pipeline/schemas.js';
import { SOURCE_KINDS, sourceContext, sourceFeedUrl, sourceFromText, sourceRunnable, sourceWebsite } from './pipeline/sources.js';
import { recordSourceFailure, recordSourceSuccess } from './pipeline/source-health.js';
import { createPreviewLimiter, previewTarget } from './source-preview-limit.js';
import { buildOpml, parseOpml } from './opml.js';
import { addSource, approveRequest, glanceDrop, isAdmin, previewSource, readDrop, rejectRequest, removePublic, requestMany, sourceKey, submitDrop, testXBridge, toggleCatalog, withdrawRequest } from './source-pool.js';
import { listCatalog } from './pipeline/wechat-catalog.js';
import { buildMorning, channels, PUSH_TITLE, sendAll } from './push.js';
import { buildState } from './state.js';
import { exportData, getSettings, saveSettings as saveAppSettings } from './settings.js';
import { forgeCard, refineCard } from './card-refine.js';
import { signalRange, listItems, listShifts, listCards, getShift, prioritize, rescue, promote } from './signals.js';
import { dimension, ensureMe, getMe, storeDimension, storeConditions, revokeEvent, resetDimension } from './me.js';
import { editIntent, editFact, editLens, mutateMemory, removeMemory, reverseMemory } from './memory-api.js';
import { lensInputs, refreshChangedLenses } from './memory-lenses.js';
import { dialog, commitDialog, finishDialog, cancelDialog, importDialog, openDialog } from './me-dialog.js';
import { calibrationItems, saveCalibration } from './calibration.js';
import { numericValue } from './me-dialog-draft.js';
import { resolveDiscovery, summarize } from './discoveries.js';
import { writePortrait } from './me-portrait.js';
import { memoryMetrics } from './memory-metrics.js';
import { createFeedbackSubmitter, listUserFeedback, markUserFeedbackSeen } from './user-feedback.js';
import { clip, dayOf, isPublicHttpUrl, nowIso } from './util.js';

const DRAFT_PROMPT = fs.readFileSync(new URL('./pipeline/prompts/profile-draft.md', import.meta.url), 'utf8');

/** 路由返回它，表示整个响应不是 JSON（如文件下载）：{ type, filename, body }。 */
export const RAW_RESPONSE = Symbol('raw-response');
const MAX_OPML_IMPORT = 100;

function pathParam(value) {
  try { return decodeURIComponent(value); } catch { throw new UserError('路径参数无效'); }
}

export function createApi({ db, config, llm, ctx = {}, now = () => new Date() }) {
  const base = { db, config, llm: userModels(config, llm, ctx.llmDeps) };
  const submitFeedback = createFeedbackSubmitter({ db, config, now });
  const limitPreview = createPreviewLimiter({ config, now });
  return async (method, pathname, query, body, request = {}) => {
    if (method === 'POST' && pathname === '/api/feedback') return submitFeedback(body, request);
    const { user } = request;
    if (!user) throw new UserError('请先登录', 401);
    return userApi({ ...userContext(base, user), ctx, now, limitPreview })(method, pathname, query, body);
  };
}

function userApi({ db, config, llm, ctx, now, user, limitPreview }) {
  const today = () => dayOf(now(), config.tz);
  const state = () => buildState({ db, config, llm, day: today(), ctx, now });
  const firstRound = () => ({ db, config, llm, ctx, user, day: today() });
  const sourceCtx = { ...sourceContext(config, ctx), allowFakeIp: !config.allowRemote, preview: true, maxPages: 1 };

  const signals = (route, q, read) => {
    const day = today();
    return memberSignals(db, config, day, route, q, () => read({ ...q, ...signalRange(q, () => day) }));
  };
  const poolCtx = () => ({ db, config, user, sourceCtx, day: today() });
  const admin = () => { if (!isAdmin(user)) throw new UserError('仅管理员可执行此操作', 403); };
  const preview = (text, work) => limitPreview(user, () => previewTarget(text), work);

  const logged = withCallLog(llm, db, config);
  const meContext = () => ({ db, config, llm: logged, day: today(), ctx, now });
  const meResult = (extra = {}) => {
    const snapshot = state();
    return { ...extra, me: snapshot.me, state: snapshot };
  };
  const editDimension = (id, edit) => {
    mutateMemory(meContext(), edit);
    return meResult({ dimension: dimension(db, id, today()) });
  };

  const changed = () => {
    llm.reload?.();
    return { config: publicConnections(config), state: state() };
  };

  /** 路由表：[方法, 路径正则, 处理函数]。处理函数返回要序列化的对象。 */
  const routes = [
    ['GET', /^\/api\/first-round$/, () => firstRoundStatus(firstRound())],
    ['POST', /^\/api\/first-round$/, () => startFirstRound(firstRound())],
    ['GET', /^\/api\/state$/, () => state()],
    ['GET', /^\/api\/settings$/, () => getSettings(db, config)],
    ['PUT', /^\/api\/settings$/, (_m, body) => {
      const adjustment = saveAppSettings(db, config, body);
      const snapshot = state();
      return { ...adjustment, settings: snapshot.settings, state: snapshot };
    }],
    ['GET', /^\/api\/settings\/export$/, () => exportData(db, config)],

    ['GET', /^\/api\/admin\/feedback$/, (_m, _b, q) => { admin(); return listUserFeedback(db, q); }],
    ['GET', /^\/api\/admin\/metrics\/memory$/, (_m, _b, q) => { admin(); return memoryMetrics(db, q, today(), config.tz); }],
    ['POST', /^\/api\/admin\/feedback\/seen$/, () => { admin(); return markUserFeedbackSeen(db, now); }],

    // 用户第一次看到当天的卡，用来算“今天用了多久”
    ['POST', /^\/api\/today\/seen$/, () => {
      const key = `seen:${today()}`;
      if (!db.kvGet(key)) db.kvSet(key, nowIso());
      return { ok: true };
    }],

    ['POST', /^\/api\/cards\/([\w-]+)\/decide$/, ([id], body) => { follow.decide(db, id, body.v, today()); return state(); }],
    ['POST', /^\/api\/cards\/([\w-]+)\/undo$/, ([id]) => { follow.undo(db, id, today()); return state(); }],
    ['POST', /^\/api\/cards\/([\w-]+)\/reason$/, ([id], body) => { follow.setReason(db, id, String(body.reason || ''), today()); return state(); }],
    ['POST', /^\/api\/cards\/([^/]+)\/refine$/, ([id], body) => refineCard(meContext(), pathParam(id), body)],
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
    ['GET', /^\/api\/signals\/items$/, (_m, _b, q) => signals('items', q, options => listItems(db, options))],
    ['GET', /^\/api\/signals\/shifts$/, (_m, _b, q) => signals('shifts', q, options => ({ shifts: listShifts(db, options) }))],
    ['GET', /^\/api\/signals\/shifts\/([\w-]+)$/, ([id]) => ({ shift: getShift(db, id) })],
    ['GET', /^\/api\/signals\/cards$/, (_m, _b, q) => signals('cards', q, options => ({ cards: listCards(db, options) }))],
    ['POST', /^\/api\/signals\/shifts\/([\w-]+)\/prioritize$/, ([id], b) => ({ shift: prioritize(db, id, b.prioritized), state: state() })],
    ['POST', /^\/api\/signals\/emerging\/([\w-]+)\/promote$/, ([id]) => ({ ...promote(db, id, today()), state: state() })],
    ['POST', /^\/api\/signals\/items\/(.+)\/rescue$/, ([id], b) => { rescue(db, id, b); return state(); }],

    ['GET', /^\/api\/me$/, () => ({ ...getMe(db, config, today()), openDialog: openDialog(db, now()) })],
    ['POST', /^\/api\/me\/intents$/, (_m, b) => { editIntent(meContext(), null, b); return meResult(); }],
    ['PATCH', /^\/api\/me\/intents\/([^/]+)$/, ([id], b) => { editIntent(meContext(), pathParam(id), b); return meResult(); }],
    ['POST', /^\/api\/me\/intents\/([^/]+)\/lenses\/remove$/, ([id], b) => { editLens(meContext(), pathParam(id), b); return meResult(); }],
    ['POST', /^\/api\/me\/facts$/, (_m, b) => { editFact(meContext(), null, b); return meResult(); }],
    ['PATCH', /^\/api\/me\/facts\/([^/]+)$/, ([id], b) => { editFact(meContext(), pathParam(id), b); return meResult(); }],
    ['POST', /^\/api\/me\/(intents|facts)\/([^/]+)\/(retire|forget)$/, ([type, id, op]) => {
      removeMemory(meContext(), type === 'intents' ? 'intent' : 'fact', pathParam(id), op);
      return meResult();
    }],
    ['POST', /^\/api\/me\/revisions\/([^/]+)\/undo$/, ([id]) => { reverseMemory(meContext(), pathParam(id)); return meResult(); }],
    ['GET', /^\/api\/me\/dimensions\/([\w-]+)$/, ([id]) => { ensureMe(db, config, today()); return { dimension: dimension(db, id, today()) }; }],
    ['PUT', /^\/api\/me\/dimensions\/([\w-]+)$/, ([id], b) => editDimension(id, () =>
      storeDimension(db, id, b, { day: today(), kind: 'manual', title: '手动微调了内容' }))],
    ['POST', /^\/api\/me\/dimensions\/([\w-]+)\/reset$/, ([id]) => editDimension(id, () => resetDimension(db, id, today()))],
    ['POST', /^\/api\/me\/dimensions\/([\w-]+)\/timeline\/([\w-]+)\/revoke$/, ([id, event]) =>
      editDimension(id, () => revokeEvent(db, id, event, today()))],
    ['PUT', /^\/api\/me\/conditions$/, (_m, b) => {
      mutateMemory(meContext(), () => storeConditions(db, b));
      return meResult({ conditions: db.kvGet('me_conditions') });
    }],
    ['POST', /^\/api\/me\/dialog$/, async (_m, b) => meResult({ session: await dialog(meContext(), b) })],
    ['POST', /^\/api\/me\/dialog\/finish$/, async (_m, b) => meResult({ session: await finishDialog(meContext(), b) })],
    ['POST', /^\/api\/me\/dialog\/commit$/, async (_m, b) => meResult({ session: await commitDialog(meContext(), b) })],
    ['POST', /^\/api\/me\/dialog\/cancel$/, (_m, b) => meResult({ session: cancelDialog(meContext(), b) })],
    ['GET', /^\/api\/me\/calibration$/, () => ({ items: calibrationItems(meContext()) })],
    ['POST', /^\/api\/me\/calibration$/, (_m, b) => { saveCalibration(meContext(), b); return meResult(); }],
    ['POST', /^\/api\/me\/import$/, async (_m, b) => meResult({ session: await importDialog(meContext(), b) })],
    ['POST', /^\/api\/me\/portrait$/, async () => meResult({ portrait: await writePortrait(meContext()) })],
    ['POST', /^\/api\/(?:me\/discoveries|learn)\/summarize$/, async () => meResult({ proposals: await summarize(meContext()) })],
    ['POST', /^\/api\/(?:me\/discoveries|learn)\/([\w-]+)\/(confirm|dismiss)$/, ([id, action]) => {
      resolveDiscovery(meContext(), id, action);
      return meResult();
    }],

    ['POST', /^\/api\/sources\/preview$/, (_m, body) => preview(body.text, () => previewSource(body.text, poolCtx()))],
    ['POST', /^\/api\/sources$/, (_m, body) => preview(body.text, async () => ({ ...await addSource(body, poolCtx()), ...state() }))],
    ['POST', /^\/api\/source-requests\/([\w-]+)\/withdraw$/, ([id]) => { withdrawRequest(db, id); return state(); }],
    ['POST', /^\/api\/admin\/source-requests\/([\w-]+)\/approve$/, ([id]) => { admin(); approveRequest(db, id, { user, config }); return state(); }],
    ['POST', /^\/api\/admin\/source-requests\/([\w-]+)\/reject$/, ([id], body) => { admin(); rejectRequest(db, id, { user }, body.reason); return state(); }],
    ['GET', /^\/api\/wechat-catalog$/, () => listCatalog(db)],
    ['POST', /^\/api\/admin\/wechat-catalog\/toggle$/, (_m, body) => {
      admin();
      if (body.enabled !== undefined && typeof body.enabled !== 'boolean') throw new UserError('enabled 必须是布尔值');
      const enabled = toggleCatalog(db, String(body.name || ''), { user, enabled: body.enabled });
      const snapshot = state();
      return { ...snapshot, enabled, catalog: listCatalog(db), state: snapshot };
    }],
    ['POST', /^\/api\/admin\/bridges\/x\/test$/, async () => { admin(); return { bridge: await testXBridge(db, sourceCtx), ...state() }; }],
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
      if (!isAdmin(user)) {
        const feeds = [];
        const invalid = [];
        for (const f of found) {
          try {
            const s = sourceFromText(clip(f.xmlUrl, 300));
            if (s.kind !== 'rss') throw new UserError('不是订阅地址');
            feeds.push({ ...f, config: s.config });
          } catch (err) {
            invalid.push({ url: clip(f.xmlUrl, 200), reason: err instanceof UserError ? err.message : '无法识别' });
          }
        }
        return { ...requestMany(db, feeds), invalid, requested: true, state: state() };
      }
      let added = 0;
      let skipped = 0;
      const invalid = [];
      db.tx(() => {
        const known = new Set(db.all("SELECT config FROM sources WHERE owner_user_id IS NULL AND builtin=1 AND kind='rss'")
          .map((r) => sourceKey('rss', JSON.parse(r.config))));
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
          const key = sourceKey('rss', s.config);
          if (known.has(key)) { skipped += 1; continue; }
          known.add(key);
          db.run(
            `INSERT INTO sources (id, kind, name, descr, config, enabled, builtin, created_at, owner_user_id, origin, added_by)
              VALUES (?, ?, ?, ?, ?, 1, 1, ?, NULL, 'admin', $user)`,
            `p-${crypto.randomUUID()}`, s.kind, clip(f.title, 60) || s.name, '从 OPML 导入的订阅', JSON.stringify(s.config), nowIso(),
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
      if (!isAdmin(user) && s.owner_user_id !== user.id) throw new UserError('公共信号源由站点每天自动检查', 403);
      const source = { ...s, config: JSON.parse(s.config) };
      if (!sourceRunnable(source, config)) {
        throw new UserError('这个信号源暂不支持在线抓取测试', 409);
      }
      const target = source.kind === 'x-account' ? sourceWebsite(source, source.config) || source.config.handle
        : source.kind === 'rss' ? sourceFeedUrl(source.config)
        : source.config.feedUrl || source.config.articleUrl || sourceWebsite(source, source.config) || source.id;
      return preview(target, async () => {
        const started = Date.now();
        try {
          const items = await SOURCE_KINDS[s.kind](source, {
            ...sourceCtx, sinceIso: new Date(started - 86400000).toISOString(), maxPages: 1,
          });
          if (s.owner_user_id) recordSourceSuccess(db, s);
          return { ok: true, count: items.length, ms: Date.now() - started, state: state() };
        } catch (err) {
          const msg = clip(err?.message || String(err), 160);
          if (s.owner_user_id) recordSourceFailure(db, s, msg);
          return { ok: false, error: msg, ms: Date.now() - started, state: state() };
        }
      });
    }],
    ['DELETE', /^\/api\/sources\/([\w-]+)$/, ([id]) => {
      const deleted = db.run('DELETE FROM sources WHERE id=? AND builtin=0 AND owner_user_id=$user', id);
      if (!deleted.changes) {
        if (!isAdmin(user)) throw new UserError('没有可删除的信号源', 404);
        removePublic(db, id);
      }
      return state();
    }],

    ['POST', /^\/api\/drops\/read$/, async (_m, body) => readDrop(body.url, poolCtx())],
    ['POST', /^\/api\/drops\/glance$/, async (_m, body) => glanceDrop(body.url, { db, user, llm: logged, day: today(), profile: getProfile(db, config) })],
    ['POST', /^\/api\/drops$/, async (_m, body) => { await submitDrop(body, poolCtx()); return state(); }],

    ['PUT', /^\/api\/profile$/, (_m, body) => {
      ensureMe(db, config, today());
      const before = lensInputs(db);
      saveProfile(db, config, body, today());
      refreshChangedLenses(meContext(), before);
      return state();
    }],
    // 丢一段话，让模型起草档案。只返回草稿，不落库，由用户逐项确认。
    ['POST', /^\/api\/profile\/draft$/, async (_m, body) => {
      const text = clip(String(body.text || ''), 6000);
      if (text.length < 10) throw new UserError('多写几句，它才整理得出来');
      try {
        const out = await logged.json({ day: today(), step: 'profile-draft', maxTokens: 1800, model: config.llm.translateModel, effort: 'low', system: DRAFT_PROMPT, user: text, schema: ProfileDraft });
        const draft = cleanProfile(out.data, getProfile(db, config));
        const clauses = text.split(/[。；！；!?！？\n]/u);
        for (const [key, field] of [['hours', '每周小时'], ['budget', '每月元']]) {
          const value = out.data[key];
          draft[key] = value != null && clauses.some(quote => {
            try { return numericValue(field, String(value), quote) === String(value); } catch { return false; }
          }) ? value : null;
        }
        return { draft, questions: out.data.questions.slice(0, 3) };
      } catch (err) {
        if (err instanceof LlmPending) throw new UserError('还没接模型，这一步先手动填', 503);
        throw err;
      }
    }],

    ['GET', /^\/api\/model-config$/, () => publicConnections(config)],
    ['GET', /^\/api\/model-config\/usage$/, () => modelUsage(db, today(), config.tz)],
    ['POST', /^\/api\/model-config\/connect$/, async (_m, body) => {
      const result = await connect(config, body, ctx.llmDeps);
      if (!result.ok) return result;
      return { ...result, ...changed() };
    }],
    ['POST', /^\/api\/model-config\/connections\/([\w-]+)\/check$/, async ([id]) => {
      const result = await checkConnection(config, id, ctx.llmDeps);
      // 检查结果会改变哪些工作可用，首页的「没连模型」提示要跟着变。
      return { ...result, ...changed() };
    }],
    ['PATCH', /^\/api\/model-config\/connections\/([\w-]+)$/, ([id], body) => {
      patchConnection(config, id, body);
      return changed();
    }],
    ['DELETE', /^\/api\/model-config\/connections\/([\w-]+)$/, ([id]) => {
      removeConnection(config, id);
      return changed();
    }],
    ['PUT', /^\/api\/model-config\/routing$/, (_m, body) => {
      setRouting(config, body);
      return changed();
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
        const out = await logged.json({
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

    // 手动写卡只读已完成的公共快照。
    ['POST', /^\/api\/run$/, async () => {
      if (config.allowRemote && !isAdmin(user)) throw new UserError('今天的卡会在你设定的写卡时间自动生成', 403);
      const run = await runDailyForUser({ db, config, user, llm, day: today(), ctx });
      const notice = run.stats.sift?.reason;
      return { ...state(), ...(notice && { notice }) };
    }],

    ['POST', /^\/api\/push\/test$/, async () => {
      if (!config.pushEnabled) throw new UserError('推送通知已下线', 410);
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
