// 模型配置：用哪种方式接、用哪个模型。在“我”页里改，存在 .secrets/llm.json（不进 Git，仅本人可读）。
// 密钥只写不读：接口永远不把密钥返回给页面，只说“已填”。
import fs from 'node:fs';
import path from 'node:path';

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
const file = (config) => path.join(config.root, '.secrets', 'llm.json');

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
  const prev = loadSettings(config) || {};
  const provider = PROVIDERS.has(input.provider) ? input.provider : 'none';
  const str = (v, max) => String(v ?? '').trim().slice(0, max);
  const next = {
    provider,
    // 密钥留空表示不改；换了接入方式或接口地址就不沿用旧密钥，免得把一家的密钥发给另一家。
    apiKey: str(input.apiKey, 400) || (prev.provider === provider && (prev.baseUrl || '') === str(input.baseUrl, 300) ? prev.apiKey || '' : ''),
    baseUrl: str(input.baseUrl, 300),
    cliCommand: str(input.cliCommand, 300),
    siftModel: str(input.siftModel, 100),
    translateModel: str(input.translateModel, 100),
  };
  if (next.baseUrl && !/^https?:\/\//i.test(next.baseUrl)) throw new Error('接口地址要以 http:// 或 https:// 开头');
  fs.mkdirSync(path.dirname(file(config)), { recursive: true });
  fs.writeFileSync(file(config), JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.chmodSync(file(config), 0o600);
  return next;
}

/** 给页面看的版本：不含密钥。 */
export function publicSettings(config) {
  const l = config.llm;
  return {
    provider: l.provider,
    hasKey: Boolean(l.apiKey || (l.provider === 'anthropic' && (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN))),
    baseUrl: l.baseUrl || '',
    cliCommand: l.cliCommand || '',
    siftModel: l.siftModel || '',
    translateModel: l.translateModel || '',
    presets: PRESETS,
  };
}
