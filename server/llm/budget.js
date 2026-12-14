import { z } from 'zod';
import { dayOf, shiftDay } from '../util.js';

export const DAILY_LIMIT_NOTE = '今天的用量到上限了';
export class DailyTokenLimit extends Error {
  constructor(optional = false) {
    super(DAILY_LIMIT_NOTE);
    this.name = 'DailyTokenLimit';
    this.code = 'daily_token_budget';
    this.optional = optional;
  }
}

const optionalSteps = new Set(['lenses', 'portrait', 'learn']);
const amount = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

export function usageTokens(usage, provider) {
  if (!usage) return null;
  const input = usage.input ?? usage.prompt_tokens ?? usage.input_tokens;
  const output = usage.output ?? usage.completion_tokens ?? usage.output_tokens;
  if (!Number.isSafeInteger(input) || input < 0 || !Number.isSafeInteger(output) || output < 0) return null;
  const extra = provider === 'anthropic' ? amount(usage.cacheRead ?? usage.cache_read_input_tokens)
    + amount(usage.cacheWrite ?? usage.cache_creation_input_tokens) : 0;
  return amount(input) + amount(output) + extra;
}

export function estimateRequest(req, maxTokens = req.maxTokens ?? 16000) {
  const input = [req.system, req.shared, req.user, req.schema && JSON.stringify(z.toJSONSchema(req.schema))].filter(Boolean).join('\n');
  return maxTokens + 96 + Buffer.byteLength(input);
}

// 预留行与真实用量共用 llm_calls。若进程中断，保守地保留已经预留的额度。
export function reserveUserTokens(db, config, req, estimate, now = new Date()) {
  const day = dayOf(now, config.tz);
  const optional = optionalSteps.has(req.step);
  const limit = config.userDailyTokens ?? 45000;
  const id = db.tx(() => {
    const rows = db.all(`SELECT day,created_at,provider,input,output,cache_read,cache_write,budget_tokens
      FROM llm_calls WHERE user_id=$user AND scope IS NOT 'public' AND scope IS NOT 'first-round'
      AND ((created_at>=? AND created_at<?) OR (created_at IS NULL AND day=?))`, shiftDay(day, -1), shiftDay(day, 2), day);
    let used = 0;
    for (const row of rows) {
      if (row.created_at && dayOf(new Date(row.created_at), config.tz) !== day) continue;
      used += row.budget_tokens ?? usageTokens({ ...row, cacheRead: row.cache_read, cacheWrite: row.cache_write }, row.provider) ?? 0;
    }
    const run = db.get('SELECT stage,note FROM user_runs WHERE user_id=$user AND day=?', day);
    // 白天主动修改时也允许生成镜头，同时给尚未跑的挑卡/写卡保留额度。
    const headroom = optional && (run?.stage !== 'done' || run.note === DAILY_LIMIT_NOTE) ? Math.min(24000, Math.ceil(limit * 0.6)) : 0;
    if (used + estimate + headroom > limit) throw new DailyTokenLimit(optional);
    return db.run(`INSERT INTO llm_calls (user_id,day,scope,outcome,created_at,budget_tokens)
      VALUES ($user,?,'budget','reserved',?,?)`, day, now.toISOString(), estimate).lastInsertRowid;
  });
  return charged => {
    db.run("UPDATE llm_calls SET outcome='budget',budget_tokens=? WHERE user_id=$user AND id=? AND outcome='reserved'",
      Number.isSafeInteger(charged) && charged >= 0 ? charged : estimate, id);
  };
}
