import { UserError } from './follow.js';
import { LlmError } from './llm/index.js';
import { withCallLog } from './llm/calls.js';
import { getRun, runDailyForUser } from './pipeline/run.js';
import { getProfile, profileReady } from './profile.js';
import { claimWelcomeDay, releaseWelcome, platformKeyAvailable, reserveForMeet, reserveWelcomeCall, welcomeAdapter,
  welcomeDailyAvailable, welcomeRemaining } from './platform-welcome.js';
import { publicAtOf } from './schedule-settings.js';
import { nowIso } from './util.js';

const ACCOUNT = 'first_round';
const MAX_ATTEMPTS = 2;
const LIMIT = '本次写卡已达到用量上限，已写好的卡会保留';

function canRetryEmpty(entry, run) {
  return entry?.day === run?.day && run?.stage === 'done' && (run.stats.translate?.cards === 0 || run.stats.emptyReason === 'daily_token_limit')
    && (!entry.finishedAt || Boolean(entry.emptyNote));
}

export function firstRoundStatus({ db, config, llm, day, ctx = {} }) {
  const entry = db.kvGet(ACCOUNT);
  const attemptsLeft = Math.max(0, MAX_ATTEMPTS - (entry?.attempts ?? 0));
  const deny = (reason, message) => ({ eligible: false, used: false, reason, message, attemptsLeft });
  const consumed = (message = '这个账号已经用过首次写卡') =>
    ({ eligible: false, used: true, reason: 'used', message, attemptsLeft: 0 });
  if (entry?.used) return attemptsLeft === 0 && entry.failed
    ? consumed('首次写卡已重试过，请连接自己的模型') : consumed();
  if (!['owner', 'member'].includes(db.user?.role)) return deny('guest', '请先登录');
  if (entry?.startedAt && !entry.finishedAt) {
    // 进程重启后，只有原租约仍有效才继续等待。已完成的日批不能重复结算。
    const lease = db.kvGet('run_lock:' + entry.day);
    if (lease?.owner === entry.lease && lease?.expiresAt > Date.now()) return deny('running', '首次写卡正在进行');
    const run = getRun(db, entry.day);
    if ((run?.stage === 'done' && !canRetryEmpty(entry, run))
      || db.get('SELECT 1 FROM cards WHERE user_id=$user AND day=? AND created_at>=? LIMIT 1', entry.day, entry.startedAt)) {
      return consumed();
    }
  }
  if (!attemptsLeft) return consumed('首次写卡已重试过，请连接自己的模型');
  if (!profileReady(getProfile(db, config, day))) return deny('profile_missing', '请先完善并确认「我」里的方向和时间');
  if (llm.identity?.('translate') || (llm.live && (!llm.identity || llm.name === 'fixture'))) return deny('has_model', '你已经有可用的写卡模型');
  if (!platformKeyAvailable({ config, ctx })) return deny('no_platform_key', '平台暂未开放首次写卡');
  const system = db.systemDb();
  if (welcomeRemaining(db, config) <= reserveForMeet(db)) return deny('token_budget', '平台可代付的用量不足，可以接入自己的模型继续写卡。');
  if (!welcomeDailyAvailable(db, config, day)) return deny('daily_cap', '今天的首次写卡名额已用完');
  const run = getRun(db, day);
  if (run?.stage === 'done' && !canRetryEmpty(entry, run)) return deny('already_ran_today', '今天已经写过卡了');
  const snapshot = system.get("SELECT json_extract(v,'$.ready') AS ready, json_extract(v,'$.degraded') AS degraded FROM kv WHERE k=?", 'public_sift:' + day);
  if (snapshot?.ready && snapshot.degraded) return deny('degraded_public', '今天的公共信号没有整理完整，首次写卡请明天再试');
  if (!snapshot?.ready) {
    const [hour, minute] = publicAtOf(config).split(':');
    const at = Number(hour) + ' 点' + (minute === '00' ? '' : minute + ' 分');
    return { eligible: true, used: false, waitingPublic: true, reason: 'waiting_public', attemptsLeft,
      message: '今天的公共信号还在整理，' + at + '后再来' };
  }
  return { eligible: true, used: false, reason: 'ok', message: '', attemptsLeft };
}

