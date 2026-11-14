// 拍板 Web 端。零依赖：所有数据来自 /api，页面状态只留界面上的开合和筛选条件。
// 形态沿用 prototype/a：今日、跟进、信号、我；另有第一次使用时的建档页。
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
  const num = (n) => Number(n || 0).toLocaleString('en-US');
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

  const VERDICTS = {
    try: { label: '试一下', mark: '试' },
    wait: { label: '再等等', mark: '等' },
    pass: { label: '不做', mark: '放' },
  };
  const REASONS = {
    try: ['投入小，试了再说', '和我的目标对得上', '我一直想做这个'],
    wait: ['证据还不够', '最近没时间', '想看别人先跑通'],
    pass: ['不适合我', '投入太大', '不感兴趣'],
  };
  const NAV = [['today', '今日'], ['follow', '跟进'], ['signals', '信号'], ['me', '我']];
  const ICONS = {
    today: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12.5l2.5 2.5 4.5-5.5"/>',
    follow: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    signals: '<circle cx="12" cy="12" r="1.6"/><path d="M8.2 15.8a5.4 5.4 0 0 1 0-7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.3 18.7a9.5 9.5 0 0 1 0-13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4"/>',
    me: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

  // 去向的说法，信号页用
  const FATES = {
    shift: '和你能做的事有关',
    offtopic: '无关，略过',
    weak: '来源评分低，略过',
    dup: '重复，略过',
    new: '还没筛',
  };

  let S = null;                       // 服务端给的状态
  const ui = {
    open: {},                         // 卡片 id → 是否展开依据
    fresh: null,                      // 刚拍板的卡，用来播一次盖章动画
    asking: {},                       // 在试的事 id → 是否在问结果
    busy: '',                         // 正在进行的耗时操作
    sig: { range: 1, tab: 'shifts', fate: '', source: '', q: '', items: null, total: 0, shifts: null, openShift: {}, shiftItems: {} },
    llm: null,                        // 模型配置（服务端给的，不含密钥）
    llmForm: null,                    // 模型配置的草稿
    llmTest: '',
    llmTestOk: false,
    deletingConnection: null,
    showKey: false,                      // 最近一次连通性测试的结果
    start: null,                      // 建档页的草稿
    draftText: '',
    questions: [],
  };

  // ---------- 接口 ----------

  async function api(method, path, body) {
    const res = await fetch(path, {
      method,
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '出错了，稍后再试');
    return data;
  }

  /** 调一个会返回整份状态的接口，然后重画。失败时提示，不改状态。 */
  async function act(method, path, body, okMsg) {
    try {
      const out = await api(method, path, body);
      if (out && out.day) S = out;
      if (okMsg) toast(okMsg);
      return true;
    } catch (err) {
      toast(err.message);
      return false;
    } finally {
      render();
    }
  }

  // ---------- 时间 ----------

  function ago(iso) {
    if (!iso) return '';
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const h = Math.floor(ms / 3600000);
    if (h < 1) return '刚刚';
    if (h < 24) return `${h} 小时前`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d} 天前`;
    return iso.slice(5, 10);
  }

  function elapsed() {
    const s = Math.max(1, Math.round((Date.parse(S.finishedAt) - Date.parse(S.seenAt || S.finishedAt)) / 1000));
    const m = Math.floor(s / 60);
    return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
  }

  function pushLabel(t = S.profile.pushTime) {
    const [h, m] = String(t || '08:00').split(':');
    return `${Number(h)}:${m}`;
  }

  const leftCount = () => S.cards.filter((c) => !c.decision).length;
  const dateLabel = () => new Date(`${S.day}T12:00:00`).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });

  // ---------- 今日 ----------

  // 没有卡的几种情况：还没刷、正在刷、等模型、没刷成、今天确实没有够格的事。
  function todayStatus() {
    const run = S.run;
    const scanned = run ? num(run.scanned) : '0';
    const runBtn = (label) => `<button type="button" class="btn" data-action="run" ${ui.busy === 'run' ? 'disabled' : ''}>${ui.busy === 'run' ? '<span class="spin"></span>正在刷，大约一两分钟' : label}</button>`;
    if (ui.busy === 'run' || (run && ['fetching', 'sifting', 'translating'].includes(run.stage) && Date.now() - Date.parse(run.startedAt) < 10 * 60000)) {
      return ['它正在替你刷。', '刷完、筛完、写成卡，大约一两分钟。', runBtn('刷新')];
    }
    if (!run) {
      return ['今天的卡还没准备好。', `它每天在 ${pushLabel()} 之前刷完。等不及的话，可以现在就让它刷一次。`, runBtn('现在就刷一次')];
    }
    if (run.stage === 'failed') {
      return ['今天没刷成。', `原因：${esc(run.error || '未知')}。已经刷到的 ${scanned} 条还在，可以再试一次。`, runBtn('再试一次')];
    }
    if (run.stage === 'awaiting-llm') {
      const why = S.llm.provider === 'none'
        ? '还没接上模型，所以只做到了“刷”和去重，没法归并和写卡。接上之后会从这里继续。'
        : S.llm.provider === 'manual' ? '现在是手动模式，在等写卡的结果放回来。' : esc(run.note);
      return [`今天替你看了 ${scanned} 条，还没写成卡。`, `${why} <a href="#/signals">先看看它刷到了什么</a>`, S.llm.live || S.llm.provider === 'manual' ? runBtn('继续') : ''];
    }
    return ['今天没有够格的事。', `替你看了 ${scanned} 条，都略过了，所以早上没有打扰你。${esc(S.emptyNote)} <a href="#/signals">看它略过了什么</a>`, ''];
  }

  function todayHead() {
    const total = S.cards.length;
    const left = leftCount();
    let lead;
    let sub;
    if (!total) {
      const [l, s, btn] = todayStatus();
      return `<header class="head"><p class="eyebrow">${esc(dateLabel())}</p><h1 class="lead">${l}</h1><p class="sub">${s}</p>${btn ? `<div class="row">${btn}</div>` : ''}</header>`;
    }
    const scanned = num(S.run?.scanned);
    if (left === 0) {
      lead = `今天的 ${total} 件事拍完了。`;
      sub = `用时 ${elapsed()}。今天不用再刷了，明天 ${pushLabel()} 见。<a href="#/follow">去看跟进</a>`;
    } else if (left < total) {
      lead = `还剩 <span class="accent">${left}</span> 件等你拍板。`;
      sub = `今天替你看了 ${scanned} 条，其余的都替你略过了。`;
    } else {
      lead = `今天替你看了 ${scanned} 条，<br>值得你拍板的有 <span class="accent">${total}</span> 件。`;
      sub = '其余的都替你略过了。<a href="#/signals">看它是怎么筛的</a>';
    }
    return `<header class="head"><p class="eyebrow">${esc(dateLabel())}</p><h1 class="lead">${lead}</h1><p class="sub">${sub}</p></header>`;
  }

  // 试做到期：它来问结果
  function dueHTML(it) {
    return `<article class="item due">
      <div class="card-meta"><span>到期了</span><span>${esc(it.goal)}</span></div>
      <h3 class="item-title">《${esc(it.title)}》试了 ${it.total} 天，结果怎样？</h3>
      <dl class="facts"><div><dt>当时定的成立标准</dt><dd>${esc(it.pass)}</dd></div><div><dt>止损线</dt><dd>${esc(it.stop)}</dd></div></dl>
      <div class="row"><button type="button" class="btn" data-action="result" data-id="${esc(it.id)}" data-r="go">成了，继续做</button><button type="button" class="btn ghost" data-action="result" data-id="${esc(it.id)}" data-r="stop">没成，停掉</button></div>
    </article>`;
  }

  function signalLi(s) {
    const url = safeUrl(s.url);
    const text = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(s.text)}</a>` : esc(s.text);
    return `<li><span class="src" title="${esc(s.from || s.src)}">${esc(s.src)}</span><span>${text}</span><span class="when">${esc(ago(s.at))}</span></li>`;
  }

  function detailHTML(c) {
    const li = (arr) => arr.map((t) => `<li>${esc(t)}</li>`).join('');
    return `<div class="detail">
      <section class="sec"><h3>发生了什么<span class="from">点开可以核对原文</span></h3><ul class="signals">${c.signals.map(signalLi).join('')}</ul></section>
      <section class="sec"><h3>什么变得可能了</h3><p>${esc(c.shift)}</p></section>
      <section class="sec"><h3>${esc(c.yoursTitle)}</h3><p>${esc(c.yours)}</p></section>
      <section class="sec"><h3>${esc(c.fitTitle)}<span class="from">来自你的档案</span></h3><ul class="ticks">${li(c.fit)}</ul></section>
      <section class="sec"><h3>${esc(c.test.title)}</h3><ol class="steps">${li(c.test.steps)}</ol>
        <dl class="facts plain"><div><dt>算成立</dt><dd>${esc(c.test.pass)}</dd></div><div><dt>止损线</dt><dd>${esc(c.test.stop)}</dd></div></dl></section>
      <section class="sec"><h3>反方意见</h3><ul class="ticks">${li(c.against)}</ul></section>
    </div>`;
  }

  function decidedHTML(c) {
    const d = c.decision;
    const after = {
      try: `已放进「跟进」，试做方案备好了。${c.test.days} 天后来问你结果。`,
      wait: `它会继续盯着。等到“${esc(c.waitFor)}”，再来叫你。`,
      pass: '记下了。一个月后告诉你，放过的这件事后来怎样了。',
    }[d.v];
    const reason = d.reason
      ? `<p class="after">你的理由：${esc(d.reason)}</p>`
      : `<div class="reasons"><span class="reasons-label">留一句理由，它会更懂你（可以跳过）</span>
          ${REASONS[d.v].map((r) => `<button type="button" class="chip" data-action="reason" data-id="${esc(c.id)}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}
          <form class="reason-form" data-form="reason" data-id="${esc(c.id)}"><input name="r" aria-label="自己写一句理由" placeholder="或者自己写一句" autocomplete="off" maxlength="120"><button class="chip" type="submit">记下</button></form>
        </div>`;
    return `<article class="card decided" id="card-${esc(c.id)}" tabindex="-1">
      <div class="stamp ${ui.fresh === c.id ? 'stamp-in' : ''}" role="img" aria-label="已拍板：${VERDICTS[d.v].label}">${VERDICTS[d.v].mark}</div>
      <div class="card-meta"><span>${esc(c.goal)}</span><span>已拍板：${VERDICTS[d.v].label}</span></div>
      <h2 class="card-title">${esc(c.title)}</h2>
      <p class="after">${after}</p>
      ${reason}
      <div class="decided-actions"><button type="button" class="link" data-action="undo" data-id="${esc(c.id)}">改主意</button></div>
    </article>`;
  }

  function cardHTML(c) {
    if (c.decision) return decidedHTML(c);
    const open = !!ui.open[c.id];
    return `<article class="card" id="card-${esc(c.id)}" tabindex="-1">
      <div class="card-meta"><span>${esc(c.goal)}</span>${c.flag ? `<span class="flag">${esc(c.flag)}</span>` : ''}</div>
      <h2 class="card-title">${esc(c.title)}</h2>
      <p>${esc(c.hook)}</p>
      <dl class="facts">
        <div><dt>要投入</dt><dd>${esc(c.cost)}</dd></div>
        <div><dt>它的建议：${VERDICTS[c.suggest].label}</dt><dd>${esc(c.suggestWhy)}</dd></div>
      </dl>
      <button type="button" class="more" data-action="toggle" data-id="${esc(c.id)}" aria-expanded="${open}">${open ? '收起依据' : '看依据'}${icon('chevron')}</button>
      ${open ? detailHTML(c) : ''}
      <div class="verdicts" role="group" aria-label="拍板">
        ${Object.keys(VERDICTS).map((k) => `<button type="button" class="v ${k === c.suggest ? 'v-primary' : ''}" data-action="decide" data-id="${esc(c.id)}" data-v="${k}">${VERDICTS[k].label}</button>`).join('')}
      </div>
    </article>`;
  }

  function todayView() {
    if ([...S.cards, ...S.backlog].some((c) => !c.decision) && !S.seenAt) {
      S.seenAt = new Date().toISOString();
      api('POST', '/api/today/seen').catch(() => {});
    }
    const backlog = S.backlog.length
      ? `<h2 class="section-h">前几天没拍的<span class="count">${S.backlog.filter((c) => !c.decision).length} 件</span></h2><p class="section-sub">过了三天还没拍，它就不再拿出来了。</p>${S.backlog.map(cardHTML).join('')}`
      : '';
    return todayHead() + S.trying.filter((t) => t.due).map(dueHTML).join('') + S.cards.map(cardHTML).join('') + backlog;
  }

  // ---------- 跟进 ----------

  function tryHTML(it) {
    const pct = Math.round((it.day / it.total) * 100);
    let tail;
    if (it.result === 'go') {
      tail = '<p class="note">成了。已经记进对账。之后它会少拿同类的“要不要试”来问你，多给你下一步。</p>';
    } else if (it.result === 'stop') {
      tail = '<p class="note">停了。已记进对账，同类的事以后少推给你。</p>';
    } else if (ui.asking[it.id] || it.due) {
      tail = `<div class="row"><button type="button" class="btn" data-action="result" data-id="${esc(it.id)}" data-r="go">成了，继续做</button><button type="button" class="btn ghost" data-action="result" data-id="${esc(it.id)}" data-r="stop">没成，停掉</button></div>`;
    } else {
      tail = `<div class="row"><button type="button" class="btn" data-action="handoff" data-id="${esc(it.id)}">交给 AI 开工</button><button type="button" class="btn ghost" data-action="ask" data-id="${esc(it.id)}">有结果了</button></div>`;
    }
    return `<article class="item ${it.due ? 'due' : ''}">
      <div class="card-meta"><span>${esc(it.goal)}</span><span>第 ${it.day} 天，共 ${it.total} 天</span>${it.fromToday ? '<span class="flag">今天开始</span>' : ''}${it.due ? '<span class="flag">到期了</span>' : ''}</div>
      <h3 class="item-title">${esc(it.title)}</h3>
      <div class="bar" role="img" aria-label="第 ${it.day} 天，共 ${it.total} 天"><span style="width:${pct}%"></span></div>
      <ul class="check">${it.steps.map((s, i) => `<li><label><input type="checkbox" data-change="step" data-id="${esc(it.id)}" data-i="${i}" ${s.done ? 'checked' : ''} ${it.result ? 'disabled' : ''}><span>${esc(s.t)}</span></label></li>`).join('')}</ul>
      <dl class="facts"><div><dt>算成立</dt><dd>${esc(it.pass)}</dd></div><div><dt>止损线</dt><dd>${esc(it.stop)}</dd></div></dl>
      ${tail}
    </article>`;
  }

  function waitHTML(it) {
    const now = it.since ? `已盯 ${it.since} 天。${esc(it.status)}` : esc(it.status);
    return `<article class="item ${it.hit ? 'due' : ''}">
      ${it.hit ? '<div class="card-meta"><span>条件出现了</span></div>' : ''}
      <h3 class="item-title">${esc(it.title)}</h3>
      <dl class="facts"><div><dt>等什么</dt><dd>${esc(it.waitFor)}</dd></div><div><dt>现在</dt><dd>${now}</dd></div></dl>
      <div class="row"><button type="button" class="btn ghost" data-action="drop-wait" data-id="${esc(it.id)}">不等了，放掉</button></div>
    </article>`;
  }

  function ledgerHTML(e) {
    let tail = '';
    if (e.reopened) tail = '<span class="d">已记下，下次写卡时重新考虑</span>';
    else if (e.v === 'pass') tail = `<button type="button" class="btn ghost" data-action="reopen" data-id="${esc(e.id)}">重新考虑</button>`;
    return `<li><span class="mini-stamp" aria-hidden="true">${VERDICTS[e.v].mark}</span>
      <div class="grow"><p class="t">${esc(e.title)}<span class="tagline">${esc(e.tag)}</span></p><p class="d">${esc(e.when.slice(5))}　${esc(e.outcome)}</p></div>${tail}</li>`;
  }

  function followView() {
    const L = S.ledger;
    const active = S.trying.filter((t) => !t.result).length;
    return `<header class="head"><h1 class="lead">跟进</h1><p class="sub">拍完板的事，它替你盯着。</p></header>
      <h2 class="section-h">在试<span class="count">${active} 件</span></h2>
      ${S.trying.map(tryHTML).join('') || '<p class="empty">现在没有在试的事。</p>'}
      <h2 class="section-h">在等<span class="count">${S.waiting.length} 件</span></h2>
      <p class="section-sub">条件出现之前，它不会拿这些事打扰你。每天刷完，它会对照一遍。</p>
      ${S.waiting.map(waitHTML).join('') || '<p class="empty">现在没有在等的事。</p>'}
      <h2 class="section-h">对账<span class="count">${esc(L.month)}</span></h2>
      <p class="section-sub">当时的判断，后来怎样了。放过的事满一个月，它会回头告诉你放得对不对。</p>
      <div class="cells c3">${L.stats.map((s) => `<div><p class="n">${esc(s.n)}</p><p class="l">${esc(s.l)}</p></div>`).join('')}</div>
      ${L.entries.length ? `<ul class="list">${L.entries.map(ledgerHTML).join('')}</ul>` : '<p class="empty">还没有记录。你拍过的每一次板都会记在这里。</p>'}`;
  }

  // ---------- 信号 ----------

  const sigQuery = (extra = {}) => {
    const q = new URLSearchParams({ range: String(ui.sig.range), ...extra });
    return q.toString();
  };

  async function loadSignals() {
    const g = ui.sig;
    try {
      if (g.tab === 'shifts') {
        g.shifts = (await api('GET', `/api/signals/shifts?${sigQuery()}`)).shifts;
      } else {
        const extra = {};
        if (g.fate) extra.fate = g.fate;
        if (g.source) extra.source = g.source;
        if (g.q) extra.q = g.q;
        const out = await api('GET', `/api/signals/items?${sigQuery(extra)}`);
        g.items = out.items;
        g.total = out.total;
      }
    } catch (err) {
      toast(err.message);
    }
    if (route() === 'signals') render();
  }

  function itemWhy(it) {
    if (it.fate === 'shift' && it.shift) {
      const tail = it.shift.fate === 'card' ? '<span class="fate-card">写成了卡</span>' : it.shift.fate === 'skipped' ? `没写成卡：${esc(it.shift.reason)}` : '等着写卡';
      return `归入变化 <b>${esc(it.shift.title)}</b>，${tail}`;
    }
    return `${FATES[it.fate] || it.fate}${it.reason ? `：${esc(it.reason)}` : ''}`;
  }

  function itemLi(it) {
    const url = safeUrl(it.url);
    const canRescue = !it.rescued && (it.fate === 'offtopic' || it.fate === 'weak');
    return `<li>
      <div class="top"><span class="src">${esc(it.from || it.source)}</span><span>${esc(ago(it.at) || it.day.slice(5))}</span>${it.score != null ? `<span>来源评分 ${Math.round(it.score)}</span>` : ''}</div>
      <p class="t">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(it.title)}</a>` : esc(it.title)}</p>
      <p class="why">${itemWhy(it)}</p>
      ${canRescue ? `<div class="acts"><button type="button" class="link" data-action="rescue" data-id="${esc(it.id)}">这条我想看，捞回来</button></div>` : ''}
      ${it.rescued ? '<p class="why">你捞回来的，下一次优先处理。</p>' : ''}
    </li>`;
  }

  function shiftLi(s) {
    const open = !!ui.sig.openShift[s.id];
    const items = ui.sig.shiftItems[s.id];
    const fate = s.fate === 'card'
      ? `<span class="fate-card">写成了卡：${esc(s.cardTitle)}</span>`
      : s.fate === 'skipped' ? `没写成卡：${esc(s.reason)}` : '等着写卡';
    return `<li>
      <div class="top"><span class="kind">${esc(s.kind)}</span><span>${esc(s.day.slice(5))}</span><span>${s.count} 条依据</span><span>对：${esc(s.who)}</span></div>
      <p class="t">${esc(s.title)}</p>
      <p>${esc(s.shift)}</p>
      <p class="why">${fate}</p>
      <div class="acts"><button type="button" class="link" data-action="shift-items" data-id="${esc(s.id)}" aria-expanded="${open}">${open ? '收起依据' : '看依据'}</button></div>
      ${open ? `<div class="sub">${items ? items.map((it) => { const u = safeUrl(it.url); return `<span><span class="src">${esc(it.from)}</span> ${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(it.title)}</a>` : esc(it.title)}</span>`; }).join('') : '正在取…'}</div>` : ''}
    </li>`;
  }

  function signalsView() {
    const g = ui.sig;
    const f = g.range === 1 ? S.funnel.today : S.funnel.week;
    const span = g.range === 1 ? '今天' : '近 7 天';
    const pipes = [
      ['它', '刷', '盯着你配置的信号源', false],
      ['它', '筛', '去重，归并成“什么变得可能了”', false],
      ['它', '译', '对照你的档案，写成你的版本', false],
      ['你', '拍板', '三选一：试、等、放', true],
      ['它', '跟', '陪你试，替你盯，到期对账', false],
    ];
    const cell = (n, label, tab, fate, on) => `<button type="button" data-action="sig-view" data-tab="${tab}" data-fate="${fate}" aria-pressed="${on}"><p class="n">${num(n)}</p><p class="l">${label}</p></button>`;
    const chip = (fate, label, n) => `<button type="button" class="chip" data-action="sig-view" data-tab="items" data-fate="${fate}" aria-pressed="${g.tab === 'items' && g.fate === fate}">${label}<span class="n">${num(n)}</span></button>`;

    let detail;
    if (g.tab === 'shifts') {
      detail = g.shifts === null ? '<p class="empty">正在取…</p>'
        : g.shifts.length ? `<ul class="rows">${g.shifts.map(shiftLi).join('')}</ul>`
          : `<p class="empty">${span}还没有归并出变化。${S.llm.live ? '' : '归并要用模型，现在还没接上。'}</p>`;
    } else {
      detail = g.items === null ? '<p class="empty">正在取…</p>'
        : g.items.length ? `<ul class="rows">${g.items.map(itemLi).join('')}${g.total > g.items.length ? `<li class="more-row">共 ${num(g.total)} 条，这里显示前 ${g.items.length} 条。用上面的筛选或搜索缩小范围。</li>` : ''}</ul>`
          : '<p class="empty">没有符合条件的条目。</p>';
    }

    return `<header class="head"><h1 class="lead">信号</h1><p class="sub">它替你刷的地方，和它筛的过程。每一条去了哪、为什么，都能查。</p></header>
      <h2 class="section-h">它怎么工作</h2>
      <div class="pipeline">${pipes.map(([who, act, what, you]) => `<div class="pipe ${you ? 'you' : ''}"><span class="who">${who}</span><span class="act">${act}</span><span class="what">${what}</span></div>`).join('')}</div>

      <h2 class="section-h">它筛了什么</h2>
      <div class="seg" role="group" aria-label="时间范围">
        <button type="button" data-action="sig-range" data-range="1" aria-pressed="${g.range === 1}">今天</button>
        <button type="button" data-action="sig-range" data-range="7" aria-pressed="${g.range === 7}">近 7 天</button>
      </div>
      <div class="cells c4">
        ${cell(f.scanned, `${span}它看了`, 'items', '', g.tab === 'items' && !g.fate)}
        ${cell(f.relevant, '和你能做的事有关', 'items', 'shift', g.tab === 'items' && g.fate === 'shift')}
        ${cell(f.shifts, '归并成的变化', 'shifts', '', g.tab === 'shifts')}
        ${cell(f.cards, '写成卡交给你', 'shifts', '', false)}
      </div>
      <div class="filters" role="group" aria-label="被略过的">
        <span class="reasons-label">被略过的 ${num(f.dup + f.weak + f.offtopic)} 条，点开看理由：</span>
        ${chip('offtopic', '无关', f.offtopic)}${chip('weak', '来源评分低', f.weak)}${chip('dup', '重复', f.dup)}${f.pending ? chip('new', '还没筛', f.pending) : ''}
      </div>
      ${g.tab === 'items' ? `<div class="filters">
        <label class="sr" for="sig-source">来源</label>
        <select id="sig-source" data-change="sig-source"><option value="">全部来源</option>${S.sources.map((s) => `<option value="${esc(s.id)}" ${g.source === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="drop" ${g.source === 'drop' ? 'selected' : ''}>你丢的</option></select>
        <form data-form="sig-search"><input name="q" aria-label="在刷到的条目里搜" placeholder="在刷到的条目里搜" value="${esc(g.q)}" autocomplete="off"><button class="chip" type="submit">搜</button></form>
      </div>` : ''}
      ${detail}

      <h2 class="section-h">信号源</h2>
      <p class="section-sub">它每天从这些地方找。你可以关掉，也可以加自己的。</p>
      <ul class="list">${S.sources.map((s) => `<li class="${s.on ? '' : 'off'}">
        <div class="grow"><p class="t">${esc(s.name)}</p><p class="d">${esc(s.desc)}${s.scanned ? `　近 7 天 ${num(s.scanned)} 条，进了 ${s.picked} 张卡` : ''}</p>
          ${s.error ? `<p class="d src-err">上次没抓到：${esc(s.error)}</p>` : s.lastOkAt ? `<p class="d">上次抓取：${esc(ago(s.lastOkAt))}</p>` : ''}</div>
        ${s.builtin ? '' : `<button type="button" class="btn ghost" data-action="rm-source" data-id="${esc(s.id)}" aria-label="删除信号源：${esc(s.name)}">删除</button>`}
        ${s.runnable ? `<button type="button" class="switch" role="switch" aria-checked="${s.on}" aria-label="${esc(s.name)}" data-action="switch" data-id="${esc(s.id)}"></button>` : ''}</li>`).join('')}</ul>
      <form class="add" data-form="source"><input name="s" aria-label="添加信号源" placeholder="贴一个订阅地址、X 账号或关键词" autocomplete="off" required maxlength="300"><button class="btn" type="submit">添加</button></form>

      <h2 class="section-h">你丢进来的</h2>
      <p class="section-sub">你自己刷到的东西，随手丢给它读。从上面捞回来的条目也在这里。</p>
      ${S.drops.length ? `<ul class="list">${S.drops.map((d) => `<li><div class="grow"><p class="t">${esc(d.text)}</p><p class="d">${esc(d.status)}</p></div></li>`).join('')}</ul>` : '<p class="empty">还没有。</p>'}
      <div class="row"><button type="button" class="btn ghost" data-action="open-drop">丢一个给它</button></div>`;
  }

  // ---------- 我 ----------

  function chipsHTML(list, key, placeholder, scope) {
    return `<div class="chips">${list.map((t, i) => `<span class="tag">${esc(t)}<button type="button" aria-label="删除：${esc(t)}" data-action="rm-tag" data-scope="${scope}" data-key="${key}" data-i="${i}">${icon('close')}</button></span>`).join('')}</div>
      <form class="add" data-form="tag" data-scope="${scope}" data-key="${key}"><input name="t" aria-label="${placeholder}" placeholder="${placeholder}" autocomplete="off" required maxlength="60"><button class="btn ghost" type="submit">添加</button></form>`;
  }

  function meTabs(active) {
    return `<nav class="me-tabs" aria-label="我的模块"><a href="#/me" ${active === 'profile' ? 'aria-current="page"' : ''}>档案</a><a href="#/me/config" ${active === 'config' ? 'aria-current="page"' : ''}>配置</a></nav>`;
  }

  function meView() {
    const me = S.profile;
    const p = S.push;
    const lastPush = p.last
      ? `${esc(p.last.day.slice(5))}：${p.last.channel === 'skip' ? `没有推送。${esc(p.last.body)}` : p.last.channel === 'none' ? `该推的内容是“${esc(p.last.body)}”，但还没配置通道，所以没发出去` : `${p.last.ok ? '已发' : `没发成（${esc(p.last.error || '')}）`}：“${esc(p.last.body)}”`}`
      : '还没有推送记录。';
    return `<header class="head"><p class="eyebrow">我</p><h1 class="lead">让它更懂你。</h1><p class="sub">你改一处，下一次的卡就会变。</p></header>${meTabs('profile')}
      <h2 class="section-h">目标</h2>
      <p class="section-sub">排在前面的优先。每张卡都会标明它对应哪个目标。</p>
      ${me.goals.length ? `<ul class="list">${me.goals.map((g, i) => `<li><span class="idx">${i + 1}</span><div class="grow"><p class="t">${esc(g)}</p></div>
        ${i > 0 ? `<button type="button" class="btn ghost" aria-label="上移：${esc(g)}" data-action="goal-up" data-scope="me" data-i="${i}">上移</button>` : ''}
        <button type="button" class="btn ghost" aria-label="删除目标：${esc(g)}" data-action="rm-tag" data-scope="me" data-key="goals" data-i="${i}">删除</button></li>`).join('')}</ul>` : '<p class="empty">还没有目标。没有目标，它就不知道什么事值得交给你。</p>'}
      <form class="add" data-form="tag" data-scope="me" data-key="goals"><input name="t" aria-label="添加一个目标" placeholder="添加一个目标，例如“副业：做内容，积累流量”" autocomplete="off" required maxlength="80"><button class="btn ghost" type="submit">添加</button></form>
      <h2 class="section-h">能投入的</h2>
      <div class="fields">
        <label class="field">每周能投入的时间<span class="in"><input type="number" min="1" max="80" value="${Number(me.hours)}" data-change="num" data-scope="me" data-key="hours">小时</span></label>
        <label class="field">每月愿意花的钱<span class="in">¥<input type="number" min="0" step="50" value="${Number(me.budget)}" data-change="num" data-scope="me" data-key="budget"></span></label>
      </div>
      <h2 class="section-h">你有的</h2>
      ${chipsHTML(me.have, 'have', '添加一项技能或资源', 'me')}
      <h2 class="section-h">不做的</h2>
      ${chipsHTML(me.wont, 'wont', '添加一条底线', 'me')}
      <h2 class="section-h">它从你的拍板里学到的</h2>
      <p class="section-sub">这些是它的推断。不对就撤掉，它不会再按这条筛。</p>
      ${me.learned.length ? `<ul class="list">${me.learned.map((l, i) => `<li class="${l.off ? 'off' : ''}"><div class="grow"><p class="t">${esc(l.t)}</p><p class="d">${esc(l.e)}</p></div>
        <button type="button" class="btn ghost" data-action="learned" data-i="${i}">${l.off ? '恢复' : '不对'}</button></li>`).join('')}</ul>` : '<p class="empty">还没有。等你拍过十来次板，它会把看出来的偏好写在这里，由你确认或撤掉。现在它已经会在写卡时参考你最近的拍板和理由。</p>'}
      <h2 class="section-h">它什么时候找你</h2>
      <p class="section-sub">每天到这个时间它先开口，推一条消息给你，点开就是当天的卡。没有够格的事就不推。</p>
      <div class="fields">
        <label class="field">每天推送的时间<span class="in"><input type="time" value="${esc(me.pushTime)}" data-change="time" data-scope="me" data-key="pushTime"></span></label>
        <div class="field">推送到哪<span class="in" style="font-size:14px">${p.channels.length ? esc(p.channels.map((c) => c.name).join('、')) : '还没配置通道'}</span></div>
      </div>
      <p class="note">${p.channels.length ? '' : '现在走微信：把 Server酱的 SendKey 或企业微信群机器人地址放进项目的 .secrets/push.env，重启后生效，步骤见 README。'}最近一次：${lastPush}</p>
      ${p.channels.length ? '<div class="row"><button type="button" class="btn ghost" data-action="push-test">发一条测试消息</button></div>' : ''}
      <div class="row"><a class="btn ghost" href="#/start" style="display:inline-flex;align-items:center;text-decoration:none">重新走一遍建档</a></div>`;
  }

  const providerOf = (id) => ui.llm?.providers.find((p) => p.id === id);
  const connectionOf = (id) => ui.llm?.connections.find((c) => c.id === id);

  function newConnection(mode, providerId) {
    const provider = providerOf(providerId || (mode === 'subscription' ? 'openai' : 'deepseek'));
    ui.llmForm = { name: '', mode, providerId: provider.id, baseUrl: provider.baseUrl, cliCommand: '', apiKey: '', translateModel: '', siftModel: '' };
    ui.llmTest = '';
    ui.showKey = false;
    render();
    $('#connection-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function configView() {
    if (!ui.llm) return `<header class="head"><p class="eyebrow">我</p><h1 class="lead">配置</h1></header>${meTabs('config')}<p class="empty">正在读取模型连接…</p><button class="btn ghost" data-action="llm-reload">重新读取</button>`;
    const l = ui.llm;
    const active = connectionOf(l.activeConnectionId);
    return `<header class="head"><p class="eyebrow">我 / 配置</p><h1 class="lead">模型你来选，卡交给它写。</h1><p class="sub">连接你已有的订阅，或带上自己的密钥。</p></header>
      ${meTabs('config')}
      <section class="model-current" aria-label="当前使用的模型">
        <div class="model-current-top"><span class="eyebrow">写卡的模型</span><span class="connection-status ${active ? 'selected' : ''}"><i></i>${active ? '已启用' : '待连接'}</span></div>
        <h2>${active ? esc(active.name) : '接上模型，它才开始写卡。'}</h2>
        <p>${active ? `${esc(providerOf(active.providerId)?.name)} · ${active.mode === 'subscription' ? '你的订阅' : '你的 API 密钥'}${active.mode === 'subscription' ? ' · 本机连接' : ''}` : '它会先把刷到的信息归并成变化，再对照你的档案，写成每天最多三张卡。'}</p>
        ${active ? `<div class="model-jobs"><div><span>01 / 归并信息</span><strong>${esc(active.siftModel || '订阅默认模型')}</strong></div><div><span>02 / 写决策卡</span><strong>${esc(active.translateModel || '订阅默认模型')}</strong></div></div><div class="row"><button class="text-action" data-action="llm-edit" data-id="${esc(active.id)}">修改连接</button><button class="text-action muted" data-action="llm-pause" ${ui.busy ? 'disabled' : ''}>暂停使用</button></div>` : ''}
      </section>
      <div class="section-heading"><h2 class="section-h">两种接入，选你方便的</h2><span class="small-note">额度与费用都在你的账户</span></div>
      <div class="access-ways">
        <button class="access-way ${ui.llmForm?.mode === 'subscription' ? 'on' : ''}" data-action="llm-new" data-mode="subscription" ${ui.busy ? 'disabled' : ''}><span class="way-number">01 / 订阅连接</span><b>用我已有的订阅 <span aria-hidden="true">↗</span></b><span>ChatGPT / Codex、Claude。<br>通过本机已登录的工具连接。</span><em>使用你的订阅额度</em></button>
        <button class="access-way ${ui.llmForm?.mode === 'byok' ? 'on' : ''}" data-action="llm-new" data-mode="byok" ${ui.busy ? 'disabled' : ''}><span class="way-number">02 / 自带密钥 · BYOK</span><b>用我自己的 API Key <span aria-hidden="true">↗</span></b><span>选择服务商，填写密钥和模型。<br>也支持自定义兼容接口。</span><em>由服务商按用量计费</em></button>
      </div>
      ${ui.llmForm ? llmFormHTML() : ''}
      <div class="section-heading"><h2 class="section-h">我的连接 <span class="count">${l.connections.length}</span></h2><span class="small-note">保存多条，随时切换</span></div>
      ${l.connections.length ? `<ul class="connection-list">${l.connections.map((c) => {
        const p = providerOf(c.providerId);
        const using = c.id === l.activeConnectionId;
        return `<li><div class="connection-row"><span class="provider-mark" aria-hidden="true">${esc(p?.mark)}</span><div class="grow"><p class="connection-title">${esc(c.name)} ${using ? '<span class="kind current-tag">使用中</span>' : ''}</p><p class="connection-detail">${esc(p?.name)} · ${c.mode === 'subscription' ? '订阅 / 本机' : 'BYOK'} · ${esc(c.translateModel || '订阅默认模型')}</p></div></div><div class="connection-actions"><button class="text-action" data-action="llm-edit" data-id="${esc(c.id)}" ${ui.busy ? 'disabled' : ''}>编辑</button>${using ? '' : `<button class="text-action" data-action="llm-use" data-id="${esc(c.id)}" ${ui.busy ? 'disabled' : ''}>使用这条</button><button class="text-action muted" data-action="llm-delete" data-id="${esc(c.id)}" ${ui.busy ? 'disabled' : ''}>${ui.deletingConnection === c.id ? '确认删除' : '删除'}</button>`}</div></li>`;
      }).join('')}</ul>` : '<div class="connections-empty"><span class="empty-seal" aria-hidden="true">连</span><p>还没有连接</p><span>从上面选一种方式，把你常用的模型接过来。</span></div>'}
      <footer class="model-footnote"><p>拍板负责筛信息、写决策卡，不提供模型或售卖额度。</p><p>订阅额度由服务商管理；密钥保存在运行拍板的机器上，保存后不再回显。暂停或额度用完时，不会自动切换到付费连接。</p></footer>`;
  }

  function llmFormHTML() {
    const d = ui.llmForm;
    const subscription = d.mode === 'subscription';
    const provider = providerOf(d.providerId);
    const adapter = ui.llm.subscriptionAdapters.find((a) => a.providerId === d.providerId);
    const saved = connectionOf(d.id);
    const hasKey = saved?.hasKey && saved.providerId === d.providerId && saved.baseUrl === d.baseUrl;
    const field = (key, label, placeholder, required = false, type = 'text') => `<label class="model-field" for="model-${key}"><span>${label}${required ? ' <span class="accent">*</span>' : ''}</span><input id="model-${key}" name="${key}" type="${type}" value="${esc(d[key])}" placeholder="${esc(placeholder)}" data-input="llm" data-key="${key}" autocomplete="off" spellcheck="false" ${required ? 'required' : ''} maxlength="${key === 'apiKey' ? '4000' : key === 'name' ? '60' : '1000'}"></label>`;
    const providers = ui.llm.providers.filter((p) => !subscription || ui.llm.subscriptionAdapters.some((a) => a.providerId === p.id));
    return `<section class="connection-editor" id="connection-editor"><form data-form="model" id="model-form">
      <div class="editor-heading"><div><p class="eyebrow">${d.id ? '编辑连接' : '添加连接'}</p><h2>${subscription ? '连接你的订阅' : '带上自己的密钥'}</h2></div><button class="icon-button" type="button" data-action="llm-cancel" aria-label="关闭连接编辑器" ${ui.busy ? 'disabled' : ''}>${icon('close')}</button></div>
      <fieldset ${ui.busy ? 'disabled' : ''}><legend class="sr">连接信息</legend>
      <div class="model-field"><span>服务商</span><div class="provider-options">${providers.map((p) => `<button type="button" data-action="llm-provider" data-id="${p.id}" aria-pressed="${d.providerId === p.id}">${esc(subscription ? ui.llm.subscriptionAdapters.find((a) => a.providerId === p.id).name : p.name)}</button>`).join('')}</div></div>
      ${subscription ? `<div class="subscription-note"><strong>在运行拍板的这台机器上登录</strong><p>${esc(adapter.description)}</p><ol><li>安装 ${d.providerId === 'openai' ? 'Codex CLI' : 'Claude Code'}，<a href="${esc(adapter.docsUrl)}" target="_blank" rel="noopener noreferrer">查看官方说明 ↗</a></li><li>在终端运行 <code>${esc(adapter.login)}</code>，用你的订阅账户登录。</li><li>回到这里测试连接，再保存使用。</li></ol><p class="small-note">当前为本机个人实验接入，尚未接入网页官方授权，也不代表已获托管产品供模授权。订阅剩余额度请在服务商处查看。</p></div>` : ''}
      ${field('name', '连接名称', `例如：我的 ${subscription ? adapter.name + ' 订阅' : provider.name + ' 密钥'}`)}
      ${subscription ? '' : field('baseUrl', '接口地址 · Base URL', 'https://…/v1', true, 'url') + `<div class="key-field">${field('apiKey', 'API 密钥', hasKey ? '已保存，留空保留原密钥' : '粘贴你自己的 API Key', !hasKey, ui.showKey ? 'text' : 'password')}<button type="button" class="text-action" data-action="llm-key">${ui.showKey ? '隐藏密钥' : '显示密钥'}</button></div>`}
      <div class="model-field-pair">${field('translateModel', '写卡用的模型', subscription ? '留空使用订阅默认模型' : '填写服务商控制台中的模型名', !subscription)}${field('siftModel', '归并用的模型', '留空则与写卡相同')}</div>
      <p class="small-note">归并处理的信息较多，可以选成本更低的模型。测试与重试也会消耗你的额度。</p>
      ${subscription ? `<details class="model-advanced"><summary>高级设置</summary>${field('cliCommand', '本机工具路径', adapter.command + '（或可执行文件的完整路径）')}</details>` : ''}
      </fieldset>
      ${ui.llmTest ? `<div class="connection-result ${ui.llmTestOk ? 'ok' : ''}" role="status">${esc(ui.llmTest)}</div>` : ''}
      <div class="editor-actions"><button type="button" class="btn ghost" data-action="llm-test" ${ui.busy ? 'disabled' : ''}>${ui.busy === 'llm-test' ? '<span class="spin"></span>正在测试' : '测试连接'}</button><div class="row"><button type="submit" class="btn ghost" value="save" ${ui.busy ? 'disabled' : ''}>仅保存</button><button type="submit" class="btn" value="use" ${ui.busy ? 'disabled' : ''}>${ui.busy === 'llm-save' ? '正在保存…' : '保存并使用'}</button></div></div>
      <p class="small-note">${subscription ? '拍板不读取或保存你的订阅登录凭据。只接受订阅账户登录，不回退到 API 计费。' : '密钥只用于你指定的服务商与地址；切换服务商或地址后需重新填写。'}</p>
      </form></section>`;
  }

  async function loadLlm() {
    try { ui.llm = await api('GET', '/api/model-config'); } catch (err) { toast(err.message); }
    if (route() === 'me/config') render();
  }

  async function saveLlm(use) {
    if (ui.busy || !ui.llmForm || !$('#model-form')?.reportValidity()) return;
    const draft = { ...ui.llmForm };
    ui.busy = 'llm-save';
    render();
    try {
      let out = await api('PUT', '/api/model-config/connections', draft);
      ui.llm = out;
      S = out.state;
      ui.llmForm = null;
      ui.llmTest = '';
      if (use) {
        out = await api('PUT', '/api/model-config/active', { id: out.savedId });
        ui.llm = out;
        S = out.state;
      }
      toast(use ? '已保存，下一次写卡使用这条连接' : '连接已保存');
    } catch (err) {
      ui.llmTest = err.message;
      ui.llmTestOk = false;
      toast(err.message);
    } finally { ui.busy = ''; render(); }
  }

  async function testLlm() {
    if (ui.busy || !ui.llmForm || !$('#model-form')?.reportValidity()) return;
    const draft = { ...ui.llmForm };
    ui.busy = 'llm-test';
    ui.llmTest = '';
    render();
    try {
      const out = await api('POST', '/api/model-config/test', draft);
      ui.llmTestOk = out.ok;
      ui.llmTest = out.ok ? `连接测试通过（${(out.ms / 1000).toFixed(1)} 秒）。${draft.id ? '修改后请保存生效。' : '保存后就能使用。'}` : out.checks.filter((c) => !c.ok).map((c) => `${c.purpose}：${c.error}`).join('；');
    } catch (err) { ui.llmTestOk = false; ui.llmTest = err.message; }
    finally { ui.busy = ''; render(); }
  }

  async function useConnection(id) {
    if (ui.busy) return;
    ui.busy = 'llm-use';
    render();
    try {
      const out = await api('PUT', '/api/model-config/active', { id });
      ui.llm = out;
      S = out.state;
      toast(id ? '已切换，下一次写卡使用这条连接' : '已暂停写卡，连接仍然保留');
    } catch (err) { toast(err.message); }
    finally { ui.busy = ''; render(); }
  }

  // ---------- 建档 ----------

  const HINTS = {
    goals: ['副业：做内容，积累流量', '本职：找到讲得出去的产品方向', '作品：做出一个属于自己的作品', '收入：做一个能收钱的小产品'],
    have: ['会用 AI 写代码', '懂产品', '会剪视频', '有一批读者或粉丝', '有一台闲置电脑'],
    wont: ['不露脸', '不碰需要牌照的事', '不做要先垫钱囤货的事', '不影响本职工作'],
  };

  function startDraft() {
    if (!ui.start) {
      const p = S.profile;
      ui.start = { goals: [...p.goals], hours: p.hours || '', budget: p.budget || '', have: [...p.have], wont: [...p.wont], pushTime: p.pushTime };
    }
    return ui.start;
  }

  function startView() {
    const d = startDraft();
    const hints = (key) => `<div class="hints"><span>比如：</span>${HINTS[key].filter((h) => !d[key].includes(h)).map((h) => `<button type="button" class="chip" data-action="hint" data-key="${key}" data-t="${esc(h)}">${esc(h)}</button>`).join('')}</div>`;
    const ready = d.goals.length && Number(d.hours) > 0;
    return `<header class="head"><p class="eyebrow">第一次使用</p><h1 class="lead">先让它认识你。</h1>
      <p class="sub">它靠这份档案，把“别人做了什么”写成“你可以做什么”。五项，两三分钟。之后随时能在「我」里改。</p></header>
      ${S.profile.fromSeed ? '<p class="note">下面是它根据你之前聊过的内容起草的。不对的地方直接改，空着的补上，再确认。</p>' : ''}
      ${S.llm.live ? `<section class="step"><h2>不想一项项填？</h2><p>贴一段关于你自己的话，自我介绍、简历片段、聊天记录都行。它整理成草稿，你再改。</p>
        <form data-form="draft"><label class="sr" for="draft-text">关于你自己的一段话</label><textarea id="draft-text" name="text" placeholder="例如：我在一家硬件公司做产品，想用业余时间做点内容……" maxlength="6000">${esc(ui.draftText)}</textarea>
        <div class="row" style="margin-top:10px"><button class="btn ghost" type="submit" ${ui.busy === 'draft' ? 'disabled' : ''}>${ui.busy === 'draft' ? '<span class="spin"></span>正在整理' : '让它起草'}</button></div></form>
        ${ui.questions.length ? `<p>它还想知道：${ui.questions.map(esc).join('；')}</p>` : ''}</section>` : ''}

      <section class="step"><h2><span class="no">1</span>你现在最想要什么？</h2><p>最多三个，排在前面的优先。写成“类别：具体方向”，它会在每张卡上标明对应哪一个。</p>
        ${d.goals.map((g, i) => `<div class="goal-row"><span class="idx">${i + 1}</span><span class="grow">${esc(g)}</span>
          ${i > 0 ? `<button type="button" class="btn ghost" aria-label="上移：${esc(g)}" data-action="goal-up" data-scope="start" data-i="${i}">上移</button>` : ''}
          <button type="button" class="btn ghost" aria-label="删除：${esc(g)}" data-action="rm-tag" data-scope="start" data-key="goals" data-i="${i}">删除</button></div>`).join('')}
        ${d.goals.length < 3 ? `<form class="add" data-form="tag" data-scope="start" data-key="goals"><input name="t" aria-label="添加一个目标" placeholder="添加一个目标" autocomplete="off" required maxlength="80"><button class="btn ghost" type="submit">添加</button></form>${hints('goals')}` : ''}
      </section>

      <section class="step"><h2><span class="no">2</span>你能投入多少？</h2><p>它给的每个试做方案，都不会超过这个数。照实填，填多了卡就不准。</p>
        <div class="fields">
          <label class="field">每周能投入的时间<span class="in"><input type="number" min="1" max="80" value="${esc(d.hours)}" placeholder="6" data-change="num" data-scope="start" data-key="hours">小时</span></label>
          <label class="field">每月愿意花的钱<span class="in">¥<input type="number" min="0" step="50" value="${esc(d.budget)}" placeholder="300" data-change="num" data-scope="start" data-key="budget"></span></label>
        </div>
      </section>

      <section class="step"><h2><span class="no">3</span>你手上有什么？</h2><p>技能、设备、账号、人脉都算。它用这些来回答“为什么是你”。</p>
        ${chipsHTML(d.have, 'have', '添加一项技能或资源', 'start')}${hints('have')}
      </section>

      <section class="step"><h2><span class="no">4</span>什么事不做？</h2><p>你的底线。碰到这些，它直接略过，不会拿来问你。可以先空着。</p>
        ${chipsHTML(d.wont, 'wont', '添加一条底线', 'start')}${hints('wont')}
      </section>

      <section class="step"><h2><span class="no">5</span>它每天什么时候找你？</h2><p>到这个时间它先开口。没有够格的事，就不打扰你。</p>
        <div class="fields"><label class="field">每天推送的时间<span class="in"><input type="time" value="${esc(d.pushTime)}" data-change="time" data-scope="start" data-key="pushTime"></span></label></div>
      </section>

      <div class="cta">
        <button type="button" class="btn" data-action="start-done" ${ready && ui.busy !== 'start' ? '' : 'disabled'}>${ui.busy === 'start' ? '<span class="spin"></span>正在保存' : '就这样，开始替我刷'}</button>
        <p>${ready ? '还有一项它会自己补：从你的拍板里学到的偏好。那一项不用填，用着用着就有了。' : '至少要有一个目标，并且填上每周能投入的小时数。'}</p>
      </div>`;
  }

  // ---------- 渲染与路由 ----------

  const VIEWS = { today: todayView, follow: followView, signals: signalsView, me: meView, 'me/config': configView, start: startView };
  const route = () => {
    const r = location.hash.replace(/^#\/?/, '');
    if (S && !S.profile.confirmed && r !== 'start') return 'start';
    return VIEWS[r] ? r : 'today';
  };

  function render() {
    if (!S) return;
    const r = route();
    const left = leftCount() + S.trying.filter((t) => t.due).length;
    $('#nav').innerHTML = NAV.map(([k, label]) => `<a href="#/${k}" ${(k === r || k === 'me' && r.startsWith('me/')) ? 'aria-current="page"' : ''}>${icon(k)}<span>${label}</span>${k === 'today' && left ? `<span class="badge" aria-label="${left} 件等你">${left}</span>` : ''}</a>`).join('');
    $('#view').classList.toggle('config-col', r === 'me/config');
    $('#view').innerHTML = VIEWS[r]();
    document.title = r === 'start' ? '建档 · 拍板' : `${NAV.find(([k]) => k === r.split('/')[0])[1]} · 拍板`;
    ui.fresh = null;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 3200);
  }

  // ---------- 动作 ----------

  const saveProfile = (patch, msg) => act('PUT', '/api/profile', patch, msg);

  /** 档案里的列表：建档页改草稿，「我」页直接保存。 */
  function editList(scope, key, fn, msg) {
    if (scope === 'start') {
      fn(startDraft()[key]);
      render();
      return;
    }
    const next = [...S.profile[key]];
    fn(next);
    saveProfile({ [key]: next }, msg);
  }

  async function runNow() {
    ui.busy = 'run';
    render();
    await act('POST', '/api/run');
    ui.busy = '';
    ui.sig.items = null;
    ui.sig.shifts = null;
    render();
  }

  function handoffText(it) {
    const me = S.profile;
    return [
      `我想用一个 ${it.total} 天的小试验验证这件事：${it.title}`,
      '',
      '步骤：',
      ...it.steps.map((s, i) => `${i + 1}. ${s.t}${s.done ? '（已完成）' : ''}`),
      '',
      `算成立的标准：${it.pass}`,
      `止损线：${it.stop}`,
      '',
      `我的情况：每周能投入 ${me.hours} 小时，每月预算 ¥${me.budget}。已有：${me.have.join('、') || '（未填）'}。不做：${me.wont.join('、') || '（未填）'}。`,
      '',
      '请从还没完成的第一步开始带我做：先问清你需要我提供什么，再给出这一步的具体产出。不要扩大范围。',
    ].join('\n');
  }

  const actions = {
    toggle(d) { ui.open[d.id] = !ui.open[d.id]; render(); },
    async decide(d) {
      ui.fresh = d.id;
      await act('POST', `/api/cards/${d.id}/decide`, { v: d.v });
      document.getElementById(`card-${d.id}`)?.focus({ preventScroll: true });
    },
    async undo(d) {
      await act('POST', `/api/cards/${d.id}/undo`);
      document.getElementById(`card-${d.id}`)?.focus({ preventScroll: true });
    },
    reason(d) { act('POST', `/api/cards/${d.id}/reason`, { reason: d.r }); },
    ask(d) { ui.asking[d.id] = true; render(); },
    result(d) { act('POST', `/api/trials/${d.id}/result`, { r: d.r }, d.r === 'go' ? '记下了：成了' : '记下了：停掉'); },
    async handoff(d) {
      const it = S.trying.find((x) => x.id === d.id);
      try {
        await navigator.clipboard.writeText(handoffText(it));
        toast('开工说明已复制，贴给你常用的 AI 工具就能开始');
      } catch {
        toast('没能复制到剪贴板，请检查浏览器权限');
      }
    },
    'drop-wait'(d) { act('POST', `/api/waits/${d.id}/drop`, {}, '放掉了，已记进对账'); },
    reopen(d) { act('POST', `/api/ledger/${d.id}/reopen`, {}, '记下了，下次写卡时重新考虑'); },
    run() { runNow(); },

    'sig-range'(d) { ui.sig.range = Number(d.range); ui.sig.items = null; ui.sig.shifts = null; render(); loadSignals(); },
    'sig-view'(d) { ui.sig.tab = d.tab; ui.sig.fate = d.fate || ''; ui.sig.items = null; ui.sig.shifts = d.tab === 'shifts' ? ui.sig.shifts : null; render(); loadSignals(); },
    async 'shift-items'(d) {
      const g = ui.sig;
      g.openShift[d.id] = !g.openShift[d.id];
      render();
      if (g.openShift[d.id] && !g.shiftItems[d.id]) {
        try {
          g.shiftItems[d.id] = (await api('GET', `/api/signals/items?range=30&shift=${encodeURIComponent(d.id)}`)).items;
        } catch (err) { toast(err.message); }
        render();
      }
    },
    async rescue(d) {
      if (await act('POST', `/api/signals/items/${encodeURIComponent(d.id)}/rescue`, {}, '捞回来了，下一次优先处理')) loadSignals();
    },
    switch(d) { act('POST', `/api/sources/${d.id}/toggle`); },
    'rm-source'(d) { act('DELETE', `/api/sources/${d.id}`, {}, '已删除'); },

    'rm-tag'(d) { editList(d.scope, d.key, (list) => list.splice(Number(d.i), 1)); },
    'goal-up'(d) { editList(d.scope, 'goals', (list) => { const i = Number(d.i); [list[i - 1], list[i]] = [list[i], list[i - 1]]; }); },
    hint(d) { const list = startDraft()[d.key]; if (!list.includes(d.t) && (d.key !== 'goals' || list.length < 3)) list.push(d.t); render(); },
    learned(d) {
      const learned = S.profile.learned.map((l, i) => (i === Number(d.i) ? { ...l, off: !l.off } : l));
      saveProfile({ learned });
    },
    async 'start-done'() {
      const d = startDraft();
      ui.busy = 'start';
      render();
      const ok = await act('PUT', '/api/profile', { goals: d.goals, hours: Number(d.hours), budget: Number(d.budget) || 0, have: d.have, wont: d.wont, pushTime: d.pushTime, confirmed: true });
      ui.busy = '';
      if (!ok) return render();
      ui.start = null;
      location.hash = '#/today';
      render();
      // 档案建好就让它刷第一次，不用等到明天早上。
      if (S.llm.live && !S.cards.length && S.run?.stage !== 'done') runNow();
    },
    'push-test'() {
      api('POST', '/api/push/test').then((out) => toast(out.results.map((r) => `${r.name}：${r.ok ? '已发，去微信看看' : `没发成（${r.error}）`}`).join('；'))).catch((err) => toast(err.message));
    },
    'llm-reload'() { loadLlm(); },
    'llm-new'(d) { if (!ui.busy) newConnection(d.mode); },
    'llm-cancel'() { ui.llmForm = null; ui.llmTest = ''; ui.showKey = false; render(); },
    'llm-edit'(d) {
      const c = connectionOf(d.id);
      ui.llmForm = { ...c, apiKey: '' };
      ui.llmTest = ''; ui.showKey = false;
      render(); $('#connection-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    'llm-provider'(d) {
      const draft = ui.llmForm;
      if (draft.providerId === d.id) return;
      Object.assign(draft, { providerId: d.id, baseUrl: providerOf(d.id).baseUrl, apiKey: '', translateModel: '', siftModel: '', cliCommand: '' });
      ui.llmTest = ''; ui.showKey = false; render();
    },
    'llm-key'() {
      ui.showKey = !ui.showKey;
      const input = $('#model-apiKey');
      input.type = ui.showKey ? 'text' : 'password';
      $('[data-action="llm-key"]').textContent = ui.showKey ? '隐藏密钥' : '显示密钥';
    },
    'llm-test'() { testLlm(); },
    'llm-use'(d) { useConnection(d.id); },
    'llm-pause'() { useConnection(null); },
    async 'llm-delete'(d) {
      if (ui.deletingConnection !== d.id) { ui.deletingConnection = d.id; render(); return; }
      ui.busy = 'llm-delete'; render();
      try { ui.llm = await api('DELETE', `/api/model-config/connections/${d.id}`); ui.deletingConnection = null; toast('连接已删除'); }
      catch (err) { toast(err.message); }
      finally { ui.busy = ''; render(); }
    },
    'open-drop'() { $('#drop').showModal(); $('#drop-text').focus(); },
    'close-drop'() { $('#drop').close(); },
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !actions[el.dataset.action] || el.disabled) return;
    actions[el.dataset.action](el.dataset);
  });

  document.addEventListener('change', (e) => {
    const d = e.target.dataset;
    if (d.change === 'step') {
      act('POST', `/api/trials/${d.id}/step`, { i: Number(d.i), done: e.target.checked });
    } else if (d.change === 'num' || d.change === 'time') {
      const value = d.change === 'num' ? Number(e.target.value) || 0 : e.target.value;
      if (d.scope === 'start') {
        startDraft()[d.key] = value;
        render();
      } else if (d.change === 'time') {
        if (value) saveProfile({ pushTime: value }, `好，以后每天 ${pushLabel(value)} 找你`);
      } else {
        saveProfile({ [d.key]: value }, '已更新，下一次的卡会按新的来');
      }

    } else if (d.change === 'sig-source') {
      ui.sig.source = e.target.value;
      ui.sig.items = null;
      render();
      loadSignals();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'draft-text') ui.draftText = e.target.value;
    if (e.target.dataset.input === 'llm' && ui.llmForm) {
      ui.llmForm[e.target.dataset.key] = e.target.value;
      ui.llmTest = '';
      $('.connection-result')?.remove();
      if (e.target.dataset.key === 'baseUrl') {
        const saved = connectionOf(ui.llmForm.id);
        $('#model-apiKey').required = !saved?.hasKey || saved.providerId !== ui.llmForm.providerId || saved.baseUrl !== e.target.value;
        if ($('#model-apiKey').required) $('#model-apiKey').placeholder = '地址已变化，请填写该地址的密钥';
      }
    }
  });

  document.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.id === 'drop-form') {
      const text = $('#drop-text').value.trim();
      if (!text) return;
      $('#drop-text').value = '';
      $('#drop').close();
      act('POST', '/api/drops', { text }, '收到，下一次的卡里给你结论');
      return;
    }
    const kind = form.dataset.form;
    if (kind === 'model') { saveLlm(e.submitter?.value === 'use'); return; }
    if (kind === 'draft') {
      ui.busy = 'draft';
      render();
      try {
        const out = await api('POST', '/api/profile/draft', { text: ui.draftText });
        const d = startDraft();
        Object.assign(d, { goals: out.draft.goals, have: out.draft.have, wont: out.draft.wont, hours: out.draft.hours || d.hours, budget: out.draft.budget || d.budget });
        ui.questions = out.questions || [];
        toast('草稿整理好了，往下逐项确认');
      } catch (err) {
        toast(err.message);
      }
      ui.busy = '';
      render();
      return;
    }
    const input = form.querySelector('input');
    const text = input.value.trim();
    if (kind === 'sig-search') {
      ui.sig.q = text;
      ui.sig.tab = 'items';
      if (text) ui.sig.fate = ''; // 搜索时在所有去向里找
      ui.sig.items = null;
      render();
      loadSignals();
      return;
    }
    if (!text) return;
    if (kind === 'reason') act('POST', `/api/cards/${form.dataset.id}/reason`, { reason: text });
    else if (kind === 'source') act('POST', '/api/sources', { text }, '已添加，下一次开始盯');
    else if (kind === 'tag') editList(form.dataset.scope, form.dataset.key, (list) => { if (!list.includes(text)) list.push(text); });
  });

  function onRoute() {
    render();
    window.scrollTo(0, 0);
    $('#view').focus({ preventScroll: true });
    if (route() === 'signals') loadSignals();
    ui.llmForm = null; ui.llmTest = ''; ui.showKey = false;
    if (route() === 'me/config') loadLlm();
  }
  window.addEventListener('hashchange', onRoute);

  // 页面重新回到前台时取一次最新状态：卡可能是在后台这段时间里准备好的。
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || ui.busy) return;
    try { S = await api('GET', '/api/state'); render(); } catch { /* 下次再取 */ }
  });

  api('GET', '/api/state').then((s) => { S = s; onRoute(); }).catch((err) => {
    $('#view').innerHTML = `<header class="head"><h1 class="lead">打不开。</h1><p class="sub">${esc(err.message)}。确认服务已经启动，然后刷新。</p></header>`;
  });
})();
