import { createPublicLlm } from './llm/index.js';
import { withCallLog } from './llm/calls.js';
import { estimateRequest, usageTokens } from './llm/budget.js';
import { randomUUID } from 'node:crypto';
import { readPublicLlmKey } from './secrets.js';
import { effectiveMemory, memoryRows } from './memory.js';
import { UserError } from './follow.js';
import { hasProfileText } from './profile-values.js';

export const FIRST_MEET_RESERVE = 9000;
const dailyKey = day => 'first_round:attempts:' + day;
const pendingKey = day => 'first_meet:pending:' + day;
const accountKey = 'platform_welcome';
export const hasDialogModel = llm => Boolean(llm?.live && llm.supports?.('me-dialog') !== false &&
  (!llm.identity || llm.name === 'fixture' || llm.identity('me-dialog')));

function welcome(db) {
  const saved = db.kvGet(accountKey);
  const legacy = db.kvGet('first_round');
  return saved ?? {
    spent: legacy?.tokens ?? 0,
    days: legacy?.day && legacy.startedAt ? [legacy.day] : [],
    holds: {},
  };
}

function save(db, entry) {
  db.kvSet(accountKey, entry);
}

export function welcomeRemaining(db, config) {
  const { spent, holds } = welcome(db);
  return Math.max(0, (config.firstRoundTokens ?? 0) - spent - Object.values(holds).reduce((a, b) => a + b, 0));
}

export function welcomeDailyAvailable(db, config, day) {
  const system = db.systemDb();
  return welcome(db).days.includes(day) || db.kvGet('pending_meet')?.day === day ||
    system.kvGet(dailyKey(day), 0) + system.kvGet(pendingKey(day), 0) < config.firstRoundDaily;
}

// Call inside the same transaction as the entitlement claim.
export function claimWelcomeDay(db, day) {
  const entry = welcome(db);
  if (!entry.days.includes(day)) {
    const system = db.systemDb();
    system.kvSet(dailyKey(day), system.kvGet(dailyKey(day), 0) + 1);
    save(db, { ...entry, days: [...entry.days, day] });
    return true;
  }
  save(db, entry);
  return false;
}

// Reserve the shared daily slot while the model runs. Only a useful result owns it.
export function beginMeet(db, sessionId, day) {
  if (db.kvGet('pending_meet')) return;
  const held = !welcome(db).days.includes(day);
  const system = db.systemDb();
  if (held) system.kvSet(pendingKey(day), system.kvGet(pendingKey(day), 0) + 1);
  db.kvSet('pending_meet', { sessionId, day, tokens: 0, held });
}

export function releaseWelcome(db, day, claimed) {
  const entry = welcome(db);
  // 只退资格，供应商已计量的 token 仍受账号硬上限约束。
  if (claimed && entry.days.includes(day)) {
    entry.days = entry.days.filter(d => d !== day);
    const system = db.systemDb();
    system.kvSet(dailyKey(day), Math.max(0, system.kvGet(dailyKey(day), 0) - 1));
  }
  save(db, entry);
}

export function settleMeet(db, id, success) {
  const pending = db.kvGet('pending_meet');
  if (pending?.sessionId !== id) return;
  const { held, ...entry } = pending;
  const system = db.systemDb();
  if (held) system.kvSet(pendingKey(entry.day), Math.max(0, system.kvGet(pendingKey(entry.day), 0) - 1));
  db.kvDelete('pending_meet');
  if (success) {
    claimWelcomeDay(db, entry.day);
    db.kvSet('first_meet', entry);
  }
}

