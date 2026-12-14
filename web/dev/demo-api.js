// 演示模式的请求层：全部在内存里完成，不连后端。
// 地址参数（都要和 ?demo=1 一起用）：
//   &onboarding=1      没建档，走三步首次建档
//   &onboarding=hours  只差投入时间，走补全页
//   &auth=1            未登录，显示登录屏（任意账号密码都能登录；&auth=register 打开注册）
// 获取模型列表时 Key 含 bad / money / down 分别演示 Key 不对、余额不足、连不上。
// 主要读写接口都有最小的内存实现；没实现的写操作提示「演示模式不会提交」。
import { ApiError, setTransport } from '../core/api.js';
import { COPY } from '../copy.js';
import { buildPromptMarkdown, slugifyFilename } from '../share-card.js';
import { createDemoFixtures, DEMO_MODELS } from './fixtures.js';

const clone = (v) => structuredClone(v);
const demoFailure = (code, title, tip) => ({ ok: false, code, title, tip });
const invalidKey = demoFailure('invalid_key', 'Key 不对', '检查是否复制完整、是不是这家服务商的 Key');
const badEndpoint = demoFailure('bad_endpoint', '接口地址不对，或服务暂时不可用', '核对接口地址');

/** 按地址参数调整演示数据的起始状态。 */
export function demoOptions(search = globalThis.location?.search || '') {
  const q = new URLSearchParams(search);
  return { onboarding: q.get('onboarding') || '', auth: q.get('auth') || '' };
}

function applyOptions(db, { onboarding, auth }) {
  if (onboarding === 'hours') {
    Object.assign(db.state, { profileReady: false, profileMissing: ['hours'] });
    db.state.profile = { ...db.state.profile, hours: 0, goals: ['做出第一个有人付费的 AI 小工具'], confirmed: false };
    db.state.me.conditions.invest.hoursPerWeek = 0;
  } else if (onboarding) {
    Object.assign(db.state, { profileReady: false, profileMissing: ['direction', 'hours'] });
    db.state.profile = { ...db.state.profile, confirmed: false };
  }
  db.signedIn = !auth;
}

const REFINE_REPLIES = {
  cut_4h: { reply: '砍掉了录屏剪辑，只留一次能跑通的最小演示。', patch: { cost: '1 个周末下午（约 3h）· ¥0', test: { pass: '3 小时内跑通一次，并录下 30 秒片段' } } },
  shift_angle: { reply: '换个切口：先做给同事看的内部演示，再决定要不要公开。', patch: { yours: '先在团队周会上做 5 分钟现场演示，收集 3 条反馈，再决定要不要做成公开作品。' } },
  critique: { reply: '冷水：最容易卡在第一步的环境搭建，留出 1 小时缓冲。', patch: { test: { stop: '环境搭建超过 1 小时还没跑通，就改用现成模板' } } },
  retool: { reply: '按你手头的工具重配：只用已经订阅的模型和本地脚本。', patch: { cost: '1 个晚上 · ¥0（只用现有订阅）' } },
};

