// 登录、注册、登录失效与无账号浏览初始化。读写 slices.session；登录成功后原地解锁工作台数据。
import { client } from '../../core/api.js';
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

function statusFields(status) {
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
export async function loadGuestState() {
  const base = createEmptyServerState();
  const { createDemoFixtures, rebaseDemoFollow } = await import('../../dev/fixtures.js');
  const sample = createDemoFixtures().state;
  const guestAppearance = readGuestAppearance();
  let summary = null;
  try {
    summary = await client.getPublicSignalsSummary();
  } catch { /* 服务暂不可用时仍展示工作台骨架 */ }
  const sources = summary?.sources || [];
  const funnel = summary?.funnel || { today: {}, week: {} };
  const day = summary?.day || sample.day || base.day;
  const scannedCount = Number(funnel.today?.scanned || 0) || sample.today?.scannedCount || 0;
  setServerState({
    ...base,
    bootstrapped: true,
    profileReady: true,
    llm: { provider: 'preview', live: true },
    day,
    run: summary?.run || null,
    today: { ...sample.today, day, scannedCount, dueTrials: [] },
    follow: rebaseDemoFollow(sample.follow, day),
    me: { ...sample.me, pendingDiscoveries: [] },
    sources,
    signals: {
      funnel,
      shifts: funnel.today?.formed ?? funnel.today?.shifts ?? 0,
      emerging: 0,
      sources,
      drops: [],
    },
    settings: { ...base.settings, ...guestAppearance },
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

/** 启动：问后端登录态，已登录读完整工作台，未登录进入无账号浏览态并拉公共信号摘要。 */
export async function bootSession() {
  try {
    const status = await client.getAuthStatus();
    set(statusFields(status));
    if (!status.authenticated) {
      await loadGuestState();
      syncRouteFromHash();
      return;
    }
    applyServerState(await client.getState());
    syncRouteFromHash();
  } catch (err) {
    set({ checked: true, authenticated: false, error: err.message || '连接本机服务失败，请刷新重试' });
    await loadGuestState();
    syncRouteFromHash();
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
  const initial = await client.getState();
  resetSession();
  set({
    checked: true,
    authenticated: true,
    user: authRes?.user || cur().user,
    authDialogOpen: false,
    authPrompt: '',
    afterLoginAction: null,
    error: '',
    intendedHash: null,
  });
  applyServerState(initial);
  replaceHash(targetHash);
  syncRouteFromHash();
  if (afterLogin === 'drop') patch('shell', { dropOpen: true });
}

async function submitWith(action, run) {
  if (cur().submitting) return false;
  set({ submitting: true, error: '' });
  try {
    const authProof = cur().authProofRequired ? await completeAuthProof(action) : undefined;
    await completeSignIn(await run(authProof));
    return true;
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
  try {
    resetSession();
    set({
      authenticated: false,
      user: null,
      authDialogOpen: Boolean(message),
      authPrompt: '',
      afterLoginAction: null,
      error: message,
      submitting: false,
    });
    if (refreshStatus) {
      try {
        set({ ...statusFields(await client.getAuthStatus()), mode: 'login' });
      } catch {
        set({ checked: true, mode: 'login' });
      }
    } else {
      set({ checked: true, mode: 'login' });
    }
    if (!cur().authenticated) {
      await loadGuestState();
      syncRouteFromHash();
    }
  } finally {
    signingOut = false;
  }
}
