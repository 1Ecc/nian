// 请用户去 GitHub 点 Star：常驻入口 + 一次性弹窗。
// 弹窗全程只出现一次，等用户先拿到价值：拍板 / 复盘满三次，或拍过板之后第三次打开小念。
// 写卡、首次认识进行中都不弹，别打断出卡和记忆。
// 记录只存在本浏览器（localStorage），不上报；读写失败（隐私模式等）就当已经弹过，宁可不弹。
import { isDemoMode } from '../../core/demo.js';
import { patch, slices } from '../../core/store.js';

export const REPO_URL = 'https://github.com/1Ecc/nian';

const KEY = 'nian.star.v1';
const VISIT_KEY = 'nian.star.visit';
/** 第几次打开时弹。 */
export const OPEN_TRIGGER = 3;
/** 拍板 / 复盘满几次后弹。 */
export const DECISION_TRIGGER = 3;
/** 打开后等一会儿再弹，别和首屏加载抢注意力。 */
const OPEN_DELAY = 6000;
/** 拍板 / 复盘后等印章动画和轻提示走完。 */
const DONE_DELAY = 1800;
/** 别的弹窗开着时隔多久再看一次、最多等多久。 */
const RETRY_EVERY = 4000;
const RETRY_FOR = 60000;

function read() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? JSON.parse(raw) : { opens: 0, shown: false };
  } catch {
    return { opens: 0, shown: true };
  }
}

function write(next) {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(next)); } catch { /* 存不了就算了 */ }
}

let timer = null;

/** 页面上已经有别的弹窗（设置、反馈、跟进……）开着吗。 */
const busy = () => Boolean(globalThis.document?.querySelector('dialog[open]'))
  || Boolean(slices.shell.peek().runningNow) || Boolean(slices.memory?.peek?.()?.chatOpen);

function schedule(delay) {
  if (timer || isDemoMode() || read().shown) return;
  const giveUpAt = Date.now() + delay + RETRY_FOR;
  const tryShow = () => {
    timer = null;
    if (read().shown) return;
    if (busy() || document.visibilityState === 'hidden') {
      if (Date.now() < giveUpAt) timer = setTimeout(tryShow, RETRY_EVERY);
      return;
    }
    write({ ...read(), shown: true });
    patch('shell', { starOpen: true });
  };
  timer = setTimeout(tryShow, delay);
}

/** 启动时调一次：同一个标签页里刷新不重复计数。到第三次就排一次弹窗。 */
export function countStarVisit() {
  if (isDemoMode()) return;
  try {
    if (globalThis.sessionStorage?.getItem(VISIT_KEY)) return;
    globalThis.sessionStorage?.setItem(VISIT_KEY, '1');
  } catch { return; }
  const state = read();
  if (state.shown) return;
  const opens = (Number(state.opens) || 0) + 1;
  write({ ...state, opens });
  if (opens >= OPEN_TRIGGER && (Number(state.decisions) || 0) >= 1) schedule(OPEN_DELAY);
}

/** 完成一次拍板或复盘后调。 */
export function starAfterDecision() {
  if (isDemoMode()) return;
  const state = read();
  if (state.shown) return;
  const decisions = (Number(state.decisions) || 0) + 1;
  write({ ...state, decisions });
  if (decisions >= DECISION_TRIGGER) schedule(DONE_DELAY);
}

export function closeStar() {
  if (slices.shell.peek().starOpen) patch('shell', { starOpen: false });
}

/** 用户点「去点 Star」：新标签页打开仓库，关掉弹窗。 */
export function goStar() {
  globalThis.open?.(REPO_URL, '_blank', 'noopener');
  closeStar();
}
