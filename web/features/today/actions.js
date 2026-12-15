// 今日页的动作：翻卡、拍板、理由、「先聊两句」对话、定稿；读写 slices.today，调用后端。
import { effect } from '@preact/signals';
import { client } from '../../core/api.js';
import { route } from '../../core/router.js';
import { applyServerState, patch, setServerState, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { starAfterDecision } from '../star/index.js';
import { getTodayDeck, hasTodayActivity, nextUndecidedIndex } from './model.js';

const cur = () => slices.today.peek();
const set = (partial) => patch('today', partial);
const report = (err) => toast(err.message);
const deckNow = () => getTodayDeck(slices.server.peek(), { wildForceOpen: cur().wildForceOpen });

/** 平台代付一次今日写卡（ADR-0015）：写卡要几十秒，期间按扫描中展示。 */
export async function startFirstRound() {
  if (slices.shell.peek().runningNow) return;
  patch('shell', { runningNow: true });
  try {
    const out = await client.startFirstRound();
    applyServerState(out?.today || out?.run ? out : await client.getState());
    const n = Number(out?.cards ?? out?.firstRound?.cards ?? slices.server.peek().today?.cards?.length ?? 0);
    toast(n > 0
      ? `小念请客写了 ${n} 张卡。之后每天的卡，接上你自己的模型就行`
      : '今天没挑到跟你直接有关的事，这次不算用掉，换个时间或补一句「我」再试');
  } catch (err) {
    report(err);
    try { applyServerState(await client.getState()); } catch { /* 下次刷新再说 */ }
  } finally {
    patch('shell', { runningNow: false });
  }
}

const AUTO_ADVANCE_MS = 900;
let advanceTimer = null;

export function clearAutoAdvance() {
  clearTimeout(advanceTimer);
  advanceTimer = null;
}

/* ---------- 翻卡 ---------- */

/** 翻到第 index 张（越界时夹到两端）。卡组的横向滚动跟着这个下标走。 */
export function goToSlide(index) {
  clearAutoAdvance();
  const max = Math.max(0, deckNow().slides.length - 1);
  const next = Math.max(0, Math.min(Number(index) || 0, max));
  if (next !== cur().todayIndex || cur().freshStampId) set({ todayIndex: next, freshStampId: null });
}

export const stepSlide = (delta) => goToSlide(cur().todayIndex + delta);

/** 用户自己拖动 / 横滑卡组停下后，同步下标（不清印章动画以外的状态）。 */
export function settleSlide(index) {
  if (index === cur().todayIndex) return;
  clearAutoAdvance();
  set({ todayIndex: index, freshStampId: null });
}

/** 拍板后停一下再翻到下一张没拍的；期间翻页、开对话、开弹窗都会取消。 */
function scheduleAutoAdvance(decidedId) {
  clearAutoAdvance();
  advanceTimer = setTimeout(() => {
    advanceTimer = null;
    const t = cur();
    if (route.peek() !== 'today' || t.todayRefineId || document.querySelector('dialog[open]')) return;
    const { slides } = deckNow();
    const at = Math.max(0, Math.min(t.todayIndex, slides.length - 1));
    const slide = slides[at];
    if (slide?.type !== 'card' || slide.card.id !== decidedId) return;
    const next = nextUndecidedIndex(slides, at, { wildSkipped: t.wildSkipped });
    if (next >= 0 && next !== at) set({ todayIndex: next });
  }, AUTO_ADVANCE_MS);
}

/** 野卡上的「不看了 / 回到前面」。 */
export function skipWild() {
  clearAutoAdvance();
  const deck = deckNow();
  if (deck.coreAllDecided) {
    const closing = deck.slides.findIndex((s) => s.type === 'closing');
    set({ wildForceOpen: false, wildSkipped: true, todayIndex: closing >= 0 ? closing : Math.max(0, deck.slides.length - 1) });
  } else {
    set({ wildForceOpen: false, todayIndex: 0 });
  }
}

/** 从信号页跳来：定位到那张卡（野卡先放出来）。返回卡组下标，找不到为 -1。 */
export function consumeJump() {
  const id = cur().jumpCardId;
  if (!id) return null;
  const card = (slices.server.peek().today?.cards || []).find((c) => c.id === id);
  const wild = card?.slot === 'wild';
  const deck = getTodayDeck(slices.server.peek(), { wildForceOpen: wild || cur().wildForceOpen });
  const index = deck.slides.findIndex((s) => s.type === 'card' && s.card.id === id);
  set({
    jumpCardId: null,
    ...(wild ? { wildForceOpen: true, wildSkipped: false } : {}),
    ...(index >= 0 ? { todayIndex: index } : {}),
  });
  return index >= 0 ? id : null;
}

export function toggleSection(id, section) {
  const open = cur().openSections;
  set({ openSections: { ...open, [id]: open[id] === section ? null : section } });
}

export function setCardFace(id, face) {
  const open = cur().openSections;
  set({ openSections: { ...open, [id]: face === 'overview' ? null : face } });
}

/* ---------- 拍板 ---------- */

const DECIDE_TOAST = {
  try: '已加入「跟进 → 在试」',
  wait: '已放入「跟进 → 在等」',
  pass: '已放过，把精力留给更值得的事',
};

export async function decide(id, v) {
  clearAutoAdvance();
  try {
    applyServerState(await client.decideCard(id, v));
    set({ freshStampId: id, ...(cur().todayRefineId === id ? { todayRefineId: null } : {}) });
    toast(DECIDE_TOAST[v] || '已记录拍板');
    scheduleAutoAdvance(id);
    starAfterDecision();
  } catch (err) { report(err); }
}

export async function undoDecide(id) {
  clearAutoAdvance();
  try {
    applyServerState(await client.undoCard(id));
    set({ freshStampId: null });
    toast('已撤回，重新选吧');
  } catch (err) { report(err); }
}

export async function setReason(id, reason) {
  clearAutoAdvance();
  try {
    applyServerState(await client.setCardReason(id, reason));
    toast('已记下理由');
  } catch (err) { report(err); }
}

/** 收尾页里前几天没拍的卡。 */
export async function decideBacklog(id, v) {
  try {
    applyServerState(await client.decideCard(id, v));
    toast('已记录拍板');
    starAfterDecision();
  } catch (err) { report(err); }
}

/* ---------- 「先聊两句」 ---------- */

export function openRefine(id) {
  clearAutoAdvance();
  set({ todayRefineId: id });
}

export function closeRefine() {
  if (cur().todayRefineId) set({ todayRefineId: null });
}

function replaceCard(card) {
  const server = slices.server.peek();
  const cards = server.today?.cards || [];
  if (!card || !cards.some((c) => c.id === card.id)) return;
  setServerState({ ...server, today: { ...server.today, cards: cards.map((c) => (c.id === card.id ? card : c)) } });
}

/** 一轮对话：点快捷切口（{ preset }）或自己说（{ message }）。 */
export async function refineTurn(id, payload) {
  if (cur().busyRefineId) return;
  set({ busyRefineId: id });
  try {
    const res = await client.refineCard(id, payload);
    set({ refineSessions: { ...cur().refineSessions, [id]: { messages: res.messages || [], draftPatch: res.draftPatch || null, round: res.round || 0 } } });
    replaceCard(res.card);
  } catch (err) {
    report(err);
  } finally {
    set({ busyRefineId: null });
  }
}

/** 「就这么定」：把改稿定成蓝图卡。 */
export async function forge(id) {
  const card = (slices.server.peek().today?.cards || []).find((c) => c.id === id);
  const hasPatch = Boolean(cur().refineSessions[id]?.draftPatch || card?.draftPatch);
  try {
    applyServerState(await client.forgeCard(id, hasPatch));
    set({ todayRefineId: null });
    toast('已定稿，可以查看开工指令了');
  } catch (err) { report(err); }
}

/** 换页或退出时收起今日的浮层与计时器。 */
export function closeTodayOverlays() {
  clearAutoAdvance();
  closeRefine();
}

/* ---------- 今日已读 ---------- */

/** 有卡或到期验收时，告诉后端用户今天已经看过（用来算「用时」）；每个账号每天一次。 */
export function startTodaySeenSync() {
  let marked = '';
  return effect(() => {
    const server = slices.server.value;
    const { authenticated, user } = slices.session.value;
    const key = `${user?.id || ''}:${server.day}`;
    if (!authenticated || !server.bootstrapped || !server.profileReady || server.seenAt || marked === key || !hasTodayActivity(server)) return;
    marked = key;
    client.markTodaySeen().then(() => {
      const now = slices.server.peek();
      const at = new Date().toISOString();
      setServerState({ ...now, seenAt: now.seenAt || at, today: { ...now.today, seenAt: now.today?.seenAt || at } });
    }).catch(() => {});
  });
}
