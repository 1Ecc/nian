// 设置弹窗的动作：读写 slices.settings，调用后端；会改 /api/state 的动作随后吃下新的整份 state。
import { client } from '../../core/api.js';
import { applyServerState, patch, setServerState, slices } from '../../core/store.js';
import { writeGuestAppearance } from '../../core/theme.js';
import { toast } from '../../core/toast.js';
import { isDemoMode } from '../../core/demo.js';
import { downloadTextFile } from '../../share-card.js';
import { signOut } from '../auth/index.js';
import {
  PRESETS, WORKS, connectionFor, connectionOf, detectProvider, effectiveRef, errorOf, presetRouting, providerOf,
  resolveRef, routingPayload, sameRef,
} from './model-view.js';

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
  set({ open: false, connect: null });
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

/** 站长加的直接进公共池，成员加的记成申请。返回是否成功（成功后表单清空）。 */
export async function addSource(text, why = '') {
  try {
    const res = await client.addSource(text, why);
    applyServerState(res);
    if (res.requested) {
      toast('已提交申请，站长看过后会出现在信源池');
      set({ sourcesTab: 'req' });
    } else toast('已加入公共池，下一轮抓取开始抓');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/** 输入即预览：识别、去重、试抓。出错时返回 { error }，由输入框下面显示。 */
export async function previewSource(text) {
  try {
    return await client.previewSource(text);
  } catch (err) {
    return { error: err.message };
  }
}

export const setSourcesTab = (tab) => {
  set({ sourcesTab: tab });
  if (tab === 'catalog' && !cur().wechatCatalog) loadWechatCatalog();
};

export async function loadWechatCatalog() {
  try {
    set({ wechatCatalog: await client.wechatCatalog() });
  } catch (err) { report(err); }
}

async function busy(key, fn) {
  if (cur().sourceBusy) return;
  set({ sourceBusy: key });
  try { await fn(); } catch (err) { report(err); } finally { set({ sourceBusy: null }); }
}

/** enabled 写明目标状态，重复点击或重试不会反转结果。 */
export const toggleCatalogItem = (name, enabled) => busy(`wx:${name}`, async () => {
  const res = await client.toggleCatalog(name, enabled);
  applyServerState(res);
  set({ wechatCatalog: res.catalog });
  toast(res.enabled ? `「${name}」上架：下一轮开始抓，所有人可开关` : `「${name}」已下架`);
});

/** 成员在目录里点一个号：按名称申请。 */
export const requestCatalogItem = (name) => busy(`wx:${name}`, async () => {
  const res = await client.addSource(name, '从公众号目录里申请');
  applyServerState(res);
  toast(`已申请「${name}」，它在目录里，站长点一下就能加`);
});

export const approveRequest = (id, name, inPool = false) => busy(`req:${id}`, async () => {
  applyServerState(await client.approveRequest(id));
  toast(inPool ? `已通过：「${name}」本来就在池里，申请人打开就行` : `已通过：「${name}」进公共池，明早开始抓`);
});

export const rejectRequest = (id, reason) => busy(`req:${id}`, async () => {
  applyServerState(await client.rejectRequest(id, reason));
  toast('已处理，申请人会看到原因');
});

export const withdrawRequest = (id) => busy(`req:${id}`, async () => {
  applyServerState(await client.withdrawRequest(id));
  toast('已撤回');
});

export const testXBridge = () => busy('bridge:x', async () => {
  const res = await client.testXBridge();
  applyServerState(res);
  toast(res.bridge?.ok ? 'X 账号又能抓了' : `还是不行：${res.bridge?.error || '原因不明'}`);
});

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
    set({ sourceImport: { added: res.added, skipped: res.skipped, invalid: res.invalid || [], overLimit: res.overLimit || 0, requested: Boolean(res.requested) } });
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
    toast('已移出');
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

/* ---------- 模型连接（v3：每家一条连接 + 按工作跨服务商路由） ---------- */

const modelCfg = () => cur().modelConfig;
const takeConfig = (res) => {
  const config = res?.config || res;
  if (config?.connections) {
    set({ modelConfig: config });
    // 一条连接都没有时，直接摆出粘贴框。
    if (!config.connections.length && !cur().connect) openConnect();
  }
  if (res?.state) applyServerState(res);
  return config;
};

async function loadUsage() {
  try { set({ modelUsage: await client.getModelUsage() }); } catch { /* 用量拿不到不影响配置 */ }
}

export async function ensureModelConfigLoaded(force = false) {
  if (cur().modelConfig && !force) {
    if (!cur().modelConfig.connections?.length && !cur().connect) openConnect();
    loadUsage();
    return;
  }
  set({ modelConfigLoading: true });
  try {
    takeConfig(await client.getModelConfig());
    loadUsage();
  } catch (err) {
    report(err);
  } finally {
    set({ modelConfigLoading: false });
  }
}

/* 粘贴即连：connect = { key, providerId, baseUrl, phase: idle|busy|ok|bad, stage, error, replaced, offer } */

const BLANK_CONNECT = { key: '', providerId: '', baseUrl: '', phase: 'idle', stage: 0, error: null, result: null };
const conn$ = () => cur().connect;
const setConnect = (partial) => conn$() && set({ connect: { ...conn$(), ...partial } });

let connectSession = 0;
export function openConnect(providerId = '') {
  connectSession += 1;
  set({ connect: { ...BLANK_CONNECT, providerId, session: connectSession } });
}

export function closeConnect() {
  set({ connect: null });
}

export function setConnectField(field, value) {
  const c = conn$();
  if (!c || c.phase === 'busy') return;
  setConnect({ [field]: value, ...(c.phase === 'bad' ? { phase: 'idle', error: null } : {}) });
}

/** 选或取消一家服务商小卡（再点一次取消，回到按 Key 自动识别）。 */
export function pickConnectProvider(id) {
  const c = conn$();
  if (!c || c.phase === 'busy') return;
  setConnect({ providerId: c.providerId === id ? '' : id, ...(c.phase === 'bad' ? { phase: 'idle', error: null } : {}) });
}

/** 认出 / 选定的服务商 id；认不出返回 ''。 */
export function connectTarget(c = conn$()) {
  if (!c) return '';
  return c.providerId || detectProvider(c.key)?.id || '';
}

export async function submitConnect() {
  const c = conn$();
  const providerId = connectTarget(c);
  if (!c || c.phase === 'busy' || !providerId || !c.key.trim()) return;
  const before = modelCfg();
  const hadDefault = Boolean(before?.routing?.default);
  setConnect({ providerId, phase: 'busy', stage: 1, error: null });
  let res;
  try {
    res = await client.connectModel({ providerId, apiKey: c.key.trim(), ...(c.baseUrl.trim() ? { baseUrl: c.baseUrl.trim() } : {}) });
  } catch (err) {
    res = { ok: false, code: err.data?.code || '', title: err.message };
  }
  if (!res?.ok) {
    setConnect({ phase: 'bad', stage: 1, error: errorOf(res) });
    return;
  }
  const config = takeConfig(res);
  let offer = null;
  if (!hadDefault) {
    const next = presetRouting(config, 'balanced');
    if (next) await saveRouting(next, { quiet: true });
  } else {
    const p = providerOf(config, providerId);
    const conn = connectionFor(config, providerId);
    const best = p?.picks?.write && (conn?.models || []).find((m) => m.id === p.picks.write);
    const writing = effectiveRef(config, 'write');
    // 只在写卡现在用的不是「适合写卡」的模型时才提议，避免在同档模型之间来回换。
    const writingConn = writing && connectionOf(config, writing.connectionId);
    const writingIsPick = writingConn && providerOf(config, writingConn.providerId)?.picks?.write === writing.model;
    if (best && conn && !writingIsPick && !sameRef(writing, { connectionId: conn.id, model: best.id })) offer = { connectionId: conn.id, model: best.id };
  }
  const count = (connectionFor(modelCfg(), providerId)?.models || []).length;
  setConnect({ phase: 'ok', stage: 3, key: '', count, replaced: Boolean(res.replaced), autoRouted: !hadDefault, offer, connectionId: res.connectionId });
  loadUsage();
}

/** 连上后接受「让 X 负责写卡」。 */
export async function acceptWriteOffer() {
  const offer = conn$()?.offer;
  closeConnect();
  if (!offer) return;
  const routing = { ...modelCfg().routing, write: offer };
  if (await saveRouting(routing, { quiet: true })) toast(`写卡改用 ${resolveRef(modelCfg(), offer)?.name || offer.model}`);
}

/* 连接卡片上的操作 */

export async function recheckConnection(id) {
  if (cur().checkingConnId) return;
  set({ checkingConnId: id });
  try {
    const res = await client.checkModelConnection(id);
    takeConfig(res);
    const name = providerOf(modelCfg(), connectionOf(modelCfg(), id)?.providerId)?.name || '这家';
    toast(res.ok ? `${name}连接正常` : `${name}：${errorOf(res).title}`);
  } catch (err) {
    report(err);
  } finally {
    set({ checkingConnId: null });
  }
}

export async function setConnectionEnabled(id, enabled) {
  try {
    takeConfig(await client.patchModelConnection(id, { enabled }));
    const name = providerOf(modelCfg(), connectionOf(modelCfg(), id)?.providerId)?.name || '';
    const isDefault = modelCfg()?.routing?.default?.connectionId === id;
    toast(enabled ? `已恢复 ${name}` : isDefault ? `已暂停 ${name}，它上面是默认模型，记得换一个` : `已暂停 ${name}，用到它的工作改用默认模型`);
  } catch (err) { report(err); }
}

export function replaceConnectionKey(id) {
  const conn = connectionOf(modelCfg(), id);
  if (conn) openConnect(conn.providerId);
}

export function deleteConnection(id) {
  const conn = connectionOf(modelCfg(), id);
  if (!conn) return;
  const name = providerOf(modelCfg(), conn.providerId)?.name || conn.name;
  removeLater(`conn:${id}`, name, async () => {
    const config = takeConfig(await client.deleteModelConnection(id));
    // 删掉的是默认模型所在的那家：从剩下能用的里按「均衡」补上默认。
    if (config && !config.routing?.default) {
      const next = presetRouting(config, 'balanced');
      if (next) {
        await saveRouting({ ...config.routing, default: next.default }, { quiet: true });
        toast(`默认模型改成 ${resolveRef(modelCfg(), next.default)?.name || next.default.model}`);
      }
    }
  });
}

/* 用哪个模型 */

/** 保存整套路由；先在界面上改，失败再还原。返回是否成功。 */
export async function saveRouting(routing, { quiet = false, done = '' } = {}) {
  const prev = modelCfg();
  if (!prev) return false;
  const body = routingPayload(routing);
  set({ modelConfig: { ...prev, routing: body, effective: undefined } });
  try {
    takeConfig(await client.putModelRouting(body));
    if (!quiet) toast(done || '已保存');
    return true;
  } catch (err) {
    set({ modelConfig: prev });
    report(err);
    return false;
  }
}

export function setRoute(key, ref) {
  const cfg = modelCfg();
  if (!cfg) return;
  const label = key === 'default' ? '默认模型' : WORKS.find((w) => w.key === key)?.label;
  const name = ref ? resolveRef(cfg, ref)?.name || ref.model : '跟随默认模型';
  saveRouting({ ...cfg.routing, [key]: ref }, { done: `${label}：${name}` });
}

export function applyPreset(kind) {
  const next = presetRouting(modelCfg(), kind);
  if (!next) return;
  if (kind !== 'save' && kind !== 'best') set({ routingOpen: true });
  saveRouting(next, { done: PRESETS.find((p) => p.id === kind)?.done });
}

export function toggleRoutingOpen() {
  set({ routingOpen: !cur().routingOpen });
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
