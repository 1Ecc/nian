// 今日卡组的纯函数：排序、分组、页头文案、拍板后的说明。组件和导航角标共用，测试直接调用。
import { COPY } from '../../copy.js';
import { cardDecision, getDueTrials, toEpochMs } from '../../core/cards.js';

export const RUNNING_STAGES = ['fetching', 'sifting', 'translating'];

/**
 * 卡组：叫醒卡在前、主卡居中、野卡最后。
 * 野卡在核心卡都拍完（或从信号页跳过来，wildForceOpen）后才进卡组；都拍完再加一页收尾。
 */
export function getTodayDeck(server, { wildForceOpen = false } = {}) {
  const rawCards = Array.isArray(server.today?.cards) ? server.today.cards : [];
  const order = { awaken: 0, main: 1, wild: 2 };
  const ordered = rawCards
    .map((card, idx) => ({ card, idx }))
    .sort((a, b) => (order[a.card.slot || 'main'] ?? 1) - (order[b.card.slot || 'main'] ?? 1) || a.idx - b.idx)
    .map((x) => x.card);

  const awakenCards = ordered.filter((c) => c.slot === 'awaken');
  const mainCards = ordered.filter((c) => (c.slot || 'main') === 'main');
  const wildCards = ordered.filter((c) => c.slot === 'wild');
  const coreCards = [...awakenCards, ...mainCards];
  const coreAllDecided = coreCards.length > 0 && coreCards.every((c) => Boolean(cardDecision(c)));
  const wildUnlocked = wildCards.length > 0 && (coreAllDecided || wildForceOpen);

  const slides = coreCards.map((card) => ({ type: 'card', card }));
  if (wildUnlocked) wildCards.forEach((card) => slides.push({ type: 'card', card }));
  if (coreAllDecided) slides.push({ type: 'closing' });

  return { ordered, awakenCards, mainCards, wildCards, coreCards, coreAllDecided, wildUnlocked, slides };
}

/** 导航「今日」角标：还没拍板的卡数（野卡在核心卡拍完后才算）。 */
export function pendingTodayCount(server) {
  if (!server.profileReady) return 0;
  const deck = getTodayDeck(server);
  const undecided = (cards) => cards.filter((c) => !cardDecision(c)).length;
  return undecided(deck.coreCards) + (deck.coreAllDecided ? undecided(deck.wildCards) : 0);
}

/** 拍板后自动翻到哪一张：先往后找没拍的，再往前找，最后去收尾页。找不到返回 -1。 */
export function nextUndecidedIndex(slides, cur, { wildSkipped = false } = {}) {
  const open = (s) => s.type === 'card' && !cardDecision(s.card) && !(s.card.slot === 'wild' && wildSkipped);
  let next = slides.findIndex((s, i) => i > cur && open(s));
  if (next < 0) next = slides.findIndex((s, i) => i < cur && open(s));
  if (next < 0) next = slides.findIndex((s) => s.type === 'closing');
  return next;
}

/** 「先聊两句」的快捷切口；本来就不到 4 小时的卡，第一个切口换成压到 1 小时。 */
export function getRefineCapsules(card) {
  const hours = Number(card?.weeklyHours) || 0;
  return COPY.refineCapsules.map((c) => (c.key === 'cut_4h' && hours > 0 && hours <= 4 ? { ...c, label: '压到 1 小时最小验证' } : c));
}

export function formatDuration(ms) {
  const sec = Math.max(12, Math.round((Number.isFinite(ms) ? ms : 30000) / 1000));
  if (sec < 60) return `${sec} 秒`;
  return `${Math.floor(sec / 60)} 分 ${sec % 60} 秒`;
}

