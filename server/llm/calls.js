import { createHash } from 'node:crypto';
import { z } from 'zod';
import { LlmPending } from './index.js';
import { estimateRequest, reserveUserTokens, usageTokens } from './budget.js';
import { forgetEpoch } from '../memory.js';
import { nowIso } from '../util.js';

const cacheSteps = new Set(['sift', 'rank', 'translate']);
const cacheTtlMs = 24 * 60 * 60 * 1000;
const expiredBefore = now => new Date(now - cacheTtlMs).toISOString();
const zeroUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, attempts: 0 };

export function withCallLog(llm, db, config) {
  function record(req, started, outcome, result, err, identity, metered = false) {
    try {
      const usage = outcome === 'cached' ? zeroUsage : result?.usage ?? err?.meta?.usage;
      db.run(`INSERT INTO llm_calls
        (user_id,day,step,scope,provider,model,input,output,cache_read,cache_write,reasoning,attempts,ms,outcome,error_code,created_at,budget_tokens)
        VALUES ($user,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      req.day ?? null, req.step ?? null, req.scope ?? null, identity?.provider ?? null, result?.model || err?.meta?.model || identity?.model || req.model || null,
      usage?.input ?? usage?.input_tokens ?? usage?.prompt_tokens ?? null,
      usage?.output ?? usage?.output_tokens ?? usage?.completion_tokens ?? null,
      usage?.cacheRead ?? usage?.cache_read_input_tokens ?? usage?.prompt_tokens_details?.cached_tokens ?? usage?.prompt_cache_hit_tokens ?? null,
      usage?.cacheWrite ?? usage?.cache_creation_input_tokens ?? usage?.prompt_tokens_details?.cache_write_tokens ?? null,
      usage?.reasoning ?? usage?.completion_tokens_details?.reasoning_tokens ?? null, usage?.attempts ?? null,
      Math.round(performance.now() - started), outcome, outcome === 'error' ? err?.code || err?.name || null : null, nowIso(), metered ? 0 : null);
    } catch { /* 记账失败时保留模型调用原有的结果。 */ }
  }

  return {
    __proto__: llm,
    async json(req) {
      const started = performance.now();
      const epoch = forgetEpoch(db);
      let key;
      let identity;
      try {
        identity = llm.identity?.(req.step);
        if (identity && !req.skipCache && cacheSteps.has(req.step)) {
          const { model, provider, baseUrl } = identity;
          const { step, scope, system, shared = '', user, schema } = req;
          const payload = JSON.stringify({ model, provider, baseUrl, step, scope, system, shared, user, schema: z.toJSONSchema(schema) });
          key = createHash('sha256').update(payload).digest('hex');
          const row = db.get('SELECT data, model FROM llm_cache WHERE user_id=$user AND k=? AND created_at>=?',
            key, expiredBefore(Date.now()));
          if (row) {
            const result = { data: JSON.parse(row.data), usage: null, model: row.model, cached: true };
            record(req, started, 'cached', result, null, identity);
            return result;
          }
        }
      } catch { /* 缓存读取失败时照常调用模型。 */ }

      const metered = Boolean(config && llm.live && !['public', 'first-round'].includes(req.scope) && llm.name !== 'first-round');
      const reserve = estimate => reserveUserTokens(db, config, req, estimate);
      let settle;
      let result;
      let usage;
      try {
        const perAttempt = metered && llm.budgetPerAttempt?.(req.step);
        if (metered && !perAttempt) settle = reserve(estimateRequest(req));
        result = await llm.json(perAttempt ? { ...req, reservePrivateTokens: reserve } : req);
        usage = result.usage;
      } catch (err) {
        usage = err?.meta?.usage;
        record(req, started, err?.code === 'daily_token_budget' ? 'skipped' : err instanceof LlmPending ? 'pending' : 'error', null, err, identity, metered);
        throw err;
      } finally {
        settle?.(usageTokens(usage, identity?.provider) ?? (llm.name === 'fixture' ? 0 : null));
      }
      record(req, started, 'ok', result, null, identity, metered);
      if (key && (req.scope === 'public' || forgetEpoch(db) === epoch)) {
        try {
          const now = Date.now();
          db.run(`INSERT INTO llm_cache (user_id,k,step,model,data,created_at) VALUES ($user,?,?,?,?,?)
            ON CONFLICT(user_id,k) DO UPDATE SET model=excluded.model,data=excluded.data,created_at=excluded.created_at`,
          key, req.step, result.model || identity.model, JSON.stringify(result.data), new Date(now).toISOString());
          db.run('DELETE FROM llm_cache WHERE created_at<?', expiredBefore(now));
        } catch { /* 缓存写入失败时仍返回已校验的结果。 */ }
      }
      return result;
    },
  };
}
