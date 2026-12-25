// OpenAI 兼容接口：DeepSeek、通义千问、智谱、Kimi、OpenRouter、Ollama 等都走这一种。
// 这类接口对“按结构输出”的支持不一，所以把结构写进提示词、要求只回 JSON，再在本地校验；不合格重试一次。
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { LlmError, stepTimeoutMs, validate } from './index.js';

const circuits = new Map();
const circuitPauseMs = 5 * 60_000;

function extractJson(text) {
  const s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(s);
  } catch (err) {
    if (s.startsWith('[')) throw new LlmError('模型返回的不是合法的 JSON', { cause: err });
  }
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new LlmError('模型没有返回 JSON');
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch (err) {
    throw new LlmError('模型返回的不是合法的 JSON', { cause: err });
  }
}

function connectionError(err, model) {
  if (err instanceof LlmError) return err;
  const reason = [err?.message, err?.cause?.message].find((m) => /地址未解析到公网|模型接口不能重定向|模型接口须使用公网/.test(m || ''));
  return new LlmError(reason ? `连不上模型接口（${reason}）` : '连不上模型接口', { cause: err, retryable: true, meta: { model } });
}

function retryAfter(value, now) {
  if (!value?.trim()) return null;
  const ms = /^\d+(?:\.\d+)?$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now();
  return Number.isNaN(ms) ? null : Math.min(60_000, Math.max(0, ms));
}

function recordFailure(connection, now) {
  const state = circuits.get(connection);
  if (state?.openUntil > now) return;
  const failures = (state?.openUntil ? 0 : state?.failures ?? 0) + 1;
  circuits.set(connection, { failures, openUntil: failures >= 3 ? now + circuitPauseMs : 0 });
}

