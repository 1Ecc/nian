import { DAILY_LIMIT_NOTE, DailyTokenLimit } from '../llm/budget.js';
import { ensureMe } from '../me.js';
// 日批：刷 → 筛 → 译。每天跑一次，可以从中断的地方接着跑。
import { visibleItems, visibleShifts, saveRescue } from '../visibility.js';
import { userModels } from '../user-context.js';
import { UserError } from '../follow.js';
import { LlmPending, MODEL_REQUIRED } from '../llm/index.js';
import { withCallLog } from '../llm/calls.js';
import { randomUUID } from 'node:crypto';
import { clip, isPublicHttpUrl, nowIso } from '../util.js';
import { profileReady, getProfile } from '../profile.js';
import { refreshPortraitAfterWriting } from '../me-portrait.js';
import { learnAfterWriting } from '../discoveries.js';
import { DEFAULT_SOURCES, SOURCE_KINDS, sourceContext } from './sources.js';
import { dropArticle, readFull } from '../readers/full.js';
import { recordSourceFailure, recordSourceSuccess } from './source-health.js';
import { addUsage, pendingSiftScopes, siftDay } from './sift.js';
import { translateDay } from './translate.js';
import { syncCatalog } from './wechat-catalog.js';

export function seedSources(db) {
  for (const s of DEFAULT_SOURCES) {
    db.run(
      'INSERT OR IGNORE INTO sources (id, kind, name, descr, config, enabled, builtin, created_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?)',
      s.id, s.kind, s.name, s.descr, JSON.stringify(s.config), nowIso(),
    );
  }
}

const getRun = (db, day) => {
  const row = db.get('SELECT * FROM user_runs WHERE user_id = $user AND day = ?', day);
  return row ? { ...row, stats: JSON.parse(row.stats) } : null;
};

function saveRun(db, run) {
  db.run(
    `INSERT INTO user_runs (user_id, day, stage, started_at, finished_at, stats, note, error) VALUES ($user,?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id,day) DO UPDATE SET stage = excluded.stage, started_at = excluded.started_at, finished_at = excluded.finished_at,
       stats = excluded.stats, note = excluded.note, error = excluded.error`,
    run.day, run.stage, run.started_at, run.finished_at ?? null, JSON.stringify(run.stats), run.note || '', run.error ?? null,
  );
}

const DROP_SUMMARY = 1500;

