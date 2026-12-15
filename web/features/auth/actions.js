// 登录、注册、登录失效与无账号浏览初始化。读写 slices.session；登录成功后原地解锁工作台数据。
import { client } from '../../core/api.js';
import { isDemoMode } from '../../core/demo.js';
import { AUTH_HASHES, replaceHash } from '../../core/router.js';
import {
  applyServerState, createEmptyServerState, patch, resetSession, setServerState, slices,
} from '../../core/store.js';
import { readGuestAppearance } from '../../core/theme.js';
import { toast } from '../../core/toast.js';
import { syncRouteFromHash } from '../shell/routing.js';

const cur = () => slices.session.peek();
const set = (partial) => patch('session', partial);
const PROOF_TIMEOUT_MS = 40_000;

let sessionVersion = 0;

function statusFields(status) {
  if (typeof status?.authenticated !== 'boolean') throw new Error('无法确认登录状态，请刷新重试');
  return {
    checked: true,
    authenticated: Boolean(status.authenticated),
    allowRemote: Boolean(status.allowRemote),
    registrationOpen: status.registrationOpen !== false,
    authProofRequired: status.authProofRequired === true,
    user: status.user || null,
  };
}

/** 未登录时拉取公共只读信号摘要，并用示例数据填充今日/跟进/我预览，同时应用本机外观偏好。 */
export async function loadGuestState(version = ++sessionVersion, inlineSummary = null) {
  if (cur().authenticated || version !== sessionVersion) return;
  const fixtures = import('../../dev/fixtures.js');
  const summaryRequest = inlineSummary ? Promise.resolve(inlineSummary) : client.getPublicSignalsSummary().catch(() => null);
  const { createDemoFixtures, rebaseDemoFollow } = await fixtures;
  if (version !== sessionVersion || cur().authenticated) return;
  const base = createEmptyServerState();
  const sample = createDemoFixtures().state;
  // 摘要未到时用本地日期，避免先闪出演示数据创建时的日期与扫描量。
  const now = new Date();
  const day = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const preview = {
    ...base,
    bootstrapped: true,
    profileReady: true,
    llm: { provider: 'preview', live: true },
    day,
    today: { ...sample.today, day, scannedCount: null, dueTrials: [] },
    follow: rebaseDemoFollow(sample.follow, day),
    me: { ...sample.me, pendingDiscoveries: [] },
    settings: { ...base.settings, ...readGuestAppearance() },
  };
  setServerState(preview);

  // 摘要跨页面共享。只补齐仍属于本次预览的字段，不重新同步路由或覆盖外观设置。
  void summaryRequest.then((summary) => {
    if (!summary || version !== sessionVersion || cur().authenticated) return;
    const current = slices.server.peek();
    if (current.today !== preview.today || current.follow !== preview.follow
      || current.signals !== preview.signals || current.sources !== preview.sources
      || current.day !== day || current.run !== preview.run) return;
    const nextDay = /^\d{4}-\d{2}-\d{2}$/.test(summary.day) ? summary.day : day;
    const sources = Array.isArray(summary.sources) ? summary.sources : [];
    const funnel = summary.funnel || preview.signals.funnel;
    patch('server', {
      day: nextDay,
      run: summary.run || null,
      today: {
        ...current.today,
        day: nextDay,
        scannedCount: Number.isFinite(funnel.today?.scanned) ? funnel.today.scanned : null,
      },
      follow: nextDay === day ? current.follow : rebaseDemoFollow(sample.follow, nextDay),
      sources,
      signals: {
        ...current.signals,
        funnel,
        shifts: funnel.today?.formed ?? funnel.today?.shifts ?? 0,
        sources,
      },
    });
  });
}

/** 唤起「示例预览」引导弹窗（点击未登录的今日/跟进/我内容时触发）。 */
export function openGuestPreviewModal(modal) {
  set({ guestPreviewModal: modal || null });
}

export function closeGuestPreviewModal() {
  if (cur().guestPreviewModal) set({ guestPreviewModal: null });
}

