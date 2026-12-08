// 定时：公共处理、个人写卡和推送各按自己的时刻启动。
import { getProfile } from './profile.js';
import { fetchSharedSources, getRun, runDailyForUser } from './pipeline/run.js';
import { publicSiftConfigured, runPublicDay } from './pipeline/public-sift.js';
import { morningPush } from './push.js';
import { preferences, publicAtOf } from './settings.js';
import { userContext, userModels } from './user-context.js';
import { dayOf, mapConcurrent, timeOf } from './util.js';

const RETRY_GAP_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const LATEST = '23:00';       // 过了这个点不再补跑，避免半夜推送

export function startScheduler({ db, config, llm, ctx = {}, log = () => {}, now = () => new Date(), intervalMs = 60000 }) {
  if (config.scheduler === false) return { tick: async () => {}, stop() {} };
  let busy = null;
  let publicJob;
  const models = userModels(config, llm, ctx.llmDeps);
  const attempts = new Map();
  const pushing = new Map();
  let attemptDay;

  function push(scope, day) {
    const id = scope.user.id;
    const current = pushing.get(id);
    if (current) return current.day === day ? current.promise : null;
    const promise = morningPush({ ...scope, day, fetchImpl: ctx.fetchImpl }).then(out => {
      if (out.results || out.skipped) log(`${day} 推送：${out.skipped || out.results.map(r => `${r.name}${r.ok ? '已发' : `失败（${r.error}）`}`).join('，')}`);
      return out;
    }).finally(() => pushing.delete(id));
    pushing.set(id, { day, promise });
    return promise;
  }

  async function tick() {
    try {
      const t = now();
      const day = dayOf(t, config.tz);
      const hhmm = timeOf(t, config.tz);
      if (hhmm >= LATEST) return;
      if (day !== attemptDay) {
        attemptDay = day;
        attempts.clear();
      }
      let platform = true;
      let publicWork;
      try {
        platform = publicSiftConfigured(config, ctx);
        if (platform && hhmm >= publicAtOf(config)) {
          if (publicJob?.day !== day) {
            const job = { day, promise: runPublicDay({ db, config, day, ctx, scheduleAt: +t })
              .catch(err => log(`公共筛选出错：${err.message}`))
              .finally(() => { if (publicJob === job) publicJob = undefined; }) };
            publicJob = job;
          }
          publicWork = publicJob.promise;
        }
      } catch (err) {
        log(`公共筛选出错：${err.message}`);
      }
      const users = db.all("SELECT id,username,role FROM users WHERE disabled=0 ORDER BY created_at,id");
      // 无论日批是否在跑，都检查到期推送。
      const scopes = await Promise.all(users.map(async user => {
        try {
          const scope = userContext({ db, config, llm: models }, user);
          const profile = getProfile(scope.db, scope.config);
          const { autoDaily, dailyTime, pushTime } = preferences(scope.db, profile);
          const pushed = hhmm >= pushTime ? await push(scope, day) : null;
          return { scope, profile, autoDaily, dailyTime, pushed };
        } catch (err) {
          log(`账号定时任务出错：${err.message}`);
          return null;
        }
      }));
      if (busy || attemptDay !== day) return;
      if (platform && !(await publicWork)?.ready) return;
      if (busy || attemptDay !== day || timeOf(now(), config.tz) >= LATEST) return;

      const work = [];
      for (const entry of scopes) {
        if (!entry) continue;
        const { scope, profile, autoDaily, dailyTime } = entry;
        if (!autoDaily || hhmm < dailyTime || !profile.confirmed) continue;
        try {
          const run = getRun(scope.db, day);
          const backfill = scope.db.kvGet('needs_backfill') === true;
          const waiting = ['wait_model', 'awaiting-llm'].includes(run?.stage) && scope.llm.live;
          const needsRun = !run || waiting || backfill || (run.stage === 'done' && run.stats.partial)
            || ['failed', 'awaiting-public', 'fetching', 'sifting', 'translating'].includes(run.stage);
          const a = attempts.get(scope.user.id) ?? { n: 0, at: 0 };
          const modelReady = waiting && run.stage === 'wait_model';
          const canRetry = modelReady || a.n < MAX_ATTEMPTS && +t - a.at > RETRY_GAP_MS;
          if (needsRun && canRetry) {
            work.push({ ...entry, a });
          }
        } catch (err) {
          log(`账号定时任务出错：${err.message}`);
        }
      }
      if (!work.length) return;
      const batch = { remaining: work.length };
      busy = batch;
      try {
        const shared = platform ? undefined : await fetchSharedSources({
          db, day, ctx: { aihotSocksProxy: config.aihotSocksProxy, ...ctx },
          backfill: work.some(({ scope }) => scope.db.kvGet('needs_backfill') === true),
        });
        if (!platform && !shared) return;
        const followups = [];
        await mapConcurrent(work, config.schedulerConcurrency ?? 2, async ({ scope, pushed, a }) => {
          let run;
          try {
            if (!db.get('SELECT 1 FROM users WHERE id=? AND disabled=0', scope.user.id)) return;
            run = await runDailyForUser({ ...scope, day, ctx, shared, onAcquired: () => {
              if (attemptDay === day) attempts.set(scope.user.id, { n: a.n + 1, at: +t });
              log(`开始刷 ${day}（第 ${a.n + 1} 次）`);
            } });
          } catch (err) {
            log(`账号定时任务出错：${err.message}`);
            return;
          } finally {
            if (--batch.remaining === 0) busy = null;
          }
          try {
            if (run.locked) return;
            log(`${day}：${run.stage}${run.error ? `，${run.error}` : ''}${run.note ? `，${run.note}` : ''}`);
            if (pushed && !pushed.done && !pushed.message && timeOf(now(), config.tz) < LATEST) {
              followups.push(Promise.resolve(push(scope, day)).catch(err => log(`账号定时任务出错：${err.message}`)));
            }
          } catch (err) {
            log(`账号定时任务出错：${err.message}`);
          }
        });
        await Promise.all(followups);
      } finally {
        if (busy === batch) busy = null;
      }
    } catch (err) {
      log(`定时任务出错：${err.message}`);
    }
  }

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  tick();
  return { tick, stop: () => clearInterval(timer) };
}