function insertItem(db, day, sourceId, it, ownerId, rescued = false, summaryMax = 1200) {
  const id = `${sourceId}:${it.extId}`;
  const now = nowIso();
  const { changes } = db.run(`INSERT OR IGNORE INTO items
    (id,source_id,url,title,summary,author,published_at,fetched_at,day,score,owner_user_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  id, sourceId, it.url || '', clip(it.title, 300), clip(it.summary, summaryMax), it.author || '',
  it.publishedAt, now, day, it.score ?? null, ownerId);
  if (rescued) saveRescue(db, id, true, now);
  return Number(changes);
}

async function fetchSources({ db, day, sinceIso, ctx, sources }) {
  const bySource = {};
  const results = await Promise.allSettled(sources.map(async s => SOURCE_KINDS[s.kind](
    { ...s, config: JSON.parse(s.config) }, { ...ctx, sinceIso })));
  results.forEach((result, i) => {
    const s = sources[i];
    if (result.status === 'rejected') {
      const msg = clip(result.reason?.message || String(result.reason), 160);
      bySource[s.id] = { fetched: 0, fresh: 0, error: msg };
      recordSourceFailure(db, s, msg);
      return;
    }
    let fresh = 0;
    db.tx(() => {
      if (!db.get('SELECT 1 FROM sources WHERE id=? AND owner_user_id IS ?', s.id, s.owner_user_id)) return;
      for (const it of result.value) {
        if (it.title && it.extId) fresh += insertItem(db, day, s.id, it, s.owner_user_id);
      }
      recordSourceSuccess(db, s);
      if (result.value.stats) db.run('UPDATE sources SET fetch_stats=? WHERE id=? AND owner_user_id IS ?', JSON.stringify(result.value.stats), s.id, s.owner_user_id);
    });
    bySource[s.id] = { fetched: result.value.stats?.got ?? result.value.length, fresh };
  });
  return bySource;
}

/** 同一轮里 X 源全部失败，记为桥中断；任何一个成功就恢复。界面据此提示「X 今天抓不到」。 */
export function recordXBridge(system, sources, bySource, now = nowIso()) {
  const xs = sources.filter(s => s.kind === 'x-account' && bySource[s.id]);
  if (!xs.length) return;
  const prior = system.kvGet('bridge:x', { ok: true });
  const failed = xs.filter(s => bySource[s.id].error);
  if (failed.length === xs.length) {
    system.kvSet('bridge:x', { ok: false, since: prior.ok === false ? prior.since : now, error: bySource[failed[0].id].error, checkedAt: now });
  } else {
    system.kvSet('bridge:x', { ok: true, since: null, error: '', checkedAt: now });
  }
}

const supported = sources => sources.filter(s => Object.hasOwn(SOURCE_KINDS, s.kind));
const sharedRunning = new WeakMap();

// 公共抓取不执行模型，也不写个人的日批。重试只抓失败或当天新增启用的源。
export async function fetchSharedSources({ db, day, ctx = {}, backfill = false, platform = false }) {
  const system = db.systemDb();
  const key = `shared:${day}`;
  const current = sharedRunning.get(db.raw);
  if (current) {
    await current;
    return fetchSharedSources({ db, day, ctx, backfill, platform });
  }
  const work = withLease(system, `${key}:lock`, async () => {
    seedSources(system);
    const sources = supported(system.all(`SELECT s.* FROM sources s WHERE s.owner_user_id IS NULL AND s.builtin=1
      AND (s.enabled=1 ${platform ? '' : `OR EXISTS (SELECT 1 FROM user_source_prefs p JOIN users u ON u.id=p.user_id
        WHERE p.source_id=s.id AND p.enabled=1 AND u.disabled=0)`})`));
    const saved = system.kvGet(key, {});
    const bySource = saved.bySource ?? {};
    const backfilled = new Set(saved.backfilled ?? []);
    const pending = sources.filter(s => !bySource[s.id] || bySource[s.id].error || (backfill && !backfilled.has(s.id)));
    // 公众号目录每天同步一次，不挡抓取（测试注入 fetchImpl 时不同步）。
    if (!ctx.fetchImpl) syncCatalog(system, { day, allowFakeIp: Boolean(ctx.allowFakeIp) }).catch(() => {});
    if (pending.length) {
      const sinceIso = new Date(Date.now() - (backfill ? 7 : 1) * 86400000).toISOString();
      const latest = await fetchSources({ db: system, day, sinceIso, ctx: { ...ctx, backfill }, sources: pending });
      Object.assign(bySource, latest);
      if (pending.some((s) => s.kind === 'x-account')) recordXBridge(system, sources, bySource);
      for (const [id, result] of Object.entries(latest)) {
        if (backfill && !result.error) backfilled.add(id);
      }
      system.kvSet(key, { bySource, backfilled: [...backfilled] });
    }
    return Object.fromEntries(sources.map(s => [s.id, bySource[s.id]]));
  }).finally(() => sharedRunning.delete(db.raw));
  sharedRunning.set(db.raw, work);
  return work;
}

/** 用户丢进来的东西：提交时已读过的直接用存下的全文；没读过的链接只替站长读（成员的链接读取在灰度中）。 */
async function ingestDrops({ db, config, day, ctx }) {
  const drops = db.all(`SELECT * FROM drops WHERE user_id = $user AND status = 'new'`);
  const canRead = db.user?.role === 'owner';
  for (const d of drops) {
    const url = d.text.match(/https?:\/\/[^\s"'<>）)]+/i)?.[0] || '';
    let article = null;
    try { article = d.article ? JSON.parse(d.article) : null; } catch { article = null; }
    if (!article && url && canRead && isPublicHttpUrl(url)) {
      try {
        article = dropArticle(await readFull(url, { config, fetchImpl: ctx.fetchImpl }));
      } catch { /* 读不到正文就只用用户贴的文字 */ }
    }
    const title = clip(article?.title || d.text.replace(url, '').trim() || url, 100);
    const author = article?.author || '你丢的';
    const summary = article?.text
      ? `${article.author ? '（你丢的）' : ''}${clip(d.text, 190)}\n${clip(article.text, DROP_SUMMARY)}`
      : d.text;
    db.tx(() => {
      if (!db.get("SELECT id FROM drops WHERE user_id = $user AND id=? AND status='new'", d.id)) return;
      const id = `drop:${d.id}`;
      const added = insertItem(db, day, 'drop', {
        extId: d.id, url: article?.url || url, title, summary, author, publishedAt: article?.publishedAt || d.created_at, score: null,
      }, db.userId, true, DROP_SUMMARY + 200);
      // 通用入库会压平空白。投喂保留用户原话与网页正文之间的换行。
      if (added && article?.text) db.run('UPDATE items SET summary=? WHERE id=? AND owner_user_id=$user', summary, id);
      db.run("UPDATE drops SET status='queued',item_id=?,article=? WHERE user_id = $user AND id=?", id, article ? JSON.stringify(article) : null, d.id);
    });
  }
  return drops.length;
}

/** 日批结束后，把结论写回用户丢的每一条。 */
function settleDrops(db) {
  for (const d of db.all(`SELECT d.id, i.fate, i.fate_reason, i.shift_id FROM drops d JOIN ${visibleItems} i ON i.id = d.item_id WHERE d.user_id = $user AND d.status = 'queued'`)) {
    let status;
    if (d.fate === 'shift') {
      const s = db.get(`SELECT stage,fate,fate_reason,card_id FROM ${visibleShifts} WHERE id=?`, d.shift_id);
      if (s?.fate === 'card') {
        const card = db.get('SELECT body FROM cards WHERE user_id=$user AND id=?', s.card_id);
        if (!card) continue;
        status = `读完了，写成了一张卡：《${JSON.parse(card.body).title}》`;
      }
      else if (s?.stage === 'emerging') status = '读完了，已记为预告，等更多依据。';
      else if (s?.fate === 'skipped') status = `读完了，没有写成卡：${s.fate_reason}`;
      else continue;
    } else if (d.fate === 'new') {
      continue;
    } else {
      status = `读完了，没有写成卡：${d.fate_reason || '和你能做的事关系不大'}`;
    }
    db.run('UPDATE drops SET status = ? WHERE user_id = $user AND id = ?', status, d.id);
  }
}

/** 同一个账号的手动触发和调度共享日租约，不占用其他账号的模型连接。 */
export function runDailyForUser({ user, db, config, llm, ...options }) {
  if (!user) throw new TypeError('缺少用户上下文');
  const active = db.get('SELECT id,role FROM users WHERE id=? AND disabled=0', user.id);
  if (!active) throw new UserError('请先登录', 401);
  const current = { ...user, role: active.role };
  if (options.publicSnapshot && (user.role !== active.role || llm?.userId !== current.id)) {
    throw new UserError('账号状态已变化，请刷新后再试', 409);
  }
  const models = llm?.userId === current.id && user.role === active.role
    ? llm : userModels(config, llm, options.ctx?.llmDeps).forUser(current);
  return runDaily({ ...options, db: db.forUser(current), config: { ...config, user: current }, llm: models });
}

export function runDaily(options) {
  const { db, day } = options;
  let users = running.get(db.raw);
  if (!users) {
    users = new Map();
    running.set(db.raw, users);
  }
  const current = users.get(db.userId);
  if (current) {
    if (current.day === day && !options.force && !options.backfill) return current.promise;
    return current.promise.then(() => runDaily(options));
  }
  const key = `run_lock:${day}`;
  const member = (db.user?.role ?? db.get('SELECT role FROM users WHERE id=$user')?.role) === 'member';
  const promise = withLease(db, key, () => {
    options.onAcquired?.();
    return executeDaily({ ...options, member });
  }).then(result => result ?? {
    ...(getRun(db, day) ?? { day, stage: member ? 'reading' : 'fetching', stats: {}, note: '当天日批正在运行' }),
    locked: true,
  }).finally(() => users.delete(db.userId));
  users.set(db.userId, { day, promise });
  return promise;
}

const running = new WeakMap();
const LEASE_MS = 20 * 60 * 1000;
const heldLeases = new Set();

function releaseLease(lease) {
  if (!heldLeases.has(lease)) return;
  const { db, key, owner, heartbeat } = lease;
  clearInterval(heartbeat);
  db.tx(() => {
    if (db.kvGet(key)?.owner === owner) db.kvDelete(key);
  });
  heldLeases.delete(lease);
}

export function releaseHeldLeases() {
  const errors = [];
  for (const lease of heldLeases) {
    try {
      releaseLease(lease);
    } catch (err) {
      errors.push(err);
    }
  }
  if (errors.length) throw new AggregateError(errors, '释放日批或共享抓取租约失败');
}

export async function withLease(db, key, action) {
  const owner = randomUUID();
  const update = () => db.kvSet(key, { owner, expiresAt: Date.now() + LEASE_MS });
  const acquired = db.tx(() => {
    if (db.kvGet(key)?.expiresAt > Date.now()) return false;
    update();
    return true;
  });
  if (!acquired) return null;
  const heartbeat = setInterval(() => {
    db.tx(() => {
      if (db.kvGet(key)?.owner === owner) update();
    });
  }, LEASE_MS / 4);
  heartbeat.unref();
  const lease = { db, key, owner, heartbeat };
  heldLeases.add(lease);
  try {
    return await action();
  } finally {
    releaseLease(lease);
  }
}

// 调用方持有事务，确保校验和清理期间无法写入新的拍板。
function resetDay(db, day) {
  const decided = db.get(`SELECT 1 FROM decisions d JOIN cards c ON c.id=d.card_id AND c.user_id=d.user_id
    WHERE d.user_id=$user AND c.day=? LIMIT 1`, day);
  const referenced = db.get(`SELECT 1 FROM ${visibleShifts} s WHERE
    (s.day=? AND (s.sent_to_wait_id IS NOT NULL OR s.prioritized=1))
    OR (s.owner_user_id=$user AND EXISTS (SELECT 1 FROM shift_history h WHERE h.shift_id=s.id AND (s.day=? OR h.day=?)))
    OR EXISTS (SELECT 1 FROM cards c WHERE c.user_id=$user AND c.shift_id=s.id AND c.day<>s.day AND (s.day=? OR c.day=?)) LIMIT 1`,
  day, day, day, day, day);
  if (referenced) throw new Error(`${day} 的变化已有跨日记录或用户标记，不能清空重跑`);
  if (decided) throw new Error(`${day} 已经拍过板，不能重跑`);
  const dayCards = 'SELECT id FROM cards WHERE user_id=$user AND day=?';
  db.run(`UPDATE waits SET awakened_card_id=NULL WHERE user_id=$user AND awakened_card_id IN (${dayCards})`, day);
  db.run(`DELETE FROM card_chats WHERE user_id=$user AND card_id IN (${dayCards})`, day);
  db.run(`DELETE FROM user_shift_states WHERE user_id=$user
    AND (card_id IN (${dayCards}) OR shift_id IN (SELECT id FROM ${visibleShifts} WHERE day=?))`, day, day);
  db.run('DELETE FROM cards WHERE user_id=$user AND day=?', day);
  db.run(`DELETE FROM user_item_states WHERE user_id=$user AND
    (item_id IN (SELECT id FROM items WHERE day=?) OR shift_id IN (SELECT id FROM shifts WHERE owner_user_id=$user AND day=?))`, day, day);
  db.run('DELETE FROM shifts WHERE owner_user_id=$user AND day=?', day);
  db.kvDelete(`empty:${day}`);
  db.kvDelete(`near:${day}`);
}

export const PUBLIC_PENDING_NOTE = '今天的公共信号还没准备好，这次先处理你的私人信号';
const SIFT_RETRY_NOTE = '已补筛并保存，今天的卡片没有重写';

function updateSiftNote(run, finishedNote = '') {
  const remaining = Object.values(run.stats.siftRetry ?? {}).reduce((n, retry) => n + retry.failedIds.length, 0);
  if (remaining) {
    run.stats.partial = true;
    run.note = `有 ${remaining} 条今天没筛完，稍后会自动再试`;
  } else {
    delete run.stats.partial;
    delete run.stats.siftRetry;
    run.note = finishedNote || run.stats.sift?.reason || '';
  }
}

async function siftPrivate({ db, llm, config, day, run, retryIds }) {
  let settleFailed;
  try {
    await siftDay({
      db, llm, config, day, scope: 'private', retryIds,
      onAllFailed: settle => { settleFailed = settle; },
      progress: run.stats.siftProgress?.private,
      onProgress: (progress) => {
        const siftProgress = { private: progress };
        saveRun(db, { ...run, stats: { ...run.stats, siftProgress } });
        run.stats.siftProgress = siftProgress;
      },
      onComplete: (stats, retry) => {
        const previous = run.stats.siftPrivate;
        const nextStats = { ...run.stats, siftPrivate: stats, siftRetry: retry ? { private: retry } : {} };
        if (retryIds && previous) {
          nextStats.siftPrivate = { ...previous, unsifted: stats.unsifted, model: stats.model || previous.model,
            usage: addUsage(previous.usage, stats.usage) };
          for (const count of ['shifts', 'inShifts', 'offtopic', 'batches', 'splits', 'dropped']) {
            nextStats.siftPrivate[count] = (previous[count] ?? 0) + stats[count];
          }
          settleDrops(db);
        }
        delete nextStats.siftProgress;
        const next = { ...run, stats: nextStats };
        updateSiftNote(next, retryIds ? SIFT_RETRY_NOTE : '');
        saveRun(db, next);
        Object.assign(run, next);
      },
    });
  } catch (error) {
    if (!settleFailed) throw error;
    return { error, settle: settleFailed };
  }
  return null;
}

async function retrySift({ db, llm, config, day, run }) {
  delete run.stats.pending;
  const retry = run.stats.siftRetry ?? {};
  const scopes = pendingSiftScopes(db, day, Object.values(retry).flatMap(({ failedIds }) => failedIds));
  // 撤销捞回的公共条目回到公共待筛池。
  const retryIds = [...scopes].filter(([, scope]) => scope === 'private').map(([id]) => id);
  if (run.stats.siftPrivate) {
    run.stats.siftPrivate.candidates += retryIds.length - (retry.private?.failedIds.length ?? 0);
    run.stats.siftPrivate.unsifted = retryIds.length;
  }
  run.stats.siftRetry = retryIds.length ? { private: { failedIds: retryIds } } : {};
  if (retryIds.length) {
    try {
      const failed = await siftPrivate({ db, llm, config, day, run, retryIds });
      failed?.settle();
    } catch (err) {
      if (err instanceof LlmPending) {
        run.stats.pending = err.detail;
      } else {
        throw err;
      }
    }
  }
  updateSiftNote(run, SIFT_RETRY_NOTE);
  saveRun(db, run);
  return run;
}

async function executeDaily({ db, config, llm, day, ctx = {}, force = false, backfill = false, shared, publicSnapshot, retryEmpty, member, log }) {
  if (!publicSnapshot) seedSources(db);
  const needsBackfill = !publicSnapshot && db.kvGet('needs_backfill') === true;
  let run = getRun(db, day);
  const snapshot = publicSnapshot ?? db.systemDb().kvGet(`public_sift:${day}`);
  const publicReady = Boolean(snapshot?.ready && !snapshot.degraded);
  const refreshPublic = publicReady && run?.stats.sift?.publicPending === true;
  const backfillRequested = backfill || needsBackfill;
  const retryingSift = !retryEmpty && (run?.stage === 'done' || (run?.stage === 'awaiting-public' && run.stats.translate))
    && !force && !backfillRequested;
  if (retryingSift && !refreshPublic && !run.stats.partial) return run;
  // 首轮代付的模型适配器自己记账（scope=first-round），这里不再重复记一次。
  if (!publicSnapshot) llm = withCallLog(llm, db, config);
  const initialStage = member ? 'reading' : 'fetching';
  if (!run || force) {
    const last = db.get(`SELECT started_at FROM user_runs WHERE user_id = $user AND day < ? AND stage != 'failed' ORDER BY day DESC LIMIT 1`, day);
    const floor = Date.now() - 48 * 3600 * 1000;
    const since = last ? Math.max(Date.parse(last.started_at), floor) : Date.now() - 24 * 3600 * 1000;
    const next = { day, stage: initialStage, started_at: nowIso(), stats: { since: new Date(since).toISOString() }, note: '', error: null };
    if (run && force) db.tx(() => {
      resetDay(db, day);
      saveRun(db, next);
    });
    run = next;
  }
  run.error = null;
  if (!retryingSift) run.note = '';

  const effectiveCtx = sourceContext(config, ctx);
  const setStage = stage => {
    run.stage = stage;
    run.finished_at = null;
    saveRun(db, run);
  };
  let wroteWithOwnModel = false;
  let finishedPrivateWriting = false;
  try {
    if (!retryingSift && backfillRequested && (!run.stats.backfill || (run.stage === 'done' && run.stats.fetched))) {
      run.stats = { since: new Date(Date.now() - 7 * 86400000).toISOString(), backfill: true };
      run.finished_at = null;
    }
    if (retryEmpty) {
      delete run.stats.translate;
      run.finished_at = null;
    }
    if (member && (!retryingSift || refreshPublic)) setStage('reading');
    run.stats.sift = { ...(snapshot?.ready ? snapshot.stats : {}), shared: true, usage: null,
      ...(!publicReady && { publicPending: true, reason: snapshot?.degraded ? snapshot.reason : PUBLIC_PENDING_NOTE }),
      ...(publicReady && snapshot.reason && { reason: snapshot.reason }) };
    delete run.stats.siftProgress?.public;
    const publicResults = snapshot?.ready ? snapshot.bySource ?? {} : shared ?? {};
    if (retryingSift) {
      if (!refreshPublic) {
        run.stage = 'done';
        return await retrySift({ db, llm, config, day, run });
      }
      if (!member) run.stage = 'done';
      if (run.stats.partial) await retrySift({ db, llm, config, day, run });
      delete run.stats.translate;
    }
    if (!run.stats.fetched) {
      if (!member) setStage('fetching');
      const custom = supported(db.all('SELECT * FROM sources WHERE owner_user_id=$user AND enabled=1'));
      const privateResults = await fetchSources({
        db, day, sinceIso: run.stats.since, ctx: { ...effectiveCtx, backfill: run.stats.backfill === true }, sources: custom,
      });
      const disabledSources = new Set(db.all('SELECT source_id FROM user_source_prefs WHERE user_id=$user AND enabled=0').map(s => s.source_id));
      run.stats.bySource = { ...Object.fromEntries(Object.entries(publicResults).filter(([id]) => !disabledSources.has(id))), ...privateResults };
      const sources = Object.values(run.stats.bySource);
      run.stats.runnableSources = sources.length;
      run.stats.failedSources = sources.filter(source => source.error).length;
      run.stats.drops = await ingestDrops({ db, config, day, ctx: effectiveCtx });
      run.stats.scanned = db.get(`SELECT COUNT(*) AS n FROM ${visibleItems} WHERE day=?`, day).n;
      const allFailed = run.stats.runnableSources > 0 && run.stats.failedSources === run.stats.runnableSources;
      if (allFailed && !run.stats.drops && !run.stats.scanned) throw new Error('所有信号源抓取失败');
      db.tx(() => {
        run.stats.fetched = true;
        run.stage = member ? 'reading' : 'sifting';
        saveRun(db, run);
        if (needsBackfill && run.stats.backfill && !allFailed) db.kvDelete('needs_backfill');
      });
    }
    if (!run.stats.siftPrivate) {
      if (!member) setStage('sifting');
      const failed = await siftPrivate({ db, llm, config, day, run });
      if (failed) {
        if (!publicReady || !(snapshot.stats?.shifts > 0)) throw failed.error;
        failed.settle();
      }
    }
    if (llm.name === 'none') throw new LlmPending(MODEL_REQUIRED, { missing: 'provider' });
    if (!run.stats.translate) {
      if (!member) setStage('translating');
      delete run.stats.emptyReason;
      ensureMe(db, config, day);
      if (!profileReady(getProfile(db, config, day))) {
        throw new LlmPending('档案还没建好，先不写卡', { missing: 'profile' });
      }
      run.stats.translate = await translateDay({ db, llm, config, day, includePublic: publicReady, retryEmpty,
        onStage: member ? setStage : undefined });
      wroteWithOwnModel = !publicSnapshot && llm.live && Boolean(run.stats.translate.model);
      finishedPrivateWriting = !publicSnapshot && llm.live;
    }
    settleDrops(db);
    delete run.stats.pending;
    delete run.stats.siftProgress;
    run.stage = 'done';
    updateSiftNote(run);
    run.finished_at = nowIso();
  } catch (err) {
    if (err instanceof DailyTokenLimit) {
      db.kvSet(`empty:${day}`, DAILY_LIMIT_NOTE);
      run.stage = 'done';
      run.note = DAILY_LIMIT_NOTE;
      run.stats.emptyReason = 'daily_token_limit';
      run.finished_at = nowIso();
      delete run.stats.pending;
    } else if (publicSnapshot && llm.limited) {
      run.stage = 'done';
      run.note = err.message;
      run.stats.emptyReason = 'daily_token_limit';
      run.finished_at = nowIso();
      delete run.stats.pending;
    } else if (err instanceof LlmPending) {
      run.stage = member || llm.name === 'none' ? 'wait_model' : 'awaiting-llm';
      run.note = err.message;
      run.stats.pending = err.detail;
    } else {
      run.stage = 'failed';
      run.finished_at = nowIso();
      run.error = clip(err.message || String(err), 300);
    }
  }
  saveRun(db, run);
  if (run.stage === 'done' && finishedPrivateWriting) await learnAfterWriting({ db, config, llm, day, log });
  if (run.stage === 'done' && wroteWithOwnModel) await refreshPortraitAfterWriting({ db, config, llm, day, log });
  return run;
}

export { getRun };
