// 服务商目录只描述能力；不持有用户凭据、连接或订阅。
export const PROVIDERS = [
  { id: 'openai', name: 'OpenAI', mark: 'O', protocol: 'openai', baseUrl: 'https://api.openai.com/v1' },
  { id: 'anthropic', name: 'Anthropic', mark: 'A', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com' },
  { id: 'deepseek', name: 'DeepSeek', mark: 'D', protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'qwen', name: '通义千问', mark: '千', protocol: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'moonshot', name: 'Kimi', mark: 'K', protocol: 'openai', baseUrl: 'https://api.moonshot.cn/v1' },
  { id: 'zhipu', name: '智谱', mark: '智', protocol: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'openrouter', name: 'OpenRouter', mark: 'R', protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'custom', name: '自定义接口', mark: '＋', protocol: 'openai', baseUrl: '' },
];

export function getProvider(id) {
  const provider = PROVIDERS.find((p) => p.id === id);
  if (!provider) throw new Error('请选择一个服务商');
  return provider;
}
