// 模型连接 v3 的展示与推算：纯函数，组件和测试共用。
// cfg = GET /api/model-config（契约见 docs/spec/05-设置与连接/model-connect-v3.md）。

/** 小念的四项工作；share = 占总调用量的大致比例，用来估算每月花费。 */
export const WORKS = [
  { key: 'write', label: '写卡', note: '每天把信号写成卡片', advice: '决定卡片质量，建议用写作强的', share: 0.55 },
  { key: 'sift', label: '归并', note: '把同一件事的多条信息合在一起', advice: '杂活，便宜快的就够', share: 0.25 },
  { key: 'refine', label: '先聊两句', note: '拍板前和小念商量改卡', advice: '要跟得上你的话', share: 0.12 },
  { key: 'learn', label: '归纳', note: '从你的拍板里总结新的了解', advice: '一周几次，用好一点的', share: 0.08 },
];
export const ROUTING_KEYS = ['default', ...WORKS.map((w) => w.key)];

export const PRESETS = [
  { id: 'save', label: '省钱', note: '全部用最便宜的能用模型', done: '已切到省钱：全部用最便宜的能用模型' },
  { id: 'balanced', label: '均衡', note: '写卡、归纳用强的，杂活用便宜的', done: '已切到均衡：写卡和归纳用强的', recommended: true },
  { id: 'best', label: '效果优先', note: '全部用写作最强的', done: '已切到效果优先：全部用写作最强的' },
];

/** 连接 / 检查失败的错误码 → 标题 + 下一步。 */
export const CONNECT_ERRORS = {
  invalid_key: { title: 'Key 不对', tip: '检查是否复制完整、是不是这家服务商的 Key。' },
  insufficient_balance: { title: '账户余额不足', tip: '到服务商控制台充值后再检查一次。' },
  bad_endpoint: { title: '接口地址不对，或服务暂时不可用', tip: '核对接口地址，稍后再试。' },
  rate_limited: { title: '请求太频繁', tip: '等一分钟再试。' },
  network: { title: '连不上这个地址', tip: '检查网络，或换一个接口地址。' },
  unknown: { title: '没能连上', tip: '检查 Key 和接口地址。' },
};
export function errorOf(res) {
  const known = CONNECT_ERRORS[res?.code];
  return { title: res?.title || known?.title || CONNECT_ERRORS.unknown.title, tip: res?.tip || known?.tip || CONNECT_ERRORS.unknown.tip };
}

const ORDER = ['anthropic', 'openai', 'deepseek', 'moonshot', 'qwen', 'zhipu', 'openrouter', 'custom'];

export const providersOf = (cfg) => cfg?.providers || [];
export const connectionsOf = (cfg) => cfg?.connections || [];
export const providerOf = (cfg, id) => providersOf(cfg).find((p) => p.id === id) || null;
export const connectionOf = (cfg, id) => connectionsOf(cfg).find((c) => c.id === id) || null;
export const connectionFor = (cfg, providerId) => connectionsOf(cfg).find((c) => c.providerId === providerId) || null;

/** 连接能不能用：没暂停、最近一次检查没失败。 */
export const usable = (conn) => Boolean(conn && conn.enabled !== false && conn.check?.ok !== false);
export const broken = (conn) => Boolean(conn && conn.enabled !== false && conn.check?.ok === false);

/** 粘贴 Key 时猜服务商：前缀明确的 sure=true；只有 sk- 的给出可能的几家。 */
export function detectProvider(key) {
  const k = String(key || '').trim();
  if (!k) return null;
  if (/^sk-ant-/.test(k)) return { id: 'anthropic', sure: true };
  if (/^sk-or-/.test(k)) return { id: 'openrouter', sure: true };
  if (/^sk-(proj|svcacct|admin)-/.test(k)) return { id: 'openai', sure: true };
  if (/^[0-9a-f]{32}\.[A-Za-z0-9]{16}$/.test(k)) return { id: 'zhipu', sure: true };
  if (/^sk-[0-9a-f]{32}$/.test(k)) return { id: 'deepseek', sure: false, alt: ['deepseek', 'qwen', 'moonshot'] };
  if (/^sk-/.test(k)) return { id: null, sure: false, alt: ['deepseek', 'qwen', 'moonshot', 'openai'] };
  return { id: null, sure: false, alt: [] };
}

/** 一条路由 {connectionId, model} → 展示用模型（带服务商、连接）；连接或模型找不到时仍给出名字。 */
export function resolveRef(cfg, ref) {
  if (!ref?.connectionId || !ref.model) return null;
  const conn = connectionOf(cfg, ref.connectionId);
  if (!conn) return null;
  const info = (conn.models || []).find((m) => m.id === ref.model) || { id: ref.model, name: ref.model };
  return { ...info, name: info.name || info.id, conn, provider: providerOf(cfg, conn.providerId) };
}

export const sameRef = (a, b) => Boolean(a && b && a.connectionId === b.connectionId && a.model === b.model);
export const refKey = (ref) => (ref ? `${ref.connectionId}\u0001${ref.model}` : '');

