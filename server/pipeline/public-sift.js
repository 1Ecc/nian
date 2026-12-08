import { maintainDb } from '../db.js';
import { createPublicLlm, LlmError } from '../llm/index.js';
import { withCallLog } from '../llm/calls.js';
import { readPublicLlmKey } from '../secrets.js';
import { fetchSharedSources, withLease } from './run.js';
import { siftDay } from './sift.js';
import { sourceContext } from './sources.js';

const RETRY_GAP_MS = 10 * 60_000;
const MAX_ATTEMPTS = 3;
const BUDGET_NOTE = '公共筛选已达到今日 token 预算，剩余条目留待次日';
const DEGRADED_NOTE = '公共筛选今天多次失败，先用私人信号写卡，剩余条目次日续筛';
const running = new WeakMap();

export function publicSiftConfigured(config, ctx = {}) {
  return Boolean(ctx.publicLlm || readPublicLlmKey(config));
}

function usedTokens(db, day) {
  return db.get(`SELECT COALESCE(SUM(COALESCE(input,0)+COALESCE(output,0)),0) AS tokens
    FROM llm_calls WHERE user_id=$user AND day=?`, day).tokens;
}

function withDailyBudget(llm, db, day, limit) {
  const active = new Set();
  let reserved = 0;
  return {
    async json(req) {
      // 并发请求先预留开销。接近上限时，等账单入库再决定是否发送下一批。
      const estimate = (req.maxTokens ?? 16000) + Buffer.byteLength(req.system + req.user);
      for (;;) {
        const remaining = limit - usedTokens(db, day);
        if (remaining <= 0) throw new LlmError(BUDGET_NOTE, { code: 'public_budget' });
        if (!active.size || reserved + estimate <= remaining) break;
        await Promise.race(active);
      }
      const { promise, resolve } = Promise.withResolvers();
      active.add(promise);
      reserved += estimate;
      try {
        return await llm.json({ ...req, scope: 'public' });
      } finally {
        reserved -= estimate;
        active.delete(promise);
        resolve();
      }
    },
  };
}

function previousFailures(db, key) {
  return db.all(`SELECT DISTINCT r.value AS id FROM kv p
    JOIN json_each(p.v,'$.retry.failedIds') r
    JOIN items i ON i.id=r.value AND i.public_fate IS NULL
    WHERE p.k>='public_sift:' AND p.k<?
      AND NOT EXISTS (SELECT 1 FROM kv lease WHERE lease.k='public:'||substr(p.k,13)
        AND json_extract(lease.v,'$.expiresAt')>?)`, key, Date.now()).map(row => row.id);
}

function combineStats(previous, stats) {
  if (!previous) return { ...stats, usage: null };
  const total = { ...previous, unsifted: stats.unsifted, model: stats.model || previous.model };
  for (const count of ['shifts', 'inShifts', 'offtopic', 'batches', 'splits', 'dropped']) {
    total[count] += stats[count];
  }
  return total;
}

async function siftWithState({ db, config, day, llm, dailyTokens, state }) {
  const key = `public_sift:${day}`;
  const bySource = state.bySource;
  const carryIds = state.retry ? undefined : state.progress?.carryIds ?? previousFailures(db, key);
  let settleFailed;
  try {
    await siftDay({
      db, llm, config, day, platform: true, carryIds,
      retryIds: state.retry?.failedIds, progress: state.progress,
      onProgress(progress) {
        state = { ...state, progress: { ...progress, carryIds } };
        db.kvSet(key, state);
      },
      onComplete(stats, retry) {
        const results = Object.values(bySource);
        const fetchFailed = results.length > 0 && results.every(source => source.error)
          && !stats.candidates && !stats.dup && !stats.weak && !state.stats?.candidates;
        const budget = Boolean(retry && usedTokens(db, day) >= dailyTokens);
        const { progress, ...next } = state;
        state = {
          ...next, bySource: fetchFailed ? undefined : bySource,
          stats: combineStats(state.stats, stats), retry, ready: budget || (!retry && !fetchFailed),
          reason: budget ? BUDGET_NOTE : fetchFailed ? '所有公共信号源抓取失败' : retry ? '有公共筛选批次失败，稍后重试' : '',
        };
        db.kvSet(key, state);
      },
      onAllFailed(settle) { settleFailed = settle; },
    });
  } catch (error) {
    if (!settleFailed) throw error;
    settleFailed();
  }
  return state;
}