/** 唤起登录 / 注册弹窗。 */
export function openAuthDialog({ mode = 'login', prompt = '', afterLogin = null, error = '' } = {}) {
  const canRegister = cur().registrationOpen !== false;
  const nextMode = canRegister && mode === 'register' ? 'register' : 'login';
  set({
    guestPreviewModal: null,
    authDialogOpen: true,
    mode: nextMode,
    authPrompt: prompt,
    afterLoginAction: afterLogin,
    error,
  });
}

/** 关闭登录 / 注册弹窗；若地址栏是 #/login 或 #/register，顺手恢复到当前主路由。 */
export function closeAuthDialog() {
  if (cur().submitting) return;
  set({ authDialogOpen: false, authPrompt: '', afterLoginAction: null, error: '' });
  if (AUTH_HASHES.includes(globalThis.location?.hash)) {
    replaceHash(`#/${slices.shell.peek().route || 'today'}`);
  }
}

/**
 * 首页 `/` 由服务端内联本次请求的登录态与首屏数据，省掉启动时的跨境往返。只读一次，读完即移除。
 * Service Worker 返回的离线外壳没有这段数据，走普通请求。
 */
function takeBootData() {
  const el = globalThis.document?.getElementById('nian-boot');
  if (!el) return null;
  el.remove();
  try {
    const boot = JSON.parse(el.textContent);
    return boot?.v === 1 && typeof boot.status?.authenticated === 'boolean' ? boot : null;
  } catch {
    return null;
  }
}

// 上次在本浏览器确认过的身份，只记「游客 / 已登录」，不含任何账号信息。
const LAST_AUTH_KEY = 'nian:last-auth';
function readLastAuth() {
  try { return globalThis.localStorage?.getItem(LAST_AUTH_KEY); } catch { return null; }
}
function writeLastAuth(authenticated) {
  try { globalThis.localStorage?.setItem(LAST_AUTH_KEY, authenticated ? 'member' : 'guest'); } catch { /* 隐私模式 */ }
}

/** 启动：问后端登录态，已登录读完整工作台，未登录进入无账号浏览态并拉公共信号摘要。 */
export async function bootSession() {
  const version = ++sessionVersion;
  try {
    // 演示模式走内存接口：丢弃服务端内联的真实登录态，也不读写身份记录。
    const demo = isDemoMode();
    const inline = takeBootData();
    const boot = demo ? null : inline;
    const lastAuth = boot || demo ? null : readLastAuth();
    // 离线外壳启动：上次是已登录就同时请求工作台；上次是游客就先显示标明「示例」的公开预览，同时核验会话。
    const earlyState = lastAuth === 'member' ? client.getState().catch(err => err) : null;
    const statusRequest = boot ? Promise.resolve(boot.status) : client.getAuthStatus();
    let optimisticGuest = false;
    if (lastAuth === 'guest') {
      await loadGuestState(version);
      if (version !== sessionVersion) return;
      if (slices.server.peek().bootstrapped) {
        optimisticGuest = true;
        set({ checked: true });
        syncRouteFromHash();
      }
    }
    const status = await statusRequest;
    if (version !== sessionVersion) return;
    if (optimisticGuest && status.authenticated) {
      // 预览期间确认是已登录：先撤掉示例内容，再读本人工作台，不把示例当成本人数据。
      resetSession();
      optimisticGuest = false;
    }
    set({ ...statusFields(status), checked: optimisticGuest && !status.authenticated, error: '' });
    if (!demo) writeLastAuth(status.authenticated);
    if (!status.authenticated) {
      if (!optimisticGuest) await loadGuestState(version, boot?.summary);
    } else {
      let initial = boot?.state;
      if (!initial && earlyState) {
        const early = await earlyState;
        if (!(early instanceof Error)) initial = early;
      }
      initial ??= await client.getState();
      if (version !== sessionVersion) return;
      if (!applyServerState(initial)) throw new Error('工作台加载失败，请刷新重试');
    }
    if (version !== sessionVersion) return;
    set({ checked: true });
    syncRouteFromHash();
  } catch (err) {
    if (version !== sessionVersion) return;
    const error = err.message || '连接本机服务失败，请刷新重试';
    set({ checked: false, error });
  }
}

