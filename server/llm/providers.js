// 服务商目录只描述能力；不持有用户凭据或连接。
// 预设模型来自模型目录：随代码发布的 catalog.json，或运行时按需刷新后写进数据目录的 model-catalog.json（取较新的一份）。
// 目录缺失或损坏时回退到下面手写的清单。
import fs from 'node:fs';
import path from 'node:path';

const PRESET_COUNT = 8;
const BASE_PROVIDERS = [
  { id: 'openai', name: 'OpenAI', mark: 'O', protocol: 'openai', baseUrl: 'https://api.openai.com/v1',
    keyUrl: 'https://platform.openai.com/api-keys', keyPrefix: 'sk-proj-', blurb: '通用推理与写作', recommended: false,
    picks: { write: 'gpt-6.2-sol', cheap: 'gpt-6-luna' },
    models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'o4-mini'] },
  { id: 'anthropic', name: 'Anthropic', mark: 'A', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com',
    keyUrl: 'https://console.anthropic.com/settings/keys', keyPrefix: 'sk-ant-', blurb: '擅长长文与写作', recommended: false,
    picks: { write: 'claude-sonnet-5-5', cheap: 'claude-haiku-5-5' },
    models: ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-sonnet-5-5', 'claude-opus-5-5'] },
  { id: 'deepseek', name: 'DeepSeek', mark: 'D', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1',
    keyUrl: 'https://platform.deepseek.com/api_keys', keyPrefix: 'sk-', blurb: '国内直连 · 价格低', recommended: false,
    picks: { write: 'deepseek-v4-pro', cheap: 'deepseek-flash' },
    models: ['deepseek-chat', 'deepseek-reasoner', 'deepseek-flash', 'deepseek-v4-pro'] },
  { id: 'qwen', name: '通义千问', mark: '千', protocol: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    keyUrl: 'https://bailian.console.aliyun.com/', keyPrefix: 'sk-', blurb: '阿里云百炼 · 国内直连', recommended: false,
    picks: { write: 'qwen4-max', cheap: 'qwen4-35b-a3b' },
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwq-plus'] },
  { id: 'moonshot', name: 'Kimi', mark: 'K', protocol: 'openai', baseUrl: 'https://api.moonshot.cn/v1',
    keyUrl: 'https://platform.moonshot.cn/console/api-keys', keyPrefix: 'sk-', blurb: '长上下文 · 国内直连', recommended: false,
    picks: { write: 'kimi-k3.1-pro', cheap: 'kimi-k3' },
    models: ['kimi-k2-0905-preview', 'moonshot-v1-8k', 'moonshot-v1-32k'] },
  { id: 'zhipu', name: '智谱', mark: '智', protocol: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', keyPrefix: 'id.secret', blurb: '国内直连 · 有免费模型', recommended: false,
    picks: { write: 'glm-5.4', cheap: 'glm-5.3-flash' },
    models: ['glm-4.5', 'glm-4-plus', 'glm-4-air'] },
  { id: 'openrouter', name: 'OpenRouter', mark: 'R', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/keys', keyPrefix: 'sk-or-', blurb: '一个 Key 用几百个模型', recommended: true,
    picks: { write: 'openai/gpt-6.2-sol', cheap: 'qwen/qwen4-35b-a3b' },
    models: ['anthropic/claude-sonnet-4', 'openai/gpt-4.1', 'deepseek/deepseek-chat', 'google/gemini-2.5-pro'] },
  { id: 'custom', name: '自定义接口', mark: '＋', protocol: 'openai', baseUrl: '',
    keyUrl: '', keyPrefix: '', blurb: 'OpenAI 兼容接口', recommended: false,
    picks: { write: '', cheap: '' },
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

const bundled = loadCatalog();
// 同一个数组对象原地更新，各模块 import 到的引用都能看到刷新后的目录。
export const PROVIDERS = buildProviders(bundled);
export let catalogSyncedAt = bundled?.syncedAt || null;

export const runtimeCatalogFile = config => path.join(config.dataDir, 'model-catalog.json');

/** 换上新目录，立即生效。 */
export function applyCatalog(catalog) {
  PROVIDERS.splice(0, PROVIDERS.length, ...buildProviders(catalog));
  catalogSyncedAt = catalog?.syncedAt || null;
}

const syncedTime = catalog => Date.parse(catalog?.syncedAt) || 0;

/** 启动时：数据目录里的运行时目录比内置的新就用它；损坏或没有服务商时保持内置。 */
export function initCatalog(config) {
  const runtime = loadCatalog(runtimeCatalogFile(config));
  const usable = runtime && Object.keys(runtime.providers).length > 0;
  applyCatalog(usable && syncedTime(runtime) > syncedTime(bundled) ? runtime : bundled);
}

export function getProvider(id) {
  const provider = PROVIDERS.find((p) => p.id === id);
  if (!provider) throw new Error('请选择一个服务商');
  return provider;
}