// 拆批重写也须串行结算，避免多个请求同时花掉最后一笔余额。
function sponsoredModel(db, config, adapter, model, budget, retryEmpty) {
  const logged = withCallLog(adapter, db);
  let tail = Promise.resolve();
  async function call(req) {
    const hold = !budget.stopped && reserveWelcomeCall(db, config, req, () => reserveForMeet(db));
    if (!hold?.limit) {
      budget.stopped = true;
      throw new Error(LIMIT);
    }
    const { limit, settle } = hold;
    let usage;
    try {
      const writing = req.step === 'translate';
      const out = await logged.json({ ...req, model, effort: 'low', scope: 'first-round', skipCache: retryEmpty,
        maxTokens: Math.min(req.maxTokens ?? 16000, writing ? 6000 : limit, limit), tokenBudget: limit });
      usage = out.usage;
      return out;
    } catch (err) {
      usage = err.meta?.usage;
      if (['token_budget', 'daily_token_budget', 'daily_token_limit'].includes(err.code)) budget.stopped = true;
      budget.error = true;
      if (err instanceof LlmError && err.code === 'truncated') throw err;
      throw new Error(budget.stopped ? LIMIT : '平台模型暂时没有完成写卡');
    } finally {
      const charged = (usage?.input ?? usage?.prompt_tokens ?? usage?.input_tokens ?? 0)
        + (usage?.output ?? usage?.completion_tokens ?? usage?.output_tokens ?? 0);
      settle(charged);
      budget.tokens += charged;
    }
  }
  return {
    get limited() { return budget.stopped || welcomeRemaining(db, config) <= reserveForMeet(db); },
    userId: db.userId, name: 'first-round', live: true,
    json(req) {
      const result = tail.then(() => call(req));
      tail = result.catch(() => {});
      return result;
    },
  };
}

export async function startFirstRound(scope) {
  const { db, config, day, ctx = {} } = scope;
  const system = db.systemDb();
  const budget = { tokens: 0, stopped: false };
  let reserved;
  let run;
  try {
    const status = firstRoundStatus(scope);
    if (!status.eligible || status.waitingPublic) throw new UserError(status.message, 409);
    const { model, adapter } = welcomeAdapter(scope);
    const publicSnapshot = system.kvGet('public_sift:' + day);
    if (!publicSnapshot?.ready) throw new UserError('今天的公共信号还在整理，请稍后再来', 409);
    const retryEmpty = canRetryEmpty(db.kvGet(ACCOUNT), getRun(db, day));
    const platform = sponsoredModel(db, config, adapter, model, budget, retryEmpty);
    run = await runDailyForUser({ ...scope, publicSnapshot, retryEmpty, config: { ...config, siftConcurrency: 1 },
      llm: platform,
      // 先获得与调度共享的日租约，再在同一写事务内复核账号和全站额度。
      onAcquired: () => {
        reserved = db.tx(() => {
          const check = firstRoundStatus(scope);
          if (!check.eligible || check.waitingPublic) throw new UserError(check.message, 409);
          const attempts = (db.kvGet(ACCOUNT)?.attempts ?? 0) + 1;
          const claim = { day, startedAt: nowIso(), attempts, lease: db.kvGet('run_lock:' + day).owner };
          claim.claimed = claimWelcomeDay(db, day);
          db.kvSet(ACCOUNT, claim);
          return claim;
        });
      },
    });
  } catch (err) {
    if (!reserved) throw err;
  }
  if (!reserved) throw new UserError('今天的写卡正在进行', 409);
  const limited = budget.stopped || welcomeRemaining(db, config) <= reserveForMeet(db);
  const cards = db.get('SELECT COUNT(*) AS n FROM cards WHERE user_id=$user AND day=?', day).n;
  const noShifts = run?.stats.translate?.emptyReason === 'no_shifts';
  const failed = !cards && (limited || budget.error || run?.stage !== 'done' || noShifts);
  const attempts = reserved.attempts - Number(failed);
  const used = cards > 0 || attempts >= MAX_ATTEMPTS;
  const emptyReason = cards ? null : limited ? 'daily_token_limit' : noShifts ? 'no_shifts' : failed ? 'run_failed'
    : run.stats.translate?.emptyReason ?? 'no_match';
  const notes = {
    daily_token_limit: '这次写卡的用量到了上限，没有写完。首次写卡机会还在。',
    run_failed: '这次写卡中断了，首次写卡机会还在。',
    no_shifts: '今天还没有值得写成卡的新变化。',
    no_match: '今天没有找到适合你现在尝试的事。',
    over_budget_time: '今天找到的事都需要更多时间。',
    blocked_by_bottom_line: '今天找到的事都碰到了你说过不想做的事。',
  };
  const { lease, claimed, ...entry } = reserved;
  const result = { ...entry, attempts, used, cards, emptyReason, emptyNote: notes[emptyReason] ?? '',
    tokens: budget.tokens, finishedAt: nowIso(), limited };
  db.tx(() => {
    if (db.kvGet(ACCOUNT)?.lease !== lease) return;
    if (failed) releaseWelcome(db, day, claimed && !['first_meet', 'pending_meet'].some(key => db.kvGet(key)?.day === day));
    db.kvSet('empty:' + day, result.emptyNote);
    db.kvSet(ACCOUNT, { ...result, failed });
  });
  return { ...result, retryable: !used && firstRoundStatus(scope).reason === 'ok' };
}
