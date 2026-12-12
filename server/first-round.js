import { UserError } from './follow.js';
import { createPublicLlm, LlmError } from './llm/index.js';
import { withCallLog } from './llm/calls.js';
import { runDailyForUser } from './pipeline/run.js';
import { getProfile, profileReady } from './profile.js';
import { readPublicLlmKey } from './secrets.js';
import { publicAtOf } from './schedule-settings.js';
import { nowIso } from './util.js';

const ACCOUNT = 'first_round';
const dailyKey = day => 'first_round:attempts:' + day;
const LIMIT = '本次写卡已达到用量上限，已写好的卡会保留';

function finished(db, day) {
  return db.get("SELECT 1 FROM user_runs WHERE user_id=$user AND day=? AND stage='done'", day);
}

export function firstRoundStatus({ db, config, llm, day, ctx = {} }) {
  const entry = db.kvGet(ACCOUNT);
  const used = Boolean(entry?.used);
  const deny = reason => ({ eligible: false, used, reason });
  if (used) return deny('这个账号已经用过首次写卡');
  if (!['owner', 'member'].includes(db.user?.role)) return deny('请先登录');
  if (entry?.startedAt && !entry.finishedAt) {
    // 进程重启后，只有原租约仍有效才继续等待。已完成的日批不能重复结算。
    const lease = db.kvGet('run_lock:' + entry.day);
    if (lease?.owner === entry.lease && lease?.expiresAt > Date.now()) return deny('首次写卡正在进行');
    if (finished(db, entry.day)) return { eligible: false, used: true, reason: '这个账号已经用过首次写卡' };
  }
  if (entry?.attempts >= 2) return deny('首次写卡已重试过，请连接自己的模型');
  if (!profileReady(getProfile(db, config))) return deny('请先完善并确认「我」里的方向和时间');
  if (llm.identity?.('translate') || (llm.live && (!llm.identity || llm.name === 'fixture'))) return deny('你已经有可用的写卡模型');
  try {
    if (!ctx.publicLlm && !readPublicLlmKey(config)) return deny('平台暂未开放首次写卡');
  } catch { return deny('平台暂未开放首次写卡'); }
  const system = db.systemDb();
  if (!config.firstRoundTokens || system.kvGet(dailyKey(day), 0) >= config.firstRoundDaily) return deny('今天的首次写卡名额已用完');
  if (finished(db, day)) return deny('今天已经写过卡了');
  if (!system.get("SELECT 1 FROM kv WHERE k=? AND json_extract(v,'$.ready')=1", 'public_sift:' + day)) {
    const [hour, minute] = publicAtOf(config).split(':');
    const at = Number(hour) + ' 点' + (minute === '00' ? '' : minute + ' 分');
    return { eligible: true, used, waitingPublic: true, reason: '今天的公共信号还在整理，' + at + '后再来' };
  }
  return { eligible: true, used, reason: '' };
}

// 拆批重写也须串行结算，避免多个请求同时花掉最后一笔余额。
function sponsoredModel(db, adapter, model, budget) {
  const logged = withCallLog(adapter, db);
  let tail = Promise.resolve();
  async function call(req) {
    const left = budget.limit - budget.tokens;
    if (left <= 0 || budget.stopped) {
      budget.stopped = true;
      throw new Error(LIMIT);
    }
    let usage;
    try {
      const out = await logged.json({ ...req, model, scope: 'first-round',
        maxTokens: Math.min(req.maxTokens ?? 16000, left), tokenBudget: left });
      usage = out.usage;
      return out;
    } catch (err) {
      usage = err.meta?.usage;
      if (err.code === 'token_budget') budget.stopped = true;
      if (err instanceof LlmError && err.code === 'truncated') throw err;
      throw new Error(budget.stopped ? LIMIT : '平台模型暂时没有完成写卡');
    } finally {
      budget.tokens += (usage?.input ?? usage?.prompt_tokens ?? usage?.input_tokens ?? 0)
        + (usage?.output ?? usage?.completion_tokens ?? usage?.output_tokens ?? 0);
    }
  }
  return {
    get limited() { return budget.stopped || budget.tokens >= budget.limit; },
    userId: db.userId, name: 'first-round', live: true,
    json(req) {
      const result = tail.then(() => call(req));
      tail = result.catch(() => {});
      return result;
    },
  };
}

export async function startFirstRound(scope) {
  const { db, config, day, ctx } = scope;
  const system = db.systemDb();
  const { model = 'deepseek-flash', baseUrl = 'https://api.deepseek.com' } = config.publicLlm ?? {};
  const budget = { tokens: 0, limit: config.firstRoundTokens, stopped: false };
  let reserved;
  let run;
  try {
    const status = firstRoundStatus(scope);
    if (!status.eligible || status.waitingPublic) throw new UserError(status.reason, 409);
    const adapter = ctx.publicLlm ?? createPublicLlm({ model, baseUrl, apiKey: readPublicLlmKey(config) }, ctx.publicLlmDeps);
    const publicSnapshot = system.kvGet('public_sift:' + day);
    if (!publicSnapshot?.ready) throw new UserError('今天的公共信号还在整理，请稍后再来', 409);
    run = await runDailyForUser({ ...scope, publicSnapshot, config: { ...config, siftConcurrency: 1 },
      llm: sponsoredModel(db, adapter, model, budget),
      // 先获得与调度共享的日租约，再在同一写事务内复核账号和全站额度。
      onAcquired: () => {
        reserved = db.tx(() => {
          const check = firstRoundStatus(scope);
          if (!check.eligible || check.waitingPublic) throw new UserError(check.reason, 409);
          const attempts = (db.kvGet(ACCOUNT)?.attempts ?? 0) + 1;
          const claim = { day, startedAt: nowIso(), attempts, lease: db.kvGet('run_lock:' + day).owner };
          db.kvSet(ACCOUNT, claim);
          system.kvSet(dailyKey(day), system.kvGet(dailyKey(day), 0) + 1);
          return claim;
        });
      },
    });
  } catch (err) {
    if (!reserved) throw err;
  }
  if (!reserved) throw new UserError('今天的写卡正在进行', 409);
  const limited = budget.stopped || budget.tokens >= budget.limit;
  const used = limited || run?.stage === 'done';
  const { lease, ...entry } = reserved;
  const result = { ...entry, used, cards: run?.stats.translate?.cards ?? 0,
    tokens: budget.tokens, finishedAt: nowIso(), limited };
  db.tx(() => {
    if (db.kvGet(ACCOUNT)?.lease === lease) db.kvSet(ACCOUNT, result);
  });
  if (!used) throw new UserError(reserved.attempts < 2 ? '平台写卡失败，可以再试一次' : '平台写卡失败，已重试过一次', 502);
  return result;
}
