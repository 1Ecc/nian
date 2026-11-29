import { UserError } from '../follow.js';

export const SUBSCRIPTION_OWNER_ONLY = '仅系统主人账号可使用本机订阅连接，请添加自有 API 密钥';

export function assertSubscriptionAccess(user, input) {
  if (user && user.role !== 'owner' && (input?.mode === 'subscription' || ['cli', 'codex'].includes(input?.provider))) {
    throw new UserError(SUBSCRIPTION_OWNER_ONLY, 403);
  }
}

// 订阅权益归服务商管理。当前适配本机工具；未来的官方 OAuth 适配器在此注册。
// 不读取、复制或托管 CLI 的登录 token，也不伪造剩余额度。
export const SUBSCRIPTION_ADAPTERS = [
  { id: 'codex-cli', providerId: 'openai', name: 'ChatGPT / Codex', command: 'codex', login: 'codex login',
    description: '使用运行小念的这台机器上已登录的 Codex。请先以 ChatGPT 账户登录；适用模型与额度由你的方案决定。',
    docsUrl: 'https://developers.openai.com/codex/auth/' },
  { id: 'claude-cli', providerId: 'anthropic', name: 'Claude', command: 'claude', login: 'claude auth login',
    description: '使用运行小念的这台机器上已登录的 Claude Code。请确认使用订阅账户，而非 API 计费。',
    docsUrl: 'https://code.claude.com/docs/en/headless' },
];

export function getSubscriptionAdapter(providerId) {
  const adapter = SUBSCRIPTION_ADAPTERS.find((a) => a.providerId === providerId);
  if (!adapter) throw new Error('这家服务商暂未支持订阅连接，请使用自带密钥');
  return adapter;
}

export function buildSubscription(connectionId, providerId) {
  const adapter = getSubscriptionAdapter(providerId);
  return { id: `${connectionId}-subscription`, providerId, adapterId: adapter.id, credentialSource: 'local-cli', quota: 'provider-managed', costOwner: 'user' };
}