export function switchMode(mode) {
  if (cur().submitting) return;
  const next = mode === 'register' ? 'register' : 'login';
  set({ mode: next, error: '' });
  if (AUTH_HASHES.includes(globalThis.location?.hash)) replaceHash(`#/${next}`);
}

/** 公网部署要求的防机器人验证：在 Worker 里算 ALTCHA 工作量证明。 */
async function completeAuthProof(action) {
  const { id, challenge } = await client.getAuthChallenge(action);
  const worker = new Worker('/auth-proof-worker.js', { type: 'module' });
  const error = () => new Error('安全验证未完成，请重试');
  let timer;
  try {
    const solution = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(error()), PROOF_TIMEOUT_MS);
      worker.onmessage = ({ data }) => (data ? resolve(data) : reject(error()));
      worker.onerror = () => reject(error());
      worker.postMessage(challenge);
    });
    return { id, solution };
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

async function completeSignIn(authRes) {
  const currentRoute = slices.shell.peek().route || 'today';
  const currentHash = globalThis.location?.hash || '';
  const fallbackHash = AUTH_HASHES.includes(currentHash) ? `#/${currentRoute}` : (currentHash || `#/${currentRoute}`);
  const targetHash = cur().intendedHash || fallbackHash;
  const afterLogin = cur().afterLoginAction;
  // 登录或注册已由服务端确认。后续读取失败时仅重载工作台，不再次提交表单。
  const version = ++sessionVersion;
  resetSession();
  writeLastAuth(true);
  set({
    checked: false,
    authenticated: true,
    user: authRes?.user || cur().user,
    authDialogOpen: false,
    authPrompt: '',
    afterLoginAction: null,
    error: '',
    intendedHash: null,
  });
  const initial = await client.getState();
  if (version !== sessionVersion) return false;
  if (!applyServerState(initial)) throw new Error('工作台加载失败，请刷新重试');
  set({ checked: true });
  replaceHash(targetHash);
  syncRouteFromHash();
  if (afterLogin === 'drop') patch('shell', { dropOpen: true });
  return true;
}

async function submitWith(action, run) {
  if (cur().submitting) return false;
  set({ submitting: true, error: '' });
  try {
    const authProof = cur().authProofRequired ? await completeAuthProof(action) : undefined;
    return await completeSignIn(await run(authProof));
  } catch (err) {
    set({ error: err.message });
    return false;
  } finally {
    set({ submitting: false });
  }
}

export const login = ({ username, password, remember }) => submitWith('login', (authProof) => client.authLogin({ username, password, remember, authProof }));

export async function register({ username, displayName, password }) {
  const ok = await submitWith('register', (authProof) => client.authRegister({
    username, ...(displayName ? { displayName } : {}), password, authProof,
  }));
  if (ok) toast('注册成功，欢迎来到 Nian');
}

let signingOut = false;

/** 登录失效或主动退出：清空本账号的数据，回到无账号浏览态；有失效提示时弹出登录框。 */
export async function signOut(message = '登录已失效，请重新登录', refreshStatus = true) {
  if (signingOut) return;
  signingOut = true;
  const version = ++sessionVersion;
  try {
    resetSession();
    writeLastAuth(false);
    set({
      checked: false,
      authenticated: false,
      user: null,
      authDialogOpen: Boolean(message),
      authPrompt: '',
      afterLoginAction: null,
      error: '',
      submitting: false,
    });
    if (refreshStatus) {
      const status = await client.getAuthStatus();
      if (version !== sessionVersion) return;
      if (status?.authenticated === true) {
        set({ authDialogOpen: false, error: '登录状态已变化，请重新加载' });
        return;
      }
      set({ ...statusFields(status), checked: false });
    }
    await loadGuestState(version);
    if (version !== sessionVersion) return;
    set({ checked: true, mode: 'login', error: message });
    syncRouteFromHash();
  } catch (err) {
    if (version === sessionVersion) set({ checked: false, error: err.message || '无法打开小念，请刷新重试' });
  } finally {
    signingOut = false;
  }
}
