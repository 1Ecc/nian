// Claude API 接入，用官方 SDK。
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { LlmError, stepTimeoutMs, validate } from './index.js';
import { estimateRequest, usageTokens } from './budget.js';

// 支持“拒答后由服务端换模型重跑”的模型。Haiku 5.5 不支持，发了会报错。
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const supportsFallback = (model) => /^claude-(fable-5-[12]|opus-5|sonnet-5-5)/.test(model);

function describe(err, model) {
  const options = { cause: err, meta: { model } };
  if (err instanceof Anthropic.AuthenticationError) return new LlmError('模型密钥无效或没有配置', options);
  if (err instanceof Anthropic.PermissionDeniedError) return new LlmError('当前密钥没有权限调用这个模型', options);
  if (err instanceof Anthropic.RateLimitError) return new LlmError('模型接口限流，稍后重试', { ...options, retryable: true });
  if (err instanceof Anthropic.BadRequestError) return new LlmError('模型接口拒绝了请求，请检查模型名称、权限及支持的参数', options);
  if (err instanceof Anthropic.APIConnectionError) {
    const reason = [err?.message, err?.cause?.message, err?.cause?.cause?.message].find((m) => /地址未解析到公网|模型接口不能重定向|模型接口须使用公网/.test(m || ''));
    return new LlmError(reason ? `连不上模型接口（${reason}）` : '连不上模型接口', { ...options, retryable: true });
  }
  if (err instanceof Anthropic.APIError) return new LlmError(`模型接口出错（${err.status ?? '未知状态'}）`, { ...options, retryable: (err.status ?? 0) >= 500 });
  return err;
}

export function createAnthropicLlm(config, { anthropicClient, fetchImpl } = {}) {
  // SDK 自带重试：限流、5xx 和连接错误默认重试 2 次。
  // 在“我”页填过密钥就用它；没填就让 SDK 从环境里取（ANTHROPIC_API_KEY 等）。
  const explicit = config.llm.credentialSource === 'connection';
  const client = anthropicClient || new Anthropic(explicit || config.llm.apiKey ? { apiKey: config.llm.apiKey || '', authToken: null, baseURL: config.llm.baseUrl || 'https://api.anthropic.com', fetch: fetchImpl } : {});
  return {
    name: 'anthropic',
    live: true,
    budgetPerAttempt: () => true,
    async json({ reservePrivateTokens, step, model, effort = 'high', system, shared = '', user, schema, parse, maxTokens = 16000, cacheShared = false, timeoutMs = stepTimeoutMs(step) }) {
      if (explicit && !config.llm.apiKey) throw new LlmError('请填写你自己的 API 密钥', { meta: { model } });
      const content = [];
      if (shared) content.push({ type: 'text', text: shared, ...(cacheShared ? { cache_control: { type: 'ephemeral' } } : {}) });
      content.push({ type: 'text', text: user });
      const params = {
        model,
        max_tokens: maxTokens,
        system,
        // 这些模型始终带思考，深度用 effort 控制；输出按给定结构返回 JSON。
        output_config: { effort, format: zodOutputFormat(schema) },
        messages: [{ role: 'user', content }],
      };
      const options = { timeout: timeoutMs, ...(reservePrivateTokens && { maxRetries: 0 }) };
      const settle = reservePrivateTokens?.(estimateRequest({ system, shared, user, schema }, maxTokens));
      let message;
      try {
        message = !reservePrivateTokens && config.llm.fallbacks !== 'off' && supportsFallback(model)
          ? await client.beta.messages.create({ ...params, betas: [FALLBACK_BETA], fallbacks: 'default' }, options)
          : await client.messages.create(params, options);
      } catch (err) {
        throw describe(err, model);
      } finally {
        settle?.(usageTokens(message?.usage, 'anthropic'));
      }
      const meta = { model: message.model || model, usage: message.usage || null };
      if (message.stop_reason === 'refusal') {
        throw new LlmError('模型拒绝了这次请求', { meta });
      }
      if (message.stop_reason === 'max_tokens') {
        throw new LlmError('模型输出被截断，内容没有传完整', {
          code: 'truncated',
          meta: { ...meta, stopReason: 'max_tokens' },
        });
      }
      const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      let raw;
      try {
        raw = JSON.parse(text);
      } catch (err) {
        throw new LlmError('模型给的回复格式不对，请稍后再试', { cause: err, meta });
      }
      const u = message.usage || {};
      return {
        data: validate(schema, raw, parse),
        usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
        model: message.model,
      };
    },
  };
}
