import { client, setUnauthorizedHandler } from './api.js';
import { COPY } from './copy.js';
import {
  buildPromptMarkdown,
  downloadTextFile,
  renderShareCardDataUrl,
  slugifyFilename,
} from './share-card.js';
import {
  cardDecision,
  computeEnergySummary,
  esc,
  formatAt,
  getDueTrials,
  getTodayDeck,
  renderAuthView,
  renderBadgeModal,
  renderDueModal,
  renderFollowDetailModal,
  renderFollowView,
  renderMeChatPane,
  renderMeView,
  renderSignalsView,
  renderTodayRefinePane,
  renderTodayView,
  safeUrl,
  summarizeUserAgent,
} from './views.js';

function createEmptyState() {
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
    follow: { slots: { maxSlots: 1, usedSlots: 0, weeklyBudgetHours: 6, usedWeeklyHours: 0, remainingWeeklyHours: 6 }, trials: [], waits: [], drops: [], stats: { worksCount: 0, decidedCount: 0, filteredNoise: 0, savedHours: 0 }, achievements: [], works: [], records: [] },
    sources: [],
    signals: { funnel: { today: {}, week: {} }, shifts: 0, emerging: 0, sources: [], drops: [] },
    me: { dimensions: [], conditions: { invest: { hoursPerWeek: 6, budgetPerMonth: 300 }, have: [], wont: [], limits: [] }, pendingDiscoveries: [] },
    settings: { theme: 'light', accent: 'amber', pushTime: '08:00', language: 'zh-CN', pushChannels: { serverchanConfigured: false, serverchanMask: '', wecomConfigured: false, webPushEnabled: false }, pushLogs: [] },
  };
}

let state = createEmptyState();

const ui = {
  route: 'today',
  todayIndex: 0,
  todayRefineId: null,
  busyRefineId: null,
  refineSessions: {},
  openSections: {},
  todayDir: null,
  wildSkipped: false,
  wildForceOpen: false,
  freshStampId: null,
  followTab: 'trials',
  waitFilter: 'all',
  waitQuery: '',
  recordFilter: 'all',
  recordQuery: '',
  recordOnlyReopen: false,
  albumTab: 'badges',
  albumPage: 0,
  followDetail: null,
  followDetailLoading: false,
  launchTab: 'prompt',
  launchData: null,
  launchLoading: false,
  signalTab: 'shifts',
  funnelRange: 'today',
  shiftFilter: 'all',
  fateFilter: 'all',
  itemQuery: '',
  openExcerpts: {},
  signalsData: { key: '', loading: false, loadingMore: false, items: [], itemsTotal: 0, shifts: [], emerging: [], cards: [], shiftCache: {} },
  shiftLoading: false,
  jumpCardId: null,
  justForgedId: null,
  justLitDimId: null,
  meChat: null,
  busyMeChat: false,
  busySummarize: false,
  runningNow: false,
  modal: null,
  settingsTab: 'appearance',
  modelConfig: null,
  modelConfigLoading: false,
  modelDraft: null,
  modelAdvancedOpen: false,
  modelDevices: [],
  devicePairCode: null,
  modelTestResult: null,
  modelTesting: false,
  connTestResults: {},
  testingConnId: null,
  testingSourceId: null,
  editingConnId: null,
  deleteArmedConnId: null,
  onboarding: { step: 1, dims: ['interest', 'career'], note: '', submitting: false },
  intendedHash: null,
  auth: {
    checked: false,
    authenticated: false,
    allowRemote: false,
    user: null,
    mode: 'login',
    error: '',
    submitting: false,
    draftUsername: '',
    draftDisplayName: '',
  },
  account: {
    loading: false,
    sessions: [],
    users: [],
  },
};

let seenMarkedDay = '';
let runPollTimer = null;
let todayAdvanceTimer = null;
let itemSearchTimer = null;
let handlingUnauthorized = false;

function resetSessionViewState() {
  clearTimeout(runPollTimer);
  runPollTimer = null;
  clearTimeout(todayAdvanceTimer);
  todayAdvanceTimer = null;
  clearTimeout(itemSearchTimer);
  itemSearchTimer = null;
  seenMarkedDay = '';
  state = createEmptyState();
  ui.route = 'today';
  ui.todayIndex = 0;
  ui.todayRefineId = null;
  ui.busyRefineId = null;
  ui.refineSessions = {};
  ui.openSections = {};
  ui.todayDir = null;
  ui.wildSkipped = false;
  ui.wildForceOpen = false;
  ui.freshStampId = null;
  ui.followTab = 'trials';
  ui.followDetail = null;
  ui.followDetailLoading = false;
  ui.launchData = null;
  ui.launchLoading = false;
  ui.signalsData = { key: '', loading: false, loadingMore: false, items: [], itemsTotal: 0, shifts: [], emerging: [], cards: [], shiftCache: {} };
  ui.shiftLoading = false;
  ui.jumpCardId = null;
  ui.justForgedId = null;
  ui.justLitDimId = null;
  ui.meChat = null;
  ui.busyMeChat = false;
  ui.busySummarize = false;
  ui.runningNow = false;
  ui.modal = null;
  ui.settingsTab = 'appearance';
  ui.modelConfig = null;
  ui.modelConfigLoading = false;
  ui.modelDraft = null;
  ui.modelAdvancedOpen = false;
  ui.modelDevices = [];
  ui.devicePairCode = null;
  ui.account = { loading: false, sessions: [], users: [] };
  ui.modelTestResult = null;
  ui.modelTesting = false;
  ui.connTestResults = {};
  ui.testingConnId = null;
  ui.testingSourceId = null;
  ui.editingConnId = null;
  ui.deleteArmedConnId = null;
  ui.onboarding = { step: 1, dims: ['interest', 'career'], note: '', submitting: false };
}

function applyTheme() {
  const s = state.settings || {};
  const theme = s.theme || 'light';
  const resolved = theme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-accent', s.accent || 'amber');
}

let scrollLocked = false;
let lockedScrollY = 0;

function syncOverlayScrollLock() {
  const modalRoot = document.getElementById('modal-root');
  const hasModal = Boolean(ui.modal && modalRoot && modalRoot.childElementCount > 0);
  const hasMobileChat = window.innerWidth <= 1023
    && Boolean(ui.auth?.authenticated)
    && Boolean(state.profileReady)
    && ((ui.route === 'me' && Boolean(ui.meChat)) || (ui.route === 'today' && Boolean(ui.todayRefineId)));
  const shouldLock = hasModal || hasMobileChat;

  if (shouldLock && !scrollLocked) {
    lockedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    const sbw = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
    document.body.style.top = `-${lockedScrollY}px`;
    if (sbw > 0) document.body.style.paddingRight = `${sbw}px`;
    scrollLocked = true;
  } else if (!shouldLock && scrollLocked) {
    document.documentElement.classList.remove('modal-open');
    document.body.classList.remove('modal-open');
    document.body.style.top = '';
    document.body.style.paddingRight = '';
    scrollLocked = false;
    window.scrollTo(0, lockedScrollY);
  }
}

function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2800);
}

function applyServerState(payload) {
  const next = payload?.state || payload;
  if (!next || !next.today) return;
  state = { ...next, bootstrapped: true };
  if (!state.settings) state.settings = createEmptyState().settings;

  // 首次建档表单默认值随种子同步
  if (!state.profileReady && !ui.onboarding._touched) {
    const lit = (state.me?.dimensions || []).filter((d) => d.lit).map((d) => d.id);
    if (lit.length) ui.onboarding.dims = lit.slice(0, 3);
    const hrs = Number(state.me?.conditions?.invest?.hoursPerWeek);
    ui.onboarding.hours = Number.isFinite(hrs) && hrs >= 1 ? hrs : 8;
    ui.onboarding.budget = state.me?.conditions?.invest?.budgetPerMonth ?? 300;
    ui.onboarding.haveText = (state.me?.conditions?.have || []).map((x) => x.text).join('；');
    ui.onboarding.wontText = (state.me?.conditions?.wont || []).map((x) => x.text).join('；');
    ui.onboarding.limitsText = (state.me?.conditions?.limits || []).map((x) => x.text).join('；');
    ui.onboarding.pushTime = state.settings.pushTime || '08:00';
  }

  // 同步精修草稿与对话缓存
  (state.today?.cards || []).forEach((c) => {
    if (c.draftPatch && ui.refineSessions[c.id]) {
      ui.refineSessions[c.id].draftPatch = c.draftPatch;
    }
  });

  // 标记今日已读时间
  const hasTodayActivity = (state.today?.cards?.length || 0) > 0 || getDueTrials(state).length > 0;
  if (state.profileReady && !state.seenAt && hasTodayActivity && seenMarkedDay !== state.day) {
    seenMarkedDay = state.day;
    client.markTodaySeen()
      .then(() => { if (state.today) state.today.seenAt = state.today.seenAt || new Date().toISOString(); state.seenAt = state.seenAt || new Date().toISOString(); })
      .catch(() => {});
  }

  scheduleRunPolling();
}

function scheduleRunPolling() {
  clearTimeout(runPollTimer);
  runPollTimer = null;
  const stage = state.run?.stage;
  if (stage && ['fetching', 'sifting', 'translating'].includes(stage)) {
    runPollTimer = setTimeout(async () => {
      try {
        const next = await client.getState();
        applyServerState(next);
        if (ui.route === 'signals') invalidateSignalsAndLoad();
        else render();
      } catch { /* ignore poll errors */ }
    }, 2500);
  }
}

const ICONS = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>',
  follow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  signals: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16M4 15l4-4 4 3 6-7"/></svg>',
  me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
};

function renderNav() {
  const route = ui.route || 'today';
  const deck = getTodayDeck(state);
  const pendingCount = state.profileReady
    ? deck.coreCards.filter((c) => !cardDecision(c)).length + (deck.coreAllDecided ? deck.wildCards.filter((c) => !cardDecision(c)).length : 0)
    : 0;
  const activeTrials = (state.follow?.trials || []).filter((t) => !t.result).length;
  const badges = { today: pendingCount || '', follow: activeTrials || '', signals: '', me: '' };

  document.getElementById('nav').innerHTML = COPY.nav.map((n) => `
    <a class="nav-item ${route === n.id ? 'active' : ''}" href="${n.hash}">
      <span class="nav-left">${ICONS[n.id]}<span>${esc(n.label)}</span></span>
      ${badges[n.id] ? `<span class="nav-badge">${badges[n.id]}</span>` : ''}
    </a>
  `).join('');

  document.getElementById('mobile-nav').innerHTML = COPY.nav.map((n) => `
    <a class="mobile-tab ${route === n.id ? 'active' : ''}" href="${n.hash}">
      <span class="mobile-tab-ico-wrap">
        ${ICONS[n.id]}
        ${badges[n.id] ? `<span class="mobile-tab-badge">${badges[n.id]}</span>` : ''}
      </span>
      <span>${esc(n.label)}</span>
    </a>
  `).join('');

  const railAccount = document.getElementById('rail-account');
  if (railAccount) {
    const u = ui.auth?.user;
    railAccount.innerHTML = (ui.auth?.authenticated && u) ? `
      <button type="button" class="rail-account-btn" data-action="open-settings-tab" data-tab="account" title="账号与安全设置">
        <span class="rail-account-name">${esc(u.displayName || u.username)}</span>
        <span class="pill ${u.role === 'owner' ? 'accent' : ''}">${u.role === 'owner' ? '管理员' : '用户'}</span>
      </button>
    ` : '';
  }
}

function initModelDraft(conn = null, preferredMode = null) {
  const cfg = ui.modelConfig;
  const providers = cfg?.providers || [];
  const subs = cfg?.subscriptionAdapters || [];
  if (conn) {
    const mode = conn.mode === 'subscription' ? 'subscription' : 'byok';
    const providerId = conn.providerId || (mode === 'subscription' ? (subs[0]?.providerId || 'openai') : 'openai');
    const presetModels = providers.find((p) => p.id === providerId)?.models || [];
    const translateModel = conn.translateModel || '';
    const customModel = mode === 'byok' && presetModels.length > 0 && Boolean(translateModel) && !presetModels.includes(translateModel);
    const hasOverrides = Boolean(
      (conn.siftModel && conn.siftModel !== translateModel)
      || (conn.refineModel && conn.refineModel !== translateModel)
      || (conn.learnModel && conn.learnModel !== translateModel),
    );
    ui.modelDraft = {
      id: conn.id || '',
      name: conn.name || '',
      mode,
      providerId,
      baseUrl: conn.baseUrl || '',
      deviceId: conn.deviceId || '',
      apiKey: '',
      translateModel,
      customModel,
      siftModel: conn.siftModel || '',
      refineModel: conn.refineModel || '',
      learnModel: conn.learnModel || '',
      hasKey: Boolean(conn.hasKey),
    };
    ui.modelAdvancedOpen = hasOverrides;
  } else if (preferredMode === 'subscription') {
    const defSub = subs[0] || { providerId: 'openai' };
    const firstOnline = (ui.modelDevices || []).find((d) => d.online) || (ui.modelDevices || [])[0];
    ui.modelDraft = {
      id: '',
      name: '',
      mode: 'subscription',
      providerId: defSub.providerId,
      baseUrl: '',
      deviceId: firstOnline?.id || '',
      apiKey: '',
      translateModel: '',
      customModel: false,
      siftModel: '',
      refineModel: '',
      learnModel: '',
      hasKey: false,
    };
    ui.modelAdvancedOpen = false;
  } else {
    const def = providers.find((p) => p.id === 'deepseek') || providers[0] || { id: 'openai', baseUrl: 'https://api.openai.com/v1', models: [] };
    ui.modelDraft = {
      id: '',
      name: '',
      mode: 'byok',
      providerId: def.id,
      baseUrl: def.baseUrl || '',
      deviceId: '',
      apiKey: '',
      translateModel: def.models?.[0] || '',
      customModel: false,
      siftModel: '',
      refineModel: '',
      learnModel: '',
      hasKey: false,
    };
    ui.modelAdvancedOpen = false;
  }
  ui.modelTestResult = null;
}

function readModelDraftFromForm(form) {
  if (!form) return null;
  const fd = new FormData(form);
  const mode = String(fd.get('mode') || ui.modelDraft?.mode || 'byok') === 'subscription' ? 'subscription' : 'byok';
  const providerId = String(fd.get('providerId') || (mode === 'subscription' ? 'openai' : 'deepseek')).trim();
  return {
    ...(String(fd.get('id') || '').trim() ? { id: String(fd.get('id')).trim() } : {}),
    name: String(fd.get('name') || '').trim() || (mode === 'subscription' ? (providerId === 'anthropic' ? 'Claude 订阅' : 'Codex 订阅') : `${providerId} 连接`),
    mode,
    providerId,
    ...(mode === 'byok' ? { baseUrl: String(fd.get('baseUrl') || '').trim() } : { deviceId: String(fd.get('deviceId') || '') }),
    ...(mode === 'byok' && String(fd.get('apiKey') || '').trim() ? { apiKey: String(fd.get('apiKey')).trim() } : {}),
    translateModel: String(fd.get('translateModel') || '').trim(),
    siftModel: String(fd.get('siftModel') || '').trim(),
    refineModel: String(fd.get('refineModel') || '').trim(),
    learnModel: String(fd.get('learnModel') || '').trim(),
  };
}

async function openSettingsModal(tab) {
  const normalized = tab === 'general' ? 'appearance' : (tab || ui.settingsTab || 'appearance');
  ui.settingsTab = ['appearance', 'models', 'sources', 'push', 'data', 'account'].includes(normalized) ? normalized : 'appearance';
  ui.modal = { type: 'settings' };
  renderModal();
  if (ui.settingsTab === 'models') {
    await ensureModelConfigLoaded();
  } else if (ui.settingsTab === 'account') {
    await ensureAccountLoaded();
  }
}

