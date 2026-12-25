// 与后端通信：请求、错误类型、SSE 流式读取。
const enc = encodeURIComponent;

const PUBLIC_AUTH_PATHS = new Set([
  '/api/auth/status',
  '/api/auth/challenge',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/logout',
]);

/** 后端返回非 2xx。message 是可直接给用户看的人话。 */
export class ApiError extends Error {
  constructor(message, { status = 0, data = null, path = '' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.path = path;
  }
}

/** 登录失效（401）。 */
export class UnauthorizedError extends ApiError {
  constructor(message, opts) {
    super(message, { ...opts, status: 401 });
    this.name = 'UnauthorizedError';
  }
}

/** 连不上服务（断网、服务没起）。 */
export class NetworkError extends ApiError {
  constructor(message = '连不上小念，请检查网络后重试', opts) {
    super(message, opts);
    this.name = 'NetworkError';
  }
}

// resetSession 在清空分片前推进代次，旧请求的 401 不能注销新会话。
let sessionEpoch = 0;
export const getSessionEpoch = () => sessionEpoch;
export function advanceSessionEpoch() {
  sessionEpoch += 1;
}

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null;
}

function qs(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

/** 网关、反向代理返回的错误页（HTML 或一长串纯文本）不给用户看原文，按状态码换成人话。 */
function gatewayMessage(status) {
  if (status === 502 || status === 503) return '小念暂时没响应，可能在重启，稍等一会儿再试';
  if (status === 504) return '等太久没回音，事情可能还在后台跑，稍后刷新看看';
  if (status === 413) return '内容太长了，删短一点再试';
  if (status === 429) return '操作太频繁，稍等一会儿再试';
  return status >= 500 ? '小念这边出了点问题，稍后再试' : `请求没成功（${status}），稍后再试`;
}
const looksLikeMarkup = (text) => /^\s*</.test(text) || /<\/?(html|body|head|title|h1|center|hr)\b/i.test(text);

async function readPayload(res) {
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    try { return await res.json(); } catch { return null; }
  }
  const text = await res.text().catch(() => '');
  try { return text ? JSON.parse(text) : null; } catch {
    if (!text) return null;
    // 成功状态却拿到 HTML（例如被强制登录页、离线页拦截），不能当作正常数据。
    if (res.ok) return { error: gatewayMessage(502), notJson: true };
    return { error: looksLikeMarkup(text) || text.length > 200 ? gatewayMessage(res.status) : text, notJson: true };
  }
}

// 只限制启动读取和拍板写入。模型、流式请求沿用各自的等待策略。
const startupReads = new Set(['/api/auth/status', '/api/state', '/api/public/signals/summary']);
const decisionWrite = /^\/api\/cards\/[^/]+\/(decide|undo|reason)$/;

async function fetchTransport(method, path, body) {
  const epoch = sessionEpoch;
  const isRead = method === 'GET' || method === 'HEAD';
  const bounded = isRead ? startupReads.has(path) : method === 'POST' && decisionWrite.test(path);
  const signal = bounded ? globalThis.AbortSignal?.timeout?.(15_000) : undefined;
  let res;
  try {
    res = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      ...(isRead ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    });
  } catch {
    throw new NetworkError(signal?.aborted ? '请求超时，请检查网络后重试' : undefined, { path });
  }
  const data = await readPayload(res);
  if (signal?.aborted) throw new NetworkError('请求超时，请检查网络后重试', { path });
  // 迟到的响应不得把上一个账号的数据、错误详情或失效通知带入新会话。
  if (epoch !== sessionEpoch) {
    const ErrorType = res.status === 401 ? UnauthorizedError : ApiError;
    throw new ErrorType('账号已切换，已忽略旧请求', { path });
  }
  if (res.ok && data?.notJson) throw new ApiError(data.error, { status: res.status, data: null, path });
  if (!res.ok) {
    const cleanPath = String(path || '').split('?')[0];
    const message = data?.error || gatewayMessage(res.status);
    if (res.status === 401) {
      if (!PUBLIC_AUTH_PATHS.has(cleanPath) && !cleanPath.startsWith('/api/public/')) {
        unauthorizedHandler?.(data?.error || '登录已失效，请重新登录');
      }
      throw new UnauthorizedError(message, { data, path });
    }
    throw new ApiError(message, { status: res.status, data, path });
  }
  return data;
}

let transport = fetchTransport;

/** 换掉底层请求（演示模式用内存实现，不连后端）。 */
export function setTransport(fn) {
  transport = typeof fn === 'function' ? fn : fetchTransport;
}

export function api(method, path, body) {
  return transport(String(method || 'GET').toUpperCase(), path, body);
}

/**
 * 读取 text/event-stream，逐条产出 { event, data }（data 尽量解析成 JSON）。
 * 给「改一改」「我的对话」流式输出预留；后端接口就绪前没有调用方。
 */
