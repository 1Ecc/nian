// 已选定的形态：决策卡收件箱。用户点开早上的推送，三张卡摆在面前，逐张拍板。
// 零依赖，状态只在内存里，刷新即重置。
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
  const num = (n) => Number(n).toLocaleString('en-US');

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

  let state;
  function reset() {
    state = JSON.parse(JSON.stringify(window.SEED));
    state.decisions = {};   // cardId -> { v, reason }
    state.open = {};        // cardId -> 是否展开依据
    state.startedAt = Date.now();
    state.finishedAt = null;
    state.fresh = null;     // 刚拍板的那张卡，用来播一次盖章动画
  }

  const cardById = (id) => state.cards.find((c) => c.id === id);
  const leftCount = () => state.cards.filter((c) => !state.decisions[c.id]).length;

  // ---------- 今日 ----------

  function elapsed() {
    const s = Math.max(1, Math.round((state.finishedAt - state.startedAt) / 1000));
    const m = Math.floor(s / 60);
    return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
  }

  // 每天推送的时间，去掉小时前面的 0，例如“8:00”
  function pushLabel() {
    const [h, m] = String(state.me.pushTime || '08:00').split(':');
    return `${Number(h)}:${m}`;
  }

  function todayHead() {
    const total = state.cards.length;
    const left = leftCount();
    const date = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
    let lead;
    let sub;
    if (left === 0) {
      lead = `今天的 ${total} 件事拍完了。`;
      sub = `用时 ${elapsed()}。今天不用再刷了，明天 ${pushLabel()} 见。<a href="#/follow">去看跟进</a>`;
    } else if (left < total) {
      lead = `还剩 <span class="accent">${left}</span> 件等你拍板。`;
      sub = `今天替你看了 ${num(state.today.scanned)} 条，其余的都替你略过了。`;
    } else {
      lead = `今天替你看了 ${num(state.today.scanned)} 条，<br>值得你拍板的有 <span class="accent">${total}</span> 件。`;
      sub = '其余的都替你略过了。<a href="#/signals">看它是怎么筛的</a>';
    }
    return `<header class="head"><p class="eyebrow">${esc(date)}</p><h1 class="lead">${lead}</h1><p class="sub">${sub}</p></header>`;
  }

  function detailHTML(c) {
    const li = (arr) => arr.map((t) => `<li>${esc(t)}</li>`).join('');
    return `<div class="detail">
      <section class="sec"><h3>发生了什么</h3><ul class="signals">${c.signals.map((s) => `<li><span class="src">${esc(s.src)}</span><span>${esc(s.text)}</span><span class="when">${esc(s.when)}</span></li>`).join('')}</ul></section>
      <section class="sec"><h3>什么变得可能了</h3><p>${esc(c.shift)}</p></section>
      <section class="sec"><h3>${esc(c.yoursTitle)}</h3><p>${esc(c.yours)}</p></section>
      <section class="sec"><h3>${esc(c.fitTitle)}<span class="from">来自你的档案</span></h3><ul class="ticks">${li(c.fit)}</ul></section>
      <section class="sec"><h3>${esc(c.test.title)}</h3><ol class="steps">${li(c.test.steps)}</ol>
        <dl class="facts plain"><div><dt>算成立</dt><dd>${esc(c.test.pass)}</dd></div><div><dt>止损线</dt><dd>${esc(c.test.stop)}</dd></div></dl></section>
      <section class="sec"><h3>反方意见</h3><ul class="ticks">${li(c.against)}</ul></section>
    </div>`;
  }

  function decidedHTML(c, d) {
    const after = {
      try: `已放进「跟进」，试做方案备好了。${c.test.days} 天后来问你结果。`,
      wait: `它会继续盯着。等到“${esc(c.waitFor)}”，再来叫你。`,
      pass: '记下了。一个月后告诉你，放过的这件事后来怎样了。',
    }[d.v];
    const reason = d.reason
      ? `<p class="after">你的理由：${esc(d.reason)}</p>`
      : `<div class="reasons"><span class="reasons-label">留一句理由，它会更懂你（可以跳过）</span>
          ${REASONS[d.v].map((r) => `<button type="button" class="chip" data-action="reason" data-id="${c.id}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}
          <form class="reason-form" data-form="reason" data-id="${c.id}"><input name="r" aria-label="自己写一句理由" placeholder="或者自己写一句" autocomplete="off"><button class="chip" type="submit">记下</button></form>
        </div>`;
    return `<article class="card decided" id="card-${c.id}" tabindex="-1">
      <div class="stamp ${state.fresh === c.id ? 'stamp-in' : ''}" role="img" aria-label="已拍板：${VERDICTS[d.v].label}">${VERDICTS[d.v].mark}</div>
      <div class="card-meta"><span>${esc(c.goal)}</span><span>已拍板：${VERDICTS[d.v].label}</span></div>
      <h2 class="card-title">${esc(c.title)}</h2>
      <p class="after">${after}</p>
      ${reason}
      <div class="decided-actions"><button type="button" class="link" data-action="undo" data-id="${c.id}">改主意</button></div>
    </article>`;
  }

  function cardHTML(c) {
    const d = state.decisions[c.id];
    if (d) return decidedHTML(c, d);
    const open = !!state.open[c.id];
    return `<article class="card" id="card-${c.id}" tabindex="-1">
      <div class="card-meta"><span>${esc(c.goal)}</span>${c.flag ? `<span class="flag">${esc(c.flag)}</span>` : ''}</div>
      <h2 class="card-title">${esc(c.title)}</h2>
      <p>${esc(c.hook)}</p>
      <dl class="facts">
        <div><dt>要投入</dt><dd>${esc(c.cost)}</dd></div>
        <div><dt>它的建议：${VERDICTS[c.suggest].label}</dt><dd>${esc(c.suggestWhy)}</dd></div>
      </dl>
      <button type="button" class="more" data-action="toggle" data-id="${c.id}" aria-expanded="${open}">${open ? '收起依据' : '看依据'}${icon('chevron')}</button>
      ${open ? detailHTML(c) : ''}
      <div class="verdicts" role="group" aria-label="拍板">
        ${Object.keys(VERDICTS).map((k) => `<button type="button" class="v ${k === c.suggest ? 'v-primary' : ''}" data-action="decide" data-id="${c.id}" data-v="${k}">${VERDICTS[k].label}</button>`).join('')}
      </div>
    </article>`;
  }

  const todayView = () => todayHead() + state.cards.map(cardHTML).join('');

  // ---------- 跟进 ----------

  function tryHTML(it) {
    const pct = Math.round((it.day / it.total) * 100);
    let tail;
    if (it.result === 'go') {
      tail = '<p class="note">成了。它转成一件长期的事，以后每周问你一次进度。</p>';
    } else if (it.result === 'stop') {
      tail = '<p class="note">停了。已记进对账，同类的事以后少推给你。</p>';
    } else if (it.asking) {
      tail = `<div class="row"><button type="button" class="btn" data-action="result" data-id="${it.id}" data-r="go">成了，继续做</button><button type="button" class="btn ghost" data-action="result" data-id="${it.id}" data-r="stop">没成，停掉</button></div>`;
    } else {
      tail = `<div class="row"><button type="button" class="btn" data-action="handoff" data-id="${it.id}">交给 AI 开工</button><button type="button" class="btn ghost" data-action="ask" data-id="${it.id}">有结果了</button></div>
        ${it.handoff ? '<p class="note">正式版会把这份方案连同你的档案，交给你常用的 AI 工具直接开工。原型里先不接。</p>' : ''}`;
    }
    return `<article class="item">
      <div class="card-meta"><span>${esc(it.goal)}</span><span>第 ${it.day} 天，共 ${it.total} 天</span>${it.fromToday ? '<span class="flag">今天开始</span>' : ''}</div>
      <h3 class="item-title">${esc(it.title)}</h3>
      <div class="bar" role="img" aria-label="第 ${it.day} 天，共 ${it.total} 天"><span style="width:${pct}%"></span></div>
      <ul class="check">${it.steps.map((s, i) => `<li><label><input type="checkbox" data-change="step" data-id="${it.id}" data-i="${i}" ${s.done ? 'checked' : ''}><span>${esc(s.t)}</span></label></li>`).join('')}</ul>
      <dl class="facts"><div><dt>算成立</dt><dd>${esc(it.pass)}</dd></div><div><dt>止损线</dt><dd>${esc(it.stop)}</dd></div></dl>
      ${tail}
    </article>`;
  }

  function waitHTML(it) {
    const now = it.since ? `已盯 ${it.since} 天。${esc(it.status)}` : esc(it.status);
    return `<article class="item">
      <h3 class="item-title">${esc(it.title)}</h3>
      <dl class="facts"><div><dt>等什么</dt><dd>${esc(it.waitFor)}</dd></div><div><dt>现在</dt><dd>${now}</dd></div></dl>
      <div class="row"><button type="button" class="btn ghost" data-action="drop-wait" data-id="${it.id}">不等了，放掉</button></div>
    </article>`;
  }

  function ledgerHTML(e) {
    let tail = '';
    if (e.reopened) tail = '<span class="d">已安排：明天重新给你一张卡</span>';
    else if (e.canReopen) tail = `<button type="button" class="btn ghost" data-action="reopen" data-id="${e.id}">重新考虑</button>`;
    return `<li><span class="mini-stamp" aria-hidden="true">${VERDICTS[e.v].mark}</span>
      <div class="grow"><p class="t">${esc(e.title)}<span class="tagline">${esc(e.tag)}</span></p><p class="d">${esc(e.when)}　${esc(e.outcome)}</p></div>${tail}</li>`;
  }

  function followView() {
    const L = state.ledger;
    return `<header class="head"><h1 class="lead">跟进</h1><p class="sub">拍完板的事，它替你盯着。</p></header>
      <h2 class="section-h">在试<span class="count">${state.trying.length} 件</span></h2>
      ${state.trying.map(tryHTML).join('') || '<p class="empty">现在没有在试的事。</p>'}
      <h2 class="section-h">在等<span class="count">${state.waiting.length} 件</span></h2>
      <p class="section-sub">条件出现之前，它不会拿这些事打扰你。</p>
      ${state.waiting.map(waitHTML).join('') || '<p class="empty">现在没有在等的事。</p>'}
      <h2 class="section-h">对账<span class="count">${esc(L.month)}</span></h2>
      <p class="section-sub">每个月对一次账：当时的判断，后来怎样了。</p>
      <div class="cells c3">${L.stats.map((s) => `<div><p class="n">${esc(s.n)}</p><p class="l">${esc(s.l)}</p></div>`).join('')}</div>
      <ul class="list">${L.entries.map(ledgerHTML).join('')}</ul>`;
  }

  // ---------- 信号 ----------

  function signalsView() {
    const w = state.week;
    const pipes = [
      ['它', '刷', '盯着你配置的信号源', false],
      ['它', '筛', '去重，归并成“什么变得可能了”', false],
      ['它', '译', '对照你的档案，写成你的版本', false],
      ['你', '拍板', '三选一：试、等、放', true],
      ['它', '跟', '陪你试，替你盯，月底对账', false],
    ];
    const funnel = [
      [num(w.scanned), '本周它看了'],
      [num(w.relevant), '和你有关'],
      [num(w.shifts), '归并成的变化'],
      [num(w.cards), '写成卡交给你'],
    ];
    return `<header class="head"><h1 class="lead">信号</h1><p class="sub">它替你刷的地方，和它筛的过程。</p></header>
      <h2 class="section-h">它怎么工作</h2>
      <div class="pipeline">${pipes.map(([who, act, what, you]) => `<div class="pipe ${you ? 'you' : ''}"><span class="who">${who}</span><span class="act">${act}</span><span class="what">${what}</span></div>`).join('')}</div>
      <h2 class="section-h">本周筛了什么</h2>
      <div class="cells c4">${funnel.map(([n, l]) => `<div><p class="n">${n}</p><p class="l">${l}</p></div>`).join('')}</div>
      <h2 class="section-h">信号源</h2>
      <p class="section-sub">它每天从这些地方找。你可以关掉，也可以加自己的。</p>
      <ul class="list">${state.sources.map((s) => `<li class="${s.on ? '' : 'off'}">
        <div class="grow"><p class="t">${esc(s.name)}</p><p class="d">${esc(s.desc)}${s.scanned ? `　本周 ${num(s.scanned)} 条，进了 ${s.picked} 张卡` : ''}</p></div>
        <button type="button" class="switch" role="switch" aria-checked="${s.on}" aria-label="${esc(s.name)}" data-action="switch" data-id="${esc(s.id)}"></button></li>`).join('')}</ul>
      <form class="add" data-form="source"><input name="s" aria-label="添加信号源" placeholder="贴一个账号、链接或关键词" autocomplete="off" required><button class="btn" type="submit">添加</button></form>
      <h2 class="section-h">你丢进来的</h2>
      <p class="section-sub">你自己刷到的东西，随手丢给它读。</p>
      <ul class="list">${state.dropped.map((d) => `<li><div class="grow"><p class="t">${esc(d.text)}</p><p class="d">${esc(d.status)}</p></div></li>`).join('')}</ul>
      <div class="row"><button type="button" class="btn ghost" data-action="open-drop">再丢一个</button></div>`;
  }

  // ---------- 我 ----------

  function chipsHTML(key, placeholder) {
    return `<div class="chips">${state.me[key].map((t, i) => `<span class="tag">${esc(t)}<button type="button" aria-label="删除：${esc(t)}" data-action="rm-tag" data-key="${key}" data-i="${i}">${icon('close')}</button></span>`).join('')}</div>
      <form class="add" data-form="tag" data-key="${key}"><input name="t" aria-label="${placeholder}" placeholder="${placeholder}" autocomplete="off" required><button class="btn ghost" type="submit">添加</button></form>`;
  }

  function meView() {
    const me = state.me;
    return `<header class="head"><h1 class="lead">我</h1><p class="sub">它靠这份档案，把“别人做了什么”变成“你可以做什么”。你改一处，明天的卡就会变。</p></header>
      <p class="note">这是一份示例档案，不是你的真实信息。正式版第一次使用时，它会用几个问题帮你建好。</p>
      <h2 class="section-h">目标</h2>
      <p class="section-sub">排在前面的优先。每张卡都会标明它对应哪个目标。</p>
      <ul class="list">${me.goals.map((g, i) => `<li><span class="idx">${i + 1}</span><div class="grow"><p class="t">${esc(g)}</p></div>
        <button type="button" class="btn ghost" aria-label="删除目标：${esc(g)}" data-action="rm-tag" data-key="goals" data-i="${i}">删除</button></li>`).join('')}</ul>
      <form class="add" data-form="tag" data-key="goals"><input name="t" aria-label="添加一个目标" placeholder="添加一个目标" autocomplete="off" required><button class="btn ghost" type="submit">添加</button></form>
      <h2 class="section-h">能投入的</h2>
      <div class="fields">
        <label class="field">每周能投入的时间<span class="in"><input type="number" min="1" max="80" value="${Number(me.hours)}" data-change="num" data-key="hours">小时</span></label>
        <label class="field">每月愿意花的钱<span class="in">¥<input type="number" min="0" step="50" value="${Number(me.budget)}" data-change="num" data-key="budget"></span></label>
      </div>
      <h2 class="section-h">它什么时候找你</h2>
      <p class="section-sub">每天到这个时间它先开口，推一条消息给你。点开就是当天的卡。</p>
      <div class="fields">
        <label class="field">每天推送的时间<span class="in"><input type="time" value="${esc(me.pushTime)}" data-change="time" data-key="pushTime"></span></label>
      </div>
      <h2 class="section-h">你有的</h2>
      ${chipsHTML('have', '添加一项技能或资源')}
      <h2 class="section-h">不做的</h2>
      ${chipsHTML('wont', '添加一条底线')}
      <h2 class="section-h">它从你的拍板里学到的</h2>
      <p class="section-sub">这些是它的推断。不对就撤掉，它不会再按这条筛。</p>
      <ul class="list">${me.learned.map((l, i) => `<li class="${l.off ? 'off' : ''}"><div class="grow"><p class="t">${esc(l.t)}</p><p class="d">${esc(l.e)}</p></div>
        <button type="button" class="btn ghost" data-action="learned" data-i="${i}">${l.off ? '恢复' : '不对'}</button></li>`).join('')}</ul>`;
  }

  // ---------- 渲染与路由 ----------

  const VIEWS = { today: todayView, follow: followView, signals: signalsView, me: meView };
  const route = () => {
    const r = location.hash.replace(/^#\/?/, '');
    return VIEWS[r] ? r : 'today';
  };

  function render() {
    const r = route();
    const left = leftCount();
    $('#nav').innerHTML = NAV.map(([k, label]) => `<a href="#/${k}" ${k === r ? 'aria-current="page"' : ''}>${icon(k)}<span>${label}</span>${k === 'today' && left ? `<span class="badge" aria-label="${left} 件待拍板">${left}</span>` : ''}</a>`).join('');
    $('#view').innerHTML = `${VIEWS[r]()}<p class="demo-note">原型演示，全部为示例数据。<button type="button" class="link" data-action="reset">重置演示</button>　<a href="../">回到推送入口</a></p>`;
    document.title = `${NAV.find(([k]) => k === r)[1]} · 拍板原型`;
    state.fresh = null;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 2600);
  }

  // ---------- 动作 ----------

  function clearToday(id) {
    state.trying = state.trying.filter((x) => !(x.fromToday && x.id === id));
    state.waiting = state.waiting.filter((x) => !(x.fromToday && x.id === id));
    state.ledger.entries = state.ledger.entries.filter((x) => !(x.fromToday && x.id === id));
  }

  function decide(id, v) {
    const c = cardById(id);
    clearToday(id);
    state.decisions[id] = { v, reason: '' };
    if (v === 'try') {
      state.trying.unshift({ id, fromToday: true, goal: c.goal, title: c.title, day: 1, total: c.test.days, steps: c.test.steps.map((t) => ({ t, done: false })), pass: c.test.pass, stop: c.test.stop });
    } else if (v === 'wait') {
      state.waiting.unshift({ id, fromToday: true, title: c.title, waitFor: c.waitFor, since: 0, status: '今天开始盯' });
    } else {
      state.ledger.entries.unshift({ id, fromToday: true, v: 'pass', title: c.title, when: '今天', outcome: '一个月后告诉你，这件事后来怎样了。', tag: '待对账' });
    }
    state.fresh = id;
    state.finishedAt = leftCount() === 0 ? Date.now() : null;
  }

  const actions = {
    toggle(d) { state.open[d.id] = !state.open[d.id]; },
    decide(d) { decide(d.id, d.v); return `card-${d.id}`; },
    undo(d) { clearToday(d.id); delete state.decisions[d.id]; state.finishedAt = null; return `card-${d.id}`; },
    reason(d) { state.decisions[d.id].reason = d.r; },
    handoff(d) { state.trying.find((x) => x.id === d.id).handoff = true; },
    ask(d) { state.trying.find((x) => x.id === d.id).asking = true; },
    result(d) { state.trying.find((x) => x.id === d.id).result = d.r; },
    'drop-wait'(d) {
      const it = state.waiting.find((x) => x.id === d.id);
      if (it.fromToday) { decide(d.id, 'pass'); return; }
      state.waiting = state.waiting.filter((x) => x.id !== d.id);
      state.ledger.entries.unshift({ id: `w-${it.id}`, v: 'pass', title: it.title, when: '今天', outcome: `等了 ${it.since} 天后放掉。一个月后告诉你后来怎样了。`, tag: '待对账' });
    },
    reopen(d) { state.ledger.entries.find((x) => x.id === d.id).reopened = true; },
    switch(d) { const s = state.sources.find((x) => x.id === d.id); s.on = !s.on; },
    'rm-tag'(d) { state.me[d.key].splice(Number(d.i), 1); },
    learned(d) { const l = state.me.learned[Number(d.i)]; l.off = !l.off; },
    'open-drop'() { $('#drop').showModal(); $('#drop-text').focus(); return false; },
    'close-drop'() { $('#drop').close(); return false; },
    reset() { reset(); toast('已重置'); },
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !actions[el.dataset.action]) return;
    const out = actions[el.dataset.action](el.dataset);
    if (out === false) return;
    render();
    if (typeof out === 'string') document.getElementById(out)?.focus({ preventScroll: true });
  });

  document.addEventListener('change', (e) => {
    const d = e.target.dataset;
    if (d.change === 'step') {
      state.trying.find((x) => x.id === d.id).steps[Number(d.i)].done = e.target.checked;
    } else if (d.change === 'num') {
      state.me[d.key] = Number(e.target.value) || 0;
      toast('已更新，明天的卡会按新的来');
    } else if (d.change === 'time') {
      if (e.target.value) state.me[d.key] = e.target.value;
      toast(`好，以后每天 ${pushLabel()} 找你`);
    }
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.id === 'drop-form') {
      const text = $('#drop-text').value.trim();
      if (!text) return;
      state.dropped.unshift({ text, status: '收到。读完后，明早的卡里给你结论。' });
      $('#drop-text').value = '';
      $('#drop').close();
      render();
      toast('收到，明早给你结论');
      return;
    }
    const input = form.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    const kind = form.dataset.form;
    if (kind === 'reason') {
      state.decisions[form.dataset.id].reason = text;
    } else if (kind === 'source') {
      state.sources.push({ id: `custom-${Date.now()}`, name: text, desc: '你添加的。明天开始盯', scanned: 0, picked: 0, on: true });
      toast('已添加，明天开始盯');
    } else if (kind === 'tag') {
      state.me[form.dataset.key].push(text);
    }
    render();
  });

  window.addEventListener('hashchange', () => {
    render();
    window.scrollTo(0, 0);
    $('#view').focus({ preventScroll: true });
  });

  reset();
  render();
})();
