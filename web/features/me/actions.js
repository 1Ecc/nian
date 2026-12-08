// 「我」页的动作：读写 slices.me，调用后端；会改 /api/state 的动作随后吃下新的整份 state。
import { client } from '../../core/api.js';
import { applyServerState, patch, setServerState, slices } from '../../core/store.js';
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
  } catch (err) { report(err); } finally { set({ busySummarize: false }); }
}

export async function resolveDiscovery(id, action) {
  try {
    sync(await client.resolveDiscovery(id, action));
    toast(action === 'confirm' ? '已记入你的个人边界/维度' : '好，这条先不记');
  } catch (err) { report(err); }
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