export function reserveWelcomeCall(db, config, req, reserve = () => 0) {
  const key = randomUUID();
  const limit = db.tx(() => {
    const left = welcomeRemaining(db, config) - reserve();
    if (left < 1) return 0;
    // Keep each in-flight request reserved across process restarts.
    const estimate = estimateRequest({ ...req, user: JSON.stringify(req.user) }) + 256;
    const reserved = Math.min(left, req.step === 'translate' ? 2 * estimate : estimate);
    const entry = welcome(db);
    entry.holds[key] = reserved;
    save(db, entry);
    return reserved;
  });
  return { limit, settle(tokens, onSettled) {
    if (!limit) return;
    db.tx(() => {
      const entry = welcome(db);
      if (!Object.hasOwn(entry.holds, key)) return;
      entry.spent += tokens;
      delete entry.holds[key];
      save(db, entry);
      onSettled?.();
    });
  } };
}

export function welcomeAdapter({ config, ctx = {} }) {
  const { model = 'deepseek-flash', baseUrl = 'https://api.deepseek.com' } = config.publicLlm ?? {};
  return { model, adapter: ctx.publicLlm ?? createPublicLlm({ model, baseUrl, apiKey: readPublicLlmKey(config) }, ctx.publicLlmDeps) };
}

export function platformKeyAvailable({ config, ctx = {} }) {
  try { return Boolean(ctx.publicLlm || readPublicLlmKey(config)); } catch { return false; }
}

export function firstMeetStatus(scope) {
  const { db, config, llm, day } = scope;
  const entry = db.kvGet('first_meet');
  const status = (reason, { platform = false, eligible = false } = {}) => ({ eligible, used: Boolean(entry), platform, reason });
  if (hasDialogModel(llm)) return status('has_model');
  if (entry) {
    const dialog = db.get('SELECT status FROM me_dialog_sessions WHERE user_id=$user AND id=?', entry.sessionId);
    if (['open', 'drafted'].includes(dialog?.status)) return status('ok', { platform: true, eligible: true });
    return status('used', { platform: true });
  }
  if (effectiveMemory(db, day).intents.length) return status('has_memory');
  if (!platformKeyAvailable(scope)) return status('no_platform_key');
  if (!['owner', 'member'].includes(db.user?.role) || !welcomeRemaining(db, config) || !welcomeDailyAvailable(db, config, day)) return status('daily_cap');
  return status('ok', { eligible: true, platform: true });
}

export function reserveForMeet(db) {
  const meet = db.kvGet('first_meet');
  if (!meet) {
    const hasIntent = db.kvGet('memory_migrated') ? memoryRows(db, 'intent').some(i => i.state === 'active' && !i.completed) :
      (db.kvGet('profile')?.goals ?? []).some(hasProfileText);
    return hasIntent ? 0 : FIRST_MEET_RESERVE;
  }
  const row = db.get('SELECT status FROM me_dialog_sessions WHERE user_id=$user AND id=?', meet.sessionId);
  if (row && ['open', 'drafted'].includes(row.status)) return Math.max(0, FIRST_MEET_RESERVE - meet.tokens);
  return 0;
}

export function meetModel(scope, sessionId) {
  const { db, config } = scope;
  const { adapter, model } = welcomeAdapter(scope);
  const logged = withCallLog(adapter, db);
  return { async json(req) {
    const key = db.kvGet('first_meet') ? 'first_meet' : 'pending_meet';
    if (db.kvGet(key)?.sessionId !== sessionId) throw new UserError('首次认识的模型额度不足', 409);
    const { limit, settle } = reserveWelcomeCall(db, config, req);
    if (!limit) throw new UserError('首次认识的模型额度不足', 409);
    let charged = limit;
    try {
      const result = await logged.json({ ...req, model, scope: 'first-round', tokenBudget: limit, skipCache: true });
      charged = usageTokens(result.usage, adapter.name) ?? (adapter.name === 'fixture' ? 0 : limit);
      return result;
    } catch (err) {
      charged = usageTokens(err.meta?.usage, adapter.name) ?? 0;
      throw err;
    } finally {
      settle(charged, () => {
        const meet = db.kvGet(key);
        if (meet?.sessionId === sessionId) db.kvSet(key, { ...meet, tokens: meet.tokens + charged });
      });
    }
  } };
}
