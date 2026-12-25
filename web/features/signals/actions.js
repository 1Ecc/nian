// 信号页的动作：读写 slices.signals，调用后端；会改 /api/state 的动作随后吃下新的整份 state。
import { client } from '../../core/api.js';
import { applyServerState, patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { openAuthDialog } from '../auth/index.js';

const PAGE_SIZE = 40;

const cur = () => slices.signals.peek();
const authed = () => Boolean(slices.session.peek().authenticated);
const set = (partial) => patch('signals', partial);
const setData = (partial) => set({ signalsData: { ...cur().signalsData, ...partial } });
const report = (err) => toast(err.message);

function queryKey() {
  const s = cur();
  // 五类筛选在本地做（要显示每类的数量），不进请求键。
  return [authed() ? 'u' : 'g', s.signalTab, s.funnelRange, s.fateFilter, s.itemQuery].join('|');
}

function itemParams(offset) {
  const s = cur();
  return {
    range: s.funnelRange || 'today',
    ...(s.fateFilter && s.fateFilter !== 'all' ? { fate: s.fateFilter } : {}),
    ...(s.itemQuery?.trim() ? { q: s.itemQuery.trim() } : {}),
    limit: PAGE_SIZE,
    offset,
  };
}

/* ---------- 列表加载 ---------- */

/** 按当前标签与筛选读取列表；查询没变且未强制时不重复请求。 */
export async function ensureSignalsLoaded(force = false) {
  const key = queryKey();
  if (!force && cur().signalsData.key === key) return;
  const { signalTab: tab, funnelRange } = cur();
  const range = funnelRange || 'today';
  const fresh = () => cur().signalsData.key === key;
  const isAuthed = authed();
  if (!isAuthed && (tab === 'cards' || tab === 'emerging')) {
    setData({ key, loading: false });
    return;
  }
  setData({ key, loading: true });
  try {
    if (tab === 'items') {
      const res = isAuthed
        ? await client.getSignalItems(itemParams(0))
        : await client.getPublicSignalItems(itemParams(0));
      if (fresh()) setData({ items: res.items || [], itemsTotal: Number(res.total || (res.items || []).length) });
    } else if (tab === 'shifts') {
      const params = { range, ...(isAuthed ? { stage: 'formed' } : {}) };
      const res = isAuthed
        ? await client.getSignalShifts(params)
        : await client.getPublicSignalShifts(params);
      const shifts = res.shifts || [];
      if (fresh()) setData({ shifts, shiftCache: { ...cur().signalsData.shiftCache, ...Object.fromEntries(shifts.map((sh) => [sh.id, sh])) } });
    } else if (tab === 'emerging') {
      const res = await client.getSignalShifts({ range, stage: 'emerging' });
      if (fresh()) setData({ emerging: res.shifts || [] });
    } else if (tab === 'cards') {
      const res = await client.getSignalCards({ range });
      if (fresh()) setData({ cards: res.cards || [] });
    }
  } catch (err) {
    if (fresh()) setData({ key: '' });
    report(err);
  } finally {
    if (fresh() || cur().signalsData.key === '') setData({ loading: false });
  }
}

/** 流水线跑完或后台状态变了：丢掉缓存，正在看信号页就立刻重读。 */
export function invalidateSignals() {
  setData({ key: '' });
  if (slices.shell.peek().route === 'signals') return ensureSignalsLoaded(true);
  return undefined;
}

export async function loadMoreItems() {
  const sd = cur().signalsData;
  if (sd.loadingMore) return;
  setData({ loadingMore: true });
  try {
    const res = authed()
      ? await client.getSignalItems(itemParams(sd.items.length))
      : await client.getPublicSignalItems(itemParams(sd.items.length));
    const items = [...cur().signalsData.items, ...(res.items || [])];
    setData({ items, itemsTotal: Number(res.total || items.length) });
  } catch (err) {
    report(err);
  } finally {
    setData({ loadingMore: false });
  }
}

/* ---------- 标签与筛选 ---------- */

export function setSignalTab(tab) { set({ signalTab: tab }); return ensureSignalsLoaded(); }
export function setFunnelRange(range) { set({ funnelRange: range }); return ensureSignalsLoaded(); }
export function setShiftFilter(kind) { set({ shiftFilter: kind }); }
export function setFateFilter(fate) { set({ fateFilter: fate }); return ensureSignalsLoaded(); }
export function setItemQuery(query) { set({ itemQuery: query }); return ensureSignalsLoaded(); }

export function toggleExcerpt(id) {
  const open = cur().openExcerpts;
  set({ openExcerpts: { ...open, [id]: !open[id] } });
}

/* ---------- 弹窗 ---------- */

export function closeSignalDialogs() {
  if (cur().shiftDialogId || cur().emergingDialogId || cur().cardPreviewId) {
    set({ shiftDialogId: null, emergingDialogId: null, cardPreviewId: null });
  }
}

export async function openShiftDetail(id) {
  set({ shiftDialogId: id, emergingDialogId: null, cardPreviewId: null, shiftLoading: true });
  try {
    const res = authed() ? await client.getSignalShift(id) : await client.getPublicSignalShift(id);
    if (res.shift) setData({ shiftCache: { ...cur().signalsData.shiftCache, [id]: res.shift } });
  } catch (err) {
    report(err);
  } finally {
    set({ shiftLoading: false });
  }
}

export function openEmergingDetail(id) {
  set({ emergingDialogId: id, shiftDialogId: null, cardPreviewId: null });
}

/** 今天的卡跳回今日页；历史卡弹出预览（只回看 30 天内）。 */
export async function openCardFromSignal(id, isToday) {
  if (isToday) {
    closeSignalDialogs();
    patch('today', { jumpCardId: id });
    location.hash = '#/today';
    return;
  }
  if (!cur().signalsData.cards.some((x) => x.id === id)) {
    try {
      const res = await client.getSignalCards({ range: 30 });
      setData({ cards: res.cards || [] });
    } catch { /* 忽略，下面统一提示 */ }
  }
  if (!cur().signalsData.cards.some((x) => x.id === id)) {
    toast('该历史卡已超出 30 天预览范围，可去「跟进」查看');
    return;
  }
  set({ cardPreviewId: id, shiftDialogId: null, emergingDialogId: null });
}

export function goFollow(tab) {
  closeSignalDialogs();
  patch('follow', { followTab: tab });
  location.hash = '#/follow';
}

/* ---------- 操作 ---------- */

export async function prioritizeShift(id) {
  if (!authed()) {
    openAuthDialog({ prompt: '登录后可标记这条变化，明天优先为你评估写卡' });
    return;
  }
  const { signalsData } = cur();
  const prev = signalsData.shiftCache[id] || signalsData.shifts.find((x) => x.id === id);
  try {
    const res = await client.prioritizeShift(id, prev ? !prev.prioritized : true);
    if (res.shift) {
      const sd = cur().signalsData;
      setData({
        shiftCache: { ...sd.shiftCache, [id]: res.shift },
        shifts: sd.shifts.map((x) => (x.id === id ? res.shift : x)),
      });
    }
    applyServerState(res);
    const live = Boolean(slices.server.peek().llm?.live);
    toast(res.shift?.prioritized
      ? (live ? '记下了：明天写卡时先看这条' : '记下了。接上你自己的模型后，写卡会先看这条')
      : '取消了优先');
  } catch (err) { report(err); }
}

export async function promoteEmerging(id) {
  if (!authed()) {
    openAuthDialog({ prompt: '登录后可让小念替你盯着这个苗头' });
    return;
  }
  try {
    const res = await client.promoteEmerging(id);
    applyServerState(res);
    const sd = cur().signalsData;
    setData({ emerging: sd.emerging.map((x) => (x.id === id ? { ...x, sentToWaitId: res.wait?.id || 'wait' } : x)) });
    toast('放进「跟进 · 在等」了：证据一补齐就叫你');
  } catch (err) { report(err); }
}

export async function rescueItem(id) {
  if (!authed()) {
    openAuthDialog({ prompt: '登录后可捞回略过的条目，下次为你优先考虑' });
    return;
  }
  const item = cur().signalsData.items.find((x) => x.id === id);
  try {
    const next = await client.rescueSignalItem(id, true);
    const rescued = !item?.rescued;
    // 捞回只改这一条的标记，去向不变：页面上仍能看到当初为什么略过。
    setData({ items: cur().signalsData.items.map((x) => (x.id === id ? { ...x, rescued } : x)) });
    applyServerState(next);
    toast(rescued ? '捞回来了：明早重新筛它，也会少错判这类' : '放回去了');
  } catch (err) { report(err); }
}
