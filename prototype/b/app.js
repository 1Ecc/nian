// 形态 B：对话简报。它先开口，一件一件说；你用按钮或一句话回它。
// 2026-11-11 评审后没有选中，只留作对照，不再维护。见 docs/形态决策.md。
// 零依赖，对话是按脚本走的，状态只在内存里，刷新即重置。
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
  const num = (n) => Number(n).toLocaleString('en-US');
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const li = (arr) => arr.map((t) => `<li>${esc(t)}</li>`).join('');

  const VERDICTS = { try: '试一下', wait: '再等等', pass: '不做' };
  const CLOSE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pause = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));

  let state;
  let epoch = 0; // 重置时自增，让还在排队的回复作废

  function reset() {
    epoch += 1;
    const S = window.SEED;
    state = {
      scanned: S.today.scanned,
      cards: clone(S.cards),
      trying: clone(S.trying),
      waiting: clone(S.waiting),
      sources: clone(S.sources),
      me: clone(S.me),
      passed: [],
      dropped: 0,
      decisions: {},     // cardId -> { v, reason }
      asked: {},         // cardId -> { 问过的问题 }
      cur: 0,            // 正在说第几件
      lastDecided: null,
      busy: false,
      typing: false,
      panelOpen: false,
      startedAt: Date.now(),
      msgs: [
        { who: 'sep', text: '昨天' },
        { who: 'it', html: '<p>播客切片试到第 3 天了。第 2 条和第 3 条发了吗？</p>' },
        { who: 'me', text: '还没，明天发。' },
        { who: 'it', html: '<p>好，明晚我再来问。你定的成立标准是：7 天内有一条播放过 5,000。</p>' },
        { who: 'sep', text: '今天 8:00' },
        { who: 'it', html: `<p>早。从昨晚到现在我看了 ${num(S.today.scanned)} 条，值得你拍板的有 ${S.cards.length} 件。一件一件说。</p>` },
        { who: 'card', i: 0 },
      ],
    };
  }

  // ---------- 内容 ----------

  function asksFor(c) {
    const pass = c.suggest === 'pass';
    return [
      ['signals', '依据是什么'],
      ['fit', pass ? '为什么不适合我' : '为什么是我'],
      ['test', pass ? '如果我还是想试' : '怎么试最便宜'],
      ['against', '反方意见'],
    ];
  }

  function answer(c, key) {
    if (key === 'signals') {
      return `<p>我看到这几条：</p>
        <ul class="sig block">${c.signals.map((s) => `<li><span class="src">${esc(s.src)}</span><span>${esc(s.text)}<span class="when">${esc(s.when)}</span></span></li>`).join('')}</ul>
        <p>${esc(c.shift)}</p>`;
    }
    if (key === 'fit') {
      return `<p>${esc(c.yours)}</p><div class="block"><p class="bh">对照你的档案</p><ul class="dots">${li(c.fit)}</ul></div>`;
    }
    if (key === 'test') {
      return `<div class="block"><p class="bh">${c.test.days} 天，分 ${c.test.steps.length} 步</p><ol class="nums">${li(c.test.steps)}</ol></div>
        <p><b>算成立：</b>${esc(c.test.pass)}</p><p><b>止损线：</b>${esc(c.test.stop)}</p>`;
    }
    return `<p>反过来看：</p><ul class="dots">${li(c.against)}</ul>`;
  }

  function cardHTML(i) {
    const c = state.cards[i];
    const d = state.decisions[c.id];
    const total = state.cards.length;
    let lead = '';
    if (i > 0) lead = i === total - 1 ? (c.flag ? '最后一件。这件大家都在聊，所以单独跟你说一声。' : '最后一件。') : '下一件。';
    return `${lead ? `<p>${lead}</p>` : ''}<article class="bcard">
      <p class="k"><span>${i + 1} / ${total}</span><span>${esc(c.goal)}</span>${c.flag ? `<span class="pill">${esc(c.flag)}</span>` : ''}${d ? `<span class="pill ok">已拍板：${VERDICTS[d.v]}</span>` : ''}</p>
      <h2>${esc(c.title)}</h2>
      <p>${esc(c.hook)}</p>
      <dl class="rows">
        <div><dt>要投入</dt><dd>${esc(c.cost)}</dd></div>
        <div><dt>我的建议</dt><dd><b>${VERDICTS[c.suggest]}。</b>${esc(c.suggestWhy)}</dd></div>
      </dl>
    </article>`;
  }

  // ---------- 渲染 ----------

  function renderThread() {
    const html = state.msgs.map((m) => {
      if (m.who === 'sep') return `<p class="sep">${esc(m.text)}</p>`;
      if (m.who === 'me') return `<p class="me">${esc(m.text)}</p>`;
      if (m.who === 'card') return `<div class="it">${cardHTML(m.i)}</div>`;
      return `<div class="it">${m.html}</div>`;
    }).join('');
    const typing = state.typing ? '<div class="typing" role="img" aria-label="它正在输入"><span></span><span></span><span></span></div>' : '';
    $('#thread').innerHTML = html + typing;
  }

  function renderQuick() {
    const el = $('#quick');
    if (state.busy) { el.innerHTML = ''; return; }
    const c = state.cards[state.cur];
    if (!c) {
      el.innerHTML = '<button type="button" class="ask" data-action="reset">重新演示一遍</button>';
      return;
    }
    const asked = state.asked[c.id] || {};
    const asks = asksFor(c).filter(([k]) => !asked[k]);
    el.innerHTML = `<div class="verdicts" role="group" aria-label="拍板">${Object.keys(VERDICTS).map((k) => `<button type="button" class="vb ${k === c.suggest ? 'primary' : ''}" data-action="decide" data-v="${k}">${VERDICTS[k]}</button>`).join('')}</div>
      ${asks.length ? `<div class="asks" role="group" aria-label="先问一句">${asks.map(([k, l]) => `<button type="button" class="ask" data-action="ask" data-k="${k}" data-l="${l}">${l}</button>`).join('')}</div>` : ''}`;
  }

  function renderPanel() {
    const on = state.sources.filter((s) => s.on).length;
    $('#status').textContent = `在盯 ${on} 个信号源，今天看了 ${num(state.scanned)} 条`;
    const empty = '<li><p class="d">现在没有。</p></li>';
    $('#panel').innerHTML = `<div class="phead"><h1>总览</h1><button type="button" class="close" data-action="panel" aria-label="关闭总览">${CLOSE_ICON}</button></div>
      <h2>在试 · ${state.trying.length}</h2>
      <ul class="plist">${state.trying.map((t) => `<li><div class="grow"><p class="t">${esc(t.title)}</p><p class="d">第 ${t.day} 天，共 ${t.total} 天</p></div></li>`).join('') || empty}</ul>
      <h2>在等 · ${state.waiting.length}</h2>
      <ul class="plist">${state.waiting.map((w) => `<li><div class="grow"><p class="t">${esc(w.title)}</p><p class="d">等：${esc(w.waitFor)}</p></div></li>`).join('') || empty}</ul>
      <h2>放过</h2>
      <ul class="plist">${state.passed.map((p) => `<li><div class="grow"><p class="t">${esc(p)}</p><p class="d">今天放过。一个月后告诉你后来怎样了</p></div></li>`).join('')}
        <li><p class="d">10 月放过 6 件，月底跟你对账。</p></li></ul>
      <h2>信号源</h2>
      <ul class="plist">${state.sources.map((s) => `<li class="${s.on ? '' : 'off'}"><div class="grow"><p class="t">${esc(s.name)}</p><p class="d">${esc(s.desc)}</p></div>
        <button type="button" class="switch" role="switch" aria-checked="${s.on}" aria-label="${esc(s.name)}" data-action="switch" data-id="${esc(s.id)}"></button></li>`).join('')}</ul>
      <p class="hint">想加新的，把账号或链接直接发给我。${state.dropped ? `你今天丢给我 ${state.dropped} 条。` : ''}</p>
      <h2>我眼里的你</h2>
      <ul class="plist">
        ${state.me.goals.map((g, i) => `<li><p class="t">${i + 1}. ${esc(g)}</p></li>`).join('')}
        <li><p class="d">每周 ${Number(state.me.hours)} 小时，每月 ¥${Number(state.me.budget)}</p></li>
        <li><p class="d">${state.me.wont.map(esc).join('，')}</p></li>
      </ul>
      <p class="hint">这是示例档案。正式版里，不对的地方跟我说一声就改。</p>
      <p class="foot">形态 B：对话简报。没有选中，只留作对照。全部为示例数据。<button type="button" class="link" data-action="reset">重置</button>　<a href="../">回到入口</a></p>`;
    $('#panel').classList.toggle('open', state.panelOpen);
    $('#scrim').classList.toggle('open', state.panelOpen);
    $('#panel-btn').setAttribute('aria-expanded', String(state.panelOpen));
  }

  function render() { renderThread(); renderQuick(); renderPanel(); }
  function toBottom() { const s = $('#scroll'); s.scrollTop = s.scrollHeight; }

  // ---------- 对话 ----------

  function push(msg) { state.msgs.push(msg); render(); toBottom(); }

  // 它依次回复几条消息，每条之前先显示“正在输入”
  async function say(list) {
    const mine = epoch;
    state.busy = true;
    for (const m of list) {
      state.typing = true;
      render(); toBottom();
      await pause(450);
      if (mine !== epoch) return;
      state.typing = false;
      state.msgs.push(m);
    }
    state.busy = false;
    render(); toBottom();
    if (document.activeElement === document.body) $('#quick button')?.focus({ preventScroll: true });
  }

  function elapsed() {
    const s = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));
    const m = Math.floor(s / 60);
    return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
  }

  function ask(key, label) {
    const c = state.cards[state.cur];
    (state.asked[c.id] = state.asked[c.id] || {})[key] = true;
    push({ who: 'me', text: label });
    return say([{ who: 'it', html: answer(c, key) }]);
  }

  function decide(v) {
    const c = state.cards[state.cur];
    const first = Object.keys(state.decisions).length === 0;
    state.decisions[c.id] = { v, reason: '' };
    state.lastDecided = c.id;
    let ack;
    if (v === 'try') {
      state.trying.unshift({ title: c.title, day: 1, total: c.test.days });
      ack = `好，放进“在试”了。方案我备好了，${c.test.days} 天后来问你结果。`;
    } else if (v === 'wait') {
      state.waiting.unshift({ title: c.title, waitFor: c.waitFor });
      ack = `好，我继续盯着。等到“${esc(c.waitFor)}”再来叫你，这之前不拿它打扰你。`;
    } else {
      state.passed.unshift(c.title);
      ack = '记下了。一个月后我告诉你，放过的这件事后来怎样了。';
    }
    if (first) ack += '想说句理由，直接打字就行。';
    push({ who: 'me', text: VERDICTS[v] });
    state.cur += 1;
    const out = [{ who: 'it', html: `<p>${ack}</p>` }];
    if (state.cards[state.cur]) {
      out.push({ who: 'card', i: state.cur });
    } else {
      out.push({ who: 'it', html: `<p>今天就这 ${state.cards.length} 件，你用了 ${elapsed()}。不用再刷了，明早 8 点见。</p>` });
    }
    return say(out);
  }

  // 自由输入：链接或长文字算“丢给它”，紧跟在拍板后的短句算理由
  function hear(text) {
    push({ who: 'me', text });
    const isDrop = /https?:\/\/|www\.|\.(com|cn|io|ai|org|net)\b/i.test(text) || text.length > 40;
    const last = state.lastDecided && state.decisions[state.lastDecided];
    if (isDrop) {
      state.dropped += 1;
      return say([{ who: 'it', html: '<p>收到。我读完告诉你这对你意味着什么，明早的简报里给结论。</p>' }]);
    }
    if (last && !last.reason) {
      last.reason = text;
      return say([{ who: 'it', html: `<p>记下了。${last.v === 'pass' ? '同类的事以后少跟你说。' : '以后我按这个理由帮你筛。'}</p>` }]);
    }
    return say([{ who: 'it', html: '<p>原型里我只认得按钮、理由和链接。正式版里你可以直接问我。</p>' }]);
  }

  // ---------- 事件 ----------

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const d = el.dataset;
    if (d.action === 'panel') { state.panelOpen = !state.panelOpen; renderPanel(); return; }
    if (d.action === 'switch') { const s = state.sources.find((x) => x.id === d.id); s.on = !s.on; renderPanel(); return; }
    if (d.action === 'reset') { reset(); render(); toBottom(); return; }
    if (state.busy) return;
    if (d.action === 'ask') ask(d.k, d.l);
    if (d.action === 'decide') decide(d.v);
  });

  $('#say').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#say-in');
    const text = input.value.trim();
    if (!text || state.busy) return;
    input.value = '';
    hear(text);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.panelOpen) { state.panelOpen = false; renderPanel(); $('#panel-btn').focus(); }
  });

  reset();
  render();
  toBottom();
})();
