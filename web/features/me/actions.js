// 「我」页的动作：读写 slices.me，调用后端；会改 /api/state 的动作随后吃下新的整份 state。
import { COPY } from '../../copy.js';
import { client } from '../../core/api.js';
import { applyServerState, DECK_MODE_KEY, patch, setServerState, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { DAY_MAX, daysTotal, weekOf } from './portrait.js';

const cur = () => slices.me.peek();
const set = (partial) => patch('me', partial);
const report = (err) => toast(err.message);
const sync = applyServerState;
/** 对话接口返回的 me 档案直接并进当前 state。 */
function mergeMe(res) {
  if (res?.me) setServerState({ ...slices.server.peek(), me: res.me });
}
const dimName = (id) => COPY.dimensions.find((d) => d.id === id)?.name || '';

/* ---------- 右侧抽屉：某个方向的详情与对话，或更新牌面的对话 ---------- */

export const patchDrawer = (partial) => set({ drawer: { ...cur().drawer, ...partial } });

/** 点亮过的方向先看记下了什么，还没聊过的直接开聊。 */
export function openDimension(dimId) {
  const dim = (slices.server.peek().me?.dimensions || []).find((d) => d.id === dimId);
  if (dim?.lit) return set({ drawer: { mode: 'dim', dimId, editing: false }, meChat: null });
  return startDimChat(dimId);
}

export function closeDrawer() {
  if (cur().drawer || cur().meChat) set({ drawer: null, meChat: null });
}

/** 从对话回到这个方向的详情（只对点亮过的方向有意义）。 */
export function backToDetail() {
  set({ meChat: null, drawer: { ...cur().drawer, editing: false } });
}

/** 换页或退出时收起所有「我」的浮层。 */
export function closeMeOverlays() {
  closeDrawer();
  if (cur().refOpen) set({ refOpen: null });
}

async function openChat(drawer, request) {
  set({ drawer, busyMeChat: true, meChat: { round: 0, savedRound: -1, messages: [], draft: null, ...request } });
  try {
    const res = await client.sendMeDialog(request);
    set({ meChat: res.session });
    mergeMe(res);
  } catch (err) {
    report(err);
    set({ meChat: null, drawer: drawer.mode === 'dim' && isLit(drawer.dimId) ? { ...drawer, editing: false } : null });
  } finally {
    set({ busyMeChat: false });
  }
}
const isLit = (dimId) => Boolean((slices.server.peek().me?.dimensions || []).find((d) => d.id === dimId)?.lit);

export const startDimChat = (dimId) => openChat({ mode: 'dim', dimId, editing: false }, { mode: 'dimension', dimId });
export const startConditionsChat = () => openChat({ mode: 'cond' }, { mode: 'conditions' });

export async function sendChatMessage(text) {
  const chat = cur().meChat;
  if (!chat || !text || cur().busyMeChat) return;
  set({ busyMeChat: true, meChat: { ...chat, messages: [...(chat.messages || []), { role: 'user', content: text }] } });
  try {
    const res = await client.sendMeDialog({
      mode: chat.mode,
      ...(chat.dimId ? { dimId: chat.dimId } : {}),
      ...(chat.id ? { sessionId: chat.id } : {}),
      message: text,
    });
    set({ meChat: res.session });
    mergeMe(res);
  } catch (err) {
    report(err);
    set({ meChat: { ...chat, messages: chat.messages || [] } });
  } finally {
    set({ busyMeChat: false });
  }
}

export function pickChatOption(index) {
  const last = [...(cur().meChat?.messages || [])].reverse().find((m) => m.role === 'assistant');
  const option = last?.options?.[index];
  return option ? sendChatMessage(option) : undefined;
}

/** 「再聊两句」：先把这一轮的草稿收起来，接着聊。 */
export function dismissDraft() {
  const chat = cur().meChat;
  if (chat) set({ meChat: { ...chat, draftHiddenRound: chat.round } });
}

/** 记下对话整理出的草稿：方向点亮（或更新），抽屉收起，格子闪一下。 */
export async function commitChat() {
  const chat = cur().meChat;
  if (!chat?.draft || !chat.id) return;
  const wasLit = chat.dimId ? isLit(chat.dimId) : false;
  try {
    const res = await client.commitMeDialog({ sessionId: chat.id });
    sync(res);
    set({ meChat: null, drawer: null });
    if (chat.mode === 'dimension' && chat.dimId) {
      set({ justLitDimId: chat.dimId });
      setTimeout(() => { if (cur().justLitDimId === chat.dimId) set({ justLitDimId: null }); }, 1500);
      toast(wasLit ? `「${dimName(chat.dimId)}」更新了` : `「${dimName(chat.dimId)}」点亮了，小念更懂你一点`);
    } else {
      toast('牌面更新了');
    }
  } catch (err) { report(err); }
}

/* ---------- 新认识 ---------- */

export async function summarizeDiscoveries() {
  if (cur().busySummarize) return;
  set({ busySummarize: true });
  try {
    const res = await client.summarizeDiscoveries();
    sync(res);
    if (!res.proposals?.length) toast('最近还没有足够多的新反馈可以归纳');
    else {
      set({ deckEnd: null, deckHandled: [] });
      toast(`找到 ${res.proposals.length} 条新认识${cur().deckMode === 'hidden' ? '，在「关于你」右上角' : ''}`);
    }
  } catch (err) { report(err); } finally { set({ busySummarize: false }); }
}

/** 返回是否成功；记下的那条会在人设卡上显示「刚写进」。 */
export async function resolveDiscovery(id, action) {
  const p = (slices.server.peek().me?.pendingDiscoveries || []).find((x) => x.id === id);
  try {
    sync(await client.resolveDiscovery(id, action));
    if (action === 'confirm' && p) flashFresh(p.addText || p.appendAbout || p.text);
    return true;
  } catch (err) { report(err); return false; }
}

/* ---------- 这周的新认识（卡组） ---------- */

let freshTimer;
function flashFresh(text) {
  clearTimeout(freshTimer);
  set({ fresh: text });
  freshTimer = setTimeout(() => set({ fresh: null }), 6000);
}

function rememberDeckMode(mode) {
  try {
    if (mode === 'hidden') globalThis.localStorage?.setItem(DECK_MODE_KEY, 'hidden');
    else globalThis.localStorage?.removeItem(DECK_MODE_KEY);
  } catch { /* 本机存不了就只在这次生效 */ }
}

/** open / collapsed / hidden。hidden 记在本机，下次打开也不显示。 */
export function setDeckMode(mode) {
  rememberDeckMode(mode);
  set({ deckMode: mode, deckEnd: null });
}

/** 一张卡处理完（记下、不对、跳过、答了）。剩下的卡没了就收尾：先一行字，几秒后整块收走。 */
export function markHandled(cardId, remainingAfter) {
  const handled = [...cur().deckHandled, cardId];
  set({ deckHandled: handled });
  if (remainingAfter > 0) return;
  set({ deckEnd: 'done' });
  setTimeout(() => { if (cur().deckEnd === 'done') set({ deckEnd: 'gone' }); }, 3200);
}

/** 卡组里答一个没聊过的方向：直接带着这句话开聊。 */
export async function answerAsk(dimId, text) {
  await startDimChat(dimId);
  if (cur().meChat?.dimId === dimId) await sendChatMessage(text);
}

/* ---------- 人设卡 ---------- */

export const togglePortrait = () => set({ portraitOpen: !cur().portraitOpen, refOpen: null });
export const openRef = (index) => set({ refOpen: cur().refOpen?.index === index ? null : { index } });
export const closeRef = () => { if (cur().refOpen) set({ refOpen: null }); };

export async function writePortrait() {
  if (cur().busyPortrait) return;
  set({ busyPortrait: true, refOpen: null });
  try {
    sync(await client.writePortrait());
    toast('小念重写了「关于你」');
  } catch (err) { report(err); } finally { set({ busyPortrait: false }); }
}

/** 人设卡上点「去改」：滚到牌面上那一块，闪一下，就地改。 */
let focusTimer;
export function focusHand(key) {
  set({ handFocus: key, refOpen: null });
  globalThis.document?.getElementById(`me-hand-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => set({ handFocus: null }), 1800);
}

/* ---------- 方向 ---------- */

/** 返回是否保存成功。 */
export async function saveDimension(dimId, { about, goals, summary }) {
  try {
    sync(await client.putDimension(dimId, { about, goals, summary }));
    if (cur().drawer) patchDrawer({ editing: false });
    toast('改好了');
    return true;
  } catch (err) { report(err); return false; }
}

export async function resetDimension(dimId) {
  try {
    sync(await client.resetDimension(dimId));
    toast('清空了，重新聊吧');
    await startDimChat(dimId);
  } catch (err) { report(err); }
}

export async function revokeTimeline(dimId, eventId) {
  try {
    sync(await client.revokeTimelineEvent(dimId, eventId));
    toast('撤回了这条推断');
  } catch (err) { report(err); }
}

/* ---------- 牌面：直接在卡上改 ---------- */

const condOf = () => slices.server.peek().me?.conditions;
function patchConditions(partial) {
  const server = slices.server.peek();
  const cond = server.me?.conditions;
  if (!cond) return;
  setServerState({ ...server, me: { ...server.me, conditions: { ...cond, ...partial } } });
}

/** 发给后端的投入：自己拆过一周才带 days，否则只带总时长（后端据此清掉旧的拆分）。 */
function investPayload(invest, custom) {
  const out = { hoursPerWeek: Number(invest.hoursPerWeek) || 0, budgetPerMonth: Number(invest.budgetPerMonth) || 0 };
  if (custom && Array.isArray(invest.days)) out.days = invest.days;
  if (typeof invest.allowOverCap === 'boolean') out.allowOverCap = invest.allowOverCap;
  return out;
}

/** 先改页面，停手 600ms 后再存。 */
let investTimer;
function setInvest(next, { custom, now = false } = {}) {
  const cond = condOf();
  if (!cond) return;
  const invest = { ...cond.invest, ...next };
  if (!custom) delete invest.days;
  patchConditions({ invest });
  clearTimeout(investTimer);
  const save = async () => {
    try { sync(await client.putConditions({ invest: investPayload(slices.server.peek().me?.conditions?.invest || invest, custom) })); } catch (err) { report(err); }
  };
  if (now) return save();
  investTimer = setTimeout(save, 600);
  return undefined;
}

const clampHours = (v) => Math.min(80, Math.max(0, Math.round((Number(v) || 0) * 2) / 2));

/** 总时长加减：自己拆过一周的，就在最多的那天上加减，保留你拆的形状。 */
export function nudgeHours(delta) {
  const invest = condOf()?.invest || {};
  const { days, custom } = weekOf(invest);
  if (!custom) return setInvest({ hoursPerWeek: clampHours((Number(invest.hoursPerWeek) || 0) + delta) || (delta > 0 ? delta : 1) });
  const next = [...days];
  const peak = next.indexOf(Math.max(...next));
  next[peak] = Math.max(0, Math.min(24, next[peak] + delta));
  return setInvest({ days: next, hoursPerWeek: daysTotal(next) }, { custom: true });
}

export function setHours(value) {
  const h = clampHours(value);
  if (!h) return toast('每周至少留 1 小时给自己');
  return setInvest({ hoursPerWeek: h });
}

/** 点一天：这天加 1 小时，到 6 小时再点归零。 */
export function tapDay(index) {
  const invest = condOf()?.invest || {};
  const next = [...weekOf(invest).days];
  next[index] = next[index] >= DAY_MAX ? 0 : Math.floor(next[index]) + 1;
  return setInvest({ days: next, hoursPerWeek: daysTotal(next) }, { custom: true });
}

/** 不按自己拆的了，回到按总时长自动分。 */
export function resetWeek() {
  return setInvest({}, { custom: false, now: true });
}

export function nudgeBudget(delta) {
  const invest = condOf()?.invest || {};
  return setInvest({ budgetPerMonth: Math.min(100000, Math.max(0, (Number(invest.budgetPerMonth) || 0) + delta)) }, { custom: weekOf(invest).custom });
}

export function setBudget(value) {
  const invest = condOf()?.invest || {};
  return setInvest({ budgetPerMonth: Math.min(100000, Math.max(0, Math.round(Number(value) || 0))) }, { custom: weekOf(invest).custom });
}

/** 在试满了也照样开新的。 */
export function setAllowOverCap(on) {
  const invest = condOf()?.invest || {};
  const done = setInvest({ allowOverCap: Boolean(on) }, { custom: weekOf(invest).custom, now: true });
  toast(on ? '好，在试满了也照样让你开新的' : '回到按上限来');
  return done;
}

/** 手里的牌 / 不碰的 / 现实限制：整列存。只回写 text 与 fromAuto。 */
export async function saveList(key, list) {
  const clean = [];
  for (const item of list) {
    const text = String(item.text || '').trim();
    if (!text || clean.some((x) => x.text === text)) continue;
    clean.push(item.fromAuto ? { text, fromAuto: true } : { text });
  }
  const before = condOf()?.[key] || [];
  const blocked = new Map(before.map((x) => [x.text, x.blocked]));
  patchConditions({ [key]: clean.map((x) => (blocked.has(x.text) && blocked.get(x.text) != null ? { ...x, blocked: blocked.get(x.text) } : x)) });
  try {
    sync(await client.putConditions({ [key]: clean }));
    return true;
  } catch (err) {
    report(err);
    patchConditions({ [key]: before });
    return false;
  }
}
