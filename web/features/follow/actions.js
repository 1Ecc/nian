// 跟进板块的动作：读写 slices.follow，调用后端；会改 /api/state 的动作随后吃下新的整份 state。
import { COPY } from '../../copy.js';
import { client } from '../../core/api.js';
import { applyServerState, patch, setServerState, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { starAfterDecision } from '../star/actions.js';
import { buildPromptMarkdown, downloadTextFile, slugifyFilename } from '../../share-card.js';

export const FOLLOW_TABS = [
  { id: 'trials', label: '在试' },
  { id: 'waits', label: '在等' },
  { id: 'ledger', label: '战绩' },
];

const cur = () => slices.follow.peek();
const set = (partial) => patch('follow', partial);
const report = (err) => toast(err.message);
/** 后端返回了新的整份 state：吃下后导航角标、今日页随之更新。 */
const sync = applyServerState;

/* ---------- 标签、筛选、分页 ---------- */

export const setFollowTab = (followTab) => set({ followTab });
export const setWaitFilter = (waitFilter) => set({ waitFilter });
export const setWaitQuery = (waitQuery) => set({ waitQuery });
export const setRecordFilter = (recordFilter) => set({ recordFilter });
export const setRecordQuery = (recordQuery) => set({ recordQuery });
export const setOnlyReopen = (recordOnlyReopen) => set({ recordOnlyReopen });

/* ---------- 在试：周历与筛选 ---------- */

/** ws: 那一周的周一；null 回到本周。翻周时清掉筛选。 */
export const setWeek = (week) => set({ week, calFilter: null });
/** 再点一次同一个日期 / 横条就取消筛选。 */
export function toggleCalFilter(filter) {
  const now = cur().calFilter;
  const same = now && now.type === filter.type && (filter.type === 'day' ? now.day === filter.day : now.id === filter.id);
  set({ calFilter: same ? null : filter });
}
export const clearCalFilter = () => set({ calFilter: null });

/* ---------- 在试：一页的三面，原卡与开工指令按需读 ---------- */

const keyOf = (kind, id) => `${kind}:${id}`;

/** 读当初那张推荐卡（在试 / 在等都用），读过就不再读。 */
export async function loadSnap(kind, id) {
  const key = keyOf(kind, id);
  if (cur().snaps[key]) return;
  set({ snaps: { ...cur().snaps, [key]: { loading: true, data: null } } });
  let data = null;
  try {
    data = (await client.getFollowItem(kind, id))?.cardSnapshot || null;
  } catch (err) { report(err); }
  set({ snaps: { ...cur().snaps, [key]: { loading: false, data } } });
}

async function loadExport(id) {
  if (cur().exports[id]) return;
  set({ exports: { ...cur().exports, [id]: { loading: true, data: null } } });
  let data = null;
  try {
    data = { kind: 'trial', id, ...(await client.getFollowExport('trial', id)) };
  } catch (err) { report(err); }
  set({ exports: { ...cur().exports, [id]: { loading: false, data } } });
}

/** face: prog（进展）/ why（当初为什么）/ launch（开工指令）。 */
export function setFace(id, face) {
  set({ faces: { ...cur().faces, [id]: face } });
  if (face === 'why') loadSnap('trial', id);
  if (face === 'launch') loadExport(id);
}

/** 开工指令这一面的内容：后端导出的优先，没读到就用在试的步骤现拼一份。 */
export function trialLaunchContent(id) {
  return launchContent({ kind: 'trial', cardId: id, data: cur().exports[id]?.data || null });
}

export async function copyTrialLaunch(id) {
  const { markdown } = trialLaunchContent(id);
  try {
    await navigator.clipboard?.writeText(markdown);
    sync(await client.recordFollowLaunch('trial', id));
    toast('已复制开工指令并记入开工记录');
  } catch {
    toast('请手动复制下面的指令');
  }
}

export async function downloadTrialLaunch(id) {
  const { filename, markdown } = trialLaunchContent(id);
  downloadTextFile(filename, markdown);
  try { sync(await client.recordFollowLaunch('trial', id)); } catch { /* 记录失败不影响导出 */ }
  toast(`已导出 ${filename}`);
}

/** 分享长图仍用开工弹窗里的那一页。 */
export function shareTrialLaunch(id) {
  set({ launchTab: 'share' });
  openLaunch('trial', id);
}

/* ---------- 在试：勾步骤、记一笔、结算 ---------- */

function patchTrial(id, fn) {
  const server = slices.server.peek();
  const trials = server.follow?.trials || [];
  setServerState({ ...server, follow: { ...server.follow, trials: trials.map((t) => (t.id === id ? fn(t) : t)) } });
}

/** 先在本地勾上，页面立刻有反应；后端失败再勾回去。返回是否成功。 */
export async function toggleStep(id, idx, done) {
  const setDone = (value) => patchTrial(id, (t) => ({ ...t, steps: (t.steps || []).map((s, i) => (i === idx ? { ...s, done: value } : s)) }));
  setDone(done);
  try {
    sync(await client.setTrialStep(id, idx, done));
    return true;
  } catch (err) {
    setDone(!done);
    report(err);
    return false;
  }
}

export async function addTrialNote(id, text, kind = 'progress') {
  try {
    sync(await client.addTrialNote(id, text, kind));
    toast(kind === 'blocker' ? '已记下这次卡点' : '已记下一笔进度');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/** r: go（成了）/ extend（再试几天）/ stop（停掉）。成功后关掉对应的弹窗。 */
export async function settleTrial(id, r, impact = '') {
  try {
    sync(await client.setTrialResult(id, r, r === 'go' ? impact.trim() : ''));
    const f = cur();
    set({
      dueId: f.dueId === id ? null : f.dueId,
      detail: f.detail?.id === id ? null : f.detail,
      calFilter: r !== 'extend' && f.calFilter?.id === id ? null : f.calFilter,
    });
    if (r !== 'extend') starAfterDecision();
    toast(r === 'go' ? COPY.winCongrats : r === 'stop' ? COPY.stopComfort : '已延长几天，继续在「跟进」里盯着');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/* ---------- 详情 ---------- */

const isCurrentDetail = (kind, id) => cur().detail?.kind === kind && cur().detail.id === id;

export async function openDetail(kind, id) {
  set({ detail: { kind, id, loading: true, data: null } });
  try {
    const data = await client.getFollowItem(kind, id);
    if (isCurrentDetail(kind, id)) set({ detail: { kind, id, loading: false, data } });
  } catch (err) {
    report(err);
    if (isCurrentDetail(kind, id)) set({ detail: { kind, id, loading: false, data: null } });
  }
}

export const closeDetail = () => set({ detail: null });

function findWait(id) {
  return (slices.server.peek().follow?.waits || []).find((w) => w.id === id)
    || (cur().detail?.kind === 'wait' && cur().detail.id === id ? cur().detail.data?.item : null);
}

async function saveWaitItems(id, readyItems, missingItems, okText) {
  try {
    sync(await client.editWait(id, { readyItems, missingItems }));
    if (okText) toast(okText);
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/** group: ready（已就绪）/ missing（还在等）。 */
export function addWaitCondition(id, group, text) {
  const w = findWait(id);
  if (!w || !text) return Promise.resolve(false);
  const ready = [...(w.readyItems || [])];
  const missing = [...(w.missingItems || [])];
  (group === 'ready' ? ready : missing).push(text);
  return saveWaitItems(id, ready, missing, '已补充条件');
}

export function removeWaitCondition(id, group, idx) {
  const w = findWait(id);
  if (!w) return Promise.resolve(false);
  const ready = [...(w.readyItems || [])];
  const missing = [...(w.missingItems || [])];
  const list = group === 'ready' ? ready : missing;
  if (idx < 0 || idx >= list.length) return Promise.resolve(false);
  list.splice(idx, 1);
  return saveWaitItems(id, ready, missing);
}

export async function dropWait(id) {
  try {
    sync(await client.dropWait(id));
    if (cur().detail?.id === id) closeDetail();
    toast('已放掉，不再盯着这条');
  } catch (err) { report(err); }
}

export async function reopenLedger(id) {
  try {
    sync(await client.reopenLedger(id));
    if (cur().detail?.id === id) closeDetail();
    toast('已捡回来，放入「在试」准备验证');
  } catch (err) { report(err); }
}

/* ---------- 到期验收 ---------- */

export const openDue = (dueId) => set({ dueId });
export const closeDue = () => set({ dueId: null });

/* ---------- 开工指令 ---------- */

/** 开工指令的数据来源：今日卡优先，其次是在试的事，都没有就给一张空方案。 */
export function findLaunchSourceCard(cardId) {
  const server = slices.server.peek();
  const fromToday = (server.today?.cards || []).find((c) => c.id === cardId);
  if (fromToday) return fromToday;
  const fromTrial = (server.follow?.trials || []).find((t) => t.id === cardId);
  if (fromTrial) {
    return {
      id: fromTrial.id,
      serial: fromTrial.serial || '#NIAN-TRIAL',
      title: fromTrial.title,
      goal: fromTrial.goal,
      yours: '',
      recipe: { tools: [] },
      test: { steps: (fromTrial.steps || []).map((s) => s.t), pass: fromTrial.pass, stop: fromTrial.stop },
    };
  }
  return server.today?.cards?.[0] || { id: cardId, title: '开工方案', test: { steps: [] } };
}

/** 弹窗里要显示的文件名、正文、是否已是在试的事。 */
export function launchContent(launch) {
  const card = findLaunchSourceCard(launch.cardId);
  const exported = launch.data && launch.data.id === launch.cardId ? launch.data : null;
  const trials = slices.server.peek().follow?.trials || [];
  return {
    card,
    title: exported?.title || card.title,
    filename: exported?.filename || slugifyFilename(card.title, card.serial),
    markdown: exported?.markdown || buildPromptMarkdown(card),
    isExistingTrial: launch.kind === 'trial' || trials.some((t) => t.id === card.id || t.cardId === card.id),
  };
}

const isCurrentLaunch = (kind, cardId) => cur().launch?.kind === kind && cur().launch.cardId === cardId;

/** kind: card（今日卡）/ trial（在试的事）。 */
export async function openLaunch(kind, cardId) {
  set({ launch: { cardId, kind, loading: true, data: null } });
  try {
    const data = await client.getFollowExport(kind, cardId);
    if (isCurrentLaunch(kind, cardId)) set({ launch: { cardId, kind, loading: false, data: { kind, id: cardId, ...data } } });
  } catch (err) {
    report(err);
    if (isCurrentLaunch(kind, cardId)) set({ launch: { cardId, kind, loading: false, data: null } });
  }
}

export const closeLaunch = () => set({ launch: null });
export const selectLaunchTab = (launchTab) => set({ launchTab });

export async function copyLaunch() {
  const { launch } = cur();
  if (!launch) return;
  const { markdown } = launchContent(launch);
  try {
    await navigator.clipboard?.writeText(markdown);
    sync(await client.recordFollowLaunch(launch.kind, launch.cardId));
    toast('已复制开工指令并记入开工记录');
  } catch {
    toast('请手动复制预览框内指令');
  }
}

export async function downloadLaunch() {
  const { launch } = cur();
  if (!launch) return;
  const { filename, markdown } = launchContent(launch);
  downloadTextFile(filename, markdown);
  try {
    sync(await client.recordFollowLaunch(launch.kind, launch.cardId));
  } catch { /* 记录失败不影响导出 */ }
  toast(`已导出 ${filename}`);
}

/** 把今日卡放进「在试」并记一次开工，然后带用户去跟进页。 */
export async function confirmLaunch() {
  const { launch } = cur();
  if (!launch) return;
  try {
    let next = await client.decideCard(launch.cardId, 'try');
    try {
      next = await client.recordFollowLaunch(launch.kind || 'card', launch.cardId);
    } catch { /* 记录失败不影响放入在试 */ }
    applyServerState(next);
    if (slices.today.peek().todayRefineId === launch.cardId) patch('today', { todayRefineId: null });
    set({ launch: null, followTab: 'trials' });
    location.hash = '#/follow';
    toast('已放入「跟进 → 在试」，可以按步骤推进了');
  } catch (err) { report(err); }
}

/* ---------- 分享长图、勋章、种念头 ---------- */

export const openShare = (kind, id = '') => set({ share: { kind, id } });
export const closeShare = () => set({ share: null });
export const openBadge = (badgeId) => set({ badgeId });
export const closeBadge = () => set({ badgeId: null });
export const openWish = () => set({ wishOpen: true });
export const closeWish = () => set({ wishOpen: false });

export async function submitWish({ title, ready, missing }) {
  try {
    sync(await client.addWish({
      title,
      waitFor: missing,
      readyItems: ready ? [ready] : [],
      missingItems: [missing],
    }));
    set({ wishOpen: false });
    toast('已种下念头，条件齐备叫醒你');
    return true;
  } catch (err) {
    report(err);
    return false;
  }
}

/** 换页或退出登录时收起所有跟进弹窗。 */
export function closeFollowOverlays() {
  const f = cur();
  if (f.detail || f.dueId || f.launch || f.share || f.badgeId || f.wishOpen) {
    set({ detail: null, dueId: null, launch: null, share: null, badgeId: null, wishOpen: false });
  }
}