export function createDemoBackend(options = demoOptions()) {
  const db = createDemoFixtures();
  applyOptions(db, options);
  const state = () => clone(db.state);
  const stamp = () => new Date().toISOString();
  const demoSource = (over) => ({
    id: '', kind: 'rss', name: '', desc: '', on: true, builtin: false, runnable: true, scanned: 0, picked: 0, ratio: null,
    lastSuccessAt: null, lastErrorAt: null, consecutiveFailures: 0, error: null, websiteUrl: '', ...over,
  });
  const refreshSources = () => { db.state.signals.sources = db.state.sources; };
  // 信源 v3：演示账号是站长，看得到审核；X 桥正常。
  db.state.sourcesView ??= {
    canManage: true, bridges: { x: { via: 'fxtwitter', ok: true, since: null, error: '' } },
    requests: { pending: 3, mine: [], review: [
      { id: 'demo-req-1', who: '小李', at: new Date(Date.now() - 2 * 3600000).toISOString(), raw: 'https://x.com/swyx', why: '常写 AI 工程实践，和做东西最相关', kind: 'x-account', name: '@swyx', status: 'pending', inPool: false,
        preview: { lines: [{ tone: 'ok', text: 'fxtwitter 试抓：20 条，前一天和当天的原帖 5 条' }, { tone: 'muted', text: '去掉转发 7、回复 6、更早的 2' }, { tone: 'muted', text: '最新一条：「AI Engineer 的新定义……」（3 小时前）' }] } },
      { id: 'demo-req-2', who: '阿青', at: new Date(Date.now() - 5 * 3600000).toISOString(), raw: '@karpathy', why: '', kind: 'x-account', name: '@karpathy', status: 'pending', inPool: true,
        preview: { lines: [{ tone: 'ok', text: '已在公共池，6 个人开着' }] } },
      { id: 'demo-req-3', who: '小李', at: new Date(Date.now() - 26 * 3600000).toISOString(), raw: '数字生命卡兹克', why: '国内讲 AI 工具最勤快的号', kind: 'wechat-mp', name: '数字生命卡兹克', status: 'pending', inPool: false,
        preview: { lines: [{ tone: 'bad', text: '不在 Wechat2RSS 目录里，暂时订不了' }, { tone: 'muted', text: '单篇文章仍然可以「丢给小念」读全文' }] } },
      { id: 'demo-req-0', who: '阿青', at: new Date(Date.now() - 3 * 86400000).toISOString(), raw: '@simonw', why: '常发 LLM 小工具的实测', kind: 'x-account', name: '@simonw', status: 'approved', inPool: true, preview: { lines: [] } },
    ] },
    catalog: { total: 14, enabled: 2, syncedAt: stamp() },
    // 今早这一轮：抓到 → 去重后 → 筛进变化 → 卡
    round: { day: db.state.day, at: db.state.run?.finishedAt || stamp(), fetched: 1872, deduped: 1204, shifts: 86, cards: 4 },
  };
  const demoCatalog = [['机器之心', 'AI', true], ['量子位', 'AI', true], ['新智元', 'AI', true], ['极客公园', '科技', true], ['PaperWeekly', 'AI', true], ['AI科技评论', 'AI', true],
    ['甲子光年', '科技', true], ['InfoQ', '开发', true], ['阿里云开发者', '开发', false], ['美团技术团队', '开发', false], ['思想花火', '安全', false], ['吾爱破解论坛', '安全', false], ['FreeBuf', '安全', false], ['安全客', '安全', false]];
  const catalogList = () => {
    const on = new Set(db.state.sources.filter((x) => x.kind === 'wechat-mp').map((x) => x.name));
    return { syncedAt: stamp(), total: demoCatalog.length, enabled: on.size, items: demoCatalog.map(([name, category, related]) => ({ name, category, related, enabled: on.has(name), sourceId: null })) };
  };
  const findSource = (id) => db.state.sources.find((s) => s.id === id);
  // 演示「丢给小念」读链接：知乎等登录墙读不到、X 单帖、B 站只有简介，其余按公众号全文。
  const demoRead = (url) => {
    const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
    if (/zhihu|xiaohongshu|douyin|weibo/.test(host)) {
      return { url, title: '知乎：如何评价最近的小模型评测？', quality: 'wall', chars: 0, images: 0, reader: '通用正文', site: '知乎', text: '',
        why: '知乎要登录才能看正文，服务器读不到。', fix: '把正文粘到下面，照样会进明早的筛选。',
        steps: [{ tone: 'ok', text: '认出：知乎问答' }, { tone: 'bad', text: '要登录才能看：返回登录页' }], sub: null };
    }
    if (/x\.com|twitter\.com/.test(host)) {
      return { url, title: '@karpathy：关于 vibe coding 的一点补充', author: 'Andrej Karpathy', publishedAt: stamp(), quality: 'full', chars: 612, images: 1, reader: 'fxtwitter', site: 'X',
        text: '演示：这是一条 X 长帖的全文。真实环境里经 fxtwitter 读取，引用和配图说明一起存下。'.repeat(4),
        steps: [{ tone: 'ok', text: '认出：X 单帖' }, { tone: 'ok', text: 'fxtwitter：读到全文 612 字 · 1 张配图' }],
        sub: { kind: 'x-account', name: '@karpathy', inPool: true, inCatalog: false, sourceId: 'src-x-karpathy' } };
    }
    if (/bilibili/.test(host)) {
      return { url, title: '一个人做独立游戏的第 100 天', author: 'B 站 UP 主', publishedAt: stamp(), quality: 'partial', chars: 320, images: 0, reader: 'B 站公开接口', site: 'B 站',
        text: '演示：B 站视频只能拿到标题、简介和标签。', why: '视频只读到了标题、简介和标签。', fix: '字幕版下一期支持；想让小念看得更准，可以把要点写进左边。',
        steps: [{ tone: 'ok', text: '认出：B 站视频' }, { tone: 'bad', text: '只拿到简介和标签，没有字幕' }], sub: null };
    }
    return { url, title: 'Agent 记忆的三种做法，以及我们踩过的坑', author: '公众号：机器之心', publishedAt: stamp(), quality: 'full', chars: 5956, images: 13,
      reader: '公众号正文', site: '微信公众号', text: '演示：真实环境里，站长贴的链接会当场读全文，并把读取过程、读到多少字一起摆在这里。\n'.repeat(10),
      steps: [{ tone: 'ok', text: '认出：公众号文章' }, { tone: 'ok', text: '公众号正文读取器：读到全文 5,956 字 · 13 张配图' }],
      sub: { kind: 'wechat-mp', name: '机器之心', inPool: true, inCatalog: true, sourceId: 'src-wx-jqzx' } };
  };
  const config = () => clone(db.modelConfig);
  const listOf = (q, all) => all.filter((x) => !q.kind || x.kind === q.kind);

  const today = () => db.state.day;
  const shortDay = () => today().slice(5);
  const follow = () => db.state.follow;
  const findTrial = (id) => follow().trials.find((t) => t.id === id);

  function exportOf(kind, id) {
    const trial = kind === 'trial' ? findTrial(id) : null;
    const card = trial
      ? { id: trial.id, serial: trial.serial || '#NIAN-TRIAL', title: trial.title, goal: trial.goal, recipe: { tools: [] }, test: { steps: trial.steps.map((s) => s.t), pass: trial.pass, stop: trial.stop } }
      : db.state.today.cards.find((c) => c.id === id);
    if (!card) throw new ApiError('没有这张卡', { status: 404 });
    return { filename: slugifyFilename(card.title, card.serial), title: card.title, markdown: buildPromptMarkdown(card) };
  }

  function addRecord(rec) {
    follow().records.unshift({ cardId: '', kind: 'try', evidenceUrl: '', canReopen: false, reopened: false, ...rec });
  }

  function settle(id, r, impact) {
    const t = findTrial(id);
    if (!t) throw new ApiError('没有这件在试的事', { status: 404 });
    if (r === 'extend') {
      t.total += 3;
      t.due = false;
      return;
    }
    follow().trials = follow().trials.filter((x) => x.id !== id);
    if (r === 'go') {
      const n = follow().works.length + 1;
      follow().works.unshift({ id, ledgerId: id, cardId: '', serial: `#${String(n).padStart(2, '0')}`, title: t.title, date: shortDay(), impact: impact || '已跑通最小验证', svgIcon: '' });
      follow().stats.worksCount += 1;
      addRecord({ id, title: t.title, date: shortDay(), outcome: impact || '已跑通最小验证', tag: '试过，成了' });
    } else {
      addRecord({ id, title: t.title, date: shortDay(), outcome: '及时止损，省下后续投入', tag: '试过，停了' });
    }
  }

  const findCard = (id) => db.state.today.cards.find((c) => c.id === id) || db.state.today.backlogCards.find((c) => c.id === id);
  const refineSessions = new Map();

  function todayRoutes() {
    return [
      ['POST', /^\/api\/cards\/([\w-]+)\/undo$/, ([id]) => {
        const card = findCard(id);
        if (card) Object.assign(card, { decision: null, reason: '' });
        follow().trials = follow().trials.filter((t) => t.id !== id);
        return state();
      }],
      ['POST', /^\/api\/cards\/([\w-]+)\/reason$/, ([id], b) => {
        const card = findCard(id);
        if (card) {
          card.reason = String(b.reason || '');
          if (card.decision) card.decision.reason = card.reason;
        }
        return state();
      }],
      ['POST', /^\/api\/cards\/([\w-]+)\/refine$/, ([id], b) => {
        const card = findCard(id);
        if (!card) throw new ApiError('没有这张卡', { status: 404 });
        const session = refineSessions.get(id) || { messages: [], round: 0, draftPatch: null };
        const preset = REFINE_REPLIES[b.preset];
        const ask = b.message ? String(b.message) : COPY.refineCapsules.find((c) => c.key === b.preset)?.label || b.preset;
        const reply = preset?.reply || `好，按“${b.message}”调整：步骤压到 3 步以内，先做最小可演示的版本。`;
        const patchPart = preset?.patch || { yours: `${card.yours.slice(0, 40)}……（按你的要求：${String(b.message || '').slice(0, 24)}）` };
        session.messages.push({ role: 'user', content: ask }, { role: 'assistant', content: reply });
        session.round += 1;
        const prev = session.draftPatch || {};
        session.draftPatch = { ...prev, ...patchPart, test: { ...prev.test, ...patchPart.test } };
        refineSessions.set(id, session);
        card.draftPatch = clone(session.draftPatch);
        return { reply, ...clone(session), card: clone(card) };
      }],
      ['POST', /^\/api\/cards\/([\w-]+)\/forge$/, ([id], b) => {
        const card = findCard(id);
        if (!card) throw new ApiError('没有这张卡', { status: 404 });
        const p = b.applyPatch ? card.draftPatch || {} : {};
        Object.assign(card, {
          tier: 'blueprint',
          serial: `#NIAN-${String(Date.now()).slice(-4)}`,
          blueprint: {
            coreBet: p.yours || card.yours,
            steps: p.test?.steps || card.test?.steps || [],
            passLine: p.test?.pass || card.test?.pass || '',
            stopLine: p.test?.stop || card.test?.stop || '',
          },
          cost: p.cost || card.cost,
        });
        return { card: clone(card), state: state() };
      }],
      ['PUT', /^\/api\/profile$/, (_m, b) => {
        db.state.profile = { ...db.state.profile, ...b, confirmed: true };
        Object.assign(db.state, { profileReady: true, profileMissing: [] });
        if (b.pushTime) db.state.settings.pushTime = b.pushTime;
        return state();
      }],
      ['POST', /^\/api\/run$/, () => {
        db.state.run = { ...db.state.run, stage: 'done', finishedAt: stamp() };
        return state();
      }],
    ];
  }

  function followRoutes() {
    return [
      ['POST', /^\/api\/cards\/([\w-]+)\/decide$/, ([id], b) => {
        const card = findCard(id);
        if (card) card.decision = { v: b.v, reason: '', at: stamp() };
        if (card && b.v === 'try' && !findTrial(id)) {
          follow().trials.push({
            id, goal: card.goal || '', title: card.title, tier: 'raw', serial: null, weeklyHours: 2, day: 1, total: card.test?.days || 7, cardId: id, due: false,
            steps: (card.test?.steps || []).map((t) => ({ t, done: false })), pass: card.test?.pass || '', stop: card.test?.stop || '', notes: [],
          });
        }
        return state();
      }],
      ['GET', /^\/api\/follow\/items\/([^/]+)\/([^/]+)$/, ([kind, id]) => {
        const f = follow();
        const item = kind === 'trial' ? findTrial(id) : kind === 'wait' ? f.waits.find((w) => w.id === id) : f.records.find((r) => r.id === id);
        if (!item) throw new ApiError('没有这条记录', { status: 404 });
        return { kind, item, cardSnapshot: db.snapshots[`${kind}:${id}`] || null };
      }],
      ['GET', /^\/api\/follow\/export\/([^/]+)\/([^/]+)$/, ([kind, id]) => exportOf(kind, id)],
      ['POST', /^\/api\/follow\/export\/([^/]+)\/([^/]+)\/launch$/, () => ({ ok: true, state: state() })],
      ['POST', /^\/api\/trials\/([\w-]+)\/step$/, ([id], b) => {
        const t = findTrial(id);
        if (t?.steps[b.i]) t.steps[b.i].done = Boolean(b.done);
        return state();
      }],
      ['POST', /^\/api\/trials\/([\w-]+)\/note$/, ([id], b) => {
        const t = findTrial(id);
        if (!t) throw new ApiError('没有这件在试的事', { status: 404 });
        t.notes.unshift({ id: `n-${Date.now()}`, at: shortDay(), kind: b.kind === 'blocker' ? 'blocker' : 'progress', text: String(b.text || '') });
        return { trial: t, state: state() };
      }],
      ['POST', /^\/api\/trials\/([\w-]+)\/result$/, ([id], b) => { settle(id, b.r, b.impact); return state(); }],
      ['POST', /^\/api\/waits\/wish$/, (_m, b) => {
        const wait = {
          id: `wait-${Date.now()}`, origin: 'wish', title: b.title, waitFor: b.waitFor, sinceDays: 0, lastChecked: '',
          readyItems: b.readyItems || [], missingItems: b.missingItems || [], cardId: '', status: 'waiting', hit: false,
        };
        follow().waits.unshift(wait);
        return { wait, state: state() };
      }],
      ['PUT', /^\/api\/waits\/([\w-]+)$/, ([id], b) => {
        const wait = follow().waits.find((w) => w.id === id);
        if (!wait) throw new ApiError('没有这件在等的事', { status: 404 });
        wait.readyItems = b.readyItems || [];
        wait.missingItems = b.missingItems || [];
        return { wait, state: state() };
      }],
      ['POST', /^\/api\/waits\/([\w-]+)\/drop$/, ([id]) => { follow().waits = follow().waits.filter((w) => w.id !== id); return state(); }],
      ['POST', /^\/api\/ledger\/([\w-]+)\/reopen$/, ([id]) => {
        const rec = follow().records.find((r) => r.id === id);
        if (rec) {
          rec.reopened = true;
          rec.canReopen = false;
          follow().trials.push({
            id: `trial-${id}`, goal: '捡回来的事', title: rec.title, tier: 'raw', serial: null, weeklyHours: 2, day: 1, total: 7, cardId: '', due: false,
            steps: [{ t: '按新做法跑通最小验证', done: false }], pass: '拿到可观察的真实反馈', stop: '超过预计投入仍卡死即停手', notes: [],
          });
        }
        return state();
      }],
      ['POST', /^\/api\/drops$/, (_m, b) => {
        const text = String(b.text || '');
        const id = `dr-${Date.now()}`;
        const wish = b.dest === 'wish';
        if (wish) follow().waits.unshift({ id: `wait-${Date.now()}`, origin: 'wish', title: text.slice(0, 60), waitFor: '等待匹配到更低成本的成熟配方', sinceDays: 0, lastChecked: '', readyItems: [], missingItems: [], cardId: '', status: 'waiting', hit: false });
        else follow().drops.unshift({ id, text, status: 'new', createdAt: '刚刚' });
        const url = text.match(/https?:\/\/\S+/)?.[0];
        const read = url ? demoRead(url) : null;
        db.state.drops = [{ id, text, status: wish ? '已放进「在等」。' : 'new', dest: wish ? 'wish' : 'daily', at: stamp(), title: read?.title || null, quality: read ? read.quality : null, chars: read?.chars ?? null }, ...(db.state.drops || [])].slice(0, 20);
        return state();
      }],
    ];
  }

  // 「我」的演示：记忆（念头、事实、修订）全在内存里改；对话是写死的两轮，第二轮出草稿。
  const mem = () => db.state.me.memory;
  const meState = () => ({ state: state() });
  const meSessions = new Map();
  let memSeq = 100;
  const nextId = (p) => `${p}${++memSeq}`;
  const findIn = (type, id) => {
    const list = type === 'intents' ? mem().intents : mem().facts;
    const row = list.find((x) => x.id === id);
    if (!row) throw new ApiError('没有这条记忆', { status: 404 });
    return row;
  };
  const undoLog = new Map();
  function revise(summary, undo) {
    const id = nextId('r');
    mem().revisions.unshift({ id, summary, sourceType: 'said', createdAt: stamp(), undoable: Boolean(undo) });
    mem().revisions = mem().revisions.slice(0, 20);
    if (undo) undoLog.set(id, undo);
  }
  const quoteOf = (t) => `「${String(t).slice(0, 20)}」`;
  const dirLabel = (id) => ({ works: '作品与副业', career: '本职破局', tools: '效率与工具', learn: '学新本事', far: '远一点的念头' })[id] || '';
  const OPEN = {
    works: ['你想自己做出点什么？哪怕还只是个念头。', ['有个产品想法', '想多一份收入', '还没想好']],
    career: ['工作里有什么事，你觉得用 AI 能做得完全不一样？', ['有件重复的活', '想做个新项目', '想换个方向']],
    tools: ['最近哪件事最耗你时间或精力？', ['写东西', '开会和沟通', '找信息']],
    learn: ['有没有一项本事，你觉得补上了能做成更大的事？', ['写代码', '做设计', '做增长']],
    far: ['有没有一件你想做、但觉得现在还做不到的事？', ['技术还不够', '没时间没钱', '说不清']],
  };

  function meReply(session) {
    const mine = session.messages.filter((m) => m.role === 'user').map((m) => m.content);
    session.round += 1;
    if (session.round === 1) {
      session.messages.push({ id: `m${Date.now()}`, role: 'assistant', content: '明白。这件事你是想现在就推进，还是先看看、有变化再说？' });
      session.ask = '意愿';
      session.options = ['现在就想推进', '先看看'];
      return;
    }
    finishDraft(session, mine);
  }

  function finishDraft(session, mine = session.messages.filter((m) => m.role === 'user').map((m) => m.content)) {
    if (!mine.length) { session.status = 'cancelled'; return; }
    const watch = mine.some((t) => t.includes('先看看'));
    const text = mine.find((t) => !['现在就想推进', '先看看'].includes(t)) || mine[0];
    session.messages.push({ id: `m${Date.now()}`, role: 'assistant', content: '我整理了一下，你看看对不对。' });
    session.ask = '';
    session.options = [];
    session.draft = [
      { row: 0, id: 'n1', kind: 'intent', field: '念头', label: '新念头', value: text.slice(0, 60) },
      { row: 1, id: 'n1', kind: 'intent', field: '意愿', label: '意愿', value: watch ? '先看看' : '想推进' },
      ...(session.direction ? [{ row: 2, id: 'n1', kind: 'intent', field: '标签', label: '方向', value: dirLabel(session.direction) }] : []),
    ];
  }

  function meRoutes() {
    return [
      ['POST', /^\/api\/me\/intents$/, (_m, b) => {
        const row = { id: nextId('i'), text: String(b.text || '').trim(), mode: b.mode || 'pursue', priority: 0, completed: false, state: 'active', stage: null,
          audience: null, blocker: null, success: null, waitingFor: null, tags: b.tags || [], sourceType: 'said', updatedAt: stamp(), lenses: [], progress: null };
        if (!row.text) throw new ApiError('写一句想让小念盯的事', { status: 400 });
        mem().intents.push(row);
        revise(`记下${quoteOf(row.text)}`, () => { mem().intents = mem().intents.filter((x) => x.id !== row.id); });
        return meState();
      }],
      ['PATCH', /^\/api\/me\/intents\/([\w-]+)$/, ([id], b) => {
        const row = findIn('intents', id);
        const before = clone(row);
        Object.assign(row, b, { updatedAt: stamp() });
        if (b.priority === 1) for (const x of mem().intents) if (x.id !== id) x.priority = 0;
        revise(`改了${quoteOf(row.text)}`, () => Object.assign(row, before));
        return meState();
      }],
      ['POST', /^\/api\/me\/intents\/([\w-]+)\/lenses\/remove$/, ([id], b) => {
        const row = findIn('intents', id);
        row.lenses = (row.lenses || []).filter((l) => l.text !== b.text);
        return meState();
      }],
      ['POST', /^\/api\/me\/facts$/, (_m, b) => {
        const row = { id: nextId('f'), kind: b.kind, text: String(b.text || '').trim(), strength: b.kind === 'preference' ? 'soft' : 'hard', intentId: b.intentId || null,
          validUntil: b.validUntil || null, sourceType: 'said', state: 'active' };
        if (!row.text) throw new ApiError('写点什么', { status: 400 });
        mem().facts.push(row);
        revise(`记下${quoteOf(row.text)}`, () => { mem().facts = mem().facts.filter((x) => x.id !== row.id); });
        return meState();
      }],
      ['PATCH', /^\/api\/me\/facts\/([\w-]+)$/, ([id], b) => {
        const row = findIn('facts', id);
        const before = clone(row);
        Object.assign(row, b);
        if (b.kind) row.strength = b.kind === 'preference' ? 'soft' : 'hard';
        revise(`改了${quoteOf(row.text)}`, () => Object.assign(row, before));
        return meState();
      }],
      ['POST', /^\/api\/me\/(intents|facts)\/([\w-]+)\/retire$/, ([type, id]) => {
        const row = findIn(type, id);
        row.state = 'retired';
        revise(`收起${quoteOf(row.text)}`, () => { row.state = 'active'; });
        return meState();
      }],
      ['POST', /^\/api\/me\/(intents|facts)\/([\w-]+)\/forget$/, ([type, id]) => {
        findIn(type, id);
        if (type === 'intents') {
          mem().intents = mem().intents.filter((x) => x.id !== id);
          mem().facts = mem().facts.filter((x) => x.intentId !== id);
        } else mem().facts = mem().facts.filter((x) => x.id !== id);
        return meState();
      }],
      ['POST', /^\/api\/me\/revisions\/([\w-]+)\/undo$/, ([id]) => {
        const r = mem().revisions.find((x) => x.id === id);
        if (!r?.undoable) throw new ApiError('这一步撤销不了', { status: 409 });
        undoLog.get(id)?.();
        r.undoable = false;
        r.summary = `已撤销：${r.summary}`;
        return meState();
      }],
      ['POST', /^\/api\/me\/portrait$/, () => {
        db.state.me.portrait = { ...db.state.me.portrait, writtenAt: stamp(), stale: false };
        return meState();
      }],
      ['POST', /^\/api\/me\/import$/, (_m, b) => {
        const session = { id: `ms-${Date.now()}`, scene: 'import', direction: null, status: 'open', round: 2, ask: '', options: [], messages: [], draft: [] };
        const lines = String(b.text || '').split(/[\n。]/).map((x) => x.trim()).filter(Boolean).slice(0, 3);
        session.draft = lines.map((value, row) => ({ row, id: `n${row}`, kind: 'fact', field: '背景', label: '背景', value: value.slice(0, 60) }));
        meSessions.set(session.id, session);
        return { session: clone(session), ...meState() };
      }],
      ['PUT', /^\/api\/me\/conditions$/, (_m, b) => {
        const c = db.state.me.conditions;
        if (b.invest) {
          c.invest = { ...c.invest, ...b.invest };
          if (b.invest.days) c.invest.hoursPerWeek = Math.round(b.invest.days.reduce((x, y) => x + y, 0) * 10) / 10;
          else if (b.invest.hoursPerWeek !== undefined) delete c.invest.days;
        }
        for (const key of ['have', 'wont', 'limits']) {
          if (!b[key]) continue;
          const prior = new Map(c[key].map((x) => [x.text, x]));
          c[key] = b[key].map((x) => ({ ...(key === 'wont' ? { blocked: prior.get(x.text)?.blocked ?? 0 } : {}), ...x }));
        }
        return state();
      }],
      ['POST', /^\/api\/me\/dialog$/, (_m, b) => {
        let session = b.sessionId && meSessions.get(b.sessionId);
        if (!session) {
          const [opening, options] = OPEN[b.direction] || ['最近在琢磨什么？想做成的、想先看看的都行。', ['有件想做成的事', '有个想留意的方向']];
          session = { id: `ms-${Date.now()}`, scene: b.scene || 'me', direction: b.direction || null, status: 'open', round: 0, ask: '', options, draft: [],
            messages: [{ id: `m${Date.now()}`, role: 'assistant', content: opening }] };
          meSessions.set(session.id, session);
        }
        if (b.message) {
          session.messages.push({ id: `m${Date.now()}u`, role: 'user', content: String(b.message) });
          meReply(session);
        }
        return { session: clone(session), ...meState() };
      }],
      ['POST', /^\/api\/me\/dialog\/finish$/, (_m, b) => {
        const session = meSessions.get(b.sessionId);
        if (session && !session.draft.length) finishDraft(session);
        return { session: clone(session || null), ...meState() };
      }],
      ['POST', /^\/api\/me\/dialog\/cancel$/, (_m, b) => {
        const session = meSessions.get(b.sessionId);
        if (session) Object.assign(session, { status: 'cancelled', draft: [] });
        return { session: clone(session || null), ...meState() };
      }],
      ['POST', /^\/api\/me\/dialog\/commit$/, (_m, b) => {
        const session = meSessions.get(b.sessionId);
        if (!session?.draft?.length) throw new ApiError('还没有可写入的内容', { status: 400 });
        const accepted = session.draft.filter((r) => (b.accept || []).includes(r.row)).map((r) => ({ ...r, value: b.edits?.[r.row] ?? r.value }));
        const goal = accepted.find((r) => r.field === '念头');
        if (goal) {
          const mode = accepted.find((r) => r.field === '意愿')?.value === '先看看' ? 'watch' : 'pursue';
          mem().intents.push({ id: nextId('i'), text: goal.value, mode, priority: 0, completed: false, state: 'active', stage: null, audience: null, blocker: null,
            success: null, waitingFor: null, tags: session.direction ? [session.direction] : [], sourceType: 'said', updatedAt: stamp(), lenses: [], progress: null });
        }
        for (const r of accepted.filter((x) => x.kind === 'fact')) mem().facts.push({ id: nextId('f'), kind: 'background', text: r.value, strength: 'desc', intentId: null, validUntil: null, sourceType: 'imported', state: 'active' });
        if (accepted.length) revise(`和小念聊了${session.direction ? `「${dirLabel(session.direction)}」` : ''}，记下 ${accepted.length} 条`);
        Object.assign(session, { status: 'committed', draft: [] });
        db.state.me.stats = { ...db.state.me.stats, talks: (db.state.me.stats?.talks || 0) + 1 };
        return { session: clone(session), ...meState() };
      }],
      ['POST', /^\/api\/me\/discoveries\/summarize$/, () => ({
        proposals: db.state.me.pendingDiscoveries.filter((p) => p.status === 'pending'), ...meState(),
      })],
      ['POST', /^\/api\/me\/discoveries\/([\w-]+)\/(confirm|dismiss)$/, ([id, action]) => {
        const p = db.state.me.pendingDiscoveries.find((x) => x.id === id);
        if (!p) return state();
        p.status = action === 'confirm' ? 'confirmed' : 'dismissed';
        const KIND = { have: 'card', wont: 'bottom_line', limits: 'stage_limit' };
        if (action === 'confirm' && p.targetType === 'condition') mem().facts.push({ id: nextId('f'), kind: KIND[p.condKey], text: p.addText, strength: 'hard', intentId: null, validUntil: null, sourceType: 'inferred', state: 'active' });
        if (action === 'confirm' && p.targetType === 'dimension' && p.appendAbout) mem().facts.push({ id: nextId('f'), kind: 'background', text: p.appendAbout, strength: 'desc', intentId: null, validUntil: null, sourceType: 'inferred', state: 'active' });
        if (action === 'confirm' && p.targetType === 'dimension' && p.addText) mem().intents.push({ id: nextId('i'), text: p.addText, mode: 'watch', priority: 0, completed: false, state: 'active', stage: null, audience: null, blocker: null, success: null, waitingFor: null, tags: [p.dimId], sourceType: 'inferred', updatedAt: stamp(), lenses: [], progress: null });
        return state();
      }],
    ];
  }

  const signIn = (b) => {
    db.signedIn = true;
    if (b.displayName) db.user = { ...db.user, displayName: String(b.displayName) };
    return { user: db.user };
  };

  const model = db.modelConfig;
  function findConnection(id) {
    const c = model.connections.find(c => c.id === id);
    if (!c) throw new ApiError('找不到这条连接', { status: 404 });
    return c;
  }
  function changedModels() {
    const usable = r => r && model.connections.some(c => c.id === r.connectionId && c.enabled && c.check?.ok !== false);
    for (const work of Object.keys(model.effective)) {
      const r = model.routing[work];
      model.effective[work] = usable(r) ? r : usable(model.routing.default) ? model.routing.default : null;
    }
    const first = Object.values(model.effective).find(Boolean);
    model.live = !!first;
    db.state.llm = { provider: first ? findConnection(first.connectionId).providerId : 'none', live: model.live };
    return { config: config(), state: state() };
  }
  function demoBase(value) {
    try {
      const u = new URL(value);
      if (u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash) return u.href.replace(/\/+$/, '');
    } catch { /* 演示使用和正式接口相同的错误文案。 */ }
    return '';
  }
  function checkModel(c) {
    const at = stamp();
    c.models = clone(DEMO_MODELS[c.providerId]);
    if (!c.models.length) c.models = [{ id: 'demo-chat', name: 'demo-chat', inCatalog: false,
      contextWindow: null, inputCostPerM: null, outputCostPerM: null, structuredOutput: null }];
    c.updatedAt = at;
    c.check = { at, ok: true, code: '', message: '', ms: 312, count: c.models.length };
  }
  function connectModel(b) {
    const p = model.providers.find(p => p.id === b.providerId);
    if (!p) return demoFailure('unknown', '没能连上', '检查 Key 和接口地址');
    const key = String(b.apiKey || '').trim();
    if (!key || key.includes('bad')) return invalidKey;
    if (key.includes('money')) return demoFailure('insufficient_balance', '账户余额不足', '到服务商控制台充值后再检查一次');
    if (key.includes('down')) return demoFailure('network', '连不上这个地址', '检查网络或换个地址');
    const baseUrl = demoBase(b.baseUrl || p.baseUrl);
    if (!baseUrl) return badEndpoint;
    const prev = model.connections.find(c => c.providerId === p.id);
    const c = prev || { id: crypto.randomUUID(), name: p.name, providerId: p.id };
    const keyHint = key.length < 12 ? '••••' : (key.match(/^sk-(?:ant-|or-|proj-)?/)?.[0] || key.slice(0, 3)) + '••••' + key.slice(-4);
    Object.assign(c, { baseUrl, keyHint, enabled: true });
    checkModel(c);
    if (!prev) model.connections.push(c);
    if (!model.routing.default) {
      model.routing.default = { connectionId: c.id, model: p.picks.cheap || c.models[0].id };
      if (p.picks.write && p.picks.write !== p.picks.cheap) {
        const write = { connectionId: c.id, model: p.picks.write };
        model.routing.write ??= write;
        model.routing.learn ??= write;
      }
    }
    return { ok: true, connectionId: c.id, replaced: !!prev, ...changedModels() };
  }

  /* 通知地址：只认 schan / ntfy(s) / bark(s) / 企业微信，返回打码后的列表。 */
  function editNotifyUrls(list, b) {
    let next = b.removeNotifyUrl ? list.filter((x) => x.id !== b.removeNotifyUrl) : list;
    if (b.addNotifyUrl) {
      const raw = String(b.addNotifyUrl).trim();
      const m = raw.match(/^(schan|ntfys?|barks?):\/\/([A-Za-z0-9_./-]{1,200})$/i);
      const wecom = /^https:\/\/qyapi\.weixin\.qq\.com\//i.test(raw);
      if (!m && !wecom) throw new ApiError('通知地址格式不对，试试 ntfy://主题 或 bark://设备 Key', { status: 400 });
      if (next.length >= 10) throw new ApiError('最多添加 10 个通知地址', { status: 400 });
      const kind = wecom ? 'wecom' : m[1].toLowerCase().replace(/s$/, '');
      const tail = wecom ? raw : m[2];
      const mask = wecom ? 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?****' : `${m[1].toLowerCase()}://${tail.length > 8 ? `${tail.slice(0, 4)}****${tail.slice(-2)}` : '****'}`;
      next = [...next, { id: `${kind}-${Date.now().toString(16).slice(-6)}`, kind, mask }];
    }
    return next;
  }

  const routes = [
    ['GET', /^\/api\/auth\/status$/, () => ({
      authenticated: db.signedIn, allowRemote: false, registrationOpen: !db.signedIn, authProofRequired: false, user: db.signedIn ? db.user : null,
    })],
    ['POST', /^\/api\/auth\/login$/, (_m, b) => signIn(b)],
    ['POST', /^\/api\/auth\/register$/, (_m, b) => signIn(b)],
    ['GET', /^\/api\/auth\/me$/, () => ({ user: db.user })],
    ['PUT', /^\/api\/auth\/me$/, (_m, b) => { db.user = { ...db.user, displayName: String(b.displayName || db.user.displayName) }; return { user: db.user }; }],
    ['GET', /^\/api\/auth\/sessions$/, () => ({ sessions: db.sessions })],
    ['DELETE', /^\/api\/auth\/sessions\/(.+)$/, ([id]) => { db.sessions = db.sessions.filter((s) => s.current || (id !== 'others' && s.id !== id)); return { sessions: db.sessions }; }],
    ['POST', /^\/api\/auth\/password$/, () => ({ ok: true, revokedOthers: 0 })],
    ['POST', /^\/api\/auth\/logout$/, () => { db.signedIn = false; return { ok: true }; }],
    ['GET', /^\/api\/admin\/users$/, () => ({ users: db.users })],
    ['PUT', /^\/api\/admin\/users\/([^/]+)\/status$/, ([id], b) => { db.users = db.users.map((u) => (u.id === id ? { ...u, disabled: Boolean(b.disabled) } : u)); return { users: db.users }; }],

    ['GET', /^\/api\/state$/, state],
    ['POST', /^\/api\/today\/seen$/, () => ({ ok: true })],

    ['GET', /^\/api\/settings$/, () => clone(db.state.settings)],
    ['PUT', /^\/api\/settings$/, (_m, b) => {
      const s = db.state.settings;
      for (const k of ['theme', 'accent', 'pushTime', 'autoDaily', 'dailyTime']) if (b[k] !== undefined) s[k] = b[k];
      if (b.serverchanKey !== undefined) Object.assign(s.pushChannels, { serverchanConfigured: Boolean(b.serverchanKey), serverchanMask: b.serverchanKey ? `${b.serverchanKey.slice(0, 4)}****` : '' });
      if (b.wecomWebhook !== undefined) s.pushChannels.wecomConfigured = Boolean(b.wecomWebhook);
      if (b.addNotifyUrl || b.removeNotifyUrl) s.pushChannels.notifyUrls = editNotifyUrls(s.pushChannels.notifyUrls || [], b);
      return { settings: clone(s), state: state() };
    }],
    ['GET', /^\/api\/settings\/export$/, () => ({ exportedAt: stamp(), demo: true, state: state() })],
    ['POST', /^\/api\/push\/test$/, () => ({ results: [{ channel: 'serverchan', ok: true }] })],

    ['POST', /^\/api\/sources\/preview$/, (_m, b) => {
      const text = String(b.text || '').trim();
      const kind = /^@|x\.com\//i.test(text) ? 'x-account' : /^https?:|^rsshub:/i.test(text) ? 'rss' : demoCatalog.some(([n]) => n === text) ? 'wechat-mp' : 'keyword';
      const dup = db.state.sources.find((x) => x.name.toLowerCase() === text.toLowerCase());
      if (dup) return { kind, name: dup.name, lines: [{ tone: 'ok', text: '已在公共池' }], dup: { id: dup.id, name: dup.name }, catalog: false, canSubmit: false };
      const lines = [{ tone: 'ok', text: `认出：${{ 'x-account': 'X 账号', rss: '订阅地址', 'wechat-mp': '公众号', keyword: '关键词' }[kind]} · ${text}` },
        kind === 'keyword' ? { tone: 'ok', text: '按关键词处理：在 AIHOT 和 Hacker News 里搜' } : { tone: 'ok', text: '试抓：近 7 天 6 篇（演示数据）' }];
      return { kind, name: text, lines, dup: null, catalog: kind === 'wechat-mp', canSubmit: true };
    }],
    ['GET', /^\/api\/wechat-catalog$/, () => catalogList()],
    ['POST', /^\/api\/admin\/wechat-catalog\/toggle$/, (_m, b) => {
      const name = String(b.name || '');
      const at = db.state.sources.findIndex((x) => x.kind === 'wechat-mp' && x.name === name);
      const next = typeof b.enabled === 'boolean' ? b.enabled : at < 0;
      if (at >= 0 && !next) db.state.sources.splice(at, 1);
      else if (at < 0 && next) db.state.sources.push(demoSource({ id: `wx-${Date.now()}`, kind: 'wechat-mp', name, desc: 'Wechat2RSS 目录', public: true, origin: 'catalog', removable: true, watch: 1 }));
      refreshSources();
      const catalog = catalogList();
      db.state.sourcesView.catalog = { total: catalog.total, enabled: catalog.enabled, syncedAt: catalog.syncedAt };
      return { enabled: next, catalog, ...state() };
    }],
    ['POST', /^\/api\/admin\/source-requests\/([\w-]+)\/(approve|reject)$/, ([id, action], b) => {
      const r = db.state.sourcesView.requests.review.find((x) => x.id === id);
      if (r) {
        r.status = action === 'approve' ? 'approved' : 'rejected';
        r.reason = action === 'reject' ? String(b.reason || '') : null;
        if (action === 'approve' && !r.inPool) db.state.sources.push(demoSource({ id: `req-${Date.now()}`, kind: r.kind, name: r.name, public: true, origin: 'request', removable: true, watch: 1, spark: [0, 0, 0, 0, 0, 0, 0] }));
        r.inPool = action === 'approve' || r.inPool;
      }
      db.state.sourcesView.requests.pending = db.state.sourcesView.requests.review.filter((x) => x.status === 'pending').length;
      refreshSources();
      return state();
    }],
    ['POST', /^\/api\/admin\/bridges\/x\/test$/, () => ({ bridge: db.state.sourcesView.bridges.x, ...state() })],
    ['POST', /^\/api\/drops\/read$/, (_m, b) => demoRead(String(b.url || ''))],
    ['POST', /^\/api\/drops\/glance$/, () => ({ ok: true, gist: '演示：一句话讲清这篇在说什么、新在哪里。', rel: '和你正在做的事有关' })],
    ['POST', /^\/api\/sources$/, (_m, b) => {
      const text = String(b.text || '').trim();
      const route = /^rsshub:\/\//i.test(text) ? `/${text.slice(9)}` : /^\/(?!\/)/.test(text) ? text : '';
      const isUrl = /^https?:/.test(text);
      db.state.sources.push(demoSource({
        id: `src-${Date.now()}`, kind: isUrl || route ? 'rss' : 'keyword', name: route ? `RSSHub ${route}` : text,
        desc: route ? '通过 RSSHub 生成的订阅' : '', websiteUrl: isUrl ? text : '',
      }));
      refreshSources();
      return state();
    }],
    ['GET', /^\/api\/sources\/export\.opml$/, () => {
      const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
      const rows = db.state.sources.filter((s) => /rss/i.test(s.kind)).map((s) =>
        `    <outline type="rss" text="${esc(s.name)}" title="${esc(s.name)}" xmlUrl="https://example.com/feeds/${esc(s.id)}.xml"/>`);
      return { filename: `nian-sources-${today()}.opml`, opml: `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>小念的信号源</title></head>\n  <body>\n${rows.join('\n')}\n  </body>\n</opml>\n` };
    }],
    ['POST', /^\/api\/sources\/import-opml$/, (_m, b) => {
      const text = String(b.opml || '');
      if (/<!\s*(DOCTYPE|ENTITY)/i.test(text)) throw new ApiError('文件里含有不安全的声明（DOCTYPE/ENTITY），已拒绝', { status: 400 });
      const found = [...text.matchAll(/<outline\b[^>]*?xmlUrl=["']([^"']+)["'][^>]*>/gi)].map((m) => ({
        url: m[1].replace(/&amp;/g, '&'), title: (m[0].match(/\b(?:title|text)=["']([^"']*)["']/i) || [])[1] || '',
      }));
      if (!found.length) throw new ApiError('文件里没有找到订阅源', { status: 400 });
      const known = new Set(db.state.sources.map((s) => s.name));
      const res = { added: 0, skipped: 0, invalid: [], overLimit: Math.max(0, found.length - 100) };
      for (const f of found.slice(0, 100)) {
        if (!/^https?:\/\/[^/]+\.[^/]+/i.test(f.url) || /^https?:\/\/(localhost|127\.|10\.|192\.168\.)/i.test(f.url)) { res.invalid.push({ url: f.url, reason: '请使用公开且不含凭据的 HTTP 或 HTTPS 链接' }); continue; }
        const name = f.title || new URL(f.url).hostname;
        if (known.has(name)) { res.skipped += 1; continue; }
        known.add(name);
        db.state.sources.push(demoSource({ id: `src-${Date.now()}-${res.added}`, kind: 'rss', name, desc: '从 OPML 导入的订阅' }));
        res.added += 1;
      }
      refreshSources();
      return { ...res, state: state() };
    }],
    ['POST', /^\/api\/sources\/([\w-]+)\/toggle$/, ([id]) => { const s = findSource(id); if (s) s.on = !s.on; refreshSources(); return state(); }],
    ['POST', /^\/api\/sources\/([\w-]+)\/test$/, ([id]) => {
      const s = findSource(id);
      if (s) Object.assign(s, { error: null, consecutiveFailures: 0, lastSuccessAt: stamp() });
      refreshSources();
      return { ok: true, count: 12, ms: 340, state: state() };
    }],
    ['DELETE', /^\/api\/sources\/([\w-]+)$/, ([id]) => { db.state.sources = db.state.sources.filter((s) => s.id !== id); refreshSources(); return state(); }],

    ['GET', /^\/api\/model-config$/, config],
    ['GET', /^\/api\/model-config\/usage$/, () => clone(db.modelUsage)],
    ['POST', /^\/api\/model-config\/connect$/, (_m, b) => connectModel(b)],
    ['POST', /^\/api\/model-config\/connections\/([\w-]+)\/check$/, ([id]) => {
      checkModel(findConnection(id));
      return { ok: true, config: changedModels().config };
    }],
    ['PATCH', /^\/api\/model-config\/connections\/([\w-]+)$/, ([id], b) => {
      const c = findConnection(id);
      const base = 'baseUrl' in b ? demoBase(b.baseUrl) : c.baseUrl;
      if (!base || ('enabled' in b && typeof b.enabled !== 'boolean') ||
          ('name' in b && (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 60))) throw new ApiError('连接参数无效', { status: 400 });
      if (base !== c.baseUrl) Object.assign(c, { baseUrl: base, check: null });
      Object.assign(c, { enabled: b.enabled ?? c.enabled, name: b.name?.trim() || c.name, updatedAt: stamp() });
      return changedModels();
    }],
    ['DELETE', /^\/api\/model-config\/connections\/([\w-]+)$/, ([id]) => {
      findConnection(id);
      model.connections = model.connections.filter(c => c.id !== id);
      for (const [work, r] of Object.entries(model.routing)) if (r?.connectionId === id) model.routing[work] = null;
      return changedModels();
    }],
    ['PUT', /^\/api\/model-config\/routing$/, (_m, b) => {
      const routing = {};
      for (const work of Object.keys(model.routing)) {
        const r = b[work];
        if (r !== null) {
          if (typeof r?.model !== 'string' || !r.model.trim() || r.model.length > 160 || /[\r\n\0]/.test(r.model)) throw new ApiError('请填写模型名称', { status: 400 });
          findConnection(r.connectionId);
        }
        routing[work] = r && { connectionId: r.connectionId, model: r.model.trim() };
      }
      model.routing = routing;
      return changedModels();
    }],

    ['GET', /^\/api\/public\/signals\/summary$/, () => ({
      brand: 'nian',
      day: db.state.day,
      funnel: {
        today: { ...db.state.signals.funnel.today, emerging: 0, cards: 0 },
        week: { ...db.state.signals.funnel.week, emerging: 0, cards: 0 },
      },
      sources: db.state.sources.filter((s) => s.builtin !== false).map((s) => ({ ...s, picked: 0, ratio: null })),
      run: { partial: false, note: '' },
    })],
    ['GET', /^\/api\/public\/signals\/items$/, (_m, _b, q) => {
      const all = db.signals.items
        .filter((it) => it.source !== 'drop')
        .filter((it) => (!q.fate || it.fate === q.fate)
          && (!q.q || `${it.title}${it.sourceName}`.toLowerCase().includes(q.q.toLowerCase())))
        .map((it) => ({ ...it, rescued: false }));
      const offset = Number(q.offset) || 0;
      return { items: all.slice(offset, offset + (Number(q.limit) || 40)), total: all.length };
    }],
    ['GET', /^\/api\/public\/signals\/shifts\/([\w-]+)$/, ([id]) => {
      const s = db.signals.shifts.find((x) => x.id === id);
      if (!s) throw new ApiError('没有这条变化', { status: 404 });
      return { shift: { ...s, fate: 'pool', reason: '', prioritized: false, cardId: null, cardTitle: '', sentToWaitId: null } };
    }],
    ['GET', /^\/api\/public\/signals\/shifts$/, (_m, _b, q) => ({
      shifts: listOf(q, db.signals.shifts).map((s) => ({
        ...s, fate: 'pool', reason: '', prioritized: false, cardId: null, cardTitle: '', sentToWaitId: null,
      })),
    })],

    ['GET', /^\/api\/signals\/shifts\/([\w-]+)$/, ([id]) => ({ shift: [...db.signals.shifts, ...db.signals.emerging].find((s) => s.id === id) || null })],
    ['GET', /^\/api\/signals\/shifts$/, (_m, _b, q) => ({ shifts: listOf(q, q.stage === 'emerging' ? db.signals.emerging : db.signals.shifts) })],
    ['GET', /^\/api\/signals\/items$/, (_m, _b, q) => {
      const all = db.signals.items.filter((it) => (!q.fate || it.fate === q.fate)
        && (!q.q || `${it.title}${it.sourceName}`.toLowerCase().includes(q.q.toLowerCase())));
      const offset = Number(q.offset) || 0;
      return { items: all.slice(offset, offset + (Number(q.limit) || 40)), total: all.length };
    }],
    ['GET', /^\/api\/signals\/cards$/, () => ({ cards: db.signals.cards })],
    ['POST', /^\/api\/signals\/shifts\/([\w-]+)\/prioritize$/, ([id], b) => {
      const shift = db.signals.shifts.find((x) => x.id === id);
      if (shift) shift.prioritized = b.prioritized !== false;
      return { shift: shift || null, state: state() };
    }],
    ['POST', /^\/api\/signals\/emerging\/([\w-]+)\/promote$/, ([id]) => {
      const em = db.signals.emerging.find((x) => x.id === id);
      const wait = em && {
        id: `wait-${id}`, origin: 'card', title: em.title, waitFor: em.missingEvidence || '更多实测案例', sinceDays: 0,
        lastChecked: '', readyItems: [], missingItems: [em.missingEvidence || '更多实测案例'], cardId: '', status: 'waiting', hit: false,
      };
      if (em) em.sentToWaitId = wait.id;
      if (wait) db.state.follow.waits.push(wait);
      return { wait, state: state() };
    }],
    ['POST', /^\/api\/signals\/items\/(.+)\/rescue$/, ([id]) => {
      const it = db.signals.items.find((x) => x.id === id);
      if (it) it.rescued = !it.rescued;
      return state();
    }],

    ['POST', /^\/api\/feedback$/, (_m, b) => {
      const text = String(b.text || '').trim();
      if (!text) throw new ApiError('写点什么再提交吧', { status: 400 });
      const id = `fb-${Date.now()}`;
      db.feedback.unshift({ id, kind: b.kind || 'other', text, contact: b.contact || '', page: b.page || '', ua: navigator.userAgent.slice(0, 200), createdAt: new Date().toISOString(), user: { username: 'demo', displayName: '演示用户' } });
      db.feedbackUnseen += 1;
      return { ok: true, id };
    }],
    ['GET', /^\/api\/admin\/feedback$/, (_m, _b, q) => {
      const items = db.feedback.filter((f) => !q.kind || f.kind === q.kind);
      return { items, total: items.length, unseen: db.feedbackUnseen };
    }],
    ['POST', /^\/api\/admin\/feedback\/seen$/, () => { db.feedbackUnseen = 0; return { unseen: 0 }; }],

    ...todayRoutes(),
    ...followRoutes(),
    ...meRoutes(),
  ];

  return async function demoTransport(method, path, body) {
    const [pathname, search = ''] = String(path).split('?');
    const query = Object.fromEntries(new URLSearchParams(search));
    for (const [m, re, handler] of routes) {
      const match = m === method && pathname.match(re);
      if (match) return clone(handler(match.slice(1).map(decodeURIComponent), body || {}, query));
    }
    throw new ApiError('演示模式不会提交到后端，这个操作没有生效', { status: 501, path });
  };
}

export function installDemo() {
  const options = demoOptions();
  if (options.auth === 'register' && location.hash !== '#/register') history.replaceState(null, '', '#/register');
  setTransport(createDemoBackend(options));
}
