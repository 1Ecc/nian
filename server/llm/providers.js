// 服务商目录只描述能力；不持有用户凭据、连接或订阅。
export const PROVIDERS = [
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

export function getProvider(id) {
  const provider = PROVIDERS.find((p) => p.id === id);
  if (!provider) throw new Error('请选择一个服务商');
  return provider;
}
