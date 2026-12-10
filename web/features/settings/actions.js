// 设置弹窗的动作：读写 slices.settings，调用后端；会改 /api/state 的动作随后吃下新的整份 state。
import { client } from '../../core/api.js';
import { hashName, replaceHash } from '../../core/router.js';
import { applyServerState, patch, setServerState, slices } from '../../core/store.js';
import { writeGuestAppearance } from '../../core/theme.js';
import { toast } from '../../core/toast.js';
import { isDemoMode } from '../../core/demo.js';
import { downloadTextFile } from '../../share-card.js';
import { signOut } from '../auth/index.js';
import {
  draftForChoice, draftFromConnection, draftToPayload, modelsRequest, normalizeUserCode, savedConnPayload,
} from './model-draft.js';

export const SETTINGS_TABS = [
  { id: 'appearance', label: '外观与时间' },
  { id: 'models', label: '模型连接' },
  { id: 'sources', label: '信号源' },
  { id: 'push', label: '写卡与推送' },
  { id: 'data', label: '数据与隐私' },
  { id: 'account', label: '账号与安全' },
];

export const GUEST_SETTINGS_TABS = [
  { id: 'appearance', label: '外观与主题' },
  { id: 'sources', label: '公共信号源' },
  { id: 'account', label: '登录账号' },
];

const cur = () => slices.settings.peek();
const authed = () => Boolean(slices.session.peek().authenticated);
const availableTabs = () => (authed() ? SETTINGS_TABS : GUEST_SETTINGS_TABS);
const set = (partial) => patch('settings', partial);
const setAccount = (partial) => set({ account: { ...cur().account, ...partial } });
const report = (err) => toast(err.message);

/* ---------- 开关与切换 ---------- */

export async function openSettings(tab) {
  const tabs = availableTabs();
  const wanted = tab === 'general' ? 'appearance' : (tab || cur().tab || 'appearance');
  const next = tabs.some((t) => t.id === wanted) ? wanted : 'appearance';
  set({ open: true, tab: next });
  await loadTab(next);
}

export function closeSettings() {
  set({ open: false, wizard: null });
}

export async function selectTab(tab) {
  const tabs = availableTabs();
  const next = tabs.some((t) => t.id === tab) ? tab : 'appearance';
  set({ tab: next });
  await loadTab(next);
}

function loadTab(tab) {
  if (!authed()) return undefined;
  if (tab === 'models') return ensureModelConfigLoaded();
  if (tab === 'account') return ensureAccountLoaded();
  return undefined;
}

/* ---------- 外观 ---------- */

export async function saveAppearance(body) {
  if (!authed()) {
    const saved = writeGuestAppearance(body);
    const server = slices.server.peek();
    setServerState({ ...server, settings: { ...server.settings, ...saved } });
    return;
  }
  try {
    applyServerState(await client.putSettings(body));
  } catch (err) { report(err); }
}

/* ---------- 信号源 ---------- */

