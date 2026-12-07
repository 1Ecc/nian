// 登录、注册、登录失效。读写 slices.session；登录成功后读入工作台数据。
import { client } from '../../core/api.js';
import { replaceHash } from '../../core/router.js';
import { applyServerState, patch, resetSession, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { rememberIntendedHash, syncRouteFromHash } from '../shell/routing.js';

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

/** 启动：问后端登录态，登录了就读入工作台数据并按地址栏定位页面。 */
export async function bootSession() {
  try {
    const status = await client.getAuthStatus();
    set(statusFields(status));
    if (!status.authenticated) {
      rememberIntendedHash();
      return;
    }
    applyServerState(await client.getState());
    syncRouteFromHash();
  } catch (err) {
    set({ checked: true, authenticated: false, error: err.message || '连接本机服务失败，请刷新重试' });
  }
}

export function switchMode(mode) {
  if (cur().submitting) return;
  const next = mode === 'register' ? 'register' : 'login';
  set({ mode: next, error: '' });
  replaceHash(`#/${next}`);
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
  const targetHash = cur().intendedHash || '#/today';
  const initial = await client.getState();
  resetSession();
  set({ checked: true, authenticated: true, user: authRes?.user || cur().user, error: '', intendedHash: null });
  applyServerState(initial);
  replaceHash(targetHash);
  syncRouteFromHash();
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

/** 登录失效或主动退出：清空本账号的数据，回到登录页。message 显示在登录卡上。 */
export async function signOut(message = '登录已失效，请重新登录', refreshStatus = true) {
  if (signingOut) return;
  signingOut = true;
  try {
    const hash = location.hash;
    resetSession();
    set({ authenticated: false, user: null, error: message, submitting: false });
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
      if (hash && !['#/login', '#/register'].includes(hash)) set({ intendedHash: hash });
      replaceHash('#/login');
    }
  } finally {
    signingOut = false;
  }
}
