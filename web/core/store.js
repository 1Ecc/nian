// 全局状态：按板块分片，每片一个 signal。唯一的初始值来源是 createInitialState()。
// 组件读 slices.x.value（自动订阅），动作用 patch() 浅合并、peek() 读而不订阅。
import { batch, signal } from '@preact/signals';
import { advanceSessionEpoch } from './api.js';

/** GET /api/state 的空壳，登录前和切换账号时用。 */
export function createEmptyServerState() {
  return {
    brand: 'nian',
    bootstrapped: false,
    day: '',
    maxCards: 3,
    llm: { provider: 'none', live: false },
    profileReady: true,
    run: null,
    seenAt: null,
    finishedAt: null,
    today: { day: '', scannedCount: 0, qualifiedCount: 0, status: '', emptyNote: '', seenAt: null, finishedAt: null, cards: [], dueTrials: [], backlogCards: [] },
    follow: { slots: { maxSlots: 1, usedSlots: 0, weeklyBudgetHours: 6, usedWeeklyHours: 0, remainingWeeklyHours: 6 }, trials: [], history: [], seals: [], waits: [], drops: [], stats: { worksCount: 0, decidedCount: 0, filteredNoise: 0, savedHours: 0 }, achievements: [], works: [], records: [] },
    sources: [],
    signals: { funnel: { today: {}, week: {} }, shifts: 0, emerging: 0, sources: [], drops: [] },
    me: { dimensions: [], conditions: { invest: { hoursPerWeek: 6, budgetPerMonth: 300 }, have: [], wont: [], limits: [] }, pendingDiscoveries: [] },
    settings: { theme: 'light', accent: 'amber', pushTime: '08:00', language: 'zh-CN', autoDaily: false, dailyTime: '06:30', publicAt: '06:00', pushChannels: { serverchanConfigured: false, serverchanMask: '', wecomConfigured: false, webPushEnabled: false }, pushLogs: [] },
  };
}

