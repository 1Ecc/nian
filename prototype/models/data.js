// 模型连接效果图共用：服务商目录、模型目录（取自 server/llm/catalog.json 的真实快照）、Key 识别、格式化。
window.M = (() => {
  const P = [
    { id: 'deepseek', name: 'DeepSeek', mark: 'D', color: '#4D6BFE', blurb: '国内直连 · 价格低', keyUrl: 'https://platform.deepseek.com/api_keys', base: 'https://api.deepseek.com/v1', hint: 'sk-' },
    { id: 'anthropic', name: 'Anthropic', mark: 'A', color: '#C96442', blurb: 'Claude 系列 · 写作最稳', keyUrl: 'https://console.anthropic.com/settings/keys', base: 'https://api.anthropic.com', hint: 'sk-ant-' },
    { id: 'openai', name: 'OpenAI', mark: 'O', color: '#10A37F', blurb: 'GPT 系列', keyUrl: 'https://platform.openai.com/api-keys', base: 'https://api.openai.com/v1', hint: 'sk-proj-' },
    { id: 'openrouter', name: 'OpenRouter', mark: 'R', color: '#6467F2', blurb: '一个 Key 用几百个模型', keyUrl: 'https://openrouter.ai/keys', base: 'https://openrouter.ai/api/v1', hint: 'sk-or-', rec: true },
    { id: 'qwen', name: '通义千问', mark: '千', color: '#615CED', blurb: '阿里云百炼 · 国内直连', keyUrl: 'https://bailian.console.aliyun.com/', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', hint: 'sk-' },
    { id: 'moonshot', name: 'Kimi', mark: 'K', color: '#1F2328', blurb: '月之暗面 · 长文本', keyUrl: 'https://platform.moonshot.cn/console/api-keys', base: 'https://api.moonshot.cn/v1', hint: 'sk-' },
    { id: 'zhipu', name: '智谱', mark: '智', color: '#3859FF', blurb: 'GLM 系列 · 有免费模型', keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', base: 'https://open.bigmodel.cn/api/paas/v4', hint: '' },
    { id: 'custom', name: '自定义接口', mark: '+', color: '#8A8D94', blurb: '兼容 OpenAI 格式的任意地址', keyUrl: '', base: '', hint: '' },
  ];
  // 每家的模型：id, name, ctx(K), in/out 美元每百万 token, so=结构化输出, tag=推荐用途
  const MODELS = {
    deepseek: [
      ['deepseek-v4-pro', 'DeepSeek V4 Pro', 1024, 0.66, 1.98, true, 'write'],
      ['deepseek-flash', 'DeepSeek V4.1 Flash', 1024, 0.15, 0.6, true, 'cheap'],
      ['deepseek-v4-flash', 'DeepSeek V4 Flash', 1024, 0.15, 0.6, true],
      ['deepseek-reasoner', 'DeepSeek Reasoner', 128, 0.55, 2.19, true],
    ],
    anthropic: [
      ['claude-sonnet-5-5', 'Claude Sonnet 5.5', 1000, 2, 10, true, 'write'],
      ['claude-opus-5-5', 'Claude Opus 5.5', 1000, 4, 20, true],
      ['claude-haiku-5-5', 'Claude Haiku 5.5', 1000, 0.1, 0.5, true, 'cheap'],
      ['claude-fable-5-2', 'Claude Fable 5.2', 1000, 8, 40, true],
    ],
    openai: [
      ['gpt-6.2-sol', 'GPT-6.2 Sol', 1050, 2, 10, true, 'write'],
      ['gpt-6.2-astra', 'GPT-6.2 Astra', 1050, 8, 40, true],
      ['gpt-6.1-mini', 'GPT-6.1 mini', 400, 0.2, 0.8, true, 'cheap'],
    ],
    openrouter: [
      ['anthropic/claude-sonnet-5-5', 'Claude Sonnet 5.5', 1000, 2, 10, true, 'write'],
      ['deepseek/deepseek-v4-flash', 'DeepSeek V4 Flash', 1024, 0.15, 0.6, true, 'cheap'],
      ['qwen/qwen4-35b-a3b', 'Qwen4 35B-A3B', 1024, 0.06, 0.36, true],
      ['minimax/minimax-m4', 'MiniMax-M4', 1000, 0.8, 3.1, false],
      ['openrouter/flint-1.1:free', 'Flint 1.1 (free)', 256, 0, 0, false],
    ],
    qwen: [
      ['qwen4-max', 'Qwen4 Max', 1000, 1.5, 4.49, true, 'write'],
      ['qwen4-35b-a3b', 'Qwen4 35B-A3B', 1000, 0.06, 0.36, true, 'cheap'],
      ['glm-5.4', 'GLM-5.4', 1024, 1.2, 4.2, true],
    ],
    moonshot: [
      ['kimi-k3.1-pro', 'Kimi K3.1 Pro', 1024, 1.94, 10.17, true, 'write'],
      ['kimi-k3', 'Kimi K3', 1024, 2.99, 14.94, true],
      ['kimi-k2.7-code', 'Kimi K2.7 Code', 256, 0.97, 4.03, true, 'cheap'],
    ],
    zhipu: [
      ['glm-5.4', 'GLM-5.4', 1000, 1.2, 4.18, true, 'write'],
      ['glm-5.3-flash', 'GLM-5.3 Flash', 1000, 0.12, 0.42, true, 'cheap'],
      ['glm-5.3-flashx', 'GLM-5.3 FlashX', 1000, 0.3, 1.05, true],
    ],
    custom: [],
  };
  const models = (pid) => (MODELS[pid] || []).map(([id, name, ctx, inp, out, so, tag]) => ({ id, name, ctx, inp, out, so, tag, pid }));
  const prov = (id) => P.find((p) => p.id === id);

  // 小念的四项工作；share = 占总调用量的大致比例（用来估算每月花费）
  const TASKS = [
    { key: 'write', label: '写卡', note: '每天把信号写成卡片', advice: '决定卡片质量，建议用写作强的', share: 0.55 },
    { key: 'sift', label: '归并', note: '把同一件事的多条信息合在一起', advice: '杂活，便宜快的就够', share: 0.25 },
    { key: 'refine', label: '先聊两句', note: '拍板前和小念商量改卡', advice: '要跟得上你的话', share: 0.12 },
    { key: 'learn', label: '归纳', note: '从你的拍板里总结新的了解', advice: '一周几次，用好一点的', share: 0.08 },
  ];
  // 按每月约 1,000 次调用、每次 3K 输入 + 0.8K 输出 估算
  const monthly = (m, share = 1) => (m ? (1000 * share * (3 * m.inp + 0.8 * m.out)) / 1000 : 0);

  /** 粘贴 Key 时猜服务商：前缀明确的直接认出，只有 sk- 的说「可能是」。 */
  function detect(key) {
    const k = String(key || '').trim();
    if (!k) return null;
    if (/^sk-ant-/.test(k)) return { id: 'anthropic', sure: true };
    if (/^sk-or-/.test(k)) return { id: 'openrouter', sure: true };
    if (/^sk-(proj|svcacct)-/.test(k)) return { id: 'openai', sure: true };
    if (/^[0-9a-f]{32}\.[A-Za-z0-9]{16}$/.test(k)) return { id: 'zhipu', sure: true };
    if (/^sk-[0-9a-f]{32}$/.test(k)) return { id: 'deepseek', sure: false, alt: ['qwen', 'moonshot'] };
    if (/^sk-/.test(k)) return { id: null, sure: false, alt: ['deepseek', 'qwen', 'moonshot', 'openai'] };
    return { id: null, sure: false };
  }
  const mask = (k) => (k ? `${k.slice(0, k.startsWith('sk-ant') ? 7 : 3)}••••${k.slice(-4)}` : '');
  const price = (v) => (v === 0 ? '免费' : `$${v >= 1 ? +v.toFixed(2) : +v.toPrecision(2)}`);
  const ctx = (k) => (k >= 1000 ? `${+(k / 1000).toFixed(1)}M` : `${k}K`);
  const money = (v) => (v < 0.01 ? '不到 $0.01' : `$${v >= 10 ? v.toFixed(0) : v.toFixed(2)}`);

  /** 初始状态：returning 有三条连接（一条 Key 失效），new 什么都没有。 */
  function initial(kind) {
    if (kind === 'new') return { conns: [], def: null, div: {} };
    return {
      conns: [
        { pid: 'deepseek', key: 'sk-demo-0000', status: 'ok', checked: '今天 09:12', on: true, n: 4 },
        { pid: 'anthropic', key: 'sk-ant-demo-0000', status: 'ok', checked: '昨天 22:40', on: true, n: 4 },
        { pid: 'openrouter', key: 'sk-or-v1-5e0f9a7731c2', status: 'bad', err: '余额不足', tip: '到 OpenRouter 充值后点「重新检查」', checked: '今天 06:00', on: true, n: 5 },
      ],
      def: 'deepseek:deepseek-flash',
      div: { write: 'anthropic:claude-sonnet-5-5' },
    };
  }
  const usage = { calls: 214, cost: 0.38, byTask: { write: 0.29, sift: 0.04, refine: 0.03, learn: 0.02 }, days: [22, 31, 28, 35, 30, 33, 35] };

  const qs = new URLSearchParams(location.search);
  document.documentElement.dataset.theme = qs.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  return { P, prov, models, TASKS, monthly, detect, mask, price, ctx, money, initial, usage, kind: qs.get('state') || 'returning' };
})();
