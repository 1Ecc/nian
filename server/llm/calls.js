import { LlmPending } from './index.js';
import { nowIso } from '../util.js';

export function withCallLog(llm, db) {
  function record(req, started, outcome, result, err) {
    try {
      const usage = result?.usage ?? err?.meta?.usage;
      db.run(`INSERT INTO llm_calls
        (user_id,day,step,scope,model,input,output,cache_read,cache_write,ms,outcome,error_code,created_at)
        VALUES ($user,?,?,?,?,?,?,?,?,?,?,?,?)`,
      req.day ?? null, req.step ?? null, req.scope ?? null, result?.model || err?.meta?.model || req.model || null,
      usage?.input ?? usage?.input_tokens ?? usage?.prompt_tokens ?? null,
      usage?.output ?? usage?.output_tokens ?? usage?.completion_tokens ?? null,
      usage?.cacheRead ?? usage?.cache_read_input_tokens ?? usage?.prompt_tokens_details?.cached_tokens ?? usage?.prompt_cache_hit_tokens ?? null,
      usage?.cacheWrite ?? usage?.cache_creation_input_tokens ?? usage?.prompt_tokens_details?.cache_write_tokens ?? null,
      Math.round(performance.now() - started), outcome, outcome === 'error' ? err?.code || err?.name || null : null, nowIso());
    } catch { /* 记账失败时保留模型调用原有的结果。 */ }
  }

  return {
    __proto__: llm,
    async json(req) {
      const started = performance.now();
      let result;
      try {
        result = await llm.json(req);
      } catch (err) {
        record(req, started, err instanceof LlmPending ? 'pending' : 'error', null, err);
        throw err;
      }
      record(req, started, 'ok', result);
      return result;
    },
  };
}
