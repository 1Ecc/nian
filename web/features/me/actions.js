// 「我」页的动作（ADR-0019）：右侧面板（某个方向的事、修改记录、贴一段文字）、和小念聊（新版对话，见 memory/actions）、
// 人设卡、这周的新认识、牌面就地改。牌面每一条都是一条记忆，按单条存，不再整列覆盖。
import { client } from '../../core/api.js';
import { DECK_MODE_KEY, applyServerState, patch, setServerState, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { mergeMe, openChat, sendChat } from '../memory/actions.js';
import { gapFocus } from '../memory/model.js';
import { DAY_MAX, daysTotal, dimName, primaryDir, weekOf } from './portrait.js';

const cur = () => slices.me.peek();
const set = (partial) => patch('me', partial);
const report = (err) => toast(err?.message || '没成功，稍后再试');
const memoryNow = () => slices.server.peek().me?.memory || null;

/** 调一次记忆接口：成功就吃下新的 state；done 是成功后的一句提示。返回是否成功。 */
async function memo(fn, done) {
  try {
    mergeMe(await fn());
    if (done) toast(done);
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/* ---------- 右侧面板 ---------- */

export const patchDrawer = (partial) => set({ drawer: { ...cur().drawer, ...partial } });

/** 打开一个方向（dirId 为 null 是「还没放进方向的事」）。focusId：要闪一下的那件事；field：直接打开它的哪一栏来改；adding：直接写一件新的。 */
export function openDirection(dirId, { focusId = null, field = null, adding = false } = {}) {
  set({ drawer: { mode: 'dir', dirId: dirId || null, focusId, field, adding } });
}

/** 修改记录 / 贴一段关于你的文字。 */
export const openPanel = (mode) => set({ drawer: { mode }, refOpen: null });

export function closeDrawer() {
  if (cur().drawer) set({ drawer: null });
}

/** 换页或退出时收起所有「我」的浮层。 */
export function closeMeOverlays() {
  closeDrawer();
  if (cur().refOpen) set({ refOpen: null });
}

/** 和小念聊：从某个方向聊起（direction 为 null 就是随便聊）。先收起面板，对话在同一个位置打开。 */
export async function chatAbout(direction = null) {
  closeDrawer();
  await openChat({ scene: 'me', direction: direction || null });
}

/** 和小念聊一件已有的事（改、补、纠正）。 */
export async function chatOnGoal(intentId) {
  closeDrawer();
  await openChat({ scene: 'edit', focus: { key: 'intent', intentId } });
}

/** 点一个方向格子：有事就打开看；空的接了模型就直接开聊，没接就打开写一句。 */
export function openTile(dirId, { lit, canChat }) {
  if (!lit && canChat) return chatAbout(dirId);
  return openDirection(dirId, { adding: !lit });
}

/** 格子闪一下：刚记下或刚挪进来的方向。 */
function flashTile(dirId) {
  if (!dirId) return;
  set({ justLitDimId: dirId });
  setTimeout(() => { if (cur().justLitDimId === dirId) set({ justLitDimId: null }); }, 1500);
}

/* ---------- 「还不知道」：说一句（有模型）或直接去补（没模型） ---------- */

/** 没接模型时，「还不知道」的那一问直接带你去对应的地方补上。 */
export function fillGap(gap) {
  if (!gap) return undefined;
  const intent = gap.intentId ? (memoryNow()?.intents || []).find((i) => i.id === gap.intentId) : null;
  if (intent) return openDirection(primaryDir(intent), { focusId: intent.id, field: gap.key === 'bottom_line' ? null : gap.key });
  if (gap.key === 'invest') return focusHand('invest');
  if (gap.key === 'bottom_line') return focusHand('wont', { add: true });
  if (gap.key === 'capability_review') return focusHand('limits', { editId: gap.factId || null });
  return openDirection(null, { adding: true });
}

export function askGap(gap, canChat) {
  if (!gap) return undefined;
  if (canChat) return openChat({ scene: 'gap', focus: gapFocus(gap) });
  return fillGap(gap);
}

/* ---------- 目标：一件事就地改 ---------- */

/** 记下一件新事；dirId 有值就放进那个方向。 */
export async function addGoal({ text, mode, dirId }) {
  const ok = await memo(() => client.addIntent({ text, mode, ...(dirId ? { tags: [dirId] } : {}) }), '记下了');
  if (ok) { patchDrawer({ adding: false }); flashTile(dirId); }
  return ok;
}

/** 改一件事的某几栏（念头、阶段、卡点、怎么算成、给谁、在等、意愿、优先）。不弹提示，改完就在卡上。 */
export const patchGoal = (id, payload, done) => memo(() => client.patchIntent(id, payload), done);

/** 换个方向：把这件事挪进另一个格子。 */
export async function moveGoal(id, dirId) {
  const ok = await memo(() => client.patchIntent(id, { tags: [dirId] }), `挪进「${dimName(dirId)}」了`);
  if (ok) flashTile(dirId);
  return ok;
}

/* ---------- 人设卡 ---------- */

export const togglePortrait = () => set({ portraitOpen: !cur().portraitOpen, refOpen: null });
export const openRef = (index) => set({ refOpen: cur().refOpen?.index === index ? null : { index } });
export const closeRef = () => { if (cur().refOpen) set({ refOpen: null }); };

export async function writePortrait() {
  if (cur().busyPortrait) return;
  set({ busyPortrait: true, refOpen: null });
  try {
    applyServerState(await client.writePortrait());
    toast('小念重写了「小念眼里的你」');
  } catch (err) { report(err); } finally { set({ busyPortrait: false }); }
}

/** 人设卡上「不对」：带着这句和它的出处和小念说。 */
export async function disputeLine(portrait, index, info) {
  closeRef();
  const focus = info.kind === 'intent' ? { key: 'intent', intentId: info.id } : { key: 'fact', factId: info.id };
  await openChat({ scene: 'edit', focus, portraitLine: portrait?.id ? { portraitId: portrait.id, index } : null });
}

/** 去改「小念记下的你」里的某一条：展开人设卡，那一条直接进入改字。 */
export function editAbout(factId) {
  set({ portraitOpen: true, refOpen: null, aboutEdit: factId || 'new' });
}
export const clearAboutEdit = () => { if (cur().aboutEdit) set({ aboutEdit: null }); };

/* ---------- 新认识 ---------- */

export async function summarizeDiscoveries() {
  if (cur().busySummarize) return;
  set({ busySummarize: true });
  try {
    const res = await client.summarizeDiscoveries();
    applyServerState(res);
    if (!res.proposals?.length) toast('最近还没有足够多的新反馈可以归纳');
    else {
      set({ deckEnd: null, deckHandled: [] });
      toast(`找到 ${res.proposals.length} 条新认识${cur().deckMode === 'hidden' ? '，在人设卡右上角' : ''}`);
    }
  } catch (err) { report(err); } finally { set({ busySummarize: false }); }
}

/** 返回是否成功；记下的那条会在人设卡上显示「刚写进」。 */
export async function resolveDiscovery(id, action) {
  const p = (slices.server.peek().me?.pendingDiscoveries || []).find((x) => x.id === id);
  try {
    applyServerState(await client.resolveDiscovery(id, action));
    if (action === 'confirm' && p) flashFresh(p.addText || p.appendAbout || p.text);
    return true;
  } catch (err) { report(err); return false; }
}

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

/** 快速认识里答一个方向：带着这句话从那个方向和小念聊；没接模型就打开那个方向写一句。 */
export async function answerAsk(dirId, text) {
  if (!slices.server.peek().llm?.live) return openDirection(dirId, { adding: true });
  await chatAbout(dirId);
  if (slices.memory.peek().chat?.id) await sendChat(text);
}

/* ---------- 牌面：直接在卡上改 ---------- */

/** 人设卡上点「去改」：滚到牌面上那一块，闪一下；editId 那一条直接改字，add 直接加一条。 */
let focusTimer;
export function focusHand(key, { editId = null, add = false } = {}) {
  set({ handFocus: key, refOpen: null, handEdit: editId ? { key, id: editId } : add ? { key, id: 'new' } : null });
  globalThis.document?.getElementById(`me-hand-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => set({ handFocus: null }), 1800);
}
export const clearHandEdit = () => { if (cur().handEdit) set({ handEdit: null }); };

/** 加一条：手里的牌（card / resource）、不碰的（bottom_line，默认「绝不」）、现实限制（stage_limit）、小念记下的你（background）。intentId 有值就只对那件事生效。 */
export const addFactText = (kind, text, intentId = null) => memo(() => client.addFact({ kind, text, ...(intentId ? { intentId } : {}) }));
export const editFactText = (id, text) => memo(() => client.patchFact(id, { text }));
const kindChanged = {
  bottom_line: '改成「绝不」：碰到就挡掉',
  preference: '改成「尽量不」：只往后排',
  card: '已改为能力',
  resource: '已改为资源',
};
export const setFactKind = (id, kind) => memo(() => client.patchFact(id, { kind }), kindChanged[kind]);
/** 现实限制到哪天为止；null 是一直有效。 */
export const setFactUntil = (id, validUntil) => memo(() => client.patchFact(id, { validUntil: validUntil || null }), validUntil ? '记下了期限，到期就恢复' : '改成一直有效');
/** 拿掉一条（收起，可在修改记录里撤销）。 */
export const dropFact = (id) => memo(() => client.retireMemory('facts', id), '拿掉了，可以在修改记录里撤销');

/* 能投入的：空是「还没说」，0 是「这阵子没有」。 */
const numOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const condOf = () => slices.server.peek().me?.conditions;
function patchConditions(partial) {
  const server = slices.server.peek();
  const cond = server.me?.conditions;
  if (!cond) return;
  setServerState({ ...server, me: { ...server.me, conditions: { ...cond, ...partial } } });
}

/**
 * 发给后端的投入：只带这次改过的字段。另一个标签页或设备刚存的值不会被这页的旧值（或空值）盖掉。
 * 改了时长时：自己拆过一周才带 days，否则只带总时长（后端据此清掉旧的拆分）。
 */
function investPayload(invest, custom, keys) {
  const out = {};
  if (keys.has('hoursPerWeek') || keys.has('days')) {
    out.hoursPerWeek = numOrNull(invest.hoursPerWeek);
    if (custom && Array.isArray(invest.days)) out.days = invest.days;
  }
  if (keys.has('budgetPerMonth')) out.budgetPerMonth = numOrNull(invest.budgetPerMonth);
  if (keys.has('allowOverCap') && typeof invest.allowOverCap === 'boolean') out.allowOverCap = invest.allowOverCap;
  return out;
}

/** 先改页面，停手 600ms 后再存。停手前连改的几个字段合成一次保存。 */
let investTimer;
let investKeys = new Set();
let investCustom = false;
function setInvest(next, { custom, now = false } = {}) {
  const cond = condOf();
  if (!cond) return undefined;
  const invest = { ...cond.invest, ...next };
  if (!custom) delete invest.days;
  patchConditions({ invest });
  clearTimeout(investTimer);
  for (const k of Object.keys(next)) investKeys.add(k);
  if ('hoursPerWeek' in next || 'days' in next) investCustom = Boolean(custom);
  const save = async () => {
    const keys = investKeys;
    const wasCustom = investCustom;
    investKeys = new Set();
    const payload = investPayload(condOf()?.invest || invest, wasCustom, keys);
    if (!Object.keys(payload).length) return;
    try { mergeMe(await client.putConditions({ invest: payload })); } catch (err) { report(err); }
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
  if (!custom) return setInvest({ hoursPerWeek: clampHours((Number(invest.hoursPerWeek) || 0) + delta) });
  const next = [...days];
  const peak = next.indexOf(Math.max(...next));
  next[peak] = Math.max(0, Math.min(24, next[peak] + delta));
  return setInvest({ days: next, hoursPerWeek: daysTotal(next) }, { custom: true });
}

/** 直接敲数字：清空是「还没说」，0 是「这阵子腾不出时间」。 */
export function setHours(value) {
  return setInvest({ hoursPerWeek: value == null ? null : clampHours(value) });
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
  // 只带总时长、不带 days，后端据此清掉自己拆的一周。
  return setInvest({ hoursPerWeek: condOf()?.invest?.hoursPerWeek ?? null }, { custom: false, now: true });
}

export function nudgeBudget(delta) {
  const invest = condOf()?.invest || {};
  return setInvest({ budgetPerMonth: Math.min(100000, Math.max(0, (Number(invest.budgetPerMonth) || 0) + delta)) }, { custom: weekOf(invest).custom });
}

/** 清空是「还没说」，0 是「只用免费的」。 */
export function setBudget(value) {
  const invest = condOf()?.invest || {};
  const v = value == null ? null : Math.min(100000, Math.max(0, Math.round(Number(value) || 0)));
  return setInvest({ budgetPerMonth: v }, { custom: weekOf(invest).custom });
}

/** 在试满了也照样开新的。 */
export function setAllowOverCap(on) {
  const invest = condOf()?.invest || {};
  const done = setInvest({ allowOverCap: Boolean(on) }, { custom: weekOf(invest).custom, now: true });
  toast(on ? '好，在试满了也照样让你开新的' : '回到按上限来');
  return done;
}
