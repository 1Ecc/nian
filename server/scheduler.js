// 定时：公共处理、个人写卡和推送各按自己的时刻启动。
import { getProfile } from './profile.js';
import { maintainMemoryDay } from './memory.js';
import { getRun, runDailyForUser } from './pipeline/run.js';
import { publicSiftConfigured, runPublicDay } from './pipeline/public-sift.js';
import { morningPush } from './push.js';
import { preferences, publicAtOf } from './schedule-settings.js';
import { userContext, userModels } from './user-context.js';
import { dayOf, mapConcurrent, timeOf } from './util.js';

const RETRY_GAP_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const LATEST = '23:00'; // 公共处理和旧推送的截止时间

export function startScheduler({ db, config, llm, ctx = {}, log = () => {}, now = () => new Date(), intervalMs = 60000 }) {
  if (config.scheduler === false) return { tick: async () => {}, stop() {} };
  let busy = null;
  let publicJob;
  const models = userModels(config, llm, ctx.llmDeps);
  const attempts = new Map();
  const pushing = new Map();
  let attemptDay;
  let warnedMissingKey;

  function schedulePublic(day, t, backfill = false) {
    if (publicJob?.day !== day) {
      const job = { day, promise: runPublicDay({ db, config, day, ctx, scheduleAt: +t, backfill })
        .catch(err => log(`公共处理出错：${err.message}`))
        .finally(() => { if (publicJob === job) publicJob = undefined; }) };
      publicJob = job;
    }
    return publicJob.promise;
  }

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

      if (day !== attemptDay) {
        attemptDay = day;
        attempts.clear();
      }
      let platform = true;
      let publicWork;
      const users = db.all("SELECT id,username,role FROM users WHERE disabled=0 ORDER BY created_at,id");
      try {
        platform = publicSiftConfigured(config, ctx);
        // 23:00 之后不再新开公共处理，只复用当天已有的快照（写卡时间可以设在 23:00 之后）。
        if (platform && hhmm >= LATEST) publicWork = db.systemDb().kvGet('public_sift:' + day);
        else if (platform && hhmm >= publicAtOf(config)) publicWork = schedulePublic(day, t);
      } catch (err) {
        log(`公共筛选出错：${err.message}`);
      }
      // 无论日批是否在跑，都检查到期推送。
      const scopes = await Promise.all(users.map(async user => {
        try {
          const scope = userContext({ db, config, llm: models }, user);
          maintainMemoryDay(scope.db, day, t, config.tz);
          const profile = getProfile(scope.db, scope.config);
          const { autoDaily, dailyTime, pushTime } = preferences(scope.db, profile, config);
          const pushed = config.pushEnabled && pushTime && hhmm < LATEST && hhmm >= pushTime ? await push(scope, day) : null;
          return { scope, profile, autoDaily, dailyTime, pushed };
        } catch (err) {
          log(`账号定时任务出错：${err.message}`);
          return null;
        }
      }));
      if (busy || attemptDay !== day) return;
      if (!platform && hhmm >= publicAtOf(config) && hhmm < LATEST) {
        if (warnedMissingKey !== day) {
          warnedMissingKey = day;
          log('公共信号已安排抓取，筛选还在等平台模型。请站长配置平台 Key。');
        }
        const backfill = scopes.some(entry => entry?.scope.db.kvGet('needs_backfill') === true);
        publicWork = schedulePublic(day, t, backfill);
      }
      const snapshot = await publicWork;
      if (platform && !snapshot?.ready) return;
      if (busy || attemptDay !== day) return;

      const work = [];
      for (const entry of scopes) {
        if (!entry) continue;
        const { scope, profile, autoDaily, dailyTime } = entry;
        if (!autoDaily || hhmm < dailyTime || (hhmm >= LATEST && dailyTime < LATEST) || !profile.confirmed) continue;
        try {
          const run = getRun(scope.db, day);
          if (run?.stage === 'done' && scope.db.kvGet('first_round')?.day === day) continue;
          const backfill = scope.db.kvGet('needs_backfill') === true;
          const waiting = ['wait_model', 'awaiting-llm'].includes(run?.stage) && scope.llm.live;
          const publicReady = snapshot?.ready && !snapshot.degraded && run?.stats.sift?.publicPending === true;
          const needsRun = !run || waiting || backfill || (run.stage === 'done' && run.stats.partial)
            || publicReady || ['failed', 'awaiting-public', 'fetching', 'sifting', 'translating', 'reading', 'ranking', 'writing'].includes(run.stage);
          const a = attempts.get(scope.user.id) ?? { n: 0, at: 0 };
          const modelReady = waiting && run.stage === 'wait_model' && run.stats.pending?.missing === 'provider';
          const canRetry = modelReady || (publicReady && run.stage === 'done') || a.n < MAX_ATTEMPTS && +t - a.at > RETRY_GAP_MS;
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
        const shared = platform ? undefined : db.systemDb().kvGet(`shared:${day}`)?.bySource;
        const followups = [];
        await mapConcurrent(work, config.schedulerConcurrency ?? 2, async ({ scope, pushed, a }) => {
          let run;
          try {
            if (!db.get('SELECT 1 FROM users WHERE id=? AND disabled=0', scope.user.id)) return;
            run = await runDailyForUser({ ...scope, day, ctx, shared, log, onAcquired: () => {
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
