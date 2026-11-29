const enc = encodeURIComponent;

function qs(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export async function api(method, path, body) {
  const upper = String(method || 'GET').toUpperCase();
  const isRead = upper === 'GET' || upper === 'HEAD';
  const init = {
    method: upper,
    credentials: 'same-origin',
    ...(isRead ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    }),
  };
  const res = await fetch(path, init);
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    const text = await res.text().catch(() => '');
    try { data = text ? JSON.parse(text) : null; } catch { data = text ? { error: text } : null; }
  }
  if (!res.ok) {
    const err = new Error(data?.error || `请求失败 (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function stripCliCommand(payload) {
  const out = { ...(payload || {}) };
  delete out.cliCommand;
  return out;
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
  resolveDiscovery: (id, action) => api('POST', `/api/me/discoveries/${enc(id)}/${enc(action)}`, {}),

  getSettings: () => api('GET', '/api/settings'),
  putSettings: (payload) => api('PUT', '/api/settings', payload),
  exportSettingsData: () => api('GET', '/api/settings/export'),

  getModelConfig: () => api('GET', '/api/model-config'),
  saveModelConnection: (payload) => api('PUT', '/api/model-config/connections', stripCliCommand(payload)),
  activateModelConnection: (id) => api('PUT', '/api/model-config/active', { id }),
  deleteModelConnection: (id) => api('DELETE', `/api/model-config/connections/${enc(id)}`, {}),
  testModelConnection: (payload) => api('POST', '/api/model-config/test', stripCliCommand(payload)),

  addSource: (text) => api('POST', '/api/sources', { text }),
  toggleSource: (id) => api('POST', `/api/sources/${enc(id)}/toggle`, {}),
  deleteSource: (id) => api('DELETE', `/api/sources/${enc(id)}`, {}),

  addDrop: (text) => api('POST', '/api/drops', { text }),
  putProfile: (payload) => api('PUT', '/api/profile', payload),
  draftProfile: (text) => api('POST', '/api/profile/draft', { text }),
  runPipeline: () => api('POST', '/api/run', {}),
  testPush: () => api('POST', '/api/push/test', {}),
};
