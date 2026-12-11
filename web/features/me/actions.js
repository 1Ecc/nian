// 「我」页的动作：读写 slices.me，调用后端；会改 /api/state 的动作随后吃下新的整份 state。
import { client } from '../../core/api.js';
import { applyServerState, DECK_MODE_KEY, patch, setServerState, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';

const cur = () => slices.me.peek();
const set = (partial) => patch('me', partial);
const report = (err) => toast(err.message);
const sync = applyServerState;
/** 对话接口返回的 me 档案直接并进当前 state。 */
function mergeMe(res) {
  if (res?.me) setServerState({ ...slices.server.peek(), me: res.me });
}

/* ---------- 弹窗 ---------- */

export const closeMeDialogs = () => {
  if (cur().dimDialog || cur().condDialog) set({ dimDialog: null, condDialog: null });
};
export const patchDimDialog = (partial) => set({ dimDialog: { ...cur().dimDialog, ...partial } });
export const openCondEdit = (key) => set({ condDialog: key });

/** 点亮过的维度看详情，还没聊过的直接开聊。 */
export function openDimension(dimId) {
  const dim = (slices.server.peek().me?.dimensions || []).find((d) => d.id === dimId);
  if (dim?.lit) return set({ dimDialog: { dimId, menuOpen: false, editing: false }, condDialog: null });
  return startDimChat(dimId);
}

/* ---------- 对话栏 ---------- */

export function closeMeChat() {
  if (cur().meChat) {
    set({ meChat: null });
  }
}

/** 换页或退出时收起所有「我」的浮层。 */
export function closeMeOverlays() {
  closeMeDialogs();
  closeMeChat();
  if (cur().refOpen) set({ refOpen: null });
}

async function openChat(session, request) {
  set({ dimDialog: null, condDialog: null, busyMeChat: true, meChat: { round: 0, savedRound: -1, messages: [], draft: null, ...session } });
  try {
    const res = await client.sendMeDialog(request);
    set({ meChat: res.session });
    mergeMe(res);
  } catch (err) {
    report(err);
    set({ meChat: null });
  } finally {
    set({ busyMeChat: false });
  }
}

export const startDimChat = (dimId) => openChat({ mode: 'dimension', dimId }, { mode: 'dimension', dimId });
export const startConditionsChat = () => openChat({ mode: 'conditions' }, { mode: 'conditions' });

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

export async function commitChat() {
  const chat = cur().meChat;
  if (!chat?.draft || !chat.id) return;
  try {
    const res = await client.commitMeDialog({ sessionId: chat.id });
    set({ meChat: res.session || cur().meChat });
    sync(res);
    if (chat.mode === 'dimension' && chat.dimId) {
      set({ justLitDimId: chat.dimId });
      setTimeout(() => { if (cur().justLitDimId === chat.dimId) set({ justLitDimId: null }); }, 900);
    }
    toast(chat.mode === 'conditions' ? '已同步更新「我的条件」' : '已写入并同步左侧档案');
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

/** open / collapsed / hidden。hidden 记在本机，下次打开也不展开。 */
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

/* ---------- 维度 ---------- */

/** 返回是否保存成功。 */
export async function saveDimension(dimId, { about, goals, summary }) {
  try {
    sync(await client.putDimension(dimId, { about, goals, summary }));
    if (cur().dimDialog) patchDimDialog({ editing: false });
    toast('已保存修改');
    return true;
  } catch (err) { report(err); return false; }
}

export async function resetDimension(dimId) {
  try {
    sync(await client.resetDimension(dimId));
    toast('已清空该维度，重新开始聊吧');
    await startDimChat(dimId);
  } catch (err) { report(err); }
}

export async function revokeTimeline(dimId, eventId) {
  try {
    sync(await client.revokeTimelineEvent(dimId, eventId));
    toast('已撤回这条推断');
  } catch (err) { report(err); }
}

/* ---------- 条件 ---------- */

const listOf = (key) => [...(slices.server.peek().me?.conditions?.[key] || [])];

/** 牌面上直接加减小时或预算：先改页面，停手 600ms 后再存。 */
let investTimer;
export function nudgeInvest(field, delta) {
  const server = slices.server.peek();
  const cond = server.me?.conditions;
  if (!cond) return;
  const limits = { hoursPerWeek: [1, 80], budgetPerMonth: [0, 100000] }[field];
  const value = Math.min(limits[1], Math.max(limits[0], (Number(cond.invest?.[field]) || 0) + delta));
  setServerState({ ...server, me: { ...server.me, conditions: { ...cond, invest: { ...cond.invest, [field]: value } } } });
  clearTimeout(investTimer);
  investTimer = setTimeout(async () => {
    const invest = slices.server.peek().me?.conditions?.invest || {};
    try { sync(await client.putConditions({ invest: { hoursPerWeek: invest.hoursPerWeek, budgetPerMonth: invest.budgetPerMonth } })); } catch (err) { report(err); }
  }, 600);
}

export async function saveInvest(hoursPerWeek, budgetPerMonth) {
  try {
    sync(await client.putConditions({ invest: { hoursPerWeek: Math.max(1, hoursPerWeek || 8), budgetPerMonth: Math.max(0, budgetPerMonth || 0) } }));
    closeMeDialogs();
    toast('投入预算已更新');
  } catch (err) { report(err); }
}

export async function addCondition(key, text) {
  const value = String(text || '').trim();
  if (!value) return false;
  try {
    sync(await client.putConditions({ [key]: [...listOf(key), { text: value }] }));
    toast('已添加条件');
    return true;
  } catch (err) { report(err); return false; }
}

export async function removeCondition(key, index) {
  const list = listOf(key);
  if (index < 0 || index >= list.length) return;
  list.splice(index, 1);
  try { sync(await client.putConditions({ [key]: list })); } catch (err) { report(err); }
}