export async function* streamSSE(path, { method = 'POST', body, signal } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      signal,
      headers: { Accept: 'text/event-stream', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    throw new NetworkError(undefined, { path });
  }
  if (!res.ok || !res.body) {
    const data = await readPayload(res);
    throw new ApiError(data?.error || `请求失败 (${res.status})`, { status: res.status, data, path });
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let cut;
    while ((cut = buf.search(/\r?\n\r?\n/)) >= 0) {
      const raw = buf.slice(0, cut);
      buf = buf.slice(cut).replace(/^\r?\n\r?\n/, '');
      let event = 'message';
      const lines = [];
      for (const line of raw.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) lines.push(line.slice(5).replace(/^ /, ''));
      }
      if (!lines.length) continue;
      const text = lines.join('\n');
      let data = text;
      try { data = JSON.parse(text); } catch { /* 纯文本片段 */ }
      yield { event, data };
    }
  }
}

export const client = {
  getState: () => api('GET', '/api/state'),
  markTodaySeen: () => api('POST', '/api/today/seen', {}),

  decideCard: (id, v) => api('POST', `/api/cards/${enc(id)}/decide`, { v }),
  setCardReason: (id, reason) => api('POST', `/api/cards/${enc(id)}/reason`, { reason: String(reason || '') }),
  undoCard: (id) => api('POST', `/api/cards/${enc(id)}/undo`, {}),
  refineCard: (id, payload) => api('POST', `/api/cards/${enc(id)}/refine`, payload),
  forgeCard: (id, applyPatch = true) => api('POST', `/api/cards/${enc(id)}/forge`, { applyPatch: Boolean(applyPatch) }),

  setTrialStep: (id, i, done) => api('POST', `/api/trials/${enc(id)}/step`, { i: Number(i), done: Boolean(done) }),
  addTrialNote: (id, text, kind = 'progress') => api('POST', `/api/trials/${enc(id)}/note`, { text, kind }),
  setTrialResult: (id, r, impact) => api('POST', `/api/trials/${enc(id)}/result`, {
    r,
    ...(impact && String(impact).trim() ? { impact: String(impact).trim() } : {}),
  }),

  addWish: (payload) => api('POST', '/api/waits/wish', payload),
  editWait: (id, payload) => api('PUT', `/api/waits/${enc(id)}`, payload),
  dropWait: (id) => api('POST', `/api/waits/${enc(id)}/drop`, {}),
  reopenLedger: (id) => api('POST', `/api/ledger/${enc(id)}/reopen`, {}),

  getFollowItem: (kind, id) => api('GET', `/api/follow/items/${enc(kind)}/${enc(id)}`),
  getFollowExport: (kind, id) => api('GET', `/api/follow/export/${enc(kind)}/${enc(id)}`),
  recordFollowLaunch: (kind, id) => api('POST', `/api/follow/export/${enc(kind)}/${enc(id)}/launch`, {}),

  getPublicSignalsSummary: () => api('GET', '/api/public/signals/summary'),
  getPublicSignalItems: (params) => api('GET', `/api/public/signals/items${qs(params)}`),
  getPublicSignalShifts: (params) => api('GET', `/api/public/signals/shifts${qs(params)}`),
  getPublicSignalShift: (id) => api('GET', `/api/public/signals/shifts/${enc(id)}`),

  getSignalItems: (params) => api('GET', `/api/signals/items${qs(params)}`),
  getSignalShifts: (params) => api('GET', `/api/signals/shifts${qs(params)}`),
  getSignalShift: (id) => api('GET', `/api/signals/shifts/${enc(id)}`),
  getSignalCards: (params) => api('GET', `/api/signals/cards${qs(params)}`),
  prioritizeShift: (id, prioritized) => api('POST', `/api/signals/shifts/${enc(id)}/prioritize`,
    prioritized === undefined ? {} : { prioritized: Boolean(prioritized) }),
  promoteEmerging: (id) => api('POST', `/api/signals/emerging/${enc(id)}/promote`, {}),
  rescueSignalItem: (id, toggle = true) => api('POST', `/api/signals/items/${enc(id)}/rescue`, { toggle: Boolean(toggle) }),

  putDimension: (id, payload) => api('PUT', `/api/me/dimensions/${enc(id)}`, payload),
  resetDimension: (id) => api('POST', `/api/me/dimensions/${enc(id)}/reset`, {}),
  revokeTimelineEvent: (dimId, eventId) => api('POST', `/api/me/dimensions/${enc(dimId)}/timeline/${enc(eventId)}/revoke`, {}),
  putConditions: (payload) => api('PUT', '/api/me/conditions', payload),
  sendMeDialog: (payload) => api('POST', '/api/me/dialog', payload),
  commitMeDialog: (payload) => api('POST', '/api/me/dialog/commit', payload),
  summarizeDiscoveries: () => api('POST', '/api/me/discoveries/summarize', {}),
  writePortrait: () => api('POST', '/api/me/portrait', {}),
  resolveDiscovery: (id, action) => api('POST', `/api/me/discoveries/${enc(id)}/${enc(action)}`, {}),
  // 记忆（ADR-0018）：念头、事实、修订；对话收尾 / 取消；校准；粘贴导入。
  addIntent: (payload) => api('POST', '/api/me/intents', payload),
  patchIntent: (id, payload) => api('PATCH', `/api/me/intents/${enc(id)}`, payload),
  removeLens: (id, text) => api('POST', `/api/me/intents/${enc(id)}/lenses/remove`, { text }),
  addFact: (payload) => api('POST', '/api/me/facts', payload),
  patchFact: (id, payload) => api('PATCH', `/api/me/facts/${enc(id)}`, payload),
  retireMemory: (type, id) => api('POST', `/api/me/${enc(type)}/${enc(id)}/retire`, {}),
  forgetMemory: (type, id) => api('POST', `/api/me/${enc(type)}/${enc(id)}/forget`, {}),
  undoRevision: (id) => api('POST', `/api/me/revisions/${enc(id)}/undo`, {}),
  finishMeDialog: (sessionId) => api('POST', '/api/me/dialog/finish', { sessionId }),
  cancelMeDialog: (sessionId) => api('POST', '/api/me/dialog/cancel', { sessionId }),
  getCalibration: () => api('GET', '/api/me/calibration'),
  sendCalibration: (answers, watchSelected = false) => api('POST', '/api/me/calibration', { answers, watchSelected }),
  importMemory: (text) => api('POST', '/api/me/import', { text }),

  getSettings: () => api('GET', '/api/settings'),
  putSettings: (payload) => api('PUT', '/api/settings', payload),
  exportSettingsData: () => api('GET', '/api/settings/export'),

  getModelConfig: () => api('GET', '/api/model-config'),
  getModelUsage: () => api('GET', '/api/model-config/usage'),
  connectModel: (payload) => api('POST', '/api/model-config/connect', payload),
  checkModelConnection: (id) => api('POST', `/api/model-config/connections/${enc(id)}/check`, {}),
  patchModelConnection: (id, payload) => api('PATCH', `/api/model-config/connections/${enc(id)}`, payload),
  deleteModelConnection: (id) => api('DELETE', `/api/model-config/connections/${enc(id)}`, {}),
  putModelRouting: (routing) => api('PUT', '/api/model-config/routing', routing),

  addSource: (text, why = '') => api('POST', '/api/sources', { text, why }),
  previewSource: (text) => api('POST', '/api/sources/preview', { text }),
  withdrawRequest: (id) => api('POST', `/api/source-requests/${enc(id)}/withdraw`, {}),
  approveRequest: (id) => api('POST', `/api/admin/source-requests/${enc(id)}/approve`, {}),
  rejectRequest: (id, reason) => api('POST', `/api/admin/source-requests/${enc(id)}/reject`, { reason }),
  wechatCatalog: () => api('GET', '/api/wechat-catalog'),
  toggleCatalog: (name, enabled) => api('POST', '/api/admin/wechat-catalog/toggle', { name, enabled }),
  testXBridge: () => api('POST', '/api/admin/bridges/x/test', {}),
  toggleSource: (id) => api('POST', `/api/sources/${enc(id)}/toggle`, {}),
  testSource: (id) => api('POST', `/api/sources/${enc(id)}/test`, {}),
  deleteSource: (id) => api('DELETE', `/api/sources/${enc(id)}`, {}),
  importOpml: (opml) => api('POST', '/api/sources/import-opml', { opml }),
  exportOpml: () => api('GET', '/api/sources/export.opml'),

  addDrop: (text, { sub = false, dest = 'daily' } = {}) => api('POST', '/api/drops', { text, sub, dest }),
  readDrop: (url) => api('POST', '/api/drops/read', { url }),

  submitFeedback: ({ kind, text, contact, page }) => api('POST', '/api/feedback', { kind, text, contact, page }),
  adminFeedback: (params = {}) => api('GET', `/api/admin/feedback${qs(params)}`),
  markFeedbackSeen: () => api('POST', '/api/admin/feedback/seen', {}),
  glanceDrop: (url) => api('POST', '/api/drops/glance', { url }),
  putProfile: (payload) => api('PUT', '/api/profile', payload),
  draftProfile: (text) => api('POST', '/api/profile/draft', { text }),
  runPipeline: () => api('POST', '/api/run', {}),
  startFirstRound: () => api('POST', '/api/first-round', {}),

  getAuthStatus: () => api('GET', '/api/auth/status'),
  getAuthChallenge: (action) => api('POST', '/api/auth/challenge', { action }),
  authLogin: (payload) => api('POST', '/api/auth/login', payload),
  authRegister: (payload) => api('POST', '/api/auth/register', payload),
  authLogout: () => api('POST', '/api/auth/logout', {}),
  getAuthMe: () => api('GET', '/api/auth/me'),
  updateAuthMe: (payload) => api('PUT', '/api/auth/me', payload),
  changePassword: (payload) => api('POST', '/api/auth/password', payload),
  getAuthSessions: () => api('GET', '/api/auth/sessions'),
  revokeAuthSession: (id) => api('DELETE', `/api/auth/sessions/${enc(id)}`, {}),

  getAdminUsers: () => api('GET', '/api/admin/users'),
  setAdminUserStatus: (id, disabled) => api('PUT', `/api/admin/users/${enc(id)}/status`, { disabled: Boolean(disabled) }),
};