async function ensureAccountLoaded() {
  if (!ui.auth?.authenticated) return;
  ui.account.loading = true;
  if (ui.modal?.type === 'settings' && ui.settingsTab === 'account') renderModal();
  try {
    const isOwner = ui.auth.user?.role === 'owner';
    const [meRes, sessRes, usersRes] = await Promise.all([
      client.getAuthMe(),
      client.getAuthSessions(),
      isOwner ? client.getAdminUsers() : Promise.resolve(null),
    ]);
    if (meRes?.user) ui.auth.user = meRes.user;
    ui.account.sessions = sessRes?.sessions || [];
    if (usersRes) ui.account.users = usersRes.users || [];
  } catch (err) {
    toast(err.message);
  } finally {
    ui.account.loading = false;
    if (ui.modal?.type === 'settings' && ui.settingsTab === 'account') renderModal();
  }
}

async function ensureModelConfigLoaded(force = false) {
  if (ui.modelConfig && !force) {
    ui.modelDevices = (await client.getModelDevices().catch(() => ({ devices: [] }))).devices;
    if (ui.modal?.type === 'settings' && ui.settingsTab === 'models') renderModal();
    return;
  }
  ui.modelConfigLoading = true;
  if (ui.modal?.type === 'settings' && ui.settingsTab === 'models') renderModal();
  try {
    const [modelConfig, devices] = await Promise.all([client.getModelConfig(), client.getModelDevices()]);
    ui.modelConfig = modelConfig;
    ui.modelDevices = devices.devices;
    if (!ui.modelDraft) initModelDraft(null);
  } catch (err) {
    toast(err.message);
  } finally {
    ui.modelConfigLoading = false;
    if (ui.modal?.type === 'settings' && ui.settingsTab === 'models') renderModal();
  }
}

function findLaunchSourceCard(cardId) {
  const fromToday = (state.today?.cards || []).find((c) => c.id === cardId);
  if (fromToday) return fromToday;
  const fromTrial = (state.follow?.trials || []).find((t) => t.id === cardId);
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
  return state.today?.cards?.[0] || { id: cardId, title: '开工方案', test: { steps: [] } };
}

function renderModal() {
  renderModalContent();
  syncOverlayScrollLock();
}