export function createInitialState() {
  return {
    /** 登录态。切换账号时不随 resetSession 清空。 */
    session: {
      checked: false,
      authenticated: false,
      allowRemote: false,
      registrationOpen: true,
      authProofRequired: false,
      user: null,
      mode: 'login',
      authDialogOpen: false,
      authPrompt: '',
      afterLoginAction: null,
      guestPreviewModal: null,
      error: '',
      submitting: false,
      /** 登录前想去的页面，登录后跳回去。 */
      intendedHash: null,
    },
    /** 后端 /api/state 的整份数据。 */
    server: createEmptyServerState(),
    /** 外壳：当前路由、「丢给小念」弹窗、全局运行中。 */
    shell: {
      route: 'today',
      dropOpen: false,
      /** 账号菜单打开的弹窗：'form' 反馈 | 'group' 加交流群 | 'records' 反馈记录（管理员）| null。 */
      feedback: null,
      /** 管理员：上次看过之后的新反馈条数。 */
      feedbackUnseen: 0,
      /** 「去 GitHub 点 Star」弹窗，全程只弹一次。 */
      starOpen: false,
      runningNow: false,
    },
    /** 今日卡组。 */
    today: {
      /** 当前看第几张（卡组里的下标）。 */
      todayIndex: 0,
      pendingDecision: null,
      /** 「先聊两句」对话栏开着的卡 id。 */
      todayRefineId: null,
      busyRefineId: null,
      /** 卡 id → { messages, draftPatch, round } */
      refineSessions: {},
      /** 卡 id → 'how' | 'why' | null */
      openSections: {},
      wildSkipped: false,
      wildForceOpen: false,
      /** 刚拍板的卡，印章带一次盖章动画。 */
      freshStampId: null,
      /** 从信号页跳来要闪一下的卡。 */
      jumpCardId: null,
    },
    /** 首次建档表单。值为 null 的字段在页面上按后端数据给默认值。 */
    onboarding: {
      step: 1,
      dims: null,
      note: '',
      hours: null,
      budget: null,
      haveText: null,
      wontText: null,
      limitsText: null,
      pushTime: null,
      submitting: false,
      /** 用户动过表单后，不再跳到「只差投入时间」的补全页。 */
      touched: false,
    },
    /** 跟进。弹窗状态也在这里，今日页可以直接唤起。 */
    follow: {
      followTab: 'trials',
      /** 在试周历：看的是哪一周（那周一，YYYY-MM-DD；null = 本周）与点出来的筛选 { type: 'day', day } | { type: 'item', id } */
      week: null,
      calFilter: null,
      /** 每件在试的事正看哪一面：{ [trialId]: 'prog' | 'why' | 'launch' } */
      faces: {},
      /** 按需读来的原卡与开工指令：{ [key]: { loading, data } }，key 形如 trial:id / wait:id */
      snaps: {},
      exports: {},
      waitFilter: 'all',
      waitQuery: '',
      recordFilter: 'all',
      recordQuery: '',
      recordOnlyReopen: false,
      /** 详情弹窗：{ kind: 'trial' | 'wait' | 'ledger', id, loading, data } */
      detail: null,
      /** 到期验收弹窗：试做 id */
      dueId: null,
      /** 开工指令弹窗：{ cardId, kind: 'card' | 'trial', loading, data } */
      launch: null,
      launchTab: 'prompt',
      /** 分享长图弹窗：{ kind: 'work' | 'badge' | 'summary', id } */
      share: null,
      badgeId: null,
      wishOpen: false,
    },
    signals: {
      signalTab: 'shifts',
      funnelRange: 'today',
      shiftFilter: 'all',
      fateFilter: 'all',
      itemQuery: '',
      openExcerpts: {},
      signalsData: { key: '', loading: false, loadingMore: false, items: [], itemsTotal: 0, shifts: [], emerging: [], cards: [], shiftCache: {} },
      shiftLoading: false,
      /** 变化 / 预告 / 历史卡详情弹窗：对应条目 id */
      shiftDialogId: null,
      emergingDialogId: null,
      cardPreviewId: null,
    },
    /**
     * 我（ADR-0019）。drawer 是右侧面板：{ mode: 'dir', dirId, focusId, field, adding }（某个方向里的事）、{ mode: 'history' }、{ mode: 'import' }。
     * 和小念的对话在 memory.chat，同一个位置打开。
     */
    me: {
      justLitDimId: null,
      drawer: null,
      busySummarize: false,
      /** 人设卡上点「去改」时，牌面上要闪一下的那块：invest / have / wont / limits；handEdit 是要直接改字的那一条 { key, id }（id 为 'new' 是加一条）。 */
      handFocus: null,
      handEdit: null,
      /** 「小念记下的你」里要直接改字的那一条（'new' 是加一条）。 */
      aboutEdit: null,
      /** 「这周的新认识」：auto（新用户展开、其余默认收起）/ open / collapsed / hidden（hidden 记在本机）；handled 是这次打开后处理过的卡 id。 */
      deckMode: readDeckMode(),
      deckHandled: [],
      /** 卡组这一轮全处理完：done 先显示一行收尾，随后 gone 整块收走。 */
      deckEnd: null,
      /** 人设卡：展开全文、点开的画线句子 { index }、刚写进的一句。 */
      portraitOpen: false,
      refOpen: null,
      fresh: null,
      busyPortrait: false,
    },
    /**
     * 记忆（ADR-0018）。chat 是和小念的对话会话（后端 session 原样存）；ctx 是这次从哪进来；first 是首次认识走到第几步。
     * 「我」页上的就地改各自在组件里，面板状态在 me.drawer。
     */
    memory: {
      chatOpen: false,
      chat: null,
      ctx: null,
      busy: false,
      /** 从今日卡「为什么」点过来改记忆时为 'today'，「我」页顶上给一条回去的路。 */
      returnTo: null,
      /** first.manual：首次认识里改成自己写一句；budget 为 undefined 表示还没选（null 是「还没想好」）。 */
      first: { step: 'chat', calib: null, answers: {}, hours: null, budget: undefined, dailyTime: null, submitting: false, manual: false },
    },
    /** 设置弹窗。 */
    settings: {
      open: false,
      tab: 'appearance',
      modelConfig: null,
      modelConfigLoading: false,
      /** 近 7 天模型用量：{ days: [{ day, calls, cost }], calls, cost, partial } */
      modelUsage: null,
      /** 粘贴即连：{ key, providerId, baseUrl, phase: idle|busy|ok|bad, stage, error, replaced, offer } */
      connect: null,
      checkingConnId: null,
      /** 「按工作分开选」是否展开 */
      routingOpen: false,
      /** 删除后 5 秒内可撤销的条目：'conn:<id>' / 'notify:<id>' → 显示名 */
      pendingRemovals: {},
      testingSourceId: null,
      /** 最近一次 OPML 导入的结果：{ added, skipped, invalid, overLimit }；importing 为 true 时在读文件/上传 */
      sourceImport: null,
      importingSources: false,
      /** 信号源页：当前分页 pool|catalog|req；公众号目录 { items, total, enabled, syncedAt } 打开目录时才拉 */
      sourcesTab: 'pool',
      wechatCatalog: null,
      /** 正在处理的申请 / 目录项 / X 桥试抓，防重复点 */
      sourceBusy: null,
      account: { loading: false, sessions: [], users: [] },
    },
  };
}

export const DECK_MODE_KEY = 'nian-me-deck';
function readDeckMode() {
  try { return globalThis.localStorage?.getItem(DECK_MODE_KEY) === 'hidden' ? 'hidden' : 'auto'; } catch { return 'auto'; }
}

const initial = createInitialState();

/** 每个板块一个 signal。新组件直接读 slices.x.value。 */
export const slices = Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, signal(v)]));

/** 浅合并更新一个分片（会通知订阅者）。 */
export function patch(name, partial) {
  const sig = slices[name];
  const prev = sig.peek();
  const next = typeof partial === 'function' ? partial(prev) : partial;
  sig.value = { ...prev, ...next };
}

/** 整份替换后端数据。 */
export function setServerState(next) {
  slices.server.value = next;
}

/**
 * 吃下后端返回的整份 state（有的接口包在 { state } 里）。不是整份 state 的返回值忽略。
 * 返回是否吃下了。
 */
export function applyServerState(payload) {
  const next = payload?.state || payload;
  if (!next?.today) return false;
  setServerState({ ...next, bootstrapped: true, settings: next.settings || createEmptyServerState().settings });
  return true;
}

/** 切换账号 / 登录失效：除登录态外，所有分片回到工厂初始值。 */
export function resetSession() {
  advanceSessionEpoch();
  const fresh = createInitialState();
  batch(() => {
    for (const name of Object.keys(fresh)) {
      if (name !== 'session') slices[name].value = fresh[name];
    }
  });
}