/** 某项工作实际用的模型：后端算好的 effective 优先，没有就按「覆盖 → 默认」自己推。 */
export function effectiveRef(cfg, work) {
  if (cfg?.effective && work in cfg.effective) return cfg.effective[work];
  const r = cfg?.routing || {};
  const own = r[work];
  if (own && usable(connectionOf(cfg, own.connectionId))) return own;
  return r.default && usable(connectionOf(cfg, r.default.connectionId)) ? r.default : null;
}

/** 模型标签：适合写卡 / 便宜快 / 写卡可能不稳。 */
export function modelTags(cfg, m) {
  const p = providerOf(cfg, m?.conn?.providerId || m?.providerId);
  const tags = [];
  if (p?.picks?.write === m?.id) tags.push({ kind: 'write', label: '适合写卡' });
  if (p?.picks?.cheap === m?.id) tags.push({ kind: 'cheap', label: '便宜快' });
  if (m?.structuredOutput === false) tags.push({ kind: 'weak', label: '写卡可能不稳' });
  return tags;
}

/* ---------- 价格与估算 ---------- */

const num = (v) => (Number.isFinite(v) ? v : null);
export function formatTokens(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  return `${Math.round(n / 1000)}K`;
}
export function formatPrice(v) {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '免费';
  return `$${v >= 1 ? +v.toFixed(2) : +v.toPrecision(2)}`;
}
export function formatMoney(v) {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '$0';
  if (v < 0.01) return '不到 $0.01';
  return `$${v >= 10 ? v.toFixed(0) : v.toFixed(2)}`;
}
/** 一行模型说明：上下文 · 输入 / 输出单价。 */
export function modelFacts(m) {
  if (!m) return '';
  const parts = [];
  const ctx = formatTokens(m.contextWindow);
  if (ctx) parts.push(`${ctx} 上下文`);
  if (num(m.inputCostPerM) != null || num(m.outputCostPerM) != null) parts.push(`输入 ${formatPrice(m.inputCostPerM)} / 输出 ${formatPrice(m.outputCostPerM)} 每百万`);
  return parts.join(' · ');
}
/** 每月花费：约 1,000 次调用 × 份额，每次约 3K 输入 + 0.8K 输出。单价未知返回 null。 */
export function monthlyCost(m, share = 1) {
  if (!m || num(m.inputCostPerM) == null || num(m.outputCostPerM) == null) return null;
  return share * (3 * m.inputCostPerM + 0.8 * m.outputCostPerM);
}
/** 一套路由（routing 形状）每月合计；有任一项单价未知时返回 null。 */
export function routingCost(cfg, routing) {
  let total = 0;
  for (const w of WORKS) {
    const m = resolveRef(cfg, routing[w.key] || routing.default);
    const c = monthlyCost(m, w.share);
    if (c == null) return null;
    total += c;
  }
  return total;
}

/* ---------- 预设 ---------- */

function candidates(cfg) {
  return connectionsOf(cfg).filter(usable).flatMap((conn) => (conn.models || []).map((m) => ({ ...m, conn })));
}
const price = (m) => (num(m.inputCostPerM) ?? 99) + (num(m.outputCostPerM) ?? 99);
const ref = (m) => (m ? { connectionId: m.conn.id, model: m.id } : null);

/** 三套预设：从当前能用的连接里挑。没有能用的连接返回 null。 */
export function presetRouting(cfg, kind) {
  const all = candidates(cfg);
  if (!all.length) return null;
  const picks = (k) => all.filter((m) => providerOf(cfg, m.conn.providerId)?.picks?.[k] === m.id);
  const byOrder = (a, b) => ORDER.indexOf(a.conn.providerId) - ORDER.indexOf(b.conn.providerId);
  const solid = all.filter((m) => m.structuredOutput !== false);
  const cheap = [...(picks('cheap').length ? picks('cheap') : solid.length ? solid : all)].sort((a, b) => price(a) - price(b))[0];
  const best = [...picks('write')].sort(byOrder)[0] || cheap;
  const blank = { default: null, write: null, sift: null, refine: null, learn: null };
  if (kind === 'save') return { ...blank, default: ref(cheap) };
  if (kind === 'best') return { ...blank, default: ref(best) };
  const strong = best.id === cheap.id && best.conn.id === cheap.conn.id ? null : ref(best);
  return { ...blank, default: ref(cheap), write: strong, learn: strong };
}

/** 当前路由属于哪套预设；都不是返回 'custom'，没有可用连接返回 ''。 */
export function presetOf(cfg) {
  const r = cfg?.routing || {};
  for (const p of PRESETS) {
    const next = presetRouting(cfg, p.id);
    if (!next) return '';
    if (ROUTING_KEYS.every((k) => refKey(next[k]) === refKey(r[k]))) return p.id;
  }
  return 'custom';
}

/** 路由请求体：只带五项，空的传 null。 */
export function routingPayload(routing) {
  return Object.fromEntries(ROUTING_KEYS.map((k) => [k, routing?.[k]?.connectionId && routing[k].model ? { connectionId: routing[k].connectionId, model: routing[k].model } : null]));
}