function renderModalContent() {
  const root = document.getElementById('modal-root');
  const m = ui.modal;
  if (!m) { root.innerHTML = ''; return; }

  if (m.type === 'drop') {
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal narrow" role="dialog" aria-modal="true" aria-label="丢给小念">
          <div class="modal-head"><strong>丢给小念</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <form id="drop-form" data-action="submit-drop">
            <div class="modal-body">
              <p class="muted" style="font-size:13px;">${esc(COPY.dropGuide)}</p>
              <textarea class="input" name="text" rows="4" placeholder="贴一个链接（需公开 HTTP/HTTPS），或者记下一句一闪而过的念头…" required></textarea>
              <label style="display:flex;gap:8px;align-items:center;font-size:13.5px;">
                <input type="radio" name="dest" value="daily" checked> 放入明天早上自动筛选优先评估
              </label>
              <label style="display:flex;gap:8px;align-items:center;font-size:13.5px;">
                <input type="radio" name="dest" value="wish"> 直接放进「跟进 → 在等」替我守着条件
              </label>
            </div>
            <div class="modal-foot">
              <button class="btn ghost" type="button" data-action="close-modal">取消</button>
              <button class="btn primary" type="submit">丢进去</button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'due') {
    const d = getDueTrials(state).find((x) => x.id === m.id);
    if (!d) { root.innerHTML = ''; return; }
    root.innerHTML = renderDueModal(d);
    return;
  }

  if (m.type === 'launch') {
    const card = findLaunchSourceCard(m.cardId);
    const tab = m.tab || ui.launchTab || 'prompt';
    const exportData = ui.launchData && ui.launchData.id === m.cardId ? ui.launchData : null;
    const filename = exportData?.filename || slugifyFilename(card.title, card.serial);
    const markdown = exportData?.markdown || buildPromptMarkdown(card);
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const shareUrl = tab === 'share' ? renderShareCardDataUrl({ kind: 'plan', data: card, isDark }) : '';
    const pngBase = filename.replace(/\.md$/, '') || 'nian-plan';
    const isExistingTrial = m.isTrial || (state.follow?.trials || []).some((t) => t.id === card.id || t.cardId === card.id);

    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="开工指令">
          <div class="modal-head">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${COPY.rocketIcon}
              <strong>开工指令</strong>
              <span class="faint" style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(exportData?.title || card.title)}</span>
            </div>
            <button class="btn ghost sm" type="button" data-action="close-modal">关闭</button>
          </div>
          <div class="modal-body">
            <div class="tabs" role="tablist" style="width:fit-content;">
              <button type="button" class="tab ${tab === 'prompt' ? 'active' : ''}" data-action="select-launch-tab" data-tab="prompt">开工指令（${esc(filename)}）</button>
              <button type="button" class="tab ${tab === 'share' ? 'active' : ''}" data-action="select-launch-tab" data-tab="share">分享长图</button>
            </div>

            ${tab === 'share' ? `
              <div class="share-preview">
                <img src="${shareUrl}" alt="方案分享长图预览">
                <a class="btn primary sm" href="${shareUrl}" download="${esc(pngBase)}-plan.png">保存分享长图 PNG</a>
              </div>
            ` : `
              <div>
                <div class="card-top" style="margin-bottom:8px;">
                  <span class="faint" style="font-size:12px;">${ui.launchLoading ? '正在从后端生成最新步骤…' : '统一格式，可直接丢给任意 AI 工具或代码助手开干'}</span>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn sm" type="button" data-action="copy-launch">一键复制指令</button>
                    <button class="btn sm" type="button" data-action="download-launch">下载 ${esc(filename)}</button>
                  </div>
                </div>
                <pre class="code-preview">${esc(markdown)}</pre>
              </div>
            `}
          </div>
          <div class="modal-foot">
            ${isExistingTrial ? `
              <button class="btn primary" type="button" data-action="close-modal">完成</button>
            ` : `
              <button class="btn ghost" type="button" data-action="close-modal">先放着</button>
              <button class="btn primary" type="button" data-action="confirm-launch" data-id="${esc(card.id)}">开始试做（放入在试）</button>
            `}
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'share') {
    const f = state.follow || {};
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    let title = '分享长图';
    let downloadName = 'nian-share.png';
    let data = null;

    if (m.kind === 'work') {
      const work = (f.works || []).find((w) => w.ledgerId === m.id || w.id === m.id);
      if (!work) { root.innerHTML = ''; return; }
      title = `作品卡片 · ${work.serial || ''}`;
      downloadName = `${slugifyFilename(work.title, work.serial).replace(/\.md$/, '')}-work.png`;
      data = { ...work, date: formatAt(work.date) };
    } else if (m.kind === 'badge') {
      const badge = (f.achievements || []).find((b) => b.id === m.id);
      if (!badge) { root.innerHTML = ''; return; }
      title = `成就勋章 · ${badge.name}`;
      downloadName = `nian-badge-${badge.id}.png`;
      data = { ...badge, unlockedAt: formatAt(badge.unlockedAt) };
    } else {
      title = '个人战绩长图';
      downloadName = 'nian-summary.png';
      data = { stats: f.stats || {}, works: f.works || [], badges: f.achievements || [] };
    }

    const shareUrl = renderShareCardDataUrl({ kind: m.kind || 'summary', data, isDark });
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="modal-head">
            <strong>${esc(title)}</strong>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="modal-body">
            <div class="share-preview">
              <img src="${shareUrl}" alt="${esc(title)}">
              <a class="btn primary sm" href="${shareUrl}" download="${esc(downloadName)}">保存分享长图 PNG</a>
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'follow-detail') {
    root.innerHTML = renderFollowDetailModal(state, m, ui);
    return;
  }

  if (m.type === 'badge-detail') {
    root.innerHTML = renderBadgeModal(state, m.id);
    return;
  }

  if (m.type === 'wish') {
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal narrow" role="dialog" aria-modal="true" aria-label="种一个念头">
          <div class="modal-head"><strong>+ 种一个念头</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <form data-action="submit-wish">
            <div class="modal-body">
              <p class="muted" style="font-size:13px;">现在做不了没关系，写清楚缺哪块积木，小念替你盯着世界直到条件齐备。</p>
              <div><label class="faint" style="font-size:12px;">念头 / 梦想</label><input class="input" name="title" placeholder="例如：用本地模型做自己的数字分身播客" required></div>
              <div><label class="faint" style="font-size:12px;">目前已经就绪的积木（可选）</label><input class="input" name="ready" placeholder="例如：脚本流程已跑通"></div>
              <div><label class="faint" style="font-size:12px;">还在等的关键积木</label><input class="input" name="missing" placeholder="例如：中文情感合成自然度过关且本地可跑" required></div>
            </div>
            <div class="modal-foot">
              <button class="btn ghost" type="button" data-action="close-modal">取消</button>
              <button class="btn primary" type="submit">种进「在等」</button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'me-dim-detail') {
    const meta = COPY.dimensions.find((d) => d.id === m.dimId);
    const dim = (state.me?.dimensions || []).find((d) => d.id === m.dimId);
    if (!meta || !dim) { root.innerHTML = ''; return; }

    const groups = [];
    (dim.timeline || []).forEach((item) => {
      const label = item.dateLabel || formatAt(item.createdAt) || '今天';
      let g = groups.find((x) => x.date === label);
      if (!g) { g = { date: label, items: [] }; groups.push(g); }
      g.items.push(item);
    });

    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal me-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(meta.name)}">
          <div class="me-detail-head">
            <div class="me-detail-title-wrap">
              <svg class="me-dim-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${meta.icon}</svg>
              <strong class="me-detail-title">${esc(meta.name)}</strong>
            </div>
            <div class="me-detail-tools">
              ${!m.editing ? `<button type="button" class="btn sm" data-action="continue-me-chat" data-dim="${esc(dim.id)}">继续聊聊</button>` : ''}
              <div class="me-menu-wrap">
                <button type="button" class="icon-circle-btn" data-action="toggle-dim-menu" aria-label="更多操作">···</button>
                ${m.menuOpen ? `
                  <div class="me-dropdown" role="menu">
                    <button type="button" role="menuitem" data-action="edit-dim-manual">${m.editing ? '取消手动编辑' : '手动编辑内容'}</button>
                    <button type="button" role="menuitem" class="danger-item" data-action="reset-dim" data-dim="${esc(dim.id)}">清空并重新聊</button>
                  </div>
                ` : ''}
              </div>
              <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
            </div>
          </div>

          <div class="me-detail-body">
            ${m.editing ? `
              <form class="me-manual-form" data-action="save-dim-manual" data-dim="${esc(dim.id)}">
                <div>
                  <label class="me-detail-k" for="dim-edit-about">关于你</label>
                  <textarea id="dim-edit-about" class="input" name="about" rows="3">${esc(dim.about || '')}</textarea>
                </div>
                <div>
                  <label class="me-detail-k" for="dim-edit-goals">目标（每行一条，可留空）</label>
                  <textarea id="dim-edit-goals" class="input" name="goals" rows="3" placeholder="暂未设定具体目标可留空">${esc((dim.goals || []).join('\n'))}</textarea>
                </div>
                <div>
                  <label class="me-detail-k" for="dim-edit-summary">列表 1 行摘要</label>
                  <input id="dim-edit-summary" class="input" name="summary" value="${esc(dim.summary || '')}" required>
                </div>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                  <button type="button" class="btn ghost sm" data-action="cancel-dim-manual">取消</button>
                  <button type="submit" class="btn primary sm">保存修改</button>
                </div>
              </form>
            ` : `
              <section class="me-detail-sec">
                <h3 class="me-detail-k">关于你</h3>
                <p class="me-detail-text">${esc(dim.about || '聊过之后，这里会记录小念对你的了解。')}</p>
              </section>

              <section class="me-detail-sec">
                <h3 class="me-detail-k">目标</h3>
                ${dim.goals?.length ? `
                  <ul class="me-detail-goals">
                    ${dim.goals.map((g) => `<li>${esc(g)}</li>`).join('')}
                  </ul>
                ` : '<p class="me-detail-empty">暂未设定具体目标，小念会先按上面对你的了解替你留心机会。</p>'}
              </section>

              <section class="me-detail-sec">
                <h3 class="me-detail-k">动态</h3>
                ${groups.length ? groups.map((g) => `
                  <div class="me-tl-group">
                    <div class="me-tl-date">${esc(g.date)}</div>
                    ${g.items.map((it) => `
                      <div class="me-tl-row">
                        <span class="me-tl-mark ${it.kind === 'auto' ? 'is-auto' : ''}" aria-hidden="true">${it.kind === 'auto' ? '○' : '✓'}</span>
                        <div class="me-tl-content">
                          <div class="me-tl-title">
                            <span>${esc(it.title)}</span>
                            ${it.revocable ? `<button type="button" class="me-revoke-btn" data-action="revoke-dim-timeline" data-dim="${esc(dim.id)}" data-tid="${esc(it.id)}">不对</button>` : ''}
                          </div>
                          ${it.detail ? `<div class="me-tl-desc">${esc(it.detail)}</div>` : ''}
                        </div>
                      </div>
                    `).join('')}
                  </div>
                `).join('') : '<p class="me-detail-empty">暂无记录</p>'}
              </section>
            `}
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'me-cond-edit') {
    const key = m.condKey;
    const meta = COPY.conditionMeta.find((c) => c.key === key) || COPY.conditionMeta[0];
    const cond = state.me?.conditions || { invest: { hoursPerWeek: 6, budgetPerMonth: 300 }, have: [], wont: [], limits: [] };
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal narrow me-cond-modal" role="dialog" aria-modal="true" aria-label="${esc(meta.label)}">
          <div class="me-detail-head">
            <div>
              <strong class="me-detail-title">${esc(meta.label)}</strong>
              <div class="faint" style="font-size:12px;margin-top:2px;">${esc(meta.hint)}</div>
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            ${key === 'invest' ? `
              <form class="me-manual-form" data-action="save-cond-invest">
                <div>
                  <label class="me-detail-k" for="cond-hours">每周能腾出的时间（小时）</label>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <input id="cond-hours" class="input" type="number" min="1" max="80" step="0.5" name="hours" value="${Number(cond.invest?.hoursPerWeek ?? 6)}" required>
                    <button type="button" class="capsule" data-action="preset-invest" data-hours="4">4h</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-hours="8">8h</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-hours="14">14h</button>
                  </div>
                </div>
                <div>
                  <label class="me-detail-k" for="cond-budget">每月愿意投入的预算（¥）</label>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <input id="cond-budget" class="input" type="number" min="0" step="50" name="budget" value="${Number(cond.invest?.budgetPerMonth ?? 300)}" required>
                    <button type="button" class="capsule" data-action="preset-invest" data-budget="200">¥200</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-budget="500">¥500</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-budget="1200">¥1200</button>
                  </div>
                </div>
                <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
                  <button type="button" class="btn ghost sm" data-action="close-modal">取消</button>
                  <button type="submit" class="btn primary sm">保存</button>
                </div>
              </form>
            ` : `
              <div class="me-cond-items">
                ${(cond[key] || []).length ? (cond[key] || []).map((item, idx) => `
                  <div class="me-cond-item-row">
                    <div>
                      <span>${esc(item.text)}</span>
                      ${item.fromAuto ? '<span class="me-auto-tag">小念归纳</span>' : ''}
                    </div>
                    <button type="button" class="me-rm-btn" data-action="rm-cond-item" data-key="${esc(key)}" data-idx="${idx}" aria-label="移除">×</button>
                  </div>
                `).join('') : '<p class="me-detail-empty">还没有写条目，在下面加一条就行。</p>'}
              </div>
              <form class="refine-form" data-action="add-cond-item" data-key="${esc(key)}">
                <input class="input" name="val" placeholder="${key === 'have' ? '例如：熟悉 Python、有 500 个行业群友…' : key === 'wont' ? '例如：不露脸拍口播、不做纯套壳…' : '例如：工作日晚上没整块时间…'}" required>
                <button type="submit" class="btn primary sm">加上</button>
              </form>
            `}
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'sig-shift-detail') {
    const s = ui.signalsData.shiftCache[m.shiftId]
      || (ui.signalsData.shifts || []).find((x) => x.id === m.shiftId)
      || (ui.signalsData.emerging || []).find((x) => x.id === m.shiftId);
    if (!s && !ui.shiftLoading) { root.innerHTML = ''; return; }
    if (!s && ui.shiftLoading) {
      root.innerHTML = `
        <div class="backdrop light" data-action="close-modal-backdrop">
          <div class="modal sig-detail-modal" role="dialog" aria-modal="true" aria-label="变化详情">
            <div class="me-detail-head"><strong>读取变化详情…</strong><button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button></div>
            <div class="me-detail-body"><p class="faint">正在加载依据…</p></div>
          </div>
        </div>
      `;
      return;
    }
    const kindMeta = COPY.signalKinds.find((k) => k.id === s.kind);
    const isCard = s.fate === 'card' && s.cardId;
    const todayDay = state.today?.day || state.day;
    const isTodayCard = isCard && (state.today?.cards || []).some((c) => c.id === s.cardId);
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal sig-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(s.title)}">
          <div class="me-detail-head">
            <div class="sig-modal-k">
              <span class="sig-modal-kind">${esc(s.kind || '变化')}</span>
              ${kindMeta?.sub ? `<span class="faint">· ${esc(kindMeta.sub)}</span>` : ''}
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            <h2 class="sig-modal-title">${esc(s.title)}</h2>

            <section class="me-detail-sec">
              <h3 class="me-detail-k">什么变得可能了</h3>
              <p class="me-detail-text">${esc(s.contrast || s.shift || '')}</p>
            </section>

            ${s.recipe?.tools?.length ? `
              <section class="me-detail-sec">
                <div class="sig-modal-sec-head">
                  <h3 class="me-detail-k">用到的东西</h3>
                  <span class="faint mono" style="font-size:12px;">${esc(s.recipe.effort || '—')} · ${esc(s.recipe.cost || '—')}</span>
                </div>
                <div class="sig-recipe-list">
                  ${s.recipe.tools.map((t) => `
                    <div class="sig-recipe-row">
                      <span class="sig-recipe-name">${esc(t.name)}</span>
                      <span class="sig-recipe-role">${esc(t.role)}</span>
                    </div>
                  `).join('')}
                </div>
              </section>
            ` : ''}

            <section class="me-detail-sec">
              <h3 class="me-detail-k">原始依据（${(s.evidence || []).length} 条）</h3>
              <div class="sig-ev-list">
                ${(s.evidence || []).length ? (s.evidence || []).map((ev) => `
                  <a class="sig-ev-row" href="${esc(safeUrl(ev.url))}" target="_blank" rel="noopener noreferrer">
                    <span class="sig-ev-src">${esc(ev.source || ev.from || '来源')}</span>
                    <span class="sig-ev-title">${esc(ev.title)}</span>
                    <span class="sig-ev-when">${esc(formatAt(ev.at))} ↗</span>
                  </a>
                `).join('') : `<div class="faint" style="font-size:13px;">${ui.shiftLoading ? '正在读取依据…' : '暂无关联条目'}</div>`}
              </div>
            </section>

            <div class="sig-modal-foot">
              ${isCard ? `
                <div class="sig-modal-fate">已写成推荐卡：<strong>${esc(s.cardTitle || '已推卡')}</strong></div>
                <button type="button" class="btn primary sm" data-action="open-card-from-signal" data-id="${esc(s.cardId)}" data-today="${isTodayCard || s.day === todayDay ? '1' : '0'}">去看这张卡 →</button>
              ` : `
                <div class="sig-modal-fate faint">${esc(s.reason || '未写入本次推荐卡')}</div>
                <button type="button" class="btn sm ${s.prioritized ? 'primary' : ''}" data-action="prioritize-shift" data-id="${esc(s.id)}">
                  ${s.prioritized ? '已标记为明日优先 ✓' : '这条我想看，明天优先'}
                </button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'sig-emerging-detail') {
    const e = (ui.signalsData.emerging || []).find((x) => x.id === m.emergingId);
    if (!e) { root.innerHTML = ''; return; }
    const sentToWait = Boolean(e.sentToWaitId);
    const evList = e.evidence || [];
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal sig-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(e.title)}">
          <div class="me-detail-head">
            <div class="sig-modal-k">
              <span class="sig-modal-kind">预告</span>
              <span class="faint">· 观察第 ${e.daysSeen || 1} 天</span>
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            <h2 class="sig-modal-title">${esc(e.title)}</h2>
            ${(e.contrast || e.shift) ? `<p class="me-detail-text">${esc(e.contrast || e.shift)}</p>` : ''}

            <div class="sig-em-gap-box">
              <div class="me-detail-k">还缺的关键拼图</div>
              <p>${esc(e.missingEvidence || '还缺实测样本或关键能力解锁')}</p>
            </div>

            <section class="me-detail-sec">
              <h3 class="me-detail-k">已攒到的零星线索（${evList.length} 条）</h3>
              <div class="sig-ev-list">
                ${evList.length ? evList.map((cl) => `
                  <a class="sig-ev-row" href="${esc(safeUrl(cl.url))}" target="_blank" rel="noopener noreferrer">
                    <span class="sig-ev-src">${esc(cl.source || cl.from || '来源')}</span>
                    <span class="sig-ev-title">${esc(cl.title)}</span>
                    <span class="sig-ev-when">${esc(formatAt(cl.at))} ↗</span>
                  </a>
                `).join('') : '<div class="faint" style="font-size:13px;">暂未关联原始条目</div>'}
              </div>
            </section>

            <div class="sig-modal-foot">
              <div class="sig-modal-fate faint">信号页只负责发现，长期盯守交给「跟进 · 在等」</div>
              ${sentToWait ? `
                <button type="button" class="btn sm" data-action="go-follow-waits">已放入「跟进 · 在等」→</button>
              ` : `
                <button type="button" class="btn primary sm" data-action="promote-emerging" data-id="${esc(e.id)}">替我盯着这个 → 放进「在等」</button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'sig-card-preview') {
    const c = (ui.signalsData.cards || []).find((x) => x.id === m.cardId);
    if (!c) { root.innerHTML = ''; return; }
    const dec = cardDecision(c);
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal narrow sig-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(c.title)}">
          <div class="me-detail-head">
            <div class="sig-modal-k">
              <span class="sig-modal-kind">${esc(c.day)}</span>
              <span class="faint">· ${esc(c.goal || '推荐卡')}</span>
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            <h2 class="sig-modal-title">${esc(c.title)}</h2>
            <p class="me-detail-text">小念当时建议：<strong>${esc(COPY.decisionLabel[c.suggest] || c.suggest)}</strong>（${esc(c.cost)}）— ${esc(c.suggestWhy)}</p>
            <div class="sig-modal-foot">
              <span class="sig-modal-fate">你的拍板：<strong>${esc(dec ? (COPY.decisionLabel[dec] || dec) : '尚未拍板')}</strong></span>
              <button type="button" class="btn sm" data-action="go-follow-ledger">去「跟进」看记录 →</button>
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'settings') {
    const st = ui.settingsTab || 'appearance';
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="设置">
          <div class="modal-head">
            <strong>设置</strong>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="settings-layout">
            <div class="settings-menu">
              ${[
                ['appearance', '外观与时间'],
                ['models', '模型连接'],
                ['sources', '信号源'],
                ['push', '推送通知'],
                ['data', '数据与隐私'],
                ['account', '账号与安全'],
              ].map(([id, label]) => `
                <button type="button" class="settings-tab ${st === id ? 'active' : ''}" data-action="settings-tab" data-tab="${id}">${label}</button>
              `).join('')}
            </div>
            <div class="settings-pane">${renderSettingsPane(st)}</div>
          </div>
        </div>
      </div>
    `;
  }
}

function renderSettingsPane(tab) {
  const s = state.settings || createEmptyState().settings;

  if (tab === 'appearance') {
    return `
      <div>
        <h3 style="margin-bottom:10px;">外观与主题</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          ${[['light', '暖白亮色'], ['dark', '深邃暗色'], ['system', '跟随系统']].map(([v, label]) => `
            <button type="button" class="btn sm ${s.theme === v ? 'primary' : ''}" data-action="set-theme" data-val="${v}">${label}</button>
          `).join('')}
        </div>
        <div class="faint" style="font-size:12px;margin-bottom:6px;">强调色</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${[
            ['amber', '琥珀金', '#B8862D'],
            ['ink', '曜石黑', '#18181B'],
            ['teal', '远山青', '#0F766E'],
            ['indigo', '靛蓝', '#4338CA'],
          ].map(([v, label, hex]) => `
            <button type="button" class="btn sm ${s.accent === v ? 'primary' : ''}" data-action="set-accent" data-val="${v}">
              <span class="accent-swatch" style="background:${hex};" aria-hidden="true"></span>
              <span>${label}</span>
            </button>
          `).join('')}
        </div>
      </div>
      <div>
        <h3 style="margin-bottom:8px;">晨间主动开口时间</h3>
        <input type="time" class="input" style="width:160px;" value="${esc(s.pushTime || '08:00')}" data-action="set-push-time">
        <p class="faint" style="font-size:12.5px;margin-top:6px;">每天会在推送前 40 分钟安静完成抓取与筛选。</p>
      </div>
    `;
  }

  if (tab === 'sources') {
    const sources = state.sources || state.signals?.sources || [];
    return `
      <div>
        <div class="card-top" style="margin-bottom:8px;">
          <h3>信号源管理</h3>
          <span class="faint" style="font-size:12.5px;">每天会自动抓取并筛选，单个源异常不影响其余</span>
        </div>
        <form class="refine-form" style="margin-bottom:12px;" data-action="add-source">
          <input class="input" name="src" placeholder="添加公开 RSS/Atom 链接或关键词" required>
          <button class="btn primary sm" type="submit">添加</button>
        </form>
        <div style="display:grid;gap:8px;">
          ${sources.map((src) => {
            const ratioText = src.ratio != null ? `${src.ratio}%` : '—';
            const dotClass = !src.on ? 'off' : src.error ? 'warn' : 'ok';
            const isTesting = ui.testingSourceId === src.id;
            const websiteUrl = safeUrl(src.websiteUrl);
            return `
              <div class="row-item">
                <div style="flex:1;min-width:220px;">
                  <div class="card-badges">
                    <span class="sig-health-dot ${dotClass}" aria-hidden="true"></span>
                    <strong>${websiteUrl === '#' ? esc(src.name)
                      : `<a class="source-name-link" href="${esc(websiteUrl)}" target="_blank" rel="noopener noreferrer">${esc(src.name)}</a>`}</strong>
                    <span class="faint" style="font-size:12px;">${esc(src.kind)}</span>
                  </div>
                  <div class="muted mono" style="font-size:12px;margin-top:3px;">近 7 天抓取 ${src.scanned || 0} → 进卡 ${src.picked || 0}（产出比 ${ratioText}）</div>
                  ${src.error ? `<div class="faint" style="font-size:12px;color:var(--danger);margin-top:2px;">最近异常：${esc(src.error)}</div>` : src.desc ? `<div class="faint" style="font-size:12px;margin-top:2px;">${esc(src.desc)}</div>` : ''}
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  ${src.runnable !== false ? `<button class="btn sm" type="button" data-action="test-source" data-id="${esc(src.id)}" ${isTesting ? 'disabled' : ''}>${isTesting ? '测试中…' : '测试'}</button>` : ''}
                  <button class="btn sm" type="button" data-action="toggle-source" data-id="${esc(src.id)}">${src.on ? '停用' : '启用'}</button>
                  ${!src.builtin ? `<button class="btn ghost sm" type="button" data-action="delete-source" data-id="${esc(src.id)}">删除</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  if (tab === 'models') {
    const cfg = ui.modelConfig;
    const conns = cfg?.connections || [];
    const activeId = cfg?.activeConnectionId || null;
    const providers = cfg?.providers || [];
    const subs = cfg?.subscriptionAdapters || [];
    const devices = ui.modelDevices || [];
    const draft = ui.modelDraft || { id: '', name: '', mode: 'byok', providerId: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', deviceId: '', apiKey: '', translateModel: '', customModel: false, siftModel: '', refineModel: '', learnModel: '', hasKey: false };
    const mode = draft.mode === 'subscription' ? 'subscription' : 'byok';
    const providerId = draft.providerId || (mode === 'subscription' ? (subs[0]?.providerId || 'openai') : 'deepseek');
    const activeProvider = mode === 'byok' ? providers.find((p) => p.id === providerId) : null;
    const presetModels = activeProvider?.models || [];
    const activeSub = mode === 'subscription' ? (subs.find((sub) => sub.providerId === providerId) || subs[0]) : null;
    const isEditing = Boolean(draft.id);
    const isCustomModel = mode === 'byok' && presetModels.length > 0 && (Boolean(draft.customModel) || (Boolean(draft.translateModel) && !presetModels.includes(draft.translateModel)));
    const overrideCount = ['siftModel', 'refineModel', 'learnModel'].filter((k) => draft[k] && draft[k] !== draft.translateModel).length;
    const renderTestBanner = (res) => !res ? '' : `
      <div class="state-banner ${res.ok ? '' : 'warn'}" style="margin-top:4px;">
        <div>
          <div><strong>${res.ok ? `连通性测试通过（${res.ms || 0}ms）` : '测试未通过'}</strong></div>
          ${(res.checks || []).map((ck) => `
            <div style="font-size:12px;">${esc(ck.purpose)}（${esc(ck.model)}）：${ck.ok ? '通过' : esc(ck.error || '失败')}</div>
          `).join('')}
          ${res.error ? `<div style="font-size:12px;">${esc(res.error)}</div>` : ''}
        </div>
      </div>
    `;

    return `
      <div>
        <div class="model-section-head">
          <h3>已保存的连接</h3>
        </div>
        ${ui.modelConfigLoading ? '<p class="faint">正在读取模型连接配置…</p>' : `
          <div style="display:grid;gap:10px;">
            ${conns.length ? conns.map((c) => {
              const isActive = c.id === activeId;
              const isSub = c.mode === 'subscription';
              const isTesting = ui.testingConnId === c.id;
              const modelLabel = isSub ? (c.translateModel || '使用本机订阅默认模型') : (c.translateModel || '—');
              const baseModel = c.translateModel || '';
              const overrides = [
                ['归并', c.siftModel],
                ['改一改', c.refineModel],
                ['归纳', c.learnModel],
              ].filter(([, m]) => m && m !== baseModel);
              const modelLine = [
                `默认模型：${esc(modelLabel)}`,
                ...overrides.map(([label, m]) => `${label}：${esc(m)}`),
              ].join(' · ');
              const dev = isSub ? devices.find((d) => d.id === c.deviceId) : null;
              const testRes = ui.connTestResults?.[c.id];
              return `
                <div class="model-conn-card ${isActive ? 'active' : ''}">
                  <div class="model-conn-head">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      <strong>${esc(c.name || c.providerId)}</strong>
                      <span class="pill">${isSub ? '本机订阅' : 'API 密钥'}</span>
                      <span class="pill ${isActive ? 'live' : ''}">${isActive ? '当前使用中' : '未启用'}</span>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button class="btn sm" type="button" data-action="test-saved-conn" data-id="${esc(c.id)}" ${isTesting ? 'disabled' : ''}>${isTesting ? '测试中…' : '测试'}</button>
                      <button class="btn sm" type="button" data-action="edit-conn" data-id="${esc(c.id)}">编辑</button>
                      ${isActive
                        ? `<button class="btn sm" type="button" data-action="pause-conn">暂停</button>`
                        : `<button class="btn primary sm" type="button" data-action="activate-conn" data-id="${esc(c.id)}">使用这条</button>`}
                      ${!isActive ? `
                        <button class="btn danger sm" type="button" data-action="del-conn" data-id="${esc(c.id)}">
                          ${ui.deleteArmedConnId === c.id ? '确认删除？' : '删除'}
                        </button>
                      ` : ''}
                    </div>
                  </div>
                  <div class="faint mono" style="font-size:12px;">${modelLine}</div>
                  ${isSub ? `<div class="faint" style="font-size:12px;">执行电脑：${dev ? `${esc(dev.name)}（${dev.online ? '在线' : '离线'}）` : '尚未绑定已配对电脑（点「编辑」选择）'}</div>` : ''}
                  ${c.test ? `<div class="faint" style="font-size:12px;">上次测试：${c.test.ok ? '通过' : esc(c.test.error || '失败')}</div>` : ''}
                  ${renderTestBanner(testRes)}
                </div>
              `;
            }).join('') : '<div class="faint" style="font-size:13px;">还没有保存模型连接，在下面新增一条吧。</div>'}
          </div>
        `}
      </div>

      <form id="model-conn-form" class="panel" style="padding:14px;display:grid;gap:12px;" data-action="save-conn">
        <div class="card-top">
          <div>
            <strong>${isEditing ? `编辑连接：${esc(draft.name)}` : '新增模型连接'}</strong>
            <div class="faint" style="font-size:12px;margin-top:2px;">先选接入方式：填 API 密钥直接调用，或用配对电脑跑你本机的订阅额度。</div>
          </div>
          ${isEditing ? '<button type="button" class="btn ghost sm" data-action="reset-conn-form">取消编辑</button>' : ''}
        </div>
        <input type="hidden" name="id" value="${esc(draft.id || '')}">
        <input type="hidden" name="mode" value="${mode}">

        <div class="model-mode-switch" role="tablist" aria-label="模型接入方式">
          <button type="button" role="tab" aria-selected="${mode === 'byok'}" class="model-mode-tab ${mode === 'byok' ? 'active' : ''}" data-action="conn-mode-switch" data-mode="byok">API 密钥</button>
          <button type="button" role="tab" aria-selected="${mode === 'subscription'}" class="model-mode-tab ${mode === 'subscription' ? 'active' : ''}" data-action="conn-mode-switch" data-mode="subscription">本机订阅（我的电脑）${devices.length ? ` · ${devices.length} 台` : ''}</button>
        </div>

        ${mode === 'byok' ? `
          <div class="settings-form-grid">
            <label class="settings-field">
              <span>服务商</span>
              <select class="input" name="providerId" data-action="conn-provider-change">
                ${providers.map((p) => `
                  <option value="${esc(p.id)}" ${providerId === p.id ? 'selected' : ''}>${esc(p.name)}</option>
                `).join('')}
              </select>
            </label>
            <label class="settings-field">
              <span>连接名称</span>
              <input class="input" name="name" placeholder="例如：我的 DeepSeek" value="${esc(draft.name || '')}" required>
            </label>
          </div>
          <div class="settings-form-grid">
            <label class="settings-field">
              <span>接口地址</span>
              <input class="input" name="baseUrl" placeholder="https://api.deepseek.com/v1" value="${esc(draft.baseUrl || '')}">
            </label>
            <label class="settings-field">
              <span>API Key（只写不读）</span>
              <input class="input" type="password" name="apiKey" value="${esc(draft.apiKey || '')}" placeholder="${isEditing && draft.hasKey ? '已保存密钥，留空保持不变' : '填写你的 API Key'}">
            </label>
          </div>
        ` : `
          <div class="settings-form-grid">
            <label class="settings-field">
              <span>订阅工具</span>
              <select class="input" name="providerId" data-action="conn-provider-change">
                ${subs.map((sub) => `
                  <option value="${esc(sub.providerId)}" ${providerId === sub.providerId ? 'selected' : ''}>${esc(sub.name)}</option>
                `).join('')}
              </select>
            </label>
            <label class="settings-field">
              <span>连接名称</span>
              <input class="input" name="name" placeholder="例如：家里的 Claude 订阅" value="${esc(draft.name || '')}" required>
            </label>
          </div>

          <div class="model-sub-box">
            <div class="faint" style="font-size:12.5px;line-height:1.5;">
              ${esc(activeSub?.description || '配对你的个人电脑后，小念会通过你电脑上已登录的订阅工具运行模型，不走 API 计费。')}
              ${activeSub?.login ? ` 登录命令：<code>${esc(activeSub.login)}</code>` : ''}
            </div>
            <div class="card-top" style="gap:8px;flex-wrap:wrap;">
              <strong style="font-size:13px;">执行电脑（已配对 ${devices.length} 台）</strong>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn sm" data-action="pair-model-device">配对新电脑</button>
                <button type="button" class="btn ghost sm" data-action="refresh-model-devices">刷新状态</button>
              </div>
            </div>
            ${ui.devicePairCode ? `
              <div class="model-pair-box">
                <div>在要连接的电脑上，从 Nian 项目目录运行下面命令并粘贴一次性配对码（10 分钟内有效）：</div>
                <div><code>npm run device -- ${esc(location.origin)} --pair</code></div>
                <div>配对码：<code>${esc(ui.devicePairCode)}</code></div>
              </div>
            ` : ''}
            <label class="settings-field">
              <span>选择运行任务的电脑</span>
              <select class="input" name="deviceId" required>
                <option value="">请选择已配对的电脑</option>
                ${devices.map(d => `<option value="${esc(d.id)}" ${draft.deviceId === d.id ? 'selected' : ''}>${esc(d.name)} · ${d.online ? '在线' : '离线'}</option>`).join('')}
              </select>
            </label>
            ${devices.length ? `
              <div class="model-device-list">
                ${devices.map(d => `
                  <div class="row-item">
                    <span style="font-size:13px;">${esc(d.name)} · <span class="faint">${d.online ? '在线' : '离线'}</span></span>
                    <button type="button" class="btn ghost sm" data-action="revoke-model-device" data-id="${esc(d.id)}">解除配对</button>
                  </div>
                `).join('')}
              </div>
            ` : '<div class="faint" style="font-size:12px;">还没有配对电脑，先点上方「配对新电脑」。</div>'}
          </div>
        `}

        <div class="settings-field">
          <span>默认模型${mode === 'subscription' ? '（留空使用本机订阅默认模型）' : ''}</span>
          ${mode === 'byok' && presetModels.length ? `
            <select class="input" data-action="conn-model-select" ${!isCustomModel ? 'required' : ''}>
              <option value="">请选择常用模型</option>
              ${presetModels.map((m) => `
                <option value="${esc(m)}" ${!isCustomModel && draft.translateModel === m ? 'selected' : ''}>${esc(m)}</option>
              `).join('')}
              <option value="__custom__" ${isCustomModel ? 'selected' : ''}>自定义模型名…</option>
            </select>
            ${isCustomModel
              ? `<input class="input" name="translateModel" placeholder="输入自定义模型名（如 deepseek-v4-pro）" value="${esc(draft.translateModel || '')}" required>`
              : `<input type="hidden" name="translateModel" value="${esc(draft.translateModel || '')}">`}
          ` : `
            <input class="input" name="translateModel" placeholder="${mode === 'subscription' ? '留空使用订阅默认模型' : '输入模型名称（必填）'}" value="${esc(draft.translateModel || '')}" ${mode === 'byok' ? 'required' : ''}>
          `}
        </div>

        <datalist id="model-provider-presets">
          ${presetModels.map((m) => `<option value="${esc(m)}"></option>`).join('')}
        </datalist>

        <div class="model-advanced-block">
          <button type="button" class="model-advanced-toggle" data-action="toggle-model-advanced" aria-expanded="${Boolean(ui.modelAdvancedOpen)}">
            <span>按模块分别指定模型（可选）${overrideCount ? ` · 已设 ${overrideCount} 项` : ''}</span>
            <span aria-hidden="true">${ui.modelAdvancedOpen ? '▴' : '▾'}</span>
          </button>
          <div class="model-advanced-grid" ${ui.modelAdvancedOpen ? '' : 'hidden'}>
            <label class="settings-field">
              <span>归并模型</span>
              <input class="input" name="siftModel" list="model-provider-presets" placeholder="留空跟随默认模型" value="${esc(draft.siftModel || '')}">
            </label>
            <label class="settings-field">
              <span>改一改模型</span>
              <input class="input" name="refineModel" list="model-provider-presets" placeholder="留空跟随默认模型" value="${esc(draft.refineModel || '')}">
            </label>
            <label class="settings-field">
              <span>归纳模型</span>
              <input class="input" name="learnModel" list="model-provider-presets" placeholder="留空跟随默认模型" value="${esc(draft.learnModel || '')}">
            </label>
          </div>
        </div>

        ${renderTestBanner(ui.modelTestResult)}

        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button class="btn sm" type="button" data-action="test-conn-draft" ${ui.modelTesting ? 'disabled' : ''}>${ui.modelTesting ? '测试中…' : '测试连接'}</button>
          <button class="btn primary sm" type="submit">${isEditing ? '保存修改' : '保存连接'}</button>
        </div>
      </form>
    `;
  }

  if (tab === 'push') {
    const ch = s.pushChannels || {};
    const logs = s.pushLogs || [];
    return `
      <form style="display:grid;gap:12px;" data-action="save-push-settings">
        <div class="card-top">
          <h3>微信与推送通知</h3>
          <span class="faint" style="font-size:12px;">仅当今日有新卡、叫醒或到期试做时才会发送</span>
        </div>

        <div class="push-channel-card">
          <div class="card-top">
            <strong>Server酱 SendKey</strong>
            <div style="display:flex;gap:6px;align-items:center;">
              <span class="pill ${ch.serverchanConfigured ? 'live' : ''}">${ch.serverchanConfigured ? `已配置 (${esc(ch.serverchanMask)})` : '未配置'}</span>
              ${ch.serverchanConfigured ? '<button type="button" class="btn ghost sm" data-action="clear-push-channel" data-channel="serverchan">清除</button>' : ''}
            </div>
          </div>
          <p class="faint" style="font-size:12px;margin:0;">通过 Server酱把晨间提醒推到个人微信（支持 SCT… 与新版 sctp… SendKey）；仅当有新卡、叫醒或到期试做时发送，密钥只写不读。</p>
          <input class="input" type="password" name="serverchanKey" placeholder="${ch.serverchanConfigured ? '已保存，留空保持不变；填写新值将覆盖' : '填写 SCT... SendKey（只写不读）'}">
        </div>

        <div class="push-channel-card">
          <div class="card-top">
            <strong>企业微信群机器人 Webhook</strong>
            <div style="display:flex;gap:6px;align-items:center;">
              <span class="pill ${ch.wecomConfigured ? 'live' : ''}">${ch.wecomConfigured ? '已配置' : '未配置'}</span>
              ${ch.wecomConfigured ? '<button type="button" class="btn ghost sm" data-action="clear-push-channel" data-channel="wecom">清除</button>' : ''}
            </div>
          </div>
          <p class="faint" style="font-size:12px;margin:0;">把晨间提醒发到指定的企业微信群（仅接受 https://qyapi.weixin.qq.com 地址）。</p>
          <input class="input" type="password" name="wecomWebhook" placeholder="${ch.wecomConfigured ? '已保存，留空保持不变；填写新 HTTPS Webhook 将覆盖' : 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...' }">
        </div>

        <div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
          <label style="display:flex;gap:8px;align-items:center;font-size:13px;">
            <span>推送时间</span>
            <input type="time" class="input" name="pushTime" style="width:140px;" value="${esc(s.pushTime || '08:00')}">
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn sm" type="button" data-action="send-test-push">发送测试消息</button>
            <button class="btn primary sm" type="submit">保存推送设置</button>
          </div>
        </div>
      </form>

      <div>
        <h4 style="margin-bottom:8px;">最近推 / 未推日志</h4>
        ${logs.length ? logs.map((l) => `
          <div class="row-item">
            <div><span class="mono faint" style="margin-right:8px;">${esc(l.day)}</span><span>${esc(l.detail || (l.ok ? '推送成功' : l.error || '未推送'))}</span></div>
          </div>
        `).join('') : '<div class="faint" style="font-size:13px;">暂无推送记录。</div>'}
      </div>
    `;
  }

  if (tab === 'account') {
    const user = ui.auth?.user || {};
    const isOwner = user.role === 'owner';
    const sessions = ui.account?.sessions || [];
    const otherSessions = sessions.filter((sess) => !sess.current);
    const users = ui.account?.users || [];

    return `
      <section class="account-section">
        <div class="card-top">
          <div>
            <h3>当前账号</h3>
            <div class="faint mono" style="font-size:12px;margin-top:2px;">@${esc(user.username || '')}</div>
          </div>
          <span class="pill ${isOwner ? 'accent' : ''}">${isOwner ? '管理员' : '用户'}</span>
        </div>
        <form class="refine-form" data-action="update-account-name">
          <input class="input" name="displayName" value="${esc(user.displayName || '')}" placeholder="显示名称（1–40 字）" minlength="1" maxlength="40" required>
          <button class="btn primary sm" type="submit">保存称呼</button>
        </form>
      </section>

      <section class="account-section">
        <div class="card-top">
          <h3>修改密码</h3>
          <span class="faint" style="font-size:12px;">修改后将自动下线其他已登录设备</span>
        </div>
        <form class="account-pwd-form" data-action="change-account-password">
          <label class="settings-field">
            <span>当前密码</span>
            <input class="input" type="password" name="currentPassword" placeholder="输入当前密码" autocomplete="current-password" required>
          </label>
          <div class="settings-form-grid">
            <label class="settings-field">
              <span>新密码（至少 8 位）</span>
              <input class="input" type="password" name="newPassword" placeholder="8–128 位字符" autocomplete="new-password" minlength="8" maxlength="128" required>
            </label>
            <label class="settings-field">
              <span>确认新密码</span>
              <input class="input" type="password" name="confirmPassword" placeholder="再次输入新密码" autocomplete="new-password" minlength="8" maxlength="128" required>
            </label>
          </div>
          <div class="account-pwd-actions">
            <button class="btn primary sm" type="submit">更新密码</button>
          </div>
        </form>
      </section>

      <section class="account-section">
        <div class="card-top">
          <h3>已登录会话（${sessions.length}）</h3>
          ${otherSessions.length ? '<button type="button" class="btn ghost sm" data-action="revoke-other-sessions">退出其他全部会话</button>' : ''}
        </div>
        ${ui.account?.loading && !sessions.length ? '<p class="faint" style="font-size:13px;">正在读取已登录会话…</p>' : `
          <div class="account-list">
            ${sessions.length ? sessions.map((sess) => `
              <div class="row-item session-row">
                <div style="min-width:0;flex:1;">
                  <div class="card-badges">
                    <strong>${esc(summarizeUserAgent(sess.userAgent))}</strong>
                    ${sess.current ? '<span class="pill live">当前会话</span>' : ''}
                  </div>
                  <div class="faint mono" style="font-size:12px;margin-top:2px;">
                    ${sess.ip ? `${esc(sess.ip)} · ` : ''}登录于 ${esc(formatAt(sess.createdAt))} · 最近活跃：${esc(formatAt(sess.lastSeenAt))}
                  </div>
                </div>
                ${!sess.current ? `<button type="button" class="btn sm" data-action="revoke-session" data-id="${esc(sess.id)}">下线</button>` : ''}
              </div>
            `).join('') : '<div class="faint" style="font-size:13px;">暂无活跃会话记录。</div>'}
          </div>
        `}
      </section>

      ${isOwner ? `
        <section class="account-section">
          <div class="card-top">
            <h3>用户管理（${users.length}）</h3>
            <span class="faint" style="font-size:12px;">停用后立即踢出该用户全部会话</span>
          </div>
          <div class="account-list">
            ${users.map((u) => {
              const canToggle = u.role !== 'owner' && u.id !== user.id;
              return `
                <div class="row-item member-row">
                  <div style="min-width:0;flex:1;">
                    <div class="card-badges">
                      <strong>${esc(u.displayName || u.username)}</strong>
                      <span class="faint mono" style="font-size:12px;">@${esc(u.username)}</span>
                      <span class="pill ${u.role === 'owner' ? 'accent' : ''}">${u.role === 'owner' ? '管理员' : '用户'}</span>
                      ${u.disabled ? '<span class="pill danger">已停用</span>' : ''}
                    </div>
                    <div class="faint mono" style="font-size:12px;margin-top:2px;">
                      最近登录：${u.lastLoginAt ? esc(formatAt(u.lastLoginAt)) : '尚未登录'}
                    </div>
                  </div>
                  ${canToggle ? `
                    <button type="button" class="btn sm ${u.disabled ? '' : 'danger'}" data-action="toggle-user-status" data-id="${esc(u.id)}" data-disabled="${u.disabled ? '0' : '1'}">
                      ${u.disabled ? '恢复启用' : '停用'}
                    </button>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}

      <section class="account-section account-logout-row">
        <div>
          <strong>退出登录</strong>
          <div class="faint" style="font-size:12.5px;">离开当前浏览器会话，不会删除任何已保存的数据。</div>
        </div>
        <button type="button" class="btn danger sm" data-action="auth-logout">退出当前账号</button>
      </section>
    `;
  }

  return `
    <div>
      <h3 style="margin-bottom:6px;">数据主权与本地访问范围</h3>
      <p class="muted" style="font-size:13.5px;margin-bottom:12px;">你的个人档案、跟进记录、定稿方案与对话记录均按账号隔离保存在 SQLite 与 0600 凭据目录中；导出文件自动剥离全部 API Key、推送密钥与带鉴权链接。</p>
      <p class="faint" style="font-size:12.5px;margin-bottom:14px;">${ui.auth?.allowRemote
        ? '当前服务已开启远程访问（NIAN_ALLOW_REMOTE=1），所有业务接口均须登录后方可访问。'
        : '当前服务仅绑定本机回环地址（127.0.0.1）；如需从手机或局域网访问，可在完成管理员初始化后开启 NIAN_ALLOW_REMOTE=1。'}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn primary sm" type="button" data-action="export-state-json">导出我的数据（JSON）</button>
      </div>
    </div>
  `;
}

function signalsQueryKey() {
  return [ui.signalTab, ui.funnelRange, ui.shiftFilter, ui.fateFilter, ui.itemQuery].join('|');
}

async function ensureSignalsLoaded(force = false) {
  const key = signalsQueryKey();
  const sd = ui.signalsData;
  if (!force && sd.key === key) {
    render();
    return;
  }
  sd.key = key;
  sd.loading = true;
  render();

  const range = ui.funnelRange || 'today';
  try {
    if (ui.signalTab === 'items') {
      const res = await client.getSignalItems({
        range,
        ...(ui.fateFilter && ui.fateFilter !== 'all' ? { fate: ui.fateFilter } : {}),
        ...(ui.itemQuery?.trim() ? { q: ui.itemQuery.trim() } : {}),
        limit: 40,
        offset: 0,
      });
      if (sd.key === key) {
        sd.items = res.items || [];
        sd.itemsTotal = Number(res.total || sd.items.length);
      }
    } else if (ui.signalTab === 'shifts') {
      const res = await client.getSignalShifts({
        range,
        stage: 'formed',
        ...(ui.shiftFilter && ui.shiftFilter !== 'all' ? { kind: ui.shiftFilter } : {}),
      });
      if (sd.key === key) {
        sd.shifts = res.shifts || [];
        sd.shifts.forEach((sh) => { sd.shiftCache[sh.id] = sh; });
      }
    } else if (ui.signalTab === 'emerging') {
      const res = await client.getSignalShifts({ range, stage: 'emerging' });
      if (sd.key === key) sd.emerging = res.shifts || [];
    } else if (ui.signalTab === 'cards') {
      const res = await client.getSignalCards({ range });
      if (sd.key === key) sd.cards = res.cards || [];
    }
  } catch (err) {
    if (sd.key === key) sd.key = '';
    toast(err.message);
  } finally {
    if (sd.key === key) sd.loading = false;
    render();
  }
}

function invalidateSignalsAndLoad() {
  ui.signalsData.key = '';
  ensureSignalsLoaded(true);
}

async function openMeDimChat(dimId) {
  ui.modal = null;
  ui.busyMeChat = true;
  ui.meChat = { mode: 'dimension', dimId, round: 0, savedRound: -1, messages: [], draft: null };
  render();
  try {
    const res = await client.sendMeDialog({ mode: 'dimension', dimId });
    ui.meChat = res.session;
    if (res.me) state.me = res.me;
  } catch (err) {
    toast(err.message);
    ui.meChat = null;
  } finally {
    ui.busyMeChat = false;
    render();
  }
}

async function openConditionsChat() {
  ui.modal = null;
  ui.busyMeChat = true;
  ui.meChat = { mode: 'conditions', round: 0, savedRound: -1, messages: [], draft: null };
  render();
  try {
    const res = await client.sendMeDialog({ mode: 'conditions' });
    ui.meChat = res.session;
    if (res.me) state.me = res.me;
  } catch (err) {
    toast(err.message);
    ui.meChat = null;
  } finally {
    ui.busyMeChat = false;
    render();
  }
}

async function advanceMeChat(userText) {
  const chat = ui.meChat;
  if (!chat || !userText || ui.busyMeChat) return;
  const optimisticMsg = { role: 'user', content: userText };
  chat.messages = [...(chat.messages || []), optimisticMsg];
  ui.busyMeChat = true;
  render();
  try {
    const res = await client.sendMeDialog({
      mode: chat.mode,
      ...(chat.dimId ? { dimId: chat.dimId } : {}),
      ...(chat.id ? { sessionId: chat.id } : {}),
      message: userText,
    });
    ui.meChat = res.session;
    if (res.me) state.me = res.me;
  } catch (err) {
    toast(err.message);
    chat.messages = chat.messages.slice(0, -1);
  } finally {
    ui.busyMeChat = false;
    render();
  }
}

function clearTodayAutoAdvance() {
  if (todayAdvanceTimer) {
    clearTimeout(todayAdvanceTimer);
    todayAdvanceTimer = null;
  }
}

function scheduleTodayAutoAdvance(decidedId) {
  clearTodayAutoAdvance();
  todayAdvanceTimer = setTimeout(() => {
    todayAdvanceTimer = null;
    if (ui.route !== 'today' || ui.modal || ui.todayRefineId) return;
    const d = getTodayDeck(state);
    const cur = Math.max(0, Math.min(ui.todayIndex || 0, Math.max(0, d.slides.length - 1)));
    const curSlide = d.slides[cur];
    if (!curSlide || curSlide.type !== 'card' || curSlide.card.id !== decidedId || !cardDecision(curSlide.card)) return;
    let nextIdx = d.slides.findIndex((s, i) => i > cur && s.type === 'card' && !cardDecision(s.card) && !(s.card.slot === 'wild' && ui.wildSkipped));
    if (nextIdx < 0) nextIdx = d.slides.findIndex((s, i) => i < cur && s.type === 'card' && !cardDecision(s.card) && !(s.card.slot === 'wild' && ui.wildSkipped));
    if (nextIdx < 0) nextIdx = d.slides.findIndex((s) => s.type === 'closing');
    if (nextIdx >= 0 && nextIdx !== cur) {
      ui.todayDir = nextIdx > cur ? 'next' : 'prev';
      ui.todayIndex = nextIdx;
      render();
    }
  }, 900);
}

function stepTodaySlide(delta) {
  clearTodayAutoAdvance();
  const deck = getTodayDeck(state);
  const maxIdx = Math.max(0, deck.slides.length - 1);
  const cur = Math.max(0, Math.min(ui.todayIndex || 0, maxIdx));
  const next = Math.max(0, Math.min(cur + delta, maxIdx));
  if (next === cur) return;
  ui.todayIndex = next;
  ui.todayDir = delta > 0 ? 'next' : 'prev';
  ui.freshStampId = null;
  render();
}

function render() {
  applyTheme();
  const isAuthView = !ui.auth.checked || !ui.auth.authenticated;
  document.body.classList.toggle('is-auth-screen', isAuthView);

  const shell = document.getElementById('shell');
  const view = document.getElementById('view');
  const chatPane = document.getElementById('chat-pane');

  if (!ui.auth.checked) {
    shell.classList.remove('chat-open', 'is-me-route', 'is-sig-route');
    view.classList.remove('me-stage', 'sig-stage');
    view.innerHTML = '<div class="auth-loading muted">正在打开小念…</div>';
    chatPane.innerHTML = '';
    ui.modal = null;
    renderModal();
    return;
  }

  if (!ui.auth.authenticated) {
    shell.classList.remove('chat-open', 'is-me-route', 'is-sig-route');
    view.classList.remove('me-stage', 'sig-stage');
    view.innerHTML = renderAuthView(ui.auth);
    chatPane.innerHTML = '';
    ui.modal = null;
    renderModal();
    renderNav();
    return;
  }

  renderNav();
  const route = ui.route || 'today';
  const isToday = route === 'today';
  const isMe = route === 'me';
  const isSig = route === 'signals';

  if (!state.bootstrapped) {
    shell.classList.remove('chat-open', 'is-me-route', 'is-sig-route');
    view.innerHTML = '<div class="today-page"><p class="muted">正在读取你的工作台…</p></div>';
    chatPane.innerHTML = '';
    syncOverlayScrollLock();
    return;
  }

  let flashTargetId = null;
  if (isToday && ui.jumpCardId) {
    flashTargetId = ui.jumpCardId;
    ui.jumpCardId = null;
    const targetCard = (state.today?.cards || []).find((c) => c.id === flashTargetId);
    if (targetCard?.slot === 'wild') {
      ui.wildForceOpen = true;
      ui.wildSkipped = false;
    }
    const deck = getTodayDeck(state);
    const idx = deck.slides.findIndex((s) => s.type === 'card' && s.card.id === flashTargetId);
    if (idx >= 0) {
      ui.todayIndex = idx;
      ui.todayDir = null;
    }
  }

  const chatOpen = state.profileReady && ((isMe && Boolean(ui.meChat)) || (isToday && Boolean(ui.todayRefineId)));
  shell.classList.toggle('is-me-route', isMe);
  shell.classList.toggle('is-sig-route', isSig);
  shell.classList.toggle('chat-open', chatOpen);
  view.classList.toggle('me-stage', isMe);
  view.classList.toggle('sig-stage', isSig);

  if (isToday) view.innerHTML = renderTodayView(state, ui);
  else if (route === 'follow') view.innerHTML = renderFollowView(state, ui);
  else if (route === 'signals') view.innerHTML = renderSignalsView(state, ui);
  else view.innerHTML = renderMeView(state, ui);

  ui.todayDir = null;
  ui.freshStampId = null;

  chatPane.innerHTML = chatOpen ? (isToday ? renderTodayRefinePane(state, ui) : renderMeChatPane(state, ui)) : '';
  if (chatOpen) {
    const sc = document.getElementById('chat-scroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  if (isToday && flashTargetId) {
    const cardEl = view.querySelector(`[data-card-id="${CSS.escape(flashTargetId)}"]`);
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      cardEl.classList.add('card-jump-flash');
      setTimeout(() => cardEl.classList.remove('card-jump-flash'), 1400);
    }
  }

  renderModal();
}

function syncRouteFromHash() {
  const h = (location.hash || '#/today').replace(/^#\//, '').split('?')[0];
  if (!ui.auth.checked) {
    render();
    return;
  }
  if (!ui.auth.authenticated) {
    if (h === 'register') ui.auth.mode = 'register';
    else if (h === 'login' || !h) ui.auth.mode = 'login';
    render();
    return;
  }
  const valid = ['today', 'follow', 'signals', 'me'];
  const nextRoute = valid.includes(h) ? h : 'today';
  if (!valid.includes(h) && (h === 'login' || h === 'register')) {
    history.replaceState?.(null, '', '#/today');
  }
  const prevRoute = ui.route;
  if (nextRoute !== 'today') clearTodayAutoAdvance();
  if (prevRoute && prevRoute !== nextRoute) {
    ui.modal = null;
    ui.todayRefineId = null;
    ui.meChat = null;
  }
  ui.route = nextRoute;
  if (nextRoute === 'signals' && state.bootstrapped) {
    ensureSignalsLoaded();
  } else {
    render();
  }
}

async function runRefineTurn(id, payload) {
  if (ui.busyRefineId) return;
  ui.busyRefineId = id;
  render();
  try {
    const res = await client.refineCard(id, payload);
    ui.refineSessions[id] = {
      messages: res.messages || [],
      draftPatch: res.draftPatch || null,
      round: res.round || 0,
    };
    if (res.card && state.today?.cards) {
      const idx = state.today.cards.findIndex((c) => c.id === id);
      if (idx >= 0) state.today.cards[idx] = res.card;
    }
  } catch (err) {
    toast(err.message);
  } finally {
    ui.busyRefineId = null;
    render();
  }
}

document.addEventListener('click', async (e) => {
  if (e.target.closest('a[href]') && !e.target.closest('[data-action]')?.matches('a')) return;
  const el = e.target.closest('[data-action]');
  if (!el) {
    if (!e.target.closest('button, input, textarea, select, label')) {
      const itemCard = e.target.closest('[data-item-card]');
      if (itemCard && !(window.getSelection?.().toString().trim())) {
        const itemId = itemCard.dataset.itemCard;
        ui.openExcerpts[itemId] = !ui.openExcerpts[itemId];
        render();
      }
    }
    return;
  }
  const act = el.dataset.action;
  const id = el.dataset.id;

  if (act === 'close-modal-backdrop' && e.target !== el) return;
  if (act === 'close-modal' || act === 'close-modal-backdrop') {
    ui.modal = null;
    ui.deleteArmedConnId = null;
    renderModal();
    return;
  }
  if (act === 'open-drop') { ui.modal = { type: 'drop' }; renderModal(); return; }
  if (act === 'open-settings') { await openSettingsModal(); return; }
  if (act === 'open-settings-tab') { await openSettingsModal(el.dataset.tab); return; }
  if (act === 'open-settings-sources') { await openSettingsModal('sources'); return; }

  // 首次建档步骤
  if (act === 'ob-toggle-dim') {
    const dim = el.dataset.dim;
    const list = ui.onboarding.dims || [];
    ui.onboarding.dims = list.includes(dim) ? list.filter((x) => x !== dim) : [...list, dim].slice(0, 3);
    ui.onboarding._touched = true;
    render();
    return;
  }
  if (act === 'ob-next') {
    ui.onboarding.step = Number(el.dataset.step) || 1;
    ui.onboarding._touched = true;
    render();
    return;
  }

  // 今日运行与刷新
  if (act === 'refresh-state') {
    try {
      applyServerState(await client.getState());
      render();
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'run-now') {
    if (ui.runningNow) return;
    ui.runningNow = true;
    render();
    try {
      const next = await client.runPipeline();
      applyServerState(next);
      ui.signalsData.key = '';
      if (ui.route === 'signals') invalidateSignalsAndLoad();
      toast('今日扫描完成');
    } catch (err) {
      toast(err.message);
    } finally {
      ui.runningNow = false;
      render();
    }
    return;
  }

  if (act === 'today-prev') { stepTodaySlide(-1); return; }
  if (act === 'today-next') { stepTodaySlide(1); return; }
  if (act === 'today-goto') {
    clearTodayAutoAdvance();
    const target = Number(el.dataset.index);
    const cur = ui.todayIndex || 0;
    if (!Number.isNaN(target) && target !== cur) {
      ui.todayDir = target > cur ? 'next' : 'prev';
      ui.todayIndex = target;
      render();
    }
    return;
  }

  if (act === 'toggle-how') {
    ui.openSections[id] = ui.openSections[id] === 'how' ? null : 'how';
    render();
    return;
  }
  if (act === 'toggle-why') {
    ui.openSections[id] = ui.openSections[id] === 'why' ? null : 'why';
    render();
    return;
  }
  if (act === 'open-today-refine') {
    clearTodayAutoAdvance();
    ui.todayRefineId = id;
    render();
    return;
  }
  if (act === 'close-today-refine') {
    ui.todayRefineId = null;
    render();
    return;
  }
  if (act === 'open-due') {
    ui.modal = { type: 'due', id };
    renderModal();
    return;
  }
  if (act === 'skip-wild') {
    clearTodayAutoAdvance();
    const deck = getTodayDeck(state);
    ui.wildForceOpen = false;
    if (deck.coreAllDecided) {
      ui.wildSkipped = true;
      const closingIdx = deck.slides.findIndex((s) => s.type === 'closing');
      ui.todayIndex = closingIdx >= 0 ? closingIdx : Math.max(0, deck.slides.length - 1);
      ui.todayDir = 'next';
    } else {
      ui.todayIndex = 0;
      ui.todayDir = 'prev';
    }
    render();
    return;
  }

  if (act === 'refine-capsule') {
    await runRefineTurn(id, { preset: el.dataset.key });
    return;
  }
  if (act === 'forge-blueprint') {
    try {
      const hasPatch = Boolean(ui.refineSessions[id]?.draftPatch || (state.today?.cards || []).find((c) => c.id === id)?.draftPatch);
      const res = await client.forgeCard(id, hasPatch);
      applyServerState(res);
      ui.todayRefineId = null;
      ui.justForgedId = id;
      render();
      toast('已定稿，可以查看开工指令了');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'open-launch' || act === 'open-trial-launch') {
    const launchKind = act === 'open-trial-launch' ? 'trial' : 'card';
    ui.launchData = null;
    ui.launchLoading = true;
    ui.modal = { type: 'launch', cardId: id, launchKind, isTrial: launchKind === 'trial', tab: ui.launchTab || 'prompt' };
    renderModal();
    try {
      const data = await client.getFollowExport(launchKind, id);
      ui.launchData = { kind: launchKind, id, ...data };
    } catch (err) {
      toast(err.message);
    } finally {
      ui.launchLoading = false;
      if (ui.modal?.type === 'launch' && ui.modal.cardId === id) renderModal();
    }
    return;
  }

  if (act === 'select-launch-tab') {
    ui.launchTab = el.dataset.tab || 'prompt';
    if (ui.modal?.type === 'launch') {
      ui.modal.tab = ui.launchTab;
      renderModal();
    }
    return;
  }

  if (act === 'copy-launch') {
    const m = ui.modal;
    const card = findLaunchSourceCard(m.cardId);
    const markdown = ui.launchData?.markdown || buildPromptMarkdown(card);
    try {
      await navigator.clipboard?.writeText(markdown);
      const res = await client.recordFollowLaunch(m.launchKind || 'card', m.cardId);
      applyServerState(res);
      toast('已复制开工指令并记入开工记录');
    } catch {
      toast('请手动复制预览框内指令');
    }
    return;
  }

  if (act === 'download-launch') {
    const m = ui.modal;
    const card = findLaunchSourceCard(m.cardId);
    const filename = ui.launchData?.filename || slugifyFilename(card.title, card.serial);
    const markdown = ui.launchData?.markdown || buildPromptMarkdown(card);
    downloadTextFile(filename, markdown);
    try {
      const res = await client.recordFollowLaunch(m.launchKind || 'card', m.cardId);
      applyServerState(res);
    } catch { /* ignore */ }
    toast(`已导出 ${filename}`);
    return;
  }

  if (act === 'confirm-launch') {
    const m = ui.modal;
    try {
      let next = await client.decideCard(id, 'try');
      try {
        next = await client.recordFollowLaunch(m?.launchKind || 'card', id);
      } catch { /* ignore */ }
      applyServerState(next);
      if (ui.todayRefineId === id) ui.todayRefineId = null;
      ui.modal = null;
      ui.followTab = 'trials';
      location.hash = '#/follow';
      syncRouteFromHash();
      toast('已放入「跟进 → 在试」，可以按步骤推进了');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'decide') {
    clearTodayAutoAdvance();
    const v = el.dataset.v;
    try {
      const next = await client.decideCard(id, v);
      applyServerState(next);
      if (ui.todayRefineId === id) ui.todayRefineId = null;
      ui.freshStampId = id;
      render();
      toast(v === 'try' ? '已加入「跟进 → 在试」' : v === 'wait' ? '已放入「跟进 → 在等」' : '已放过，把精力留给更值得的事');
      scheduleTodayAutoAdvance(id);
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'undo-decide') {
    clearTodayAutoAdvance();
    try {
      const next = await client.undoCard(id);
      applyServerState(next);
      render();
      toast('已撤回，重新选吧');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'set-reason') {
    clearTodayAutoAdvance();
    try {
      const next = await client.setCardReason(id, el.dataset.reason);
      applyServerState(next);
      render();
      toast('已记下理由');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'backlog-decide') {
    try {
      const next = await client.decideCard(id, el.dataset.v);
      applyServerState(next);
      render();
      toast('已记录拍板');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'resolve-due' || act === 'settle-trial') {
    const r = el.dataset.r;
    const impactInput = document.getElementById('due-impact-input');
    const impact = r === 'go' && impactInput ? impactInput.value.trim() : '';
    try {
      const next = await client.setTrialResult(id, r, impact);
      applyServerState(next);
      if (ui.modal?.type === 'due' || (ui.modal?.type === 'follow-detail' && ui.modal.id === id)) {
        ui.modal = null;
      }
      render();
      toast(r === 'go' ? COPY.winCongrats : r === 'stop' ? COPY.stopComfort : '已延长几天，继续在「跟进」里盯着');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'follow-tab') { ui.followTab = el.dataset.tab; render(); return; }
  if (act === 'wait-filter') { ui.waitFilter = el.dataset.filter || 'all'; render(); return; }
  if (act === 'record-filter') { ui.recordFilter = el.dataset.filter || 'all'; render(); return; }
  if (act === 'album-tab') { ui.albumTab = el.dataset.tab || 'badges'; ui.albumPage = 0; render(); return; }
  if (act === 'album-page') {
    const pageSize = window.innerWidth <= 820 ? 6 : 12;
    const items = (ui.albumTab || 'badges') === 'works'
      ? (state.follow?.works || [])
      : (state.follow?.achievements || []);
    const maxPage = Math.max(0, Math.ceil(items.length / pageSize) - 1);
    ui.albumPage = Math.max(0, Math.min(maxPage, Number(el.dataset.page) || 0));
    render();
    return;
  }

  if (act === 'open-follow-detail') {
    const kind = el.dataset.kind;
    ui.followDetail = null;
    ui.followDetailLoading = true;
    ui.modal = { type: 'follow-detail', kind, id };
    renderModal();
    try {
      const detail = await client.getFollowItem(kind, id);
      ui.followDetail = { kind, id, ...detail };
    } catch (err) {
      toast(err.message);
    } finally {
      ui.followDetailLoading = false;
      if (ui.modal?.type === 'follow-detail' && ui.modal.id === id) renderModal();
    }
    return;
  }

  if (act === 'open-badge-detail') {
    ui.modal = { type: 'badge-detail', id };
    renderModal();
    return;
  }
  if (act === 'open-share-modal') {
    ui.modal = { type: 'share', kind: el.dataset.kind || 'summary', id: id || '' };
    renderModal();
    return;
  }

  // 信号页
  if (act === 'signal-tab') { ui.signalTab = el.dataset.tab; ensureSignalsLoaded(); return; }
  if (act === 'funnel-range') { ui.funnelRange = el.dataset.range; ensureSignalsLoaded(); return; }
  if (act === 'shift-filter') { ui.shiftFilter = el.dataset.kind; ensureSignalsLoaded(); return; }
  if (act === 'sig-fate-filter') { ui.fateFilter = el.dataset.fate; ensureSignalsLoaded(); return; }

  if (act === 'load-more-items') {
    const sd = ui.signalsData;
    if (sd.loadingMore) return;
    sd.loadingMore = true;
    render();
    try {
      const res = await client.getSignalItems({
        range: ui.funnelRange || 'today',
        ...(ui.fateFilter && ui.fateFilter !== 'all' ? { fate: ui.fateFilter } : {}),
        ...(ui.itemQuery?.trim() ? { q: ui.itemQuery.trim() } : {}),
        limit: 40,
        offset: sd.items.length,
      });
      sd.items = [...sd.items, ...(res.items || [])];
      sd.itemsTotal = Number(res.total || sd.items.length);
    } catch (err) {
      toast(err.message);
    } finally {
      sd.loadingMore = false;
      render();
    }
    return;
  }

  if (act === 'toggle-item-excerpt') {
    ui.openExcerpts[id] = !ui.openExcerpts[id];
    render();
    return;
  }

  if (act === 'open-shift-detail') {
    ui.modal = { type: 'sig-shift-detail', shiftId: id };
    ui.shiftLoading = true;
    renderModal();
    try {
      const res = await client.getSignalShift(id);
      if (res.shift) ui.signalsData.shiftCache[id] = res.shift;
    } catch (err) {
      toast(err.message);
    } finally {
      ui.shiftLoading = false;
      if (ui.modal?.type === 'sig-shift-detail' && ui.modal.shiftId === id) renderModal();
    }
    return;
  }

  if (act === 'open-emerging-detail') {
    ui.modal = { type: 'sig-emerging-detail', emergingId: id };
    renderModal();
    return;
  }

  if (act === 'open-card-from-signal') {
    const isToday = el.dataset.today === '1';
    if (isToday) {
      ui.modal = null;
      ui.jumpCardId = id;
      if (location.hash === '#/today') syncRouteFromHash();
      else location.hash = '#/today';
    } else {
      if (!ui.signalsData.cards.some((x) => x.id === id)) {
        try {
          const res = await client.getSignalCards({ range: 30 });
          ui.signalsData.cards = res.cards || [];
        } catch { /* ignore */ }
      }
      if (!ui.signalsData.cards.some((x) => x.id === id)) {
        toast('该历史卡已超出 30 天预览范围，可去「跟进」查看');
        return;
      }
      ui.modal = { type: 'sig-card-preview', cardId: id };
      renderModal();
    }
    return;
  }

  if (act === 'prioritize-shift') {
    const cur = ui.signalsData.shiftCache[id] || ui.signalsData.shifts.find((x) => x.id === id);
    try {
      const res = await client.prioritizeShift(id, cur ? !cur.prioritized : true);
      if (res.shift) {
        ui.signalsData.shiftCache[id] = res.shift;
        const idx = ui.signalsData.shifts.findIndex((x) => x.id === id);
        if (idx >= 0) ui.signalsData.shifts[idx] = res.shift;
      }
      applyServerState(res);
      render();
      toast(res.shift?.prioritized ? '已记下：明天自动筛选优先评估这条' : '已取消明日优先标记');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'promote-emerging') {
    try {
      const res = await client.promoteEmerging(id);
      applyServerState(res);
      const em = ui.signalsData.emerging.find((x) => x.id === id);
      if (em) em.sentToWaitId = res.wait?.id || 'wait';
      render();
      toast('已放进「跟进 → 在等」，条件齐备叫醒你');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'rescue-item') {
    const it = ui.signalsData.items.find((x) => x.id === id);
    try {
      const next = await client.rescueSignalItem(id, true);
      if (it) it.rescued = !it.rescued;
      applyServerState(next);
      render();
      toast(it?.rescued ? '已捞回，下次自动筛选优先看' : '已取消捞回');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'go-follow-waits' || act === 'go-follow-ledger') {
    ui.modal = null;
    ui.followTab = act === 'go-follow-waits' ? 'waits' : 'ledger';
    location.hash = '#/follow';
    syncRouteFromHash();
    return;
  }

  // 跟进操作
  if (act === 'open-wish') { ui.modal = { type: 'wish' }; renderModal(); return; }

  if (act === 'rm-wait-cond') {
    const w = (ui.followDetail?.kind === 'wait' && ui.followDetail.id === id ? ui.followDetail.item : null)
      || (state.follow?.waits || []).find((x) => x.id === id);
    if (!w) return;
    const idx = Number(el.dataset.idx);
    const group = el.dataset.group === 'ready' ? 'readyItems' : 'missingItems';
    const nextReady = [...(w.readyItems || [])];
    const nextMissing = [...(w.missingItems || [])];
    const targetList = group === 'readyItems' ? nextReady : nextMissing;
    if (idx >= 0 && idx < targetList.length) {
      targetList.splice(idx, 1);
      try {
        const res = await client.editWait(id, { readyItems: nextReady, missingItems: nextMissing });
        applyServerState(res);
        if (ui.followDetail?.id === id) ui.followDetail.item = res.wait;
        render();
      } catch (err) {
        toast(err.message);
      }
    }
    return;
  }

  if (act === 'drop-wait') {
    try {
      const next = await client.dropWait(id);
      applyServerState(next);
      if (ui.modal?.type === 'follow-detail' && ui.modal.id === id) ui.modal = null;
      render();
      toast('已放掉，不再盯着这条');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'reopen-ledger') {
    try {
      const next = await client.reopenLedger(id);
      applyServerState(next);
      if (ui.modal?.type === 'follow-detail' && ui.modal.id === id) ui.modal = null;
      render();
      toast('已捡回来，放入「在试」准备验证');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  // 我页
  if (act === 'open-me-dim') {
    const dimId = el.dataset.dim;
    const dim = (state.me?.dimensions || []).find((d) => d.id === dimId);
    if (dim?.lit) {
      ui.modal = { type: 'me-dim-detail', dimId, menuOpen: false, editing: false };
      renderModal();
    } else {
      await openMeDimChat(dimId);
    }
    return;
  }
  if (act === 'continue-me-chat') { await openMeDimChat(el.dataset.dim); return; }
  if (act === 'open-cond-chat') { await openConditionsChat(); return; }
  if (act === 'close-me-chat') { ui.meChat = null; render(); return; }

  if (act === 'me-chat-option') {
    const chat = ui.meChat;
    const lastAssist = [...(chat?.messages || [])].reverse().find((m) => m.role === 'assistant');
    const opt = lastAssist?.options?.[Number(el.dataset.idx)];
    if (opt) await advanceMeChat(opt);
    return;
  }

  if (act === 'commit-me-chat') {
    const chat = ui.meChat;
    if (!chat?.draft || !chat.id) return;
    try {
      const res = await client.commitMeDialog({ sessionId: chat.id });
      ui.meChat = res.session || ui.meChat;
      applyServerState(res);
      if (chat.mode === 'dimension' && chat.dimId) {
        ui.justLitDimId = chat.dimId;
        setTimeout(() => { if (ui.justLitDimId === chat.dimId) { ui.justLitDimId = null; render(); } }, 900);
      }
      render();
      toast(chat.mode === 'conditions' ? '已同步更新「我的条件」' : '已写入并同步左侧档案');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'summarize-discoveries') {
    if (ui.busySummarize) return;
    ui.busySummarize = true;
    render();
    try {
      const res = await client.summarizeDiscoveries();
      applyServerState(res);
      if (!res.proposals?.length) toast('最近还没有足够多的新反馈可以归纳');
    } catch (err) {
      toast(err.message);
    } finally {
      ui.busySummarize = false;
      render();
    }
    return;
  }

  if (act === 'confirm-discovery' || act === 'dismiss-discovery') {
    const action = act === 'confirm-discovery' ? 'confirm' : 'dismiss';
    try {
      const res = await client.resolveDiscovery(id, action);
      applyServerState(res);
      render();
      toast(action === 'confirm' ? '已记入你的个人边界/维度' : '好，这条先不记');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'toggle-dim-menu') {
    if (ui.modal?.type === 'me-dim-detail') {
      ui.modal.menuOpen = !ui.modal.menuOpen;
      renderModal();
    }
    return;
  }
  if (act === 'edit-dim-manual') {
    if (ui.modal?.type === 'me-dim-detail') {
      ui.modal.editing = !ui.modal.editing;
      ui.modal.menuOpen = false;
      renderModal();
    }
    return;
  }
  if (act === 'cancel-dim-manual') {
    if (ui.modal?.type === 'me-dim-detail') {
      ui.modal.editing = false;
      renderModal();
    }
    return;
  }

  if (act === 'reset-dim') {
    const dimId = el.dataset.dim;
    try {
      const res = await client.resetDimension(dimId);
      applyServerState(res);
      ui.modal = null;
      await openMeDimChat(dimId);
      toast('已清空该维度，重新开始聊吧');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'revoke-dim-timeline') {
    const dimId = el.dataset.dim;
    try {
      const res = await client.revokeTimelineEvent(dimId, el.dataset.tid);
      applyServerState(res);
      renderModal();
      toast('已撤回这条推断');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'open-cond-edit') {
    ui.modal = { type: 'me-cond-edit', condKey: el.dataset.key };
    renderModal();
    return;
  }
  if (act === 'preset-invest') {
    const form = el.closest('form');
    if (form && el.dataset.hours) form.querySelector('[name="hours"]').value = el.dataset.hours;
    if (form && el.dataset.budget) form.querySelector('[name="budget"]').value = el.dataset.budget;
    return;
  }
  if (act === 'rm-cond-item') {
    const key = el.dataset.key;
    const idx = Number(el.dataset.idx);
    const list = [...(state.me?.conditions?.[key] || [])];
    if (idx >= 0 && idx < list.length) {
      list.splice(idx, 1);
      try {
        const res = await client.putConditions({ [key]: list });
        applyServerState(res);
        render();
      } catch (err) {
        toast(err.message);
      }
    }
    return;
  }

  // 设置动作
  if (act === 'settings-tab') {
    ui.settingsTab = el.dataset.tab;
    renderModal();
    if (ui.settingsTab === 'models') await ensureModelConfigLoaded();
    else if (ui.settingsTab === 'account') await ensureAccountLoaded();
    return;
  }

  if (act === 'switch-auth-mode') {
    if (ui.auth.submitting) return;
    ui.auth.mode = el.dataset.mode === 'register' ? 'register' : 'login';
    ui.auth.error = '';
    render();
    return;
  }
  if (act === 'revoke-session') {
    try {
      const res = await client.revokeAuthSession(id);
      ui.account.sessions = res.sessions || [];
      renderModal();
      toast('已下线该设备');
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'revoke-other-sessions') {
    try {
      const res = await client.revokeAuthSession('others');
      ui.account.sessions = res.sessions || [];
      renderModal();
      toast('已退出其他全部设备');
    } catch (err) { toast(err.message); }
    return;
  }
  if (['pair-model-device', 'refresh-model-devices', 'revoke-model-device'].includes(act)) {
    const draft = readModelDraftFromForm(document.getElementById('model-conn-form'));
    if (draft) ui.modelDraft = { ...ui.modelDraft, ...draft };
    try {
      if (act === 'pair-model-device') ui.devicePairCode = (await client.pairModelDevice()).code;
      if (act === 'revoke-model-device') await client.revokeModelDevice(id);
      ui.modelDevices = (await client.getModelDevices()).devices;
      if (act === 'refresh-model-devices') ui.devicePairCode = null;
      renderModal();
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'toggle-user-status') {
    const disabled = el.dataset.disabled === '1';
    try {
      const res = await client.setAdminUserStatus(id, disabled);
      ui.account.users = res.users || [];
      renderModal();
      toast(disabled ? '已停用该账号，其在线会话已失效' : '已恢复启用该账号');
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'auth-logout') {
    try {
      await client.authLogout();
    } catch { /* ignore */ }
    await handleUnauthorized('', true);
    toast('已退出当前账号');
    return;
  }
  if (act === 'set-theme') {
    try {
      const res = await client.putSettings({ theme: el.dataset.val });
      applyServerState(res);
      applyTheme();
      renderModal();
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'set-accent') {
    try {
      const res = await client.putSettings({ accent: el.dataset.val });
      applyServerState(res);
      applyTheme();
      renderModal();
    } catch (err) { toast(err.message); }
    return;
  }

  if (act === 'test-source') {
    if (ui.testingSourceId) return;
    ui.testingSourceId = id;
    renderModal();
    try {
      const res = await client.testSource(id);
      if (res.state) applyServerState(res.state);
      toast(res.ok ? `测试正常，抓到 ${res.count} 条（${res.ms || 0}ms）` : `测试失败：${res.error || '未知错误'}`);
    } catch (err) {
      toast(err.message);
    } finally {
      ui.testingSourceId = null;
      render();
    }
    return;
  }
  if (act === 'toggle-source') {
    try {
      applyServerState(await client.toggleSource(id));
      render();
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'delete-source') {
    try {
      applyServerState(await client.deleteSource(id));
      render();
      toast('已删除信号源');
    } catch (err) { toast(err.message); }
    return;
  }

  if (act === 'clear-push-channel') {
    const ch = el.dataset.channel;
    try {
      const res = await client.putSettings(ch === 'serverchan' ? { serverchanKey: '' } : { wecomWebhook: '' });
      applyServerState(res);
      renderModal();
      toast('已清除该推送通道配置');
    } catch (err) { toast(err.message); }
    return;
  }

  if (act === 'send-test-push') {
    try {
      const res = await client.testPush();
      applyServerState(await client.getState());
      renderModal();
      const firstFail = (res.results || []).find((r) => !r.ok);
      toast(firstFail ? `发送失败：${firstFail.error || '请检查配置'}` : '测试消息已发送');
    } catch (err) { toast(err.message); }
    return;
  }

  if (act === 'activate-conn') {
    try {
      const res = await client.activateModelConnection(id);
      ui.modelConfig = res;
      applyServerState(res);
      render();
      toast('已启用该模型连接');
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'pause-conn') {
    try {
      const res = await client.activateModelConnection(null);
      ui.modelConfig = res;
      applyServerState(res);
      render();
      toast('已暂停模型调用，配置已保留');
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'conn-mode-switch') {
    const nextMode = el.dataset.mode === 'subscription' ? 'subscription' : 'byok';
    const form = document.getElementById('model-conn-form');
    const prev = readModelDraftFromForm(form) || ui.modelDraft || {};
    const providers = ui.modelConfig?.providers || [];
    const subs = ui.modelConfig?.subscriptionAdapters || [];
    const defProvider = nextMode === 'subscription'
      ? (subs.find((s) => s.providerId === prev.providerId)?.providerId || subs[0]?.providerId || 'openai')
      : (providers.find((p) => p.id === prev.providerId)?.id || providers.find((p) => p.id === 'deepseek')?.id || providers[0]?.id || 'openai');
    const preset = nextMode === 'byok' ? providers.find((p) => p.id === defProvider) : null;
    const presetModels = preset?.models || [];
    const nextModel = nextMode === 'byok'
      ? (prev.translateModel || presetModels[0] || '')
      : (prev.translateModel || '');
    const firstDevice = (ui.modelDevices || []).find((d) => d.online) || (ui.modelDevices || [])[0];
    ui.modelDraft = {
      ...prev,
      mode: nextMode,
      providerId: defProvider,
      baseUrl: nextMode === 'byok' ? (prev.mode === 'byok' && prev.baseUrl ? prev.baseUrl : (preset?.baseUrl ?? '')) : '',
      deviceId: nextMode === 'subscription' ? (prev.deviceId || firstDevice?.id || '') : '',
      translateModel: nextModel,
      customModel: nextMode === 'byok' && presetModels.length > 0 && Boolean(nextModel) && !presetModels.includes(nextModel),
      hasKey: Boolean(ui.modelDraft?.hasKey && prev.id === ui.modelDraft?.id),
    };
    ui.modelTestResult = null;
    renderModal();
    return;
  }
  if (act === 'toggle-model-advanced') {
    const prev = readModelDraftFromForm(document.getElementById('model-conn-form'));
    if (prev) ui.modelDraft = { ...ui.modelDraft, ...prev };
    ui.modelAdvancedOpen = !ui.modelAdvancedOpen;
    renderModal();
    return;
  }
  if (act === 'test-saved-conn') {
    const conn = (ui.modelConfig?.connections || []).find((c) => c.id === id);
    if (!conn || ui.testingConnId) return;
    ui.testingConnId = id;
    ui.connTestResults[id] = null;
    renderModal();
    const payload = {
      id: conn.id,
      name: conn.name,
      mode: conn.mode,
      providerId: conn.providerId,
      ...(conn.mode === 'byok' ? { baseUrl: conn.baseUrl } : { deviceId: conn.deviceId || '' }),
      translateModel: conn.translateModel || '',
      siftModel: conn.siftModel || '',
      refineModel: conn.refineModel || '',
      learnModel: conn.learnModel || '',
    };
    try {
      ui.connTestResults[id] = await client.testModelConnection(payload);
    } catch (err) {
      ui.connTestResults[id] = { ok: false, error: err.message, checks: [] };
    } finally {
      ui.testingConnId = null;
      renderModal();
    }
    return;
  }
  if (act === 'edit-conn') {
    const conn = (ui.modelConfig?.connections || []).find((c) => c.id === id);
    if (conn) initModelDraft(conn);
    ui.deleteArmedConnId = null;
    renderModal();
    document.getElementById('model-conn-form')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  if (act === 'reset-conn-form') {
    initModelDraft(null);
    renderModal();
    return;
  }
  if (act === 'del-conn') {
    if (ui.deleteArmedConnId === id) {
      try {
        ui.modelConfig = await client.deleteModelConnection(id);
        ui.deleteArmedConnId = null;
        delete ui.connTestResults[id];
        if (ui.modelDraft?.id === id) initModelDraft(null);
        renderModal();
        toast('已删除模型连接');
      } catch (err) { toast(err.message); }
    } else {
      ui.deleteArmedConnId = id;
      renderModal();
    }
    return;
  }
  if (act === 'test-conn-draft') {
    const form = document.getElementById('model-conn-form');
    const payload = readModelDraftFromForm(form);
    if (!payload) return;
    ui.modelDraft = {
      ...ui.modelDraft,
      ...payload,
      hasKey: Boolean(ui.modelDraft?.hasKey && payload.id === ui.modelDraft?.id),
    };
    ui.modelTesting = true;
    ui.modelTestResult = null;
    renderModal();
    try {
      ui.modelTestResult = await client.testModelConnection(payload);
    } catch (err) {
      ui.modelTestResult = { ok: false, error: err.message, checks: [] };
    } finally {
      ui.modelTesting = false;
      renderModal();
    }
    return;
  }

  if (act === 'export-state-json') {
    try {
      const out = await client.exportSettingsData();
      downloadTextFile(`nian-backup-${state.day || 'export'}.json`, JSON.stringify(out, null, 2));
      toast('已导出个人数据 JSON（不含任何密钥）');
    } catch (err) {
      toast(err.message);
    }
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  const act = el.dataset.action;

  if (act === 'toggle-step') {
    try {
      const next = await client.setTrialStep(el.dataset.id, Number(el.dataset.idx), el.checked);
      applyServerState(next);
      render();
    } catch (err) {
      el.checked = !el.checked;
      toast(err.message);
    }
    return;
  }

  if (act === 'toggle-reopen-only') {
    ui.recordOnlyReopen = el.checked;
    render();
    return;
  }

  if (act === 'set-push-time') {
    try {
      const res = await client.putSettings({ pushTime: el.value || '08:00' });
      applyServerState(res);
      toast('晨间推送时间已更新');
    } catch (err) { toast(err.message); }
    return;
  }

  if (act === 'conn-provider-change') {
    const form = document.getElementById('model-conn-form');
    const prev = readModelDraftFromForm(form) || {};
    const mode = prev.mode === 'subscription' ? 'subscription' : 'byok';
    const providerId = el.value;
    const providers = ui.modelConfig?.providers || [];
    const prevPresetModels = mode === 'byok' ? (providers.find((p) => p.id === ui.modelDraft?.providerId)?.models || []) : [];
    const preset = mode === 'byok' ? providers.find((p) => p.id === providerId) : null;
    const nextPresetModels = preset?.models || [];
    let nextModel = prev.translateModel || '';
    if (mode === 'byok' && (!nextModel || prevPresetModels.includes(nextModel))) {
      nextModel = nextPresetModels[0] || '';
    }
    ui.modelDraft = {
      ...prev,
      mode,
      providerId,
      baseUrl: mode === 'byok' ? (preset?.baseUrl ?? '') : '',
      translateModel: nextModel,
      customModel: mode === 'byok' && nextPresetModels.length > 0 && Boolean(nextModel) && !nextPresetModels.includes(nextModel),
      hasKey: Boolean(ui.modelDraft?.hasKey && prev.id === ui.modelDraft?.id),
    };
    ui.modelTestResult = null;
    renderModal();
    return;
  }

  if (act === 'conn-model-select') {
    const form = document.getElementById('model-conn-form');
    const prev = readModelDraftFromForm(form) || {};
    const providers = ui.modelConfig?.providers || [];
    const presetModels = providers.find((p) => p.id === prev.providerId)?.models || [];
    const isCustom = el.value === '__custom__';
    ui.modelDraft = {
      ...ui.modelDraft,
      ...prev,
      customModel: isCustom,
      translateModel: isCustom ? (presetModels.includes(prev.translateModel) ? '' : (prev.translateModel || '')) : el.value,
      hasKey: Boolean(ui.modelDraft?.hasKey && prev.id === ui.modelDraft?.id),
    };
    ui.modelTestResult = null;
    renderModal();
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  const act = el.dataset.action;

  if (act === 'ob-note-input') {
    ui.onboarding.note = el.value;
    ui.onboarding._touched = true;
    return;
  }

  if (act === 'wait-search' || act === 'record-search') {
    const idMap = {
      'wait-search': ['waitQuery', 'wait-search-input'],
      'record-search': ['recordQuery', 'record-search-input'],
    };
    const [uiKey, inputId] = idMap[act];
    const pos = el.selectionStart ?? el.value.length;
    ui[uiKey] = el.value;
    render();
    const nextInput = document.getElementById(inputId);
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    }
    return;
  }

  if (act === 'item-search') {
    ui.itemQuery = el.value;
    clearTimeout(itemSearchTimer);
    itemSearchTimer = setTimeout(() => {
      ensureSignalsLoaded(true).then(() => {
        const nextInput = document.getElementById('sig-item-search');
        if (nextInput && document.activeElement !== nextInput) {
          nextInput.focus();
          const len = nextInput.value.length;
          nextInput.setSelectionRange(len, len);
        }
      });
    }, 220);
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target;
  const act = form.dataset.action;
  if (!act) return;
  e.preventDefault();
  const fd = new FormData(form);

  if (act === 'refine-submit') {
    const msg = String(fd.get('msg') || '').trim();
    if (msg) await runRefineTurn(form.dataset.id, { message: msg });
    return;
  }

  if (act === 'submit-drop') {
    const text = String(fd.get('text') || '').trim();
    const dest = fd.get('dest');
    try {
      if (dest === 'wish') {
        const res = await client.addWish({
          title: text.slice(0, 60),
          waitFor: '等待匹配到更低成本的成熟配方',
          readyItems: [],
          missingItems: ['低门槛工具链信号'],
        });
        applyServerState(res);
        toast('已直接种进「跟进 → 在等」');
      } else {
        const next = await client.addDrop(text);
        applyServerState(next);
        toast('小念收下了，明天自动筛选先看这条');
      }
      ui.modal = null;
      render();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'add-trial-note') {
    const note = String(fd.get('note') || '').trim();
    if (!note) return;
    try {
      const res = await client.addTrialNote(form.dataset.id, note, 'progress');
      applyServerState(res);
      render();
      toast('已记下一笔进度');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'add-wait-cond') {
    const waitId = form.dataset.id;
    const w = (ui.followDetail?.kind === 'wait' && ui.followDetail.id === waitId ? ui.followDetail.item : null)
      || (state.follow?.waits || []).find((x) => x.id === waitId);
    const group = String(fd.get('group') || 'missing');
    const text = String(fd.get('text') || '').trim();
    if (!w || !text) return;
    const nextReady = [...(w.readyItems || [])];
    const nextMissing = [...(w.missingItems || [])];
    if (group === 'ready') nextReady.push(text);
    else nextMissing.push(text);
    try {
      const res = await client.editWait(waitId, { readyItems: nextReady, missingItems: nextMissing });
      applyServerState(res);
      if (ui.followDetail?.id === waitId) ui.followDetail.item = res.wait;
      render();
      toast('已补充条件');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'submit-wish') {
    const title = String(fd.get('title') || '').trim();
    const ready = String(fd.get('ready') || '').trim();
    const missing = String(fd.get('missing') || '').trim();
    try {
      const res = await client.addWish({
        title,
        waitFor: missing,
        readyItems: ready ? [ready] : [],
        missingItems: [missing],
      });
      applyServerState(res);
      ui.modal = null;
      render();
      toast('已种下念头，条件齐备叫醒你');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'add-source') {
    const text = String(fd.get('src') || '').trim();
    try {
      const next = await client.addSource(text);
      applyServerState(next);
      render();
      toast('已添加信号源');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'me-chat-send') {
    const msg = String(fd.get('msg') || '').trim();
    if (msg) await advanceMeChat(msg);
    return;
  }

  if (act === 'save-dim-manual') {
    const dimId = form.dataset.dim;
    const about = String(fd.get('about') || '').trim();
    const goals = String(fd.get('goals') || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const summary = String(fd.get('summary') || '').trim();
    try {
      const res = await client.putDimension(dimId, { about, goals, summary });
      applyServerState(res);
      if (ui.modal?.type === 'me-dim-detail') ui.modal.editing = false;
      render();
      toast('已保存修改');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'save-cond-invest') {
    const hoursPerWeek = Math.max(1, Number(fd.get('hours') || 8));
    const budgetPerMonth = Math.max(0, Number(fd.get('budget') || 0));
    try {
      const res = await client.putConditions({ invest: { hoursPerWeek, budgetPerMonth } });
      applyServerState(res);
      ui.modal = null;
      render();
      toast('投入预算已更新');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'add-cond-item') {
    const key = form.dataset.key;
    const val = String(fd.get('val') || '').trim();
    if (!val) return;
    const nextList = [...(state.me?.conditions?.[key] || []), { text: val }];
    try {
      const res = await client.putConditions({ [key]: nextList });
      applyServerState(res);
      render();
      toast('已添加条件');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'ob-step2') {
    ui.onboarding.hours = Math.max(1, Number(fd.get('hours') || 8));
    ui.onboarding.budget = Math.max(0, Number(fd.get('budget') || 0));
    ui.onboarding.haveText = String(fd.get('haveText') || '').trim();
    ui.onboarding.wontText = String(fd.get('wontText') || '').trim();
    ui.onboarding.limitsText = String(fd.get('limitsText') || '').trim();
    ui.onboarding.step = 3;
    ui.onboarding._touched = true;
    render();
    return;
  }

  if (act === 'ob-finish') {
    if (ui.onboarding.submitting) return;
    ui.onboarding.submitting = true;
    const pushTime = String(fd.get('pushTime') || '08:00');
    ui.onboarding.pushTime = pushTime;
    render();

    const splitItems = (txt) => String(txt || '').split(/[；;\n]+/).map((s) => s.trim()).filter(Boolean).map((text) => ({ text }));
    const have = splitItems(ui.onboarding.haveText);
    const wont = splitItems(ui.onboarding.wontText);
    const limits = splitItems(ui.onboarding.limitsText);
    const dimsPicked = ui.onboarding.dims?.length ? ui.onboarding.dims : ['interest'];
    const note = (ui.onboarding.note || '').trim();

    try {
      for (const dimId of dimsPicked) {
        const existing = (state.me?.dimensions || []).find((d) => d.id === dimId);
        const meta = COPY.dimensions.find((d) => d.id === dimId);
        if (!existing?.lit || note) {
          await client.putDimension(dimId, {
            about: existing?.about || note || '完成首次建档，期待从低投入高反馈的小步验证入手。',
            summary: existing?.summary || (note ? note.slice(0, 36) : `${meta?.name || dimId} · 低投入高反馈试水`),
            goals: existing?.goals?.length ? existing.goals : (note ? [note.slice(0, 48)] : []),
          });
        }
      }

      const condPayload = {
        invest: { hoursPerWeek: Number(ui.onboarding.hours || 8), budgetPerMonth: Number(ui.onboarding.budget || 0) },
        ...(have.length ? { have } : {}),
        ...(wont.length ? { wont } : {}),
        ...(limits.length ? { limits } : {}),
      };
      await client.putConditions(condPayload);

      const nextState = await client.putProfile({
        hours: Number(ui.onboarding.hours || 8),
        budget: Number(ui.onboarding.budget || 0),
        pushTime,
        confirmed: true,
      });
      await client.putSettings({ pushTime }).catch(() => {});
      applyServerState(nextState);
      toast('建档完成，欢迎来到小念');

      if (state.llm?.live) {
        client.runPipeline()
          .then((ran) => { applyServerState(ran); render(); })
          .catch(() => {});
      }
    } catch (err) {
      toast(err.message);
    } finally {
      ui.onboarding.submitting = false;
      render();
    }
    return;
  }

  if (act === 'save-conn') {
    const payload = readModelDraftFromForm(form);
    if (!payload) return;
    try {
      const res = await client.saveModelConnection(payload);
      ui.modelConfig = res;
      if (payload.id) delete ui.connTestResults[payload.id];
      applyServerState(res);
      initModelDraft(null);
      renderModal();
      toast('连接已保存（密钥只写不读，凭据已隔离）');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'save-push-settings') {
    const patch = { pushTime: String(fd.get('pushTime') || '08:00') };
    const sc = String(fd.get('serverchanKey') || '').trim();
    const wc = String(fd.get('wecomWebhook') || '').trim();
    if (sc) patch.serverchanKey = sc;
    if (wc) patch.wecomWebhook = wc;
    try {
      const res = await client.putSettings(patch);
      applyServerState(res);
      renderModal();
      toast('推送设置已保存');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'auth-login') {
    if (ui.auth.submitting) return;
    const username = String(fd.get('username') || '').trim();
    const password = String(fd.get('password') || '');
    const remember = fd.get('remember') !== null;
    ui.auth.draftUsername = username;
    ui.auth.submitting = true;
    ui.auth.error = '';
    render();
    try {
      const authProof = ui.auth.authProofRequired ? await completeAuthProof('login') : undefined;
      const res = await client.authLogin({ username, password, remember, authProof });
      await completeAuthSignIn(res);
    } catch (err) {
      ui.auth.error = err.message;
    } finally {
      ui.auth.submitting = false;
      render();
    }
    return;
  }

  if (act === 'auth-register') {
    if (ui.auth.submitting) return;
    const username = String(fd.get('username') || '').trim();
    const displayName = String(fd.get('displayName') || '').trim();
    const password = String(fd.get('password') || '');
    ui.auth.draftUsername = username;
    ui.auth.draftDisplayName = displayName;
    ui.auth.submitting = true;
    ui.auth.error = '';
    render();
    try {
      const authProof = ui.auth.authProofRequired ? await completeAuthProof('register') : undefined;
      const res = await client.authRegister({
        username,
        ...(displayName ? { displayName } : {}),
        password,
        authProof,
      });
      await completeAuthSignIn(res);
      toast('注册成功，欢迎来到 Nian');
    } catch (err) {
      ui.auth.error = err.message;
    } finally {
      ui.auth.submitting = false;
      render();
    }
    return;
  }

  if (act === 'update-account-name') {
    const displayName = String(fd.get('displayName') || '').trim();
    if (!displayName) return;
    try {
      const res = await client.updateAuthMe({ displayName });
      if (res.user) ui.auth.user = res.user;
      renderNav();
      renderModal();
      toast('显示名称已更新');
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  if (act === 'change-account-password') {
    const currentPassword = String(fd.get('currentPassword') || '');
    const newPassword = String(fd.get('newPassword') || '');
    const confirmPassword = String(fd.get('confirmPassword') || '');
    if (newPassword !== confirmPassword) {
      toast('两次输入的新密码不一致');
      return;
    }
    try {
      const res = await client.changePassword({ currentPassword, newPassword });
      form.reset();
      await ensureAccountLoaded();
      toast(res.revokedOthers ? `密码已更新，已下线 ${res.revokedOthers} 台其他设备` : '密码已更新');
    } catch (err) {
      toast(err.message);
    }
    return;
  }


});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (ui.modal) {
      ui.modal = null;
      ui.deleteArmedConnId = null;
      renderModal();
      return;
    }
    if (ui.route === 'me' && ui.meChat) {
      ui.meChat = null;
      render();
      return;
    }
    if (ui.route === 'today' && ui.todayRefineId) {
      ui.todayRefineId = null;
      render();
    }
    return;
  }
  if (ui.route === 'today' && state.profileReady && !ui.modal && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const activeEl = document.activeElement;
    const isTyping = activeEl && (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName) || activeEl.isContentEditable);
    if (!isTyping && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      stepTodaySlide(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[role="button"][data-action]')) {
    if (e.key === ' ') e.preventDefault();
    e.target.click();
  }
});

let touchStartX = 0;
let touchStartY = 0;
const viewStage = document.getElementById('view');
if (viewStage) {
  viewStage.addEventListener('touchstart', (e) => {
    if (ui.route !== 'today' || !state.profileReady || ui.modal || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  viewStage.addEventListener('touchend', (e) => {
    if (ui.route !== 'today' || !state.profileReady || ui.modal || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      stepTodaySlide(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
}

let lastIsMobileLayout = window.innerWidth <= 820;
window.addEventListener('resize', () => {
  const isMobile = window.innerWidth <= 820;
  if (isMobile !== lastIsMobileLayout) {
    lastIsMobileLayout = isMobile;
    if (ui.route === 'follow' && ui.followTab === 'ledger') {
      ui.albumPage = 0;
      render();
      return;
    }
  }
  syncOverlayScrollLock();
});

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.settings?.theme === 'system') applyTheme();
  });
}

window.addEventListener('hashchange', syncRouteFromHash);

async function completeAuthSignIn(authRes) {
  const targetHash = ui.intendedHash || '#/today';
  const initial = await client.getState();
  resetSessionViewState();
  ui.intendedHash = null;
  Object.assign(ui.auth, {
    checked: true,
    authenticated: true,
    user: authRes?.user || ui.auth.user,
    error: '',
    submitting: false,
    draftUsername: '',
    draftDisplayName: '',
  });
  applyServerState(initial);
  if (location.hash !== targetHash) {
    history.replaceState?.(null, '', targetHash);
  }
  const h = (targetHash || '#/today').replace(/^#\//, '').split('?')[0];
  ui.route = ['today', 'follow', 'signals', 'me'].includes(h) ? h : 'today';
  if (ui.route === 'signals') await ensureSignalsLoaded(true);
}

async function completeAuthProof(action) {
  const { id, challenge } = await client.getAuthChallenge(action);
  const worker = new Worker('/auth-proof-worker.js', { type: 'module' });
  const error = () => new Error('安全验证未完成，请重试');
  let timer;
  try {
    const solution = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(error()), 40_000);
      worker.onmessage = ({ data }) => data ? resolve(data) : reject(error());
      worker.onerror = () => reject(error());
      worker.postMessage(challenge);
    });
    return { id, solution };
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

async function handleUnauthorized(message = '登录已失效，请重新登录', refreshStatus = true) {
  if (handlingUnauthorized) return;
  handlingUnauthorized = true;
  try {
    const currentHash = location.hash;
    if (currentHash && !['#/login', '#/register'].includes(currentHash)) {
      ui.intendedHash = currentHash;
    }
    resetSessionViewState();
    ui.auth.authenticated = false;
    ui.auth.user = null;
    ui.auth.error = message;
    ui.auth.submitting = false;
    if (refreshStatus) {
      try {
        const status = await client.getAuthStatus();
        Object.assign(ui.auth, {
          checked: true,
          authenticated: Boolean(status.authenticated),
          allowRemote: Boolean(status.allowRemote),
          registrationOpen: status.registrationOpen !== false,
          authProofRequired: status.authProofRequired === true,
          user: status.user || null,
          mode: 'login',
        });
      } catch {
        ui.auth.checked = true;
        ui.auth.mode = 'login';
      }
    } else {
      ui.auth.checked = true;
      ui.auth.mode = 'login';
    }
    if (!ui.auth.authenticated && !['#/login', '#/register'].includes(location.hash)) {
      history.replaceState?.(null, '', '#/login');
    }
    render();
  } finally {
    handlingUnauthorized = false;
  }
}

async function boot() {
  setUnauthorizedHandler((msg) => {
    handleUnauthorized(msg || '登录已失效，请重新登录', true);
  });
  render();
  try {
    const status = await client.getAuthStatus();
    Object.assign(ui.auth, {
      checked: true,
      authenticated: Boolean(status.authenticated),
      allowRemote: Boolean(status.allowRemote),
      registrationOpen: status.registrationOpen !== false,
      authProofRequired: status.authProofRequired === true,
      user: status.user || null,
    });
    if (!ui.auth.authenticated) {
      const h = (location.hash || '').replace(/^#\//, '');
      if (h && !['login', 'register'].includes(h)) ui.intendedHash = location.hash;
      ui.auth.mode = h === 'register' ? 'register' : 'login';
      if (!['#/login', '#/register'].includes(location.hash)) {
        history.replaceState?.(null, '', '#/login');
      }
      render();
      return;
    }
    const initial = await client.getState();
    applyServerState(initial);
    syncRouteFromHash();
  } catch (err) {
    ui.auth.checked = true;
    ui.auth.authenticated = false;
    ui.auth.error = err.message || '连接本机服务失败，请刷新重试';
    render();
  }
}

boot();