export function createOpenAiLlm(config, { fetchImpl = fetch, sleep = delay, now = Date.now, reserveTokens } = {}) {
  const base = String(config.llm.baseUrl || '').replace(/\/+$/, '');
  const apiKey = config.llm.apiKey || '';
  const connection = JSON.stringify([base, createHash('sha256').update(apiKey).digest('hex').slice(0, 8)]);
  return {
    name: 'openai',
    live: Boolean(base),
    budgetPerAttempt: () => true,
    async json({ reservePrivateTokens, scope, step, model, system, shared = '', user, schema, parse, tokenBudget, retryFormat = true, maxTokens = 16000, timeoutMs = stepTimeoutMs(step) }) {
      if (!base) throw new LlmError('还没填接口地址', { meta: { model } });
      const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, attempts: 0 };
      const circuit = circuits.get(connection);
      if (circuit?.openUntil) {
        if (now() < circuit.openUntil) {
          throw new LlmError('模型接口连续失败，暂停 5 分钟后再试', {
            retryable: true, code: 'circuit_open', meta: { model, usage },
          });
        }
        circuits.delete(connection);
      }
      const rules = `\n\n## 输出格式\n只输出一个 JSON 对象，不要任何解释，不要代码块标记。它必须符合下面的 JSON Schema：\n${JSON.stringify(z.toJSONSchema(schema))}`;
      const body = {
        model,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system + rules }, { role: 'user', content: [shared, user].filter(Boolean).join('\n\n') }],
      };
      // DeepSeek enables thinking by default, which shares max_tokens with the JSON result.
      if (((scope === 'first-round' && step === 'translate') || ['sift', 'rank', 'me-dialog', 'portrait', 'learn', 'lenses', 'profile-draft'].includes(step)) && /^https:\/\/api\.deepseek\.com(?:\/v1)?$/i.test(base)
        && /^deepseek-(?:flash|v4(?:-|$))/i.test(model || '')) {
        body.thinking = { type: 'disabled' };
      }
      const request = async () => {
        const serialized = JSON.stringify(body);
        // 按本次实际发送的消息估计，包含 Schema、重试追加的内容和角色开销。
        const reserve = reservePrivateTokens ?? reserveTokens;
        const settle = reserve && await reserve(body.max_tokens + 96 + Buffer.byteLength(JSON.stringify(body.messages)));
        let reported;
        let rejected = false;
        try {
          const signal = AbortSignal.timeout(timeoutMs);
          usage.attempts += 1;
          const res = await fetchImpl(`${base}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
            body: serialized,
            signal,
            ...(reserveTokens && { redirect: 'error' }),
          });
          if (!res.ok) {
            rejected = res.status >= 400 && res.status < 500;
            await res.body?.cancel().catch(() => {});
          }
          if (res.status === 401 || res.status === 403) throw new LlmError('模型密钥无效，或没有权限调用这个模型', { meta: { model } });
          if (res.status === 429) throw new LlmError('模型接口限流，稍后重试', {
            retryable: true, meta: { model, retryAfterMs: retryAfter(res.headers?.get('Retry-After'), now) },
          });
          if (!res.ok) throw new LlmError(`模型接口返回 ${res.status}，请检查接口地址、模型名称与服务商状态`, {
            retryable: res.status >= 500, meta: { model },
          });
          try {
            const data = await res.json();
            const { prompt_tokens, completion_tokens } = data?.usage ?? {};
            if (Number.isSafeInteger(prompt_tokens) && prompt_tokens >= 0 &&
                Number.isSafeInteger(completion_tokens) && completion_tokens >= 0) {
              reported = prompt_tokens + completion_tokens;
            }
            return data;
          } catch (err) {
            if (!(err instanceof SyntaxError)) throw connectionError(err, model);
            return {};
          }
        } catch (err) {
          if (tokenBudget != null && !rejected) {
            // A connection failure can occur after the provider has begun generating.
            usage.input += Buffer.byteLength(JSON.stringify(body.messages)) + 64;
            usage.output += body.max_tokens;
          }
          throw connectionError(err, model);
        } finally {
          settle?.(reported);
        }
      };
      let networkRetries = 0;
      let askedAgain = false;
      while (true) {
        let data;
        try {
          if (tokenBudget != null) {
            // UTF-8 字节数保守预留输入（含 schema 和纠错轮），输出再由供应商限长。
            const available = tokenBudget - usage.input - usage.output - Buffer.byteLength(JSON.stringify(body.messages)) - 64;
            if (available <= 0) throw new LlmError('本次写卡已达到用量上限', { code: 'token_budget' });
            const retry = scope === 'first-round' && step === 'translate' && !usage.attempts
              ? Math.floor(tokenBudget / 2) - Buffer.byteLength(JSON.stringify(body.messages)) - 64 : 0;
            body.max_tokens = Math.min(maxTokens, retry >= 3000 ? retry : available);
          }
          data = await request();
        } catch (err) {
          if (!(err instanceof LlmError)) {
            if (err?.code === 'daily_token_budget') err.meta = { model, usage };
            throw err;
          }
          if (!err.retryable || networkRetries >= 2) {
            if (err.retryable) recordFailure(connection, now());
            err.meta = { model, ...err.meta, usage };
            throw err;
          }
          const wait = err.meta?.retryAfterMs ?? Math.round(1000 * 2 ** networkRetries * (1 + Math.random()));
          networkRetries += 1;
          await sleep(wait);
          continue;
        }
        const u = data?.usage;
        // 自托管接口可能省略 usage。代付时保守计费，防止余额一直不变。
        usage.input += u?.prompt_tokens ?? (tokenBudget == null ? 0 : Buffer.byteLength(JSON.stringify(body.messages)) + 64);
        usage.output += u?.completion_tokens ?? (tokenBudget == null ? 0 : body.max_tokens);
        usage.cacheRead += Math.max(u?.prompt_tokens_details?.cached_tokens ?? 0, u?.prompt_cache_hit_tokens ?? 0);
        usage.cacheWrite += u?.prompt_tokens_details?.cache_write_tokens ?? 0;
        usage.reasoning += u?.completion_tokens_details?.reasoning_tokens ?? 0;
        const returnedModel = data?.model || model;
        const choice = data?.choices?.[0];
        const content = choice?.message?.content;
        if (choice?.finish_reason === 'length') {
          throw new LlmError('模型输出被截断，内容没有传完整', {
            code: 'truncated',
            meta: { finishReason: 'length', model: returnedModel, usage },
          });
        }
        try {
          const validated = validate(schema, extractJson(content), parse);
          // 并行调用中已打开的熔断保持到期。
          if (!circuits.get(connection)?.openUntil) circuits.delete(connection);
          return { data: validated, usage, model: returnedModel };
        } catch (err) {
          if (askedAgain || !retryFormat) {
            const failure = err instanceof Error ? err : new LlmError(String(err), { cause: err });
            failure.meta = { ...failure.meta, model: returnedModel, usage };
            throw failure;
          }
          askedAgain = true;
          body.messages.push(
            { role: 'assistant', content: Array.from(String(content ?? '')).slice(0, 4000).join('') },
            { role: 'user', content: `上一次输出不合结构：${err?.cause?.path?.join('.') || ''} ${err?.cause?.message || err?.message || String(err)}。只输出修正后的完整 JSON。` },
          );
        }
      }
    },
  };
}