/** 返回是否添加成功（成功后表单清空）。 */
export async function addSource(text) {
  try {
    applyServerState(await client.addSource(text));
    toast('已添加信号源');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

export async function testSource(id) {
  if (cur().testingSourceId) return;
  set({ testingSourceId: id });
  try {
    const res = await client.testSource(id);
    if (res.state) applyServerState(res.state);
    toast(res.ok ? `测试正常，抓到 ${res.count} 条（${res.ms || 0}ms）` : `测试失败：${res.error || '未知错误'}`);
  } catch (err) {
    report(err);
  } finally {
    set({ testingSourceId: null });
  }
}

export const OPML_MAX_BYTES = 512 * 1024;

/** 选了 OPML 文件：读成文本，交给后端，结果显示在信号源页顶部。 */
export async function importOpmlFile(file) {
  if (!file || cur().importingSources) return;
  if (file.size > OPML_MAX_BYTES) {
    toast('文件太大了，最多 512KB');
    return;
  }
  set({ importingSources: true, sourceImport: null });
  try {
    const res = await client.importOpml(await file.text());
    if (res.state) applyServerState(res.state);
    set({ sourceImport: { added: res.added, skipped: res.skipped, invalid: res.invalid || [], overLimit: res.overLimit || 0 } });
  } catch (err) {
    report(err);
  } finally {
    set({ importingSources: false });
  }
}

export function dismissSourceImport() {
  set({ sourceImport: null });
}

/** 导出 OPML：正式环境让浏览器直接下载接口返回的附件；演示模式没有后端，走内存接口。 */
export async function exportOpml() {
  try {
    if (isDemoMode()) {
      const out = await client.exportOpml();
      downloadTextFile(out.filename, out.opml);
    } else {
      const a = document.createElement('a');
      a.href = '/api/sources/export.opml';
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    toast('已导出订阅源（OPML）');
  } catch (err) { report(err); }
}

export async function toggleSource(id) {
  try {
    applyServerState(await client.toggleSource(id));
  } catch (err) { report(err); }
}

export async function deleteSource(id) {
  try {
    applyServerState(await client.deleteSource(id));
    toast('已删除信号源');
  } catch (err) { report(err); }
}

/* ---------- 每日处理 ---------- */

/** 每天定时写卡：开关与时刻。返回是否保存成功。 */
export async function saveDaily({ autoDaily, dailyTime }) {
  try {
    applyServerState(await client.putSettings({ autoDaily: Boolean(autoDaily), dailyTime: dailyTime || '06:30' }));
    toast(autoDaily ? `已开启，每天 ${dailyTime} 自动写卡` : '已关闭定时写卡，需要时手动刷新');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/* ---------- 推送 ---------- */

/** 返回是否保存成功（成功后清空密钥输入框）。 */
export async function savePush({ pushTime, serverchanKey, wecomWebhook }) {
  const body = { pushTime: pushTime || '08:00' };
  if (serverchanKey.trim()) body.serverchanKey = serverchanKey.trim();
  if (wecomWebhook.trim()) body.wecomWebhook = wecomWebhook.trim();
  try {
    applyServerState(await client.putSettings(body));
    toast('推送设置已保存');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

export async function clearPushChannel(channel) {
  try {
    applyServerState(await client.putSettings(channel === 'serverchan' ? { serverchanKey: '' } : { wecomWebhook: '' }));
    toast('已清除该推送通道配置');
  } catch (err) { report(err); }
}

export async function sendTestPush() {
  try {
    const res = await client.testPush();
    applyServerState(await client.getState());
    const firstFail = (res.results || []).find((r) => !r.ok);
    toast(firstFail ? `发送失败：${firstFail.error || '请检查配置'}` : '测试消息已发送');
  } catch (err) { report(err); }
}

/* ---------- 数据 ---------- */

export async function exportData() {
  try {
    const out = await client.exportSettingsData();
    downloadTextFile(`nian-backup-${slices.server.peek().day || 'export'}.json`, JSON.stringify(out, null, 2));
    toast('已导出个人数据 JSON（不含任何密钥）');
  } catch (err) { report(err); }
}

/* ---------- 删除：先从界面拿掉，5 秒后才真正调用接口，期间可撤销（UX-10） ---------- */

export const REMOVE_DELAY_MS = 5000;
const removalTimers = new Map();

function setPending(key, label) {
  const next = { ...cur().pendingRemovals };
  if (label == null) delete next[key];
  else next[key] = label;
  set({ pendingRemovals: next });
}

function removeLater(key, label, commit) {
  if (removalTimers.has(key)) return;
  setPending(key, label);
  const run = async () => {
    removalTimers.delete(key);
    try { await commit(); } catch (err) { report(err); } finally { setPending(key, null); }
  };
  removalTimers.set(key, { timer: setTimeout(run, REMOVE_DELAY_MS), run });
}

export function undoRemoval(key) {
  const item = removalTimers.get(key);
  if (!item) return;
  clearTimeout(item.timer);
  removalTimers.delete(key);
  setPending(key, null);
  toast('已撤销');
}

/** 关页面前把还在等待的删除立刻做掉。 */
function flushRemovals() {
  for (const item of [...removalTimers.values()]) {
    clearTimeout(item.timer);
    item.run();
  }
}
globalThis.addEventListener?.('pagehide', flushRemovals);

/* ---------- 推送：更多通知方式 ---------- */

/** 返回错误文案；成功返回空串。 */
export async function addNotifyUrl(url) {
  try {
    applyServerState(await client.putSettings({ addNotifyUrl: url }));
    toast('已添加通知地址');
    return '';
  } catch (err) {
    return err.message;
  }
}

export function removeNotifyUrl(item, label) {
  removeLater(`notify:${item.id}`, label, async () => {
    applyServerState(await client.putSettings({ removeNotifyUrl: item.id }));
  });
}

/* ---------- 模型连接 ---------- */

const connections = () => cur().modelConfig?.connections || [];
const findConn = (id) => connections().find((c) => c.id === id);

async function refreshDevices() {
  const res = await client.getModelDevices();
  set({ modelDevices: res.devices || [] });
}

export async function ensureModelConfigLoaded(force = false) {
  if (cur().modelConfig && !force) {
    await refreshDevices().catch(() => {});
    return;
  }
  set({ modelConfigLoading: true });
  try {
    const [modelConfig, devices] = await Promise.all([client.getModelConfig(), client.getModelDevices()]);
    set({ modelConfig, modelDevices: devices.devices || [] });
  } catch (err) {
    report(err);
  } finally {
    set({ modelConfigLoading: false });
  }
}

/* 添加 / 编辑的分步弹窗：provider（选服务商）→ setup（Key 或电脑）→ model（选默认模型） */

const FETCH_IDLE = { status: 'idle', models: [], code: '', error: '' };
const wiz = () => cur().wizard;
const setWizard = (partial) => wiz() && set({ wizard: { ...wiz(), ...partial } });

export function openWizard(connId = null) {
  const conn = connId ? findConn(connId) : null;
  set({
    wizard: {
      step: conn ? 'setup' : 'provider',
      draft: conn ? draftFromConnection(conn) : null,
      fetch: FETCH_IDLE,
      query: '',
      test: null,
      testing: false,
      saving: false,
    },
  });
}

export function closeWizard() {
  set({ wizard: null });
}

export function chooseProvider(choice) {
  const { modelConfig, modelDevices } = cur();
  setWizard({ step: 'setup', draft: draftForChoice(modelConfig, modelDevices, choice), fetch: FETCH_IDLE, query: '', test: null });
}

export function wizardBack() {
  const w = wiz();
  if (w?.step === 'model') setWizard({ step: 'setup', test: null });
  else if (w?.step === 'setup' && !w.draft?.id) setWizard({ step: 'provider' });
}

export function updateWizardDraft(field, value) {
  const w = wiz();
  if (!w) return;
  const staleList = ['apiKey', 'baseUrl', 'providerId'].includes(field);
  setWizard({ draft: { ...w.draft, [field]: value }, test: null, ...(staleList ? { fetch: FETCH_IDLE } : {}) });
}

export async function fetchWizardModels() {
  const w = wiz();
  if (!w || w.fetch.status === 'loading') return;
  setWizard({ fetch: { ...FETCH_IDLE, status: 'loading' } });
  let res;
  try {
    res = await client.listProviderModels(modelsRequest(w.draft));
  } catch (err) {
    res = { ok: false, code: err.data?.code || '', error: err.message };
  }
  if (res.ok) setWizard({ step: 'model', query: '', fetch: { status: 'ok', models: res.models || [], code: '', error: '' } });
  else setWizard({ fetch: { status: 'error', models: [], code: res.code || '', error: res.error || '' } });
}

/** 不拉取，直接去选模型（用目录里的候选或手填）。 */
export function skipToModels() {
  setWizard({ step: 'model', query: '' });
}

export function setWizardQuery(query) {
  setWizard({ query });
}

export async function testWizard() {
  const w = wiz();
  if (!w || w.testing) return;
  setWizard({ testing: true, test: null });
  let result;
  try {
    result = await client.testModelConnection(draftToPayload(w.draft, cur().modelConfig));
  } catch (err) {
    result = { ok: false, error: err.message, checks: [] };
  }
  setWizard({ testing: false, test: result });
}

export async function saveWizard({ activate = false } = {}) {
  const w = wiz();
  if (!w || w.saving) return;
  const payload = draftToPayload(w.draft, cur().modelConfig);
  setWizard({ saving: true });
  try {
    let res = await client.saveModelConnection(payload);
    if (activate && res.savedId) res = await client.activateModelConnection(res.savedId);
    const connTestResults = { ...cur().connTestResults };
    if (payload.id) delete connTestResults[payload.id];
    set({ modelConfig: res, connTestResults, wizard: null });
    applyServerState(res);
    toast(activate ? `已保存，小念现在用「${payload.name}」` : (payload.id ? '已保存修改' : '已保存连接'));
  } catch (err) {
    setWizard({ saving: false });
    report(err);
  }
}

/* 列表行的操作 */

export async function testSavedConnection(id) {
  const conn = findConn(id);
  if (!conn || cur().testingConnId) return;
  set({ testingConnId: id, connTestResults: { ...cur().connTestResults, [id]: null } });
  let result;
  try {
    result = await client.testModelConnection(savedConnPayload(conn));
  } catch (err) {
    result = { ok: false, error: err.message, checks: [] };
  } finally {
    set({ testingConnId: null, connTestResults: { ...cur().connTestResults, [id]: result } });
  }
}

/** id 为 null 表示暂停：配置保留，只是不再调用模型。 */
export async function activateConnection(id) {
  try {
    const res = await client.activateModelConnection(id);
    set({ modelConfig: res });
    applyServerState(res);
    toast(id ? `小念现在用「${findConn(id)?.name || '这条连接'}」` : '已暂停调用模型，连接都还在');
  } catch (err) { report(err); }
}

export function deleteConnection(id) {
  const conn = findConn(id);
  if (!conn) return;
  removeLater(`conn:${id}`, conn.name, async () => {
    const modelConfig = await client.deleteModelConnection(id);
    const connTestResults = { ...cur().connTestResults };
    delete connTestResults[id];
    set({ modelConfig, connTestResults });
  });
}

/** 模型分工：改的是正在使用的连接。返回是否保存成功。 */
export async function saveDivision(values) {
  const active = findConn(cur().modelConfig?.activeConnectionId);
  if (!active) return false;
  try {
    const res = await client.saveModelConnection(savedConnPayload(active, values));
    set({ modelConfig: res });
    applyServerState(res);
    toast('模型分工已保存');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/* ---------- 本机订阅的电脑 ---------- */

export async function reloadDevices() {
  try { await refreshDevices(); } catch (err) { report(err); }
}

export function revokeDevice(id) {
  const device = cur().modelDevices.find((d) => d.id === id);
  if (!device) return;
  removeLater(`device:${id}`, device.name, async () => {
    await client.revokeModelDevice(id);
    await refreshDevices();
  });
}

/* 电脑授权：#/devices?code=XXXX-XXXX 或手动输入授权码。只查看不会允许，允许必须点按钮。 */

const DEVICE_ERRORS = {
  404: '授权码无效或已过期。回到那台电脑，重新运行命令拿一个新的授权码。',
  429: '试错次数太多，请 15 分钟后再试。',
  409: '最多接入 10 台电脑。先在「设置 → 模型连接」里移除不用的电脑。',
};
const deviceError = (err) => DEVICE_ERRORS[err.status] || err.message;
const setAuth = (partial) => set({ deviceAuth: { ...cur().deviceAuth, ...partial } });

export function openDeviceAuth(code = '') {
  const normalized = normalizeUserCode(code);
  set({ deviceAuth: { code: normalized, status: 'idle', request: null, error: '' } });
  if (normalized.length === 9) lookupDeviceAuth(normalized);
}

export function closeDeviceAuth() {
  set({ deviceAuth: null });
  if (hashName() === 'devices') replaceHash(`#/${slices.shell.peek().route || 'today'}`);
}

export function setDeviceAuthCode(value) {
  setAuth({ code: normalizeUserCode(value), error: '' });
}

export async function lookupDeviceAuth(code = cur().deviceAuth?.code) {
  if (!cur().deviceAuth) return;
  setAuth({ status: 'loading', error: '', request: null });
  try {
    const { request } = await client.reviewDeviceAuth('lookup', code);
    setAuth({ status: 'ready', request });
  } catch (err) {
    setAuth({ status: 'error', error: deviceError(err) });
  }
}

/** action: 'approve' | 'deny'。允许后电脑约 5 秒内领到凭据，稍后刷新列表。 */
export async function decideDeviceAuth(action) {
  const auth = cur().deviceAuth;
  if (!auth?.request || auth.status === 'deciding') return;
  setAuth({ status: 'deciding', error: '' });
  try {
    await client.reviewDeviceAuth(action, auth.request.userCode);
    setAuth({ status: action === 'approve' ? 'approved' : 'denied' });
    if (action === 'approve') {
      for (const ms of [6000, 12000]) setTimeout(() => refreshDevices().catch(() => {}), ms)?.unref?.();
    }
  } catch (err) {
    setAuth({ status: 'error', error: deviceError(err) });
  }
}

/* ---------- 账号与安全 ---------- */

export async function ensureAccountLoaded() {
  const session = slices.session.peek();
  if (!session.authenticated) return;
  setAccount({ loading: true });
  try {
    const isOwner = session.user?.role === 'owner';
    const [meRes, sessRes, usersRes] = await Promise.all([
      client.getAuthMe(),
      client.getAuthSessions(),
      isOwner ? client.getAdminUsers() : Promise.resolve(null),
    ]);
    if (meRes?.user) patch('session', { user: meRes.user });
    setAccount({ sessions: sessRes?.sessions || [], ...(usersRes ? { users: usersRes.users || [] } : {}) });
  } catch (err) {
    report(err);
  } finally {
    setAccount({ loading: false });
  }
}

export async function updateDisplayName(displayName) {
  try {
    const res = await client.updateAuthMe({ displayName });
    if (res.user) patch('session', { user: res.user });
    toast('显示名称已更新');
  } catch (err) { report(err); }
}

/** 返回是否修改成功（成功后清空密码框）。 */
export async function changePassword({ currentPassword, newPassword, confirmPassword }) {
  if (newPassword !== confirmPassword) {
    toast('两次输入的新密码不一致');
    return false;
  }
  try {
    const res = await client.changePassword({ currentPassword, newPassword });
    await ensureAccountLoaded();
    toast(res.revokedOthers ? `密码已更新，已下线 ${res.revokedOthers} 台其他设备` : '密码已更新');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/** id 为 'others' 时下线除当前外的全部会话。 */
export async function revokeSession(id) {
  try {
    const res = await client.revokeAuthSession(id);
    setAccount({ sessions: res.sessions || [] });
    toast(id === 'others' ? '已退出其他全部设备' : '已下线该设备');
  } catch (err) { report(err); }
}

export async function setUserDisabled(id, disabled) {
  try {
    const res = await client.setAdminUserStatus(id, disabled);
    setAccount({ users: res.users || [] });
    toast(disabled ? '已停用该账号，其在线会话已失效' : '已恢复启用该账号');
  } catch (err) { report(err); }
}

export async function logout() {
  try {
    await client.authLogout();
  } catch { /* 已失效也照样回登录页 */ }
  await signOut('', true);
  toast('已退出当前账号');
}
