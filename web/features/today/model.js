// 今日卡组的纯函数：排序、分组、页头文案、拍板后的说明。组件和导航角标共用，测试直接调用。
import { COPY } from '../../copy.js';
import { cardDecision, getDueTrials, toEpochMs } from '../../core/cards.js';

export const RUNNING_STAGES = ['fetching', 'sifting', 'translating', 'reading', 'ranking', 'writing'];

/**
 * 卡组：叫醒卡在前、主卡居中、野卡最后。
 * 野卡在核心卡都拍完（或从信号页跳过来，wildForceOpen）后才进卡组；都拍完再加一页收尾。
 * 当天没有主卡也没有叫醒卡时，「全部拍板」视为已成立，野卡直接露出（ADR-0002，ecc 2026-12-12 确认）。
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
  const wildOnly = coreCards.length === 0 && wildCards.length > 0;
  const wildUnlocked = wildCards.length > 0 && (coreAllDecided || wildOnly || wildForceOpen);

  const slides = coreCards.map((card) => ({ type: 'card', card }));
  if (wildUnlocked) wildCards.forEach((card) => slides.push({ type: 'card', card }));
  if (coreAllDecided) slides.push({ type: 'closing' });

  return { ordered, awakenCards, mainCards, wildCards, coreCards, coreAllDecided, wildOnly, wildUnlocked, slides };
}

/** 导航「今日」角标：还没拍板的卡数（野卡在核心卡拍完后才算）。 */
export function pendingTodayCount(server) {
  if (!server.profileReady) return 0;
  const deck = getTodayDeck(server);
  const undecided = (cards) => cards.filter((c) => !cardDecision(c)).length;
  return undecided(deck.coreCards) + (deck.coreAllDecided || deck.wildOnly ? undecided(deck.wildCards) : 0);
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
  const base = { isBusyRun, runError, hasModel, canScan, firstRound, firstRoundNote: hasModel ? '' : firstRoundNote(fr), dailyTime, compact: false, lead: '', accent: null, sub: '', followLink: false };

  if (isBusyRun && !deck.ordered.length) {
    if (['fetching', 'sifting', 'translating'].includes(run?.stage)) {
      return { ...base, lead: '正在替你翻今天的信源…', sub: '抓完、归并后再挑最值得你拍板的几件，一般要 1~2 分钟。' };
    }
    return { ...base, lead: '正在按你的情况写今天的卡…', sub: '公共信号早上已经整理好，小念正对照「我」挑出值得你拍板的几件，一般要 1~2 分钟。不用守着，写好会自动出现在这里。' };
  }
  if (!deck.ordered.length) {
    if (runError) {
      return {
        ...base,
        lead: t.scannedCount ? `今天看了 ${t.scannedCount} 条，整理时卡住了。` : '今天的扫描还没跑完。',
        sub: '抓下来的原始条目还在，可以再试一次或先去信号页看看。',
      };
    }
    if (firstRound) {
      return { ...base, lead: '新账号送你一次：今天的卡，小念请客。',
        sub: '用平台的模型按「我」写一次今天的卡，只送这一次。想每天到点都有卡，接上你自己的模型。' };
    }
    if (!hasModel) {
      return { ...base, lead: '接上你自己的模型，小念每天替你写卡。',
        sub: base.firstRoundNote || '小念会从今天的公共变化里挑出最多 3 件值得你拍板的事。之后每天到点自动写好。' };
    }
    if (!canScan && !run) return { ...base, lead: `今天的卡会在 ${dailyTime} 写好。`, sub: '公共信号每天统一整理，到点小念再按你的情况写卡。' };
    return { ...base, ...emptyReasonLead(t.emptyReason, t.scannedCount || 0) };
  }
  if (deck.wildOnly) {
    return { ...base, lead: '你盯的方向今天没有直接新进展，这张离你最近。', sub: '野卡不算今天的正式名额，看看就好；拍「不做」也会让小念更懂你。' };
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

/** 首轮代付不可用时，给没接模型的人一句为什么（state.firstRound.reason）。 */
export function firstRoundNote(fr) {
  if (!fr || fr.eligible) return '';
  const notes = {
    used: '新账号那一次小念请客已经用过了。接上你自己的模型，之后每天到点自动写卡。',
    token_budget: '新账号那一次免费写卡的用量已经用完了。接上你自己的模型，之后每天到点自动写卡。',
    running: '首次写卡正在进行，写好会自动出现在这里。',
    profile_missing: '先在「我」里说说你最近在琢磨什么，小念请客的那一次才写得准。',
    waiting_public: '今天的公共信号还在整理，整理好就能用新账号那一次免费写卡。',
    degraded_public: '今天的公共信号没有整理完整，为了不浪费你唯一的一次免费写卡，明天再来，或者接上你自己的模型。',
    daily_cap: '今天平台请客的名额用完了，明天再来，或者接上你自己的模型。',
    already_ran_today: '今天的卡已经写过了，明天到点再来。',
  };
  return notes[fr.reason] || '';
}

export function cardMetaLabel(card) {
  if (card.slot === 'awaken') return `你等了 ${card.waitedDays || card.fromWait?.sinceDays || 1} 天的事有动静了`;
  if (card.slot === 'wild') return '多给你一张，不算数';
  return card.goal || '';
}

/** 试做在跟进里结算了（成了 / 停掉）：返回 'win' | 'stop'，没结算返回 null。结算后不能再改主意（后端会 409）。 */
export function settledOf(card, server) {
  if (cardDecision(card) !== 'try') return null;
  const rec = (server?.follow?.records || []).find((r) => r.cardId === card.id && (r.kind === 'win' || r.kind === 'stop'));
  return rec ? rec.kind : null;
}

export function afterDecisionText(card, { hasModel = true, settled = null } = {}) {
  const dec = cardDecision(card);
  if (settled) return settled === 'win' ? '试成了，结果已记进战绩。' : '已经停掉，结果记在战绩里。';
  if (dec === 'try') return `已放进跟进，${card.test?.days || 7} 天后来问你结果。`;
  if (dec === 'wait') {
    // 没接模型时没人替你扫条件：如实说先记在「在等」里。
    if (!hasModel) return `先记在「跟进 → 在等」里${card.waitFor ? `（等：${card.waitFor}）` : ''}。接上你自己的模型后，小念才会替你盯着。`;
    if (card.slot === 'awaken') return '好，继续替你盯着，有新动静再叫你。';
    return card.waitFor ? `等到“${card.waitFor}”再叫你。` : '先放进「在等」，有新动静再叫你。';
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

/** 空卡日按后端给的原因说清楚为什么没卡（ADR-0018，state.today.emptyReason）。 */
export function emptyReasonLead(reason, scanned = 0) {
  const map = {
    no_shifts: { lead: '今天 AI 圈没有成形的新变化。', sub: '小念不硬凑卡。明天到点再看。' },
    blocked_by_bottom_line: { lead: '今天有几条变化，但都碰了你的底线。', sub: '按你说过不做的事，小念替你挡掉了。底线变了，去「我」里改。' },
    over_budget_time: { lead: '今天有几条变化，但都超出你每周能投的时间。', sub: '想多看到一些，可以在「我」里调一下每周时间。' },
    daily_token_limit: { lead: '今天的模型用量到上限了，小念先停在这里。', sub: '已经写好的会保留。明天额度恢复，或在「设置 → 模型」里调高每日上限。' },
    run_failed: { lead: '今天写卡出错了。', sub: '抓下来的原始条目还在，可以再试一次或先去信号页看看。' },
  };
  return map[reason] || { lead: `今天替你看了 ${scanned} 条，没有直接打中你的事。`, sub: '小念不硬凑卡。下面是离你最近的几条，以及一个能让明天挑得更准的问题。' };
}
