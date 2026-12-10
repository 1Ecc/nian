/* 信号页效果图共用：数据整理、五类杠杆、去向章、提示气泡、详情浮层（三版共用内容排版，容器各自决定）、外框。 */
(function () {
  const RAW = window.SIG_RAW;
  const DAY = { md: '12-10', label: '12 月 10 日 · 周四', no: 37, siftAt: '06:00' };

  const LEVERS = [
    { k: '作品', en: 'WORKS', short: '有人已经做出来了', long: '别人已经拼出来、跑通了，配方可以直接照着抄。', g: '<rect x="1.5" y="1.5" width="9" height="9" rx="1.6"/>' },
    { k: '能力', en: 'ABILITY', short: '模型会了新本事', long: '模型解锁了以前做不到的事，一堵墙变薄了。', g: '<circle cx="6" cy="6" r="4.8"/>' },
    { k: '工具', en: 'TOOLS', short: '多了顺手的积木', long: '多了趁手的新积木，或者关键一环变便宜、变快了。', g: '<path d="M6 1 11 10.5H1z"/>' },
    { k: '渠道', en: 'CHANNEL', short: '多了被看见的地方', long: '多了一个能被人看见、能收到钱的新入口。', g: '<path d="M6 .8 11.2 6 6 11.2.8 6z"/>' },
    { k: '规则', en: 'RULES', short: '规矩变了', long: '平台或厂商改了规矩：一扇门开了，或者正在关上。', g: '<path d="M1.5 11V5.5a4.5 4.5 0 0 1 9 0V11z"/>' },
  ];
  const LEV = Object.fromEntries(LEVERS.map((l) => [l.k, l]));

  const FATES = {
    shift: { cls: 'f-shift', seal: '入', label: '归进变化', tip: '和别的几条说的是同一件“以前不行、现在行了”的事，合并成了一个变化' },
    off: { cls: 'f-off', seal: '略', label: '和你无关', tip: '看过了，判断它不会改变你能做的事' },
    weak: { cls: 'f-weak', seal: '浅', label: '分量不够', tip: '分数没过线，或今天没轮上细看。可以捞回来' },
    dup: { cls: 'f-dup', seal: '重', label: '别处说过', tip: '同一件事已经有更完整的一条，这条就不重复算了' },
  };
  const fateKey = (f) => (f === 'offtopic' ? 'off' : f);

  const CARD_STATE = { c1: { s: 'try', label: '已拍：试一下' }, c2: { s: 'todo', label: '待你拍板' }, c3: { s: 'todo', label: '待你拍板' }, c4: { s: 'try', label: '已拍：试一下' } };

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const num = (n) => Number(n).toLocaleString('en-US');

  const ICON = {
    today: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/>',
    follow: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    signals: '<path d="M4 19h16M4 15l4-4 4 3 6-7"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    out: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    piece: '<path d="M10 3h4v3a2 2 0 1 0 4 0V3h3v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V3z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.5-4 6-.7z"/>',
    check: '<path d="M4 12.5 9 17 20 6"/>',
    drop: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  };
  const svg = (name, cls = 'svg-ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ''}</svg>`;
  const glyph = (k, size = 11) => `<svg width="${size}" height="${size}" viewBox="0 0 12 12" aria-hidden="true"><g class="lev-glyph">${LEV[k]?.g || ''}</g></svg>`;
  const lev = (k, { tip = true, en = false } = {}) => `<span class="lev k-${k}"${tip ? ` data-tip="${k}|${esc(LEV[k].long)}"` : ''}>${glyph(k)}${en ? `<em class="en" style="margin:0 2px 0 0;color:inherit;opacity:.7">${LEV[k].en}</em>` : ''}${k}</span>`;

  /* ---------- 数据 ---------- */
  function data() {
    const d = clone(RAW);
    d.shifts.forEach((s) => { s.cardObj = s.card ? d.cards.find((c) => c.id === s.card) : null; });
    d.cards.forEach((c) => { c.state = CARD_STATE[c.id]; c.shiftObj = d.shifts.find((s) => s.id === c.shift); });
    d.items.forEach((it, i) => { it.id = `i${i}`; it.fk = fateKey(it.fate); it.shiftObj = it.shift ? d.shifts.find((s) => s.id === it.shift) : null; });
    d.weekShifts = [...d.shifts, ...d.week];
    d.weekCards = [
      ...d.cards,
      { id: 'c-w1', goal: '本职 · AI 产品方向', title: '在自己机器上跑一个端侧小模型 Agent', cost: '五个晚上，¥0', state: { s: 'try', label: '已拍：试一下' }, shiftObj: d.week[1], day: '12-09' },
      { id: 'c-w2', goal: '副业 · 内容', title: '把长播客切成 AI 短视频', cost: '一周，¥0', state: { s: 'try', label: '已拍：试一下' }, shiftObj: d.week[2], day: '12-08' },
      { id: 'c-w3', goal: '本职 · AI 产品方向', title: '做一版离线会议纪要给组里试', cost: '一个晚上，¥0', state: { s: 'pass', label: '已拍：不做' }, shiftObj: d.week[0], day: '12-09' },
    ];
    return d;
  }
  /** 用户动作的本地状态：捞回、明天优先、替我盯着。 */
  const acts = { rescued: new Set(), prio: new Set(), watched: new Set() };

  /* ---------- toast ---------- */
  let toastEl = null; let toastT = 0;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2300);
  }

  /* ---------- 悬停提示：data-tip="标题|一句话" ---------- */
  let tipEl = null;
  function bindTips(root = document) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); }
    const show = (el) => {
      const [t, s] = el.dataset.tip.split('|');
      tipEl.innerHTML = s ? `<b>${esc(t)}</b>${esc(s)}` : esc(t);
      const r = el.getBoundingClientRect();
      tipEl.style.left = '0px'; tipEl.style.top = '0px'; tipEl.classList.add('on');
      const w = tipEl.offsetWidth; const h = tipEl.offsetHeight;
      const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      tipEl.style.left = `${x}px`; tipEl.style.top = `${r.top - h - 10}px`;
      tipEl.style.setProperty('--ax', `${r.left + r.width / 2 - x}px`);
    };
    root.addEventListener('pointerover', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && e.pointerType !== 'touch') show(el); });
    root.addEventListener('pointerout', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && !el.contains(e.relatedTarget)) tipEl.classList.remove('on'); });
    addEventListener('scroll', () => tipEl.classList.remove('on'), { passive: true });
  }

  /* ---------- 浮层 ---------- */
  let sheetEl = null; let scrimEl = null; let lastFocus = null;
  function openSheet(inner, { mode = 'center', label = '详情' } = {}) {
    closeSheet(true);
    lastFocus = document.activeElement;
    scrimEl = document.createElement('div'); scrimEl.className = 'scrim';
    sheetEl = document.createElement('div'); sheetEl.className = `sheet ${mode}`;
    sheetEl.setAttribute('role', 'dialog'); sheetEl.setAttribute('aria-modal', 'true'); sheetEl.setAttribute('aria-label', label);
    sheetEl.innerHTML = `<button class="sheet-x" type="button" aria-label="关闭" data-close>${svg('x')}</button>${inner}`;
    document.body.append(scrimEl, sheetEl);
    document.documentElement.style.overflow = 'hidden';
    requestAnimationFrame(() => { scrimEl.classList.add('on'); sheetEl.classList.add('on'); sheetEl.querySelector('[data-close]').focus({ preventScroll: true }); });
    scrimEl.addEventListener('click', () => closeSheet());
    sheetEl.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
    return sheetEl;
  }
  function closeSheet(instant) {
    if (!sheetEl) return;
    const s = sheetEl; const c = scrimEl; sheetEl = null; scrimEl = null;
    document.documentElement.style.overflow = '';
    if (instant) { s.remove(); c.remove(); return; }
    s.classList.remove('on'); c.classList.remove('on');
    setTimeout(() => { s.remove(); c.remove(); }, 420);
    lastFocus?.focus?.({ preventScroll: true });
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetEl) closeSheet(); });

  /* ---------- 共用内容：变化详情 / 预告详情 ---------- */
  const recipeHtml = (r) => (r ? `
    <div class="recipe">
      ${r.effort || r.cost ? `<div class="recipe-sum">${r.effort ? `<span>投入 <b>${esc(r.effort)}</b></span>` : ''}${r.cost ? `<span>成本 <b>${esc(r.cost)}</b></span>` : ''}</div>` : ''}
      <ul>${r.tools.map((t) => `<li><b>${esc(t.n)}</b><span>${esc(t.r || '—')}</span></li>`).join('')}</ul>
    </div>` : '<div class="recipe empty">还没人公开具体拼法。这是一条“门开了”的变化，配方要等第一个跑通的人。</div>');
  const recipeLine = (r) => (r ? [r.tools.map((t) => t.n).slice(0, 3).join(' + '), r.effort, r.cost].filter(Boolean).join(' · ') : '还没人公开拼法');
  const splitShift = (txt) => {
    const m = String(txt).match(/^(以前|以往)(.+?)[；;，,](现在|如今)(.+)$/);
    return m ? [m[2].replace(/^[，,]/, ''), m[4]] : [null, txt];
  };
  function evHtml(ev) {
    if (!ev.length) return '<p class="k" style="padding:6px 2px">这几条依据在往期原文里，效果图里略去。</p>';
    return `<ul class="evi">${ev.map((e) => `<li><a href="${esc(e.url)}" target="_blank" rel="noopener"><span class="t">${esc(e.t)}</span><span class="m">${esc(e.src)}${e.by ? ` ${esc(e.by)}` : ''} · ${esc(e.at)}</span><span class="go">${svg('out', 'svg-ico')}</span></a></li>`).join('')}</ul>`;
  }
  function shiftDetail(s) {
    const [before, after] = splitShift(s.shift);
    const card = s.cardObj;
    const prio = acts.prio.has(s.id);
    const foot = card
      ? `<p>写成了你的卡 <b>《${esc(card.title)}》</b><br><span class="k">${esc(card.goal)} · ${esc(card.state?.label || '')}</span></p><button class="btn gold" data-act="today" data-card="${card.id}">去今日看这张卡 ${svg('arrow')}</button>`
      : `<p>今天没写成卡：${esc(s.why || '排在后面')}</p><button class="btn${prio ? ' ink' : ''}" data-act="prio" data-shift="${s.id}">${prio ? `${svg('check')} 明天先看它` : '这条我想看，明天优先'}</button>`;
    return `
      <article class="dt k-${s.kind}">
        <div class="dt-kick">${lev(s.kind, { en: true })}<span class="sub">${esc(LEV[s.kind].short)}</span><span>· ${s.n} 条依据 · ${esc(s.day)}</span></div>
        <h2>${esc(s.title)}</h2>
        <p class="dt-who">受影响的人：${esc(s.who)}</p>
        <section class="dt-sec"><h4><em class="en">01</em>什么变得可能了</h4>
          ${before ? `<div class="ba"><div><small>以前</small><br>${esc(before)}</div><div><small>现在</small><br>${esc(after)}</div></div>` : `<p style="line-height:1.75">${esc(after)}</p>`}
        </section>
        <section class="dt-sec"><h4><em class="en">02</em>别人怎么拼出来的<small>客观配方</small></h4>${recipeHtml(s.recipe)}</section>
        <section class="dt-sec"><h4><em class="en">03</em>原始依据<small>${s.ev.length || s.n} 条 · 点开核对原文</small></h4>${evHtml(s.ev)}</section>
        <div class="dt-foot">${foot}</div>
      </article>`;
  }
  function emergingDetail(e) {
    const w = acts.watched.has(e.id);
    return `
      <article class="dt k-${e.kind}">
        <div class="dt-kick"><span class="radar"></span><span>预告 · 观察第 ${e.days} 天 · 已攒 ${e.clues.length} 条线索</span>${lev(e.kind)}</div>
        <h2>${esc(e.title)}</h2>
        <section class="dt-sec"><h4><em class="en">01</em>它看到的苗头</h4><p style="font-size:14px;line-height:1.75;color:var(--ink-2)">${esc(e.shift)}</p></section>
        <section class="dt-sec"><h4><em class="en">02</em>还缺的那块拼图</h4><div class="missing">${svg('piece')}${esc(e.missing)}</div></section>
        <section class="dt-sec"><h4><em class="en">03</em>攒到的线索</h4><ul class="evi">${e.clues.map((c) => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener"><span class="t">${esc(c.t)}</span><span class="m">${esc(new URL(c.url).hostname.replace('www.', ''))}</span><span class="go">${svg('out')}</span></a></li>`).join('')}</ul></section>
        <div class="dt-foot"><p>补齐这块证据，它会自己升成“变化”；一直没动静，过两周自然淡出。</p>
          <button class="btn${w ? ' ink' : ' gold'}" data-act="watch" data-em="${e.id}">${w ? `${svg('check')} 已放进「跟进 · 在等」` : '替我盯着 → 放进「在等」'}</button></div>
      </article>`;
  }

  /** 浮层里的动作（三版共用）。onChange 让页面同步列表上的状态。 */
  function bindActions(onChange) {
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'prio') {
        const id = b.dataset.shift; const on = !acts.prio.has(id);
        on ? acts.prio.add(id) : acts.prio.delete(id);
        b.classList.toggle('ink', on); b.innerHTML = on ? `${svg('check')} 明天先看它` : '这条我想看，明天优先';
        toast(on ? '记下了：明天写卡时先看这条，也会让它以后更懂你' : '取消了优先');
        onChange?.('prio', id);
      } else if (a === 'watch') {
        const id = b.dataset.em; const on = !acts.watched.has(id);
        on ? acts.watched.add(id) : acts.watched.delete(id);
        b.classList.toggle('ink', on); b.classList.toggle('gold', !on);
        b.innerHTML = on ? `${svg('check')} 已放进「跟进 · 在等」` : '替我盯着 → 放进「在等」';
        toast(on ? '放进「跟进 · 在等」了：证据一补齐就叫你' : '从「在等」拿出来了');
        onChange?.('watch', id);
      } else if (a === 'today') {
        jumpToday(b.dataset.card);
      } else if (a === 'rescue') {
        const id = b.dataset.item; const on = !acts.rescued.has(id);
        on ? acts.rescued.add(id) : acts.rescued.delete(id);
        b.classList.toggle('on', on); b.textContent = on ? '已捞回 · 下次优先' : '捞回来';
        toast(on ? '捞回来了：明早重新筛它，也会少错判这类' : '放回去了');
        onChange?.('rescue', id);
        e.stopPropagation();
      }
    });
  }
  function jumpToday(cardId) {
    const c = RAW.cards.find((x) => x.id === cardId);
    closeSheet(true);
    const el = document.createElement('div'); el.className = 'jump-flash';
    el.innerHTML = `<div><b>→ 今日 · 《${esc(c ? c.title : '这张卡')}》</b><span>真实页面会切到「今日」，滑到这张卡并闪一下金边</span></div>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1500);
  }

  /** 外框：左侧导航 / 手机顶栏底栏 / 效果图切换条。 */
  function chrome(variant) {
    const nav = [['today', '今日'], ['follow', '跟进'], ['signals', '信号'], ['me', '我']];
    const navHtml = nav.map(([k, l]) => `<a href="#" class="${k === 'signals' ? 'on' : ''}">${svg(k)}<span>${l}</span>${k === 'today' ? '<b>2</b>' : ''}</a>`).join('');
    document.body.insertAdjacentHTML('afterbegin', `
      <aside class="rail" aria-label="主导航">
        <a class="brand" href="#"><i></i>Nian</a>
        <nav class="nav">${navHtml}</nav>
        <div class="rail-foot"><span class="gold">↓ 丢给小念</span><span>设置</span></div>
      </aside>
      <header class="mtop"><a class="brand" href="#"><i></i>Nian</a><span>+ 丢给小念</span></header>`);
    document.body.insertAdjacentHTML('beforeend', `
      <nav class="mnav" aria-label="移动端主导航">${navHtml}</nav>
      <div class="mock-bar"><span class="tag">信号效果图</span>${['A', 'B', 'C'].map((v) => `<a href="${v.toLowerCase()}.html" class="${v === variant ? 'on' : ''}">${v}</a>`).join('')}<i></i><a href="index.html">总览</a></div>`);
    document.querySelectorAll('a[href="#"]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
  }
  function sourcesHtml(sources) {
    const bad = sources.filter((s) => !s.ok);
    return `<button type="button" class="src-chip${bad.length ? ' warn' : ''}" data-act-src data-tip="${bad.length ? `${esc(bad[0].n)} 抓取异常|${esc(bad[0].err)}。点开去「设置 · 信号源」看` : '信号源都正常|点开去「设置 · 信号源」管理'}"><span class="dot"></span>信号源 <b>${sources.length - bad.length}/${sources.length}</b>${bad.length ? ' · 1 处异常' : ''}<span style="color:var(--ink-4)">›</span></button>`;
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-act-src]')) toast('真实页面会打开「设置 · 信号源」'); });

  window.S = {
    DAY, LEVERS, LEV, FATES, CARD_STATE, ICON,
    data, acts, esc, num, svg, glyph, lev, reduced, toast, bindTips, openSheet, closeSheet,
    shiftDetail, emergingDetail, recipeLine, splitShift, bindActions, jumpToday, chrome, sourcesHtml, fateKey,
  };
}());
