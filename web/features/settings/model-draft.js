// 模型连接的草稿与展示：纯函数，组件和测试共用。
// cfg = GET /api/model-config 的结果；devices = GET /api/model-devices 的 devices。

export const SUBSCRIPTION = 'subscription';

/** 「模型分工」的四项工作 → 连接上的字段。写卡就是这条连接的默认模型。 */
export const DIVISION = [
  { key: 'translateModel', label: '写卡', note: '每天把信号写成卡片，建议用最强的模型' },
  { key: 'siftModel', label: '归并', note: '把同一件事的多条信号合在一起，便宜快速的就够' },
  { key: 'refineModel', label: '先聊两句', note: '拍板前和小念商量改卡' },
  { key: 'learnModel', label: '归纳', note: '从你的拍板里总结新的了解' },
];
const OVERRIDE_KEYS = ['siftModel', 'refineModel', 'learnModel'];

/** 添加连接第一步的服务商卡片。顺序即展示顺序；id 对应后端服务商。 */
export const PROVIDER_CARDS = [
  { id: 'openai', blurb: 'GPT 系列' },
  { id: 'anthropic', blurb: 'Claude 系列' },
  { id: 'deepseek', blurb: '国内直连，价格低' },
  { id: 'qwen', blurb: '阿里云百炼' },
  { id: 'moonshot', blurb: '长文本见长' },
  { id: 'zhipu', blurb: 'GLM 系列' },
  { id: 'openrouter', blurb: '一个 Key 用多家模型', recommended: true },
  { id: 'custom', blurb: '兼容 OpenAI 格式的任意地址' },
];

/** POST /api/model-config/models 的错误码 → 标题 + 下一步建议。 */
export const MODEL_FETCH_ERRORS = {
  invalid_key: { title: 'Key 不对', tip: '检查是否复制完整、是不是这家服务商的 Key。' },
  insufficient_balance: { title: '账户余额不足', tip: '到服务商控制台充值后再试。' },
  bad_endpoint: { title: '接口地址不对，或服务暂时不可用', tip: '核对「高级」里的接口地址。' },
  rate_limited: { title: '请求太频繁', tip: '等一分钟再点一次。' },
  network: { title: '连不上这个地址', tip: '检查网络，或换一个接口地址。' },
  unknown: { title: '没能获取模型列表', tip: '检查 Key 和接口地址；也可以跳过，手动填写模型名。' },
};

const providersOf = (cfg) => cfg?.providers || [];
const subsOf = (cfg) => cfg?.subscriptionAdapters || [];
export const providerOf = (cfg, id) => providersOf(cfg).find((p) => p.id === id) || null;
export const adapterOf = (cfg, providerId) => subsOf(cfg).find((s) => s.providerId === providerId) || subsOf(cfg)[0] || null;
const firstDevice = (devices = []) => devices.find((d) => d.online) || devices[0];

export function blankDraft() {
  return {
    id: '', name: '', mode: 'byok', providerId: '', baseUrl: '', deviceId: '', apiKey: '', hasKey: false,
    translateModel: '', siftModel: '', refineModel: '', learnModel: '',
  };
}

/** 新连接没填名称时的默认名。 */
export function defaultConnName(cfg, mode, providerId) {
  if (mode === SUBSCRIPTION) return `${adapterOf(cfg, providerId)?.name || '本机'} 订阅`;
  return `${providerOf(cfg, providerId)?.name || providerId} 连接`;
}

/** 第一步选了服务商（或 'subscription'）后的新草稿。 */
export function draftForChoice(cfg, devices, choice) {
  if (choice === SUBSCRIPTION) {
    return { ...blankDraft(), mode: SUBSCRIPTION, providerId: subsOf(cfg)[0]?.providerId || 'anthropic', deviceId: firstDevice(devices)?.id || '' };
  }
  return { ...blankDraft(), providerId: choice, baseUrl: providerOf(cfg, choice)?.baseUrl || '' };
}

/** 编辑已有连接：预填，密钥留空表示不改。 */
export function draftFromConnection(conn) {
  return {
    ...blankDraft(),
    id: conn.id || '',
    name: conn.name || '',
    mode: conn.mode === SUBSCRIPTION ? SUBSCRIPTION : 'byok',
    providerId: conn.providerId || '',
    baseUrl: conn.baseUrl || '',
    deviceId: conn.deviceId || '',
    hasKey: Boolean(conn.hasKey),
    ...divisionOf(conn),
  };
}

/** 连接上四项工作各用哪个模型；跟随写卡的留空。 */
export function divisionOf(conn) {
  const base = conn?.translateModel || '';
  const out = { translateModel: base };
  for (const k of OVERRIDE_KEYS) out[k] = conn?.[k] && conn[k] !== base ? conn[k] : '';
  return out;
}

