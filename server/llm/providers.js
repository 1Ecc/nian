// 服务商目录只描述能力；不持有用户凭据、连接或订阅。
// 预设模型来自 catalog.json（scripts/sync-model-catalog.mjs 从 models.dev 同步的快照）；
// 快照缺失或损坏时回退到下面手写的清单。运行时从不联网取目录。
import fs from 'node:fs';

const PRESET_COUNT = 8;
const BASE_PROVIDERS = [
  { id: 'openai', name: 'OpenAI', mark: 'O', protocol: 'openai', baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'o4-mini'] },
  { id: 'anthropic', name: 'Anthropic', mark: 'A', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com',
    models: ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-sonnet-5-5', 'claude-opus-5-5'] },
  { id: 'deepseek', name: 'DeepSeek', mark: 'D', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-flash', 'deepseek-v4-pro'] },
  { id: 'qwen', name: '通义千问', mark: '千', protocol: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwq-plus'] },
  { id: 'moonshot', name: 'Kimi', mark: 'K', protocol: 'openai', baseUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k2-0905-preview', 'moonshot-v1-8k', 'moonshot-v1-32k'] },
  { id: 'zhipu', name: '智谱', mark: '智', protocol: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4.5', 'glm-4-plus', 'glm-4-air'] },
  { id: 'openrouter', name: 'OpenRouter', mark: 'R', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1',
    models: ['anthropic/claude-sonnet-4', 'openai/gpt-4.1', 'deepseek/deepseek-chat', 'google/gemini-2.5-pro'] },
  { id: 'custom', name: '自定义接口', mark: '＋', protocol: 'openai', baseUrl: '',
    models: [] },
];

export function loadCatalog(file = new URL('./catalog.json', import.meta.url)) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data.providers === 'object' && data.providers ? data : null;
  } catch { return null; }
}

/** 纯函数：把目录快照叠到手写清单上，得到带 models（id 数组）与 modelInfo 的服务商列表。 */
// 预设只露出该服务商自家或主流厂商的稳定模型；完整列表仍可通过「获取模型列表」拿到。
const OPENROUTER_VENDORS = /^(anthropic|openai|google|deepseek|qwen|moonshotai|z-ai|x-ai|meta-llama|mistralai)\//;
function presetVendorOk(providerId, modelId) {
  if (providerId === 'openrouter') return OPENROUTER_VENDORS.test(modelId);
  return !modelId.includes('/');
}

export function buildProviders(catalog = loadCatalog(), base = BASE_PROVIDERS) {
  return base.map((p) => {
    const list = Array.isArray(catalog?.providers?.[p.id]?.models)
      ? catalog.providers[p.id].models.filter((m) => m && typeof m.id === 'string' && m.id) : [];
    if (!list.length) return { ...p, modelInfo: {} };
    const modelInfo = Object.fromEntries(list.map(({ id, ...info }) => [id, info]));
    const recent = list.filter((m) => !/:free$|healthcare|legal|-exp$|alpha|preview|stealth/i.test(m.id) && presetVendorOk(p.id, m.id)).slice(0, PRESET_COUNT);
    return { ...p, models: (recent.length ? recent : list.slice(0, PRESET_COUNT)).map((m) => m.id), modelInfo };
  });
}

export const PROVIDERS = buildProviders();

export const catalogSyncedAt = loadCatalog()?.syncedAt || null;

export function getProvider(id) {
  const provider = PROVIDERS.find((p) => p.id === id);
  if (!provider) throw new Error('请选择一个服务商');
  return provider;
}