const WEEK_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 2026 年 11 月 27 日 · 周五 */
export function formatTodayDate(dayStr) {
  if (!dayStr) return '';
  const d = new Date(`${dayStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dayStr;
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${WEEK_DAYS[d.getDay()]}`;
}

/** 今日页头用的短日期：11 月 27 日 · 周五（不带年份，手机上一行放得下）。 */
export function formatTodayShortDate(dayStr) {
  if (!dayStr) return '';
  const d = new Date(`${dayStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dayStr;
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${WEEK_DAYS[d.getDay()]}`;
}

/** 从看到卡组到拍完的用时；没有「看到」时间时返回空串。 */
export function elapsedText(server) {
  const t = server.today || {};
  const seenMs = toEpochMs(t.seenAt || server.seenAt);
  if (!seenMs) return '';
  const finMs = toEpochMs(t.finishedAt || server.finishedAt) || Date.now();
  return formatDuration(finMs - seenMs);
}

/**
 * 今日页头说什么（UX-06）。卡组进行中只留一句结论 + 「怎么筛的」入口（compact，主卡数用 accent 强调）；
 * 其余情况给大标题 + 一行说明；followLink 为真时说明后面接「去看跟进」。
 */
export function describeTodayHead(server, { runningNow = false, canScan = true } = {}, deck = getTodayDeck(server)) {
  const t = server.today || {};
  const run = server.run;
  const isBusyRun = Boolean(runningNow || (run && RUNNING_STAGES.includes(run.stage)));
  const runError = run?.stage === 'failed' ? run.error || '' : '';
  const hasModel = Boolean(server.llm?.live);
  const fr = server.firstRound;
  // 平台代付一次今日写卡（ADR-0015）：没连自己的模型、且这个账号还没用过时才提供。
  const firstRound = !hasModel && fr?.eligible && !fr.used ? fr : null;
  const dailyTime = server.settings?.dailyTime || '06:30';
  const base = { isBusyRun, runError, hasModel, canScan, firstRound, dailyTime, compact: false, lead: '', accent: null, sub: '', followLink: false };

  if (isBusyRun && !deck.ordered.length) {
    return { ...base, lead: '正在替你翻今天的信源…', sub: '抓完、归并后再挑最值得你拍板的几件，稍候几十秒。' };
  }
  if (!deck.ordered.length) {
    if (runError) {
      return {
        ...base,
        lead: t.scannedCount ? `今天看了 ${t.scannedCount} 条，整理时卡住了。` : '今天的扫描还没跑完。',
        sub: '抓下来的原始条目还在，可以再试一次或先去信号页看看。',
      };
    }
    if (firstRound) return { ...base, lead: '今天的第一轮卡，小念请客。', sub: '新账号送一次：用平台的模型写今天的卡。先把「我」写完整，卡会写得更准。' };
    if (!hasModel) return { ...base, lead: '先连上大模型，才能替你写卡。', sub: '小念会把信源归并成最多 3 件值得拍板的事交给你。之后每天到点自动写卡。' };
    if (!canScan && !run) return { ...base, lead: `今天的卡会在 ${dailyTime} 写好。`, sub: '公共信号每天统一整理，到点小念再按你的情况写卡。' };
    return { ...base, lead: `今天替你看了 ${t.scannedCount || 0} 条，没有够格打扰你的事。`, sub: '宁缺毋滥，没有真能动起来的变化就不硬凑卡。' };
  }
  if (deck.coreAllDecided) {
    const elapsed = elapsedText(server);
    return {
      ...base,
      lead: `今天的 ${deck.coreCards.length} 件事拍完了。`,
      sub: `${elapsed ? `用时 ${elapsed}。` : ''}${deck.wildCards.length ? '还有一张额外的奇想，看看就好。' : ''}`,
      followLink: !deck.wildCards.length,
    };
  }
  // 「等的事有动静了」交给那张卡自己的眉标说，这里不再重复。
  const mainCount = deck.mainCards.length;
  return {
    ...base,
    compact: true,
    accent: mainCount > 0 ? mainCount : null,
    lead: mainCount > 0 ? '' : `今天没有新卡，${deck.awakenCards.length} 件旧事要再看看`,
  };
}

export function cardMetaLabel(card) {
  if (card.slot === 'awaken') return `你等了 ${card.waitedDays || card.fromWait?.sinceDays || 1} 天的事有动静了`;
  if (card.slot === 'wild') return '多给你一张，不算数';
  return card.goal || '';
}

export function afterDecisionText(card) {
  const dec = cardDecision(card);
  if (dec === 'try') return `已放进跟进，${card.test?.days || 7} 天后来问你结果。`;
  if (dec === 'wait') {
    if (card.slot === 'awaken') return '好，继续替你盯着，有新动静再叫你。';
    return `等到“${card.waitFor || '条件更成熟'}”再叫你。`;
  }
  return '一个月后告诉你后来怎样了。';
}

/** 卡上实际显示的内容：已定稿用蓝图，聊过的用改稿，否则用原卡。 */
export function effectiveCard(card, session) {
  const patch = card.draftPatch || session?.draftPatch || null;
  return {
    patch,
    yours: card.blueprint?.coreBet || patch?.yours || card.yours,
    cost: patch?.cost || card.cost,
    steps: card.blueprint?.steps || patch?.test?.steps || card.test?.steps || [],
    pass: card.blueprint?.passLine || patch?.test?.pass || card.test?.pass || '',
    stop: card.blueprint?.stopLine || patch?.test?.stop || card.test?.stop || '',
  };
}

/** 今天有没有要看的东西（卡或到期验收）。 */
export const hasTodayActivity = (server) => (server.today?.cards?.length || 0) > 0 || getDueTrials(server).length > 0;