/** 提交 / 测试用的请求体。名称留空时套默认名；密钥留空表示不修改。 */
export function draftToPayload(draft, cfg) {
  const mode = draft.mode === SUBSCRIPTION ? SUBSCRIPTION : 'byok';
  const providerId = String(draft.providerId || '').trim();
  const apiKey = String(draft.apiKey || '').trim();
  const id = String(draft.id || '').trim();
  return {
    ...(id ? { id } : {}),
    name: String(draft.name || '').trim() || defaultConnName(cfg, mode, providerId),
    mode,
    providerId,
    ...(mode === 'byok' ? { baseUrl: String(draft.baseUrl || '').trim() } : { deviceId: String(draft.deviceId || '') }),
    ...(mode === 'byok' && apiKey ? { apiKey } : {}),
    translateModel: String(draft.translateModel || '').trim(),
    siftModel: String(draft.siftModel || '').trim(),
    refineModel: String(draft.refineModel || '').trim(),
    learnModel: String(draft.learnModel || '').trim(),
  };
}

/** 已保存连接的请求体（不带密钥，后端用已存的）；extra 覆盖分工字段。 */
export function savedConnPayload(conn, extra = {}) {
  return {
    id: conn.id,
    name: conn.name,
    mode: conn.mode,
    providerId: conn.providerId,
    ...(conn.mode === 'byok' ? { baseUrl: conn.baseUrl } : { deviceId: conn.deviceId || '' }),
    translateModel: conn.translateModel || '',
    siftModel: conn.siftModel || '',
    refineModel: conn.refineModel || '',
    learnModel: conn.learnModel || '',
    ...extra,
  };
}

/** 「检查并获取模型」的请求体：编辑时没填新 Key 就用已保存的。 */
export function modelsRequest(draft) {
  const apiKey = String(draft.apiKey || '').trim();
  if (draft.id && !apiKey && draft.hasKey) return { connectionId: draft.id };
  return { providerId: draft.providerId, baseUrl: String(draft.baseUrl || '').trim(), apiKey };
}

/** 目录快照里这家服务商的模型（没拉取时的候选）。 */
export function catalogModels(cfg, providerId) {
  const p = providerOf(cfg, providerId);
  if (!p) return [];
  const info = p.modelInfo || {};
  const ids = [...new Set([...(p.models || []), ...Object.keys(info)])];
  return ids.map((id) => ({ id, name: info[id]?.name || id, inCatalog: Boolean(info[id]), ...info[id] }))
    .sort((a, b) => Number(b.inCatalog) - Number(a.inCatalog) || (b.releaseDate || '').localeCompare(a.releaseDate || ''));
}

/** 候选模型：拉取到的优先（后端已和目录合并），否则用目录；再补上当前已选但不在列表里的。 */
export function modelChoices(cfg, providerId, fetched, extraIds = []) {
  const list = fetched?.length ? fetched : catalogModels(cfg, providerId);
  const seen = new Set(list.map((m) => m.id));
  const extras = extraIds.filter((id) => id && !seen.has(id) && seen.add(id)).map((id) => ({ id, name: id, inCatalog: false }));
  return [...extras, ...list];
}

export function filterModels(list, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter((m) => m.id.toLowerCase().includes(q) || String(m.name || '').toLowerCase().includes(q));
}

function formatTokens(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  return `${Math.round(n / 1000)}K`;
}

function formatPrice(v) {
  if (!Number.isFinite(v)) return '';
  if (v === 0) return '免费';
  return `$${v >= 1 ? +v.toFixed(2) : +v.toPrecision(2)}`;
}

/** 一个模型的说明：上下文、单价、结构化输出。都没有时返回空数组。 */
export function modelFacts(m) {
  if (!m) return [];
  const facts = [];
  const ctx = formatTokens(m.contextWindow);
  if (ctx) facts.push(`上下文 ${ctx}`);
  if (Number.isFinite(m.inputCostPerM) || Number.isFinite(m.outputCostPerM)) {
    facts.push(`每百万 token 输入 ${formatPrice(m.inputCostPerM) || '—'} · 输出 ${formatPrice(m.outputCostPerM) || '—'}`);
  }
  if (m.structuredOutput === true) facts.push('支持结构化输出');
  else if (m.structuredOutput === false) facts.push('不支持结构化输出，写卡可能不稳');
  return facts;
}

/** 列表里一条连接的副标题：服务商 · 模型（订阅再带上电脑）。 */
export function connectionSummary(conn, cfg, devices = []) {
  if (conn.mode === SUBSCRIPTION) {
    const device = devices.find((d) => d.id === conn.deviceId);
    return [
      `本机订阅 · ${adapterOf(cfg, conn.providerId)?.name || conn.providerId}`,
      conn.translateModel || '订阅默认模型',
      device ? `${device.name}（${device.online ? '在线' : '离线'}）` : '还没选电脑',
    ].join(' · ');
  }
  return `${providerOf(cfg, conn.providerId)?.name || conn.providerId} · ${conn.translateModel || '未选模型'}`;
}

/** 设备授权短码：去掉空格与横线、转大写，凑满 8 位时补回横线。 */
export function normalizeUserCode(value) {
  const raw = String(value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8);
  return raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
}

/** 本机连接命令：本地默认地址可以省略。 */
export function deviceCommand(origin = globalThis.location?.origin || '') {
  return !origin || origin === 'http://localhost:4180' ? 'npm run device' : `npm run device -- ${origin}`;
}
