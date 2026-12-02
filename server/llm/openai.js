// OpenAI 兼容接口：DeepSeek、通义千问、智谱、Kimi、OpenRouter、Ollama 等都走这一种。
// 这类接口对“按结构输出”的支持不一，所以把结构写进提示词、要求只回 JSON，再在本地校验；不合格重试一次。
import { z } from 'zod';
import { LlmError, validate } from './index.js';

function extractJson(text) {
  const s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new LlmError('模型没有返回 JSON');
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch (err) {
    throw new LlmError('模型返回的不是合法的 JSON', { cause: err });
  }
}

export function createOpenAiLlm(config, { fetchImpl = fetch } = {}) {
  const base = String(config.llm.baseUrl || '').replace(/\/+$/, '');
  return {
    name: 'openai',
    live: Boolean(base),
    async json({ step, model, system, shared = '', user, schema, maxTokens = 16000 }) {
      if (!base) throw new LlmError('还没填接口地址');
      const rules = `\n\n## 输出格式\n只输出一个 JSON 对象，不要任何解释，不要代码块标记。它必须符合下面的 JSON Schema：\n${JSON.stringify(z.toJSONSchema(schema))}`;
      const body = {
        model,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system + rules }, { role: 'user', content: [shared, user].filter(Boolean).join('\n\n') }],
      };
      // DeepSeek enables thinking by default, which shares max_tokens with the JSON result.
      // Sift needs that budget to return a classification for the whole batch.
      if (step === 'sift' && /^https:\/\/api\.deepseek\.com(?:\/v1)?$/i.test(base)
        && /^deepseek-(?:flash|v4(?:-|$))/i.test(model || '')) {
        body.thinking = { type: 'disabled' };
      }
      let lastErr;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        let res;
        try {
          res = await fetchImpl(`${base}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(10 * 60 * 1000),
          });
        } catch (err) {
          const reason = [err?.message, err?.cause?.message].find((m) => /地址未解析到公网|模型接口不能重定向|模型接口须使用公网/.test(m || ''));
          throw new LlmError(reason ? `连不上模型接口（${reason}）` : '连不上模型接口', { cause: err, retryable: true });
        }
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) throw new LlmError('模型密钥无效，或没有权限调用这个模型');
        if (res.status === 429) throw new LlmError('模型接口限流，稍后重试', { retryable: true });
        if (!res.ok) throw new LlmError(`模型接口返回 ${res.status}，请检查接口地址、模型名称与服务商状态`, { retryable: res.status >= 500 });
        const choice = data.choices?.[0];
        if (choice?.finish_reason === 'length') {
          throw new LlmError(`模型输出被截断（${step}）`, {
            code: 'truncated',
            meta: { finishReason: 'length', model: data.model || model, usage: data.usage || null },
          });
        }
        try {
          return {
            data: validate(schema, extractJson(choice?.message?.content), step),
            usage: { input: data.usage?.prompt_tokens ?? 0, output: data.usage?.completion_tokens ?? 0, cacheRead: 0, cacheWrite: 0 },
            model: data.model || model,
          };
        } catch (err) {
          lastErr = err; // 输出不合结构：再要一次
        }
      }
      throw lastErr;
    },
  };
}