async function settleEarlierCheckpoints(db, config, day, dailyTokens) {
  const interrupted = db.all(`SELECT k,substr(k,13) AS day FROM kv
    WHERE k>='public_sift:' AND k<? AND json_type(v,'$.progress')='object' ORDER BY k`, `public_sift:${day}`);
  // 昨日进程若在归并入库前退出，先兑现已保存的结果。缺失批交给今天的预算。
  const deferred = { async json() { throw new LlmError('公共筛选批次留待次日', { code: 'public_deferred' }); } };
  for (const previous of interrupted) {
    await withLease(db, `public:${previous.day}`, async () => {
      const state = db.kvGet(previous.k);
      if (state?.progress) {
        await siftWithState({ db, config, dailyTokens, day: previous.day, llm: deferred, state });
      }
    });
  }
}

/** 公共日批只读取公共原料与公共预告，筛选进度由系统账号持有。 */
export async function runPublicDay({ db, config, day, ctx = {}, scheduleAt }) {
  const system = db.systemDb();
  const key = `public_sift:${day}`;
  const current = system.kvGet(key);
  if (current?.ready) return current;
  const apiKey = ctx.publicLlm ? '' : readPublicLlmKey(config);
  if (!ctx.publicLlm && !apiKey) return null;
  const { baseUrl = 'https://api.deepseek.com', model = 'deepseek-flash', dailyTokens = 400000 } = config.publicLlm ?? {};
  let days = running.get(db.raw);
  if (!days) {
    days = new Map();
    running.set(db.raw, days);
  }
  if (days.has(day)) return days.get(day);
  const work = withLease(system, `public:${day}`, async () => {
    let state = system.kvGet(key, {});
    if (state.ready) return state;
    if (scheduleAt !== undefined) {
      const attempts = state.attempts ?? 0;
      if (attempts >= MAX_ATTEMPTS) {
        // 定时重试用完仍没完成：标为就绪（降级），各账号先用私人信号写卡，剩余条目次日续筛。
        if (!state.ready) {
          state = { ...state, ready: true, degraded: true, reason: DEGRADED_NOTE };
          system.kvSet(key, state);
        }
        return state;
      }
      if (scheduleAt - (state.at ?? -Infinity) < RETRY_GAP_MS) return state;
      state = { ...state, attempts: attempts + 1, at: scheduleAt };
      system.kvSet(key, state);
    }
    try {
      const siftConfig = { ...config, llm: { siftModel: model } };
      if (!state.progress && !state.retry) await settleEarlierCheckpoints(system, siftConfig, day, dailyTokens);
      // 断点已经保存时使用同一批抓取结果，确保指纹对应原候选集。
      const bySource = state.bySource ?? await fetchSharedSources({
        db: system, day, ctx: sourceContext(config, ctx), platform: true,
      });
      if (!bySource) return null;
      state = { ...state, bySource };
      system.kvSet(key, state);

      const adapter = ctx.publicLlm ?? createPublicLlm({ baseUrl, model, apiKey }, ctx.publicLlmDeps);
      const llm = withDailyBudget(withCallLog(adapter, system), system, day, dailyTokens);
      return await siftWithState({ db: system, config: siftConfig, day, llm, dailyTokens, state });
    } finally {
      maintainDb(system);
    }
  }).finally(() => days.delete(day));
  days.set(day, work);
  return work;
}
