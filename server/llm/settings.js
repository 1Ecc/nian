// 模型配置：用哪种方式接、用哪个模型。在“我”页里改，存在 .secrets/llm.json（不进 Git，仅本人可读）。
// 密钥只写不读：接口永远不把密钥返回给页面，只说“已填”。
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from '../follow.js';
import { secretsRoot, writeSecret } from '../secrets.js';
import { assertSubscriptionAccess } from './subscriptions.js';
import { activeRuntime, activateConnection, endpoint, rejectCliCommand, saveConnection } from './connections.js';

/** 常见的 OpenAI 兼容服务。模型名各家常变，不预填，由用户照服务商控制台里的名字填。 */
export const PRESETS = [
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'qwen', name: '通义千问（阿里云百炼）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'zhipu', name: '智谱', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'moonshot', name: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1' },
  { id: 'openrouter', name: 'OpenRouter（一个密钥调多家模型）', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  { id: 'ollama', name: 'Ollama（本机模型，不用密钥）', baseUrl: 'http://localhost:11434/v1' },
];

const PROVIDERS = new Set(['anthropic', 'openai', 'cli', 'manual', 'none']);
const file = (config) => path.join(secretsRoot(config), 'llm.json');

export function loadSettings(config) {
  try {
    return JSON.parse(fs.readFileSync(file(config), 'utf8'));
  } catch {
    return null;
  }
}

/** 把保存的设置盖到运行配置上。没保存过就保持环境变量给的默认值。 */
export function applySettings(config) {
  const s = loadSettings(config);
  if (!s) return config;
  Object.assign(config.llm, {
    provider: s.provider,
    apiKey: s.apiKey || '',
    baseUrl: s.baseUrl || '',
    cliCommand: s.cliCommand || '',
    siftModel: s.siftModel || (s.provider === 'anthropic' ? 'claude-opus-5-5' : s.translateModel || ''),
    translateModel: s.translateModel || (s.provider === 'anthropic' ? 'claude-opus-5-5' : s.siftModel || ''),
  });
  return config;
}

export function saveSettings(config, input) {
  assertSubscriptionAccess(config.user, input);
  rejectCliCommand(input.cliCommand);
  const member = config.user?.role === 'member';
  const prev = member ? {} : loadSettings(config) || {};
  const provider = PROVIDERS.has(input.provider) ? input.provider : 'none';
  const str = (v, max) => String(v ?? '').trim().slice(0, max);
  const baseUrl = String(input.baseUrl ?? '').trim() ? endpoint(input.baseUrl) : '';
  const sameTarget = prev.provider === provider && (prev.baseUrl ? safeEndpoint(prev.baseUrl) || null : '') === baseUrl;
  const next = {
    provider,
    // 密钥留空表示不改；换了接入方式或接口地址就不沿用旧密钥，免得把一家的密钥发给另一家。
    apiKey: str(input.apiKey, 400) || (sameTarget ? prev.apiKey || '' : ''),
    baseUrl,
    cliCommand: '',
    siftModel: str(input.siftModel, 100),
    translateModel: str(input.translateModel, 100),
  };
  if (member) {
    if (['anthropic', 'openai'].includes(provider)) {
      const id = saveConnection(config, { ...next, mode: 'byok', providerId: provider });
      activateConnection(config, id);
    } else if (provider === 'none') {
      activateConnection(config, null);
    } else {
      throw new UserError('成员账号仅支持自有 API 密钥', 403);
    }
  } else writeSecret(file(config), next);
  return next;
}

function safeEndpoint(value) {
  try { return endpoint(value); } catch { return ''; }
}

/** 给页面看的版本：不含密钥。 */
export function publicSettings(config) {
  const l = config.user ? activeRuntime(config) : config.llm;
  return {
    provider: l.provider,
    hasKey: Boolean(l.apiKey || (config.user?.role !== 'member' && l.credentialSource !== 'connection' && l.provider === 'anthropic' && (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN))),
    baseUrl: safeEndpoint(l.baseUrl),
    cliCommand: '',
    siftModel: l.siftModel || '',
    translateModel: l.translateModel || '',
    presets: PRESETS,
  };
}
