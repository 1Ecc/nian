// 记忆的动作：和小念对话（开场、发送、收尾、提交、取消）、就地改念头和事实、撤销修订。
// 结束规则见 docs/spec/04-我/issues/记忆重设计/08-Prompt评审.md「结束规则定稿」：
// 用户离开（关抽屉、点「先这样」）时基于已聊内容收尾；被动离开的会话，下次打开时自动收尾。
import { client } from '../../core/api.js';
import { applyServerState, patch, setServerState, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { chatState } from './model.js';

const cur = () => slices.memory.peek();
const set = (partial) => patch('memory', partial);
const report = (err) => toast(err?.message || '没成功，稍后再试');

/** 接口带回来的整份 state 优先吃下（就绪状态、跟进一起更新）；只有 me 就并进当前 state。 */
export function mergeMe(res) {
  if (applyServerState(res)) return;
  if (res?.me) setServerState({ ...slices.server.peek(), me: res.me });
}

function afterSession(res) {
  const session = res?.session || null;
  set({ chat: session });
  mergeMe(res);
  return session;
}

/* ---------- 对话 ---------- */

/** 打开对话：scene = first | me | gap | empty | edit；direction 是五个方向之一；focus 是要补的缺口。 */
export async function openChat({ scene = 'me', direction = null, focus = null, portraitLine = null } = {}) {
  if (cur().busy) return;
  set({ chatOpen: true, busy: true, ctx: { scene, direction, focus }, chat: null });
  try {
    afterSession(await client.sendMeDialog({ scene, ...(direction ? { direction } : {}), ...(focus ? { focus } : {}), ...(portraitLine ? { portraitLine } : {}) }));
  } catch (err) {
    if (err?.data?.reason === 'no_model') set({ chat: { status: 'blocked', reason: 'no_model', messages: [], draft: [] } });
    else { report(err); set({ chatOpen: false }); }
  } finally {
    set({ busy: false });
  }
}

export async function sendChat(text) {
  const chat = cur().chat;
  const msg = String(text || '').trim();
  if (!chat?.id || !msg || cur().busy) return;
  const optimistic = { ...chat, ask: '', options: [], messages: [...(chat.messages || []), { id: `tmp-${Date.now()}`, role: 'user', content: msg }] };
  set({ busy: true, chat: optimistic });
  try {
    afterSession(await client.sendMeDialog({ sessionId: chat.id, scene: chat.scene, message: msg }));
  } catch (err) {
    report(err);
    set({ chat });
  } finally {
    set({ busy: false });
  }
}

/** 主动离开：说过话、还没出草稿时，请小念按已聊内容收尾；一句没说就直接关。 */
export async function leaveChat() {
  const chat = cur().chat;
  const st = chatState(chat);
  if (!chat?.id || !st.open || !st.userSaid || st.hasDraft) {
    if (!st.hasDraft) return closeChat();
    return undefined;
  }
  set({ busy: true });
  try {
    const session = afterSession(await client.finishMeDialog(chat.id));
    if (!(session?.draft || []).length && !session?.guide) closeChat();
  } catch (err) {
    report(err);
    closeChat();
  } finally {
    set({ busy: false });
  }
}

export function closeChat() {
  set({ chatOpen: false, chat: null, ctx: null });
}

/** 把勾选的草稿行写进记忆。edits：{ 行号: 新内容 }。 */
export async function commitChat(accept, edits = {}) {
  const chat = cur().chat;
  if (!chat?.id || cur().busy) return false;
  set({ busy: true });
  try {
    const res = await client.commitMeDialog({ sessionId: chat.id, accept, edits });
    mergeMe(res);
    toast(accept.length ? `记下了 ${accept.length} 条` : '这次没记新东西');
    if (chat.guide) set({ chat: { ...chat, status: 'committed', draft: [] } });
    else closeChat();
    return true;
  } catch (err) {
    report(err);
    return false;
  } finally {
    set({ busy: false });
  }
}

/** 「这次不用记」：丢掉本段草稿。 */
export async function cancelChat() {
  const chat = cur().chat;
  if (chat?.id) {
    try { mergeMe(await client.cancelMeDialog(chat.id)); } catch { /* 关掉就行 */ }
  }
  closeChat();
}

/** 服务端 30 分钟没动静的会话不再接收新消息（me-dialog.js 的 timeout），只能收尾。 */
const RESUME_MINUTES = 25;

/**
 * 被动离开留下的会话（刷新、切后台、重新登录）：
 * 还在有效期内就原样接着聊（取回消息、追问和草稿）；已过期才按已聊内容收尾，草稿摆出来让用户确认。
 */
export async function resumeOpenDialog() {
  const open = slices.server.peek().me?.openDialog;
  if (!open?.sessionId || cur().chatOpen || cur().busy) return;
  set({ chatOpen: true, busy: true, ctx: { scene: open.scene }, chat: null });
  try {
    if ((open.idleMinutes ?? 0) < RESUME_MINUTES) {
      const session = afterSession(await client.sendMeDialog({ sessionId: open.sessionId }));
      if (session && (session.status === 'open' || session.status === 'drafted')) return;
      if (!(session?.draft || []).length) closeChat();
      return;
    }
    const session = afterSession(await client.finishMeDialog(open.sessionId));
    if (!(session?.draft || []).length) closeChat();
  } catch {
    closeChat();
  } finally {
    set({ busy: false });
  }
}

/* ---------- 就地改 ---------- */

async function run(fn, done) {
  try {
    mergeMe(await fn());
    if (done) toast(done);
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

export const addIntent = (payload) => run(() => client.addIntent(payload), '记下了');
export const saveIntent = (id, payload) => run(() => client.patchIntent(id, payload), '改好了');

/* ---------- 目标的轻量状态：暂停 / 恢复、完成 / 重新开始 ---------- */

export const pauseGoal = (id) => run(() => client.patchIntent(id, { state: 'paused' }), '先放一放，小念暂时不为它找卡');
export const resumeGoal = (id) => run(() => client.patchIntent(id, { state: 'active' }), '接着盯了');
export const completeGoal = (id) => run(() => client.patchIntent(id, { completed: true }), '恭喜！小念不再为它找新卡，随时可以重新开始');
export const reopenGoal = (id) => run(() => client.patchIntent(id, { completed: false }), '重新开始了');

/* ---------- 从今日卡过来改记忆：一键回到原来那张卡 ---------- */

export const markFromToday = () => set({ returnTo: 'today' });
export const clearReturn = () => set({ returnTo: null });

export const removeLens = (id, text) => run(() => client.removeLens(id, text), `不再按「${text}」找了`);
export const addFact = (payload) => run(() => client.addFact(payload), '记下了');
export const saveFact = (id, payload) => run(() => client.patchFact(id, payload), '改好了');
export const retireItem = (type, id) => run(() => client.retireMemory(type, id), '收起了，可以在修改记录里撤销');
export async function forgetItem(type, id, text) {
  const linked = type === 'intents' ? '仅属于这件事的记忆和规则也会清除。' : '';
  if (!globalThis.confirm?.(`彻底忘掉「${text}」？${linked}相关的对话草稿和画像也会清掉，不能撤销。`)) return false;
  return run(() => client.forgetMemory(type, id), '忘掉了');
}
export async function undoRevision(id) {
  const ok = await run(() => client.undoRevision(id), '撤销了');
  const chat = slices.memory.peek().chat;
  if (ok && chat?.autoCommitted?.length) set({ chat: { ...chat, autoCommitted: chat.autoCommitted.filter((a) => a.revisionId !== id) } });
  return ok;
}
