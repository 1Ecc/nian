/*
 * 小念 · 今日卡效果图（A / B / C 三版共用）
 * - 示例数据：3 张卡 + 8 个信源 + 信号标题流
 * - 卡组引擎：跟手拖拽 / 惯性 / 弹簧回弹 / 触控板横滑 / ←→ 键 / 点侧边卡翻页；
 *   每版只提供 place(el, d) 决定「离当前卡 d 张」的那张卡长什么样，所以同一套手感、三种观感。
 * - 扫描模拟：抓取 → 归并 → 挑选 → 写卡，逐帧回调给各版自己画。
 * 纯前端，无依赖，file:// 直接打开也能跑。
 */
(function () {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DAY = { short: '12 月 10 日 · 周四', long: '2026 年 12 月 10 日 · 周四', scanned: 332 };

  const LABEL = { try: '试一下', wait: '再等等', pass: '不做' };
  const MARK = { try: '试', wait: '等', pass: '放' };
  const REASONS = {
    try: ['投入小，试了再说', '和我的方向对得上', '正好现在想做'],
    wait: ['证据还不够', '这周时间紧', '想看别人先跑通'],
    pass: ['本周精力顾不上', '方向不对路', '门槛还是太高'],
  };
  const AFTER = {
    try: '已放进「跟进 · 在试」，7 天后来问你结果。',
    wait: '已放进「跟进 · 在等」，有新动静会叫醒你。',
    pass: '放下了。省下的时间，留给更值得的念头。',
  };
  const FACES = [
    { id: 'overview', label: '概览' },
    { id: 'how', label: '怎么做' },
    { id: 'why', label: '为什么' },
  ];
  const FACE_IDS = FACES.map((f) => f.id);

  const CARDS = [
    {
      id: 'c1', slot: 'main', meta: '副业 · 内容',
      title: '用分层编辑重做你频道的封面',
      hook: 'Nano Banana 3 今天起在 Gemini 免费开放，能选中画面里的单个元素重新着色、缩放或擦除，其余部分保持不变，支持精确 HEX 色值和最高 8K 导出。',
      cost: '两小时，¥0',
      pass: '三条封面主色 HEX 一致，且单张改动时间压到 10 分钟以内。',
      suggest: 'try', suggestWhy: '封面统一是最省力的一次性改动，免费且当场能出图。',
      yours: '挑播放最高的 3 条视频，把封面统一成你的品牌色和一套标题字样，其余元素不动。',
      steps: ['导出 3 条播放最高视频的原封面', '在 Gemini 里选中标题字块，统一改成品牌色 #B8862D', '擦掉杂乱背景元素，只留人物和标题', '8K 导出后替换，记下每张用了几分钟'],
      stop: '两小时后还有一张改不顺，就停，换回原封面。',
      cheaper: '只改最新一条的封面，20 分钟看效果。',
      shift: '以前改封面的局部要开 PS 抠图；现在一句话只动一个元素，别的像素一点不变。',
      signals: [
        { src: 'Google Blog', title: 'Nano Banana 3 在 Gemini 全量开放', when: '今天 01:20' },
        { src: 'X · @op7418', title: '实测分层编辑：选中即改色，边缘无痕', when: '今天 07:45' },
      ],
      fit: ['你频道已有 40+ 条视频，封面风格不统一是你上周自己提的', '只要浏览器，不占你的周末'],
      against: ['8K 导出高峰期要排队，可能等 5 分钟', '平台会压缩封面，HEX 精确度意义有限'],
    },
    {
      id: 'c2', slot: 'main', meta: '职业 · 组织内 AI 创新',
      title: '用一晚做个「一句话控两台设备」录屏 Demo',
      hook: '有研究员用 AI 逆向了电视和空调的局域网协议，开源了统一控制脚本，照着配置只要 15 分钟。',
      cost: '1 个晚上（约 3.5h），¥0',
      pass: '录出 2 分钟能演示的视频，周会上放给组里看。',
      suggest: 'try', suggestWhy: '一晚就能出样板，正好补上你季度汇报缺的那页 Demo。',
      yours: '用家里的电视和空调跑通脚本，录一段「一句话：开空调、电视切到新闻」的 2 分钟视频。',
      steps: ['克隆脚本仓库，填好两台设备的局域网地址', '接上你常用的模型，试 5 句不同说法', '挑最顺的一条，录屏 + 手机拍实物', '剪成 2 分钟，配一句话说明价值'],
      stop: '两台设备 1 小时内连不上，就只录一台。',
      cheaper: '只做电视一台，录 30 秒。',
      shift: '以前「一句话控家电」要买网关、写对接；现在协议被公开，几行配置就能跑。',
      signals: [
        { src: 'GitHub', title: 'lan-home-agent：一份脚本控多品牌家电', when: '昨天 22:10' },
        { src: 'Hacker News', title: 'I reverse-engineered my TV and AC with an LLM', when: '今天 03:02' },
      ],
      fit: ['你在组里负责 AI 落地提案，缺能放的 Demo', '家里两台设备型号都在支持列表里'],
      against: ['逆向协议在公司网络里可能被拦', '只是 Demo，离真实业务还远'],
    },
    {
      id: 'c3', slot: 'awaken', meta: '兴趣 · 3D 动画', awaken: '你等了 28 天的事有动静了',
      title: '趁角色一致性插件上线，周末试做 30 秒 3D 样片',
      hook: 'Seedance 2.5 和开源角色锁定插件同日上线，同一角色跨镜头不再变脸，单条耗时降到约 6 小时。',
      cost: '1 个周末（约 4h），约 ¥50',
      pass: '周末产出 1 条角色连贯的 30 秒样片。',
      suggest: 'wait', suggestWhy: '插件刚发 2 天，等一周看社区踩完坑再上更稳。',
      yours: '用你之前画好的角色设定图，做一条 3 个镜头、30 秒的小样片，验证角色不变脸。',
      steps: ['把角色设定图喂给锁定插件，生成参考包', '写 3 个镜头的分镜，每个 10 秒', '逐镜头生成，挑最稳的一版', '拼接配乐，导出 30 秒样片'],
      stop: '第一个镜头 2 小时还锁不住脸，就停，等插件更新。',
      cheaper: '只做 1 个 10 秒镜头，看锁脸效果。',
      shift: '28 天前你卡在「角色每个镜头都变脸」，这块拼图今天补上了。',
      signals: [
        { src: 'ByteDance', title: 'Seedance 2.5 发布：角色一致性大幅提升', when: '前天' },
        { src: 'GitHub', title: 'char-lock：开源角色锁定插件', when: '前天' },
      ],
      fit: ['你等这件事等了 28 天，设定图早就画好了', '周末正好空着'],
      against: ['插件只发了 2 天，issue 里还有不少锁不住的反馈', '算力费用可能比预估的 ¥50 高'],
    },
  ];

  const SOURCES = [
    { name: 'Hacker News', n: 46 },
    { name: 'X · 你关注的 38 个账号', n: 112 },
    { name: '少数派', n: 14 },
    { name: '即刻 · AI 圈', n: 57 },
    { name: 'GitHub Trending', n: 25 },
    { name: '公众号 · 12 个', n: 41 },
    { name: 'Product Hunt', n: 19 },
    { name: 'arXiv · cs.AI', n: 18 },
  ];

  const TITLES = [
    'Nano Banana 3 在 Gemini 全量开放', 'lan-home-agent：一份脚本控多品牌家电', 'Seedance 2.5 发布', '某大厂发布新一代端侧模型',
    '开源 RAG 框架发布 2.0', '一位独立开发者月入 3 万的复盘', '向量数据库降价 40%', 'Figma 推出 AI 自动排版',
    'char-lock：开源角色锁定插件', '本地跑 70B 模型的新量化方案', 'Notion 上线日程代理', '播客自动切片工具测评',
    '新的 Agent 评测基准', 'Chrome 内置模型开放给扩展', '一篇关于长上下文的论文', '用 AI 批量写测试的实践',
    'Cursor 新版本更新日志', '视频生成按秒计费下调', '小红书运营的新玩法', '某开源 TTS 支持中文方言',
  ];

  const PHASES = [
    { id: 'fetch', label: '抓取', desc: '从 8 个信源抓今天的新东西' },
    { id: 'merge', label: '归并', desc: '同一件事的多条报道，合成一件' },
    { id: 'pick', label: '挑选', desc: '按你的方向和本周精力挑候选' },
    { id: 'write', label: '写卡', desc: '把最值得拍板的写成卡' },
  ];

  const ICON = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12.5a7.5 7.5 0 0 1-10.9 6.7L4.5 20.5l1.3-4.2A7.5 7.5 0 1 1 20 12.5Z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5c.5 4.6 2.9 7 7.5 7.5-4.6.5-7 2.9-7.5 7.5-.5-4.6-2.9-7-7.5-7.5 4.6-.5 7-2.9 7.5-7.5Z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
    right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  };

  /* ---------- 「怎么做」「为什么」两面：结构共用，样式各版自己写 ---------- */
  function howFace(card) {
    return `
      <p class="f-lead">${esc(card.yours)}</p>
      <p class="f-k">步骤 · 点一下预演节奏</p>
      <ol class="f-steps">${card.steps.map((s, i) => `
        <li><button type="button" class="f-step" data-step><span class="f-step-n">${i + 1}</span><span class="f-step-t">${esc(s)}</span></button></li>`).join('')}
      </ol>
      <div class="f-guards">
        <div class="f-guard is-pass"><span class="f-guard-k">算成立</span><p>${esc(card.pass)}</p></div>
        <div class="f-guard is-stop"><span class="f-guard-k">止损线</span><p>${esc(card.stop)}</p></div>
      </div>
      ${card.cheaper ? `<div class="f-cheaper"><span class="f-guard-k">更省的做法</span><p>${esc(card.cheaper)}</p></div>` : ''}`;
  }

  function whyFace(card) {
    return `
      <p class="f-k">什么变得可能了</p>
      <p class="f-lead">${esc(card.shift)}</p>
      <ul class="f-sigs">${card.signals.map((s) => `
        <li><span class="f-sig-src">${esc(s.src)}</span><a class="f-sig-t" href="#" onclick="return false">${esc(s.title)} ↗</a><span class="f-sig-when">${esc(s.when)}</span></li>`).join('')}
      </ul>
      <div class="f-debate">
        <section class="f-col is-pro"><h4>为什么是你</h4><ul>${card.fit.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></section>
        <section class="f-col is-con"><h4>反方意见</h4><ul>${card.against.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></section>
      </div>`;
  }

  /* ---------- 小工具：提示条、效果图工具条 ---------- */
  const STYLE = `
    .mock-bar{position:fixed;left:16px;bottom:16px;z-index:9999;display:flex;align-items:center;gap:4px;padding:5px;border-radius:14px;
      background:rgba(20,20,22,.86);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#eee;font:500 12px/1 -apple-system,"PingFang SC",sans-serif;
      box-shadow:0 10px 30px -10px rgba(0,0,0,.4);user-select:none}
    .mock-bar a,.mock-bar button{all:unset;cursor:pointer;padding:7px 10px;border-radius:9px;color:#cfcfd4;transition:background .15s,color .15s}
    .mock-bar a:hover,.mock-bar button:hover{background:rgba(255,255,255,.1);color:#fff}
    .mock-bar .on{background:#E0B45A;color:#151310}
    .mock-bar .tag{padding:0 8px 0 6px;color:#8d8d95;letter-spacing:.06em}
    .mock-bar i{width:1px;height:16px;background:rgba(255,255,255,.14);margin:0 3px}
    .mock-toast{position:fixed;left:50%;bottom:28px;z-index:9998;transform:translate(-50%,16px);opacity:0;pointer-events:none;
      padding:11px 16px;border-radius:12px;background:rgba(20,20,22,.92);color:#f2f2f0;font:500 13px/1.4 -apple-system,"PingFang SC",sans-serif;
      transition:opacity .25s,transform .35s cubic-bezier(.22,1,.36,1);max-width:calc(100vw - 32px)}
    .mock-toast.show{opacity:1;transform:translate(-50%,0)}
    @media (max-width:640px){.mock-bar{left:8px;right:8px;bottom:8px;justify-content:center;flex-wrap:wrap}.mock-toast{bottom:72px}}
  `;
  const styleEl = document.createElement('style');
  styleEl.textContent = STYLE;
  document.head.appendChild(styleEl);

  let toastEl = null;
  let toastTimer = 0;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'mock-toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  /* ---------- 卡组引擎 ---------- */
  const rubber = (x) => (0.38 * x) / (1 + x);

  function createDeck(o) {
    const stage = o.stage;
    const port = o.port || stage;
    const slides = CARDS.map((card) => ({ type: 'card', card })).concat([{ type: 'closing' }]);
    const last = slides.length - 1;
    const st = { target: 0, pos: 0, vel: 0, decisions: {}, faces: {}, reasons: {}, fresh: null };
    let raf = 0;
    let lastT = 0;
    let advanceTimer = 0;
    let morphing = 0;
    let suppressUntil = 0;

    stage.innerHTML = '';
    const els = slides.map((s, i) => {
      const el = document.createElement('div');
      el.className = 'slide';
      el.dataset.i = String(i);
      el.setAttribute('role', 'group');
      el.setAttribute('aria-roledescription', '卡片');
      el.setAttribute('aria-label', s.type === 'closing' ? '收尾' : `第 ${i + 1} 张：${s.card.title}`);
      stage.appendChild(el);
      return el;
    });

    const A = {
      state: st, slides, cards: CARDS, cardTotal: CARDS.length, last,
      LABEL, MARK, REASONS, AFTER, FACES, ICON, esc, pad2,
      decision: (id) => st.decisions[id],
      face: (id) => st.faces[id] || 'overview',
      reason: (id) => st.reasons[id],
      fresh: (id) => st.fresh === id,
      index: () => st.target,
      decidedCount: () => CARDS.filter((c) => st.decisions[c.id]).length,
      go: (i) => go(i),
      how: howFace, why: whyFace,
    };

    const width = () => stage.clientWidth || 1;

    function syncTabs(root) {
      root.querySelectorAll('[data-tabs]').forEach((tabs) => {
        const on = tabs.querySelector('.is-active');
        if (!on) return;
        tabs.style.setProperty('--ix', `${on.offsetLeft}px`);
        tabs.style.setProperty('--iw', `${on.offsetWidth}px`);
      });
    }

    function syncHeight() {
      if (morphing) return;
      const el = els[st.target];
      if (!el) return;
      stage.style.height = `${el.offsetHeight}px`;
      stage.style.setProperty('--cur-h', `${el.offsetHeight}px`);
    }

    function paint() {
      const w = width();
      els.forEach((el, i) => {
        const d = i - st.pos;
        const ad = Math.abs(d);
        el.style.zIndex = String(1000 - Math.round(ad * 100));
        el.style.visibility = ad > 3.4 ? 'hidden' : '';
        o.place(el, d, w, A);
      });
    }

    function classes() {
      els.forEach((el, i) => {
        const cur = i === st.target;
        el.classList.toggle('is-current', cur);
        el.classList.toggle('is-prev', i < st.target);
        el.classList.toggle('is-next', i > st.target);
        el.setAttribute('aria-hidden', cur ? 'false' : 'true');
        el.style.setProperty('--k', String(Math.abs(i - st.target)));
        el.querySelectorAll('button,a').forEach((b) => { b.tabIndex = cur ? 0 : -1; });
      });
      syncHeight();
      o.onChange?.(A);
    }

    function render(i) {
      els[i].innerHTML = o.renderSlide(slides[i], i, A);
      syncTabs(els[i]);
      o.afterRender?.(els[i]);
      const cur = i === st.target;
      els[i].querySelectorAll('button,a').forEach((b) => { b.tabIndex = cur ? 0 : -1; });
    }

    /** 卡片内容变了（换面 / 拍板 / 改主意），卡片高度从旧值平滑过渡到新值。 */
    function morph(i, mutate) {
      const el = els[i];
      const before = el.querySelector('[data-card]');
      const h0 = before ? before.getBoundingClientRect().height : 0;
      const slideH0 = el.offsetHeight;
      mutate();
      const card = el.querySelector('[data-card]');
      if (!card) return syncHeight();
      card.style.transition = '';
      card.style.height = '';
      const h1 = card.offsetHeight;
      if (reduced() || !h0 || Math.abs(h1 - h0) < 2) { syncHeight(); return; }
      if (i === st.target) stage.style.height = `${slideH0 - h0 + h1}px`;
      morphing += 1;
      card.style.height = `${h0}px`;
      card.style.overflow = 'hidden';
      void card.offsetHeight;
      card.style.transition = 'height 480ms cubic-bezier(.22,1,.36,1)';
      card.style.height = `${h1}px`;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        card.style.transition = '';
        card.style.height = '';
        card.style.overflow = '';
        morphing = Math.max(0, morphing - 1);
        syncHeight();
      };
      card.addEventListener('transitionend', (e) => { if (e.propertyName === 'height') finish(); }, { once: false });
      setTimeout(finish, 560);
    }

    function step(now) {
      const dt = Math.min(0.032, (now - lastT) / 1000 || 0.016);
      lastT = now;
      const k = 200;
      const c = 2 * Math.sqrt(k) * 0.86;
      const a = -k * (st.pos - st.target) - c * st.vel;
      st.vel += a * dt;
      st.pos += st.vel * dt;
      if (Math.abs(st.pos - st.target) < 0.0006 && Math.abs(st.vel) < 0.003) {
        st.pos = st.target;
        st.vel = 0;
        paint();
        raf = 0;
        return;
      }
      paint();
      raf = requestAnimationFrame(step);
    }

    function kick() {
      if (reduced()) { st.pos = st.target; st.vel = 0; paint(); return; }
      if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(step); }
    }

    function go(i) {
      const n = clamp(i, 0, last);
      const changed = n !== st.target;
      st.target = n;
      if (changed) classes();
      kick();
    }

    function nextOpen(from) {
      for (let j = from + 1; j < CARDS.length; j += 1) if (!st.decisions[CARDS[j].id]) return j;
      for (let j = 0; j < from; j += 1) if (!st.decisions[CARDS[j].id]) return j;
      return last;
    }

    /* 拖拽：横向超过 8px 才算拖，竖向先动就让给页面滚动 */
    let drag = null;
    const onDown = (e) => {
      if (e.button !== 0 || e.target.closest('input,textarea,select')) return;
      drag = { x0: e.clientX, y0: e.clientY, p0: st.pos, id: e.pointerId, on: false, s: [{ t: e.timeStamp, x: e.clientX }] };
    };
    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.on) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          drag.on = true;
          try { port.setPointerCapture(e.pointerId); } catch { /* 已经松手 */ }
          port.classList.add('is-dragging');
          cancelAnimationFrame(raf);
          raf = 0;
          st.vel = 0;
        } else if (Math.abs(dy) > 10) { drag = null; return; } else return;
      }
      let p = drag.p0 - dx / width();
      if (p < 0) p = -rubber(-p);
      else if (p > last) p = last + rubber(p - last);
      st.pos = p;
      paint();
      drag.s.push({ t: e.timeStamp, x: e.clientX });
      if (drag.s.length > 6) drag.s.shift();
    };
    const onUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (!d.on) return;
      port.classList.remove('is-dragging');
      suppressUntil = performance.now() + 80;
      const a = d.s[0];
      const b = d.s[d.s.length - 1];
      const v = -((b.x - a.x) / Math.max(8, b.t - a.t)) * 1000 / width();
      const base = Math.round(d.p0);
      const t = clamp(Math.round(st.pos + v * 0.2), base - 1, base + 1);
      st.vel = clamp(v, -6, 6);
      go(t);
    };
    port.addEventListener('pointerdown', onDown);
    port.addEventListener('pointermove', onMove);
    port.addEventListener('pointerup', onUp);
    port.addEventListener('pointercancel', onUp);
    port.style.touchAction = 'pan-y';

    /* 触控板横滑：一次手势最多翻一张 */
    let wheelTimer = 0;
    let wheelBase = null;
    const onWheel = (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      cancelAnimationFrame(raf);
      raf = 0;
      if (wheelBase == null) wheelBase = st.target;
      const p = st.pos + e.deltaX / width() * 0.9;
      st.pos = clamp(p, Math.max(-0.22, wheelBase - 1), Math.min(last + 0.22, wheelBase + 1));
      st.vel = 0;
      paint();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        wheelBase = null;
        const t = clamp(Math.round(st.pos), 0, last);
        if (t !== st.target) { st.target = t; classes(); }
        kick();
      }, 110);
    };
    port.addEventListener('wheel', onWheel, { passive: false });

    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (document.activeElement?.matches?.('input,textarea,select')) return;
      e.preventDefault();
      go(st.target + (e.key === 'ArrowRight' ? 1 : -1));
    };
    window.addEventListener('keydown', onKey);

    /* 捕获阶段：拖完的那次 click 吞掉；点到旁边露出来的卡就翻过去 */
    const onCapture = (e) => {
      if (performance.now() < suppressUntil) { e.preventDefault(); e.stopPropagation(); return; }
      const slideEl = e.target.closest?.('.slide');
      if (slideEl && Number(slideEl.dataset.i) !== st.target) {
        e.preventDefault();
        e.stopPropagation();
        go(Number(slideEl.dataset.i));
      }
    };
    port.addEventListener('click', onCapture, true);

    stage.addEventListener('click', (e) => {
      const slideEl = e.target.closest('.slide');
      if (!slideEl) return;
      const i = Number(slideEl.dataset.i);
      const b = e.target.closest('[data-face],[data-verdict],[data-undo],[data-reason],[data-chat],[data-step],[data-goto]');
      if (!b) return;
      const card = slides[i].card;
      if (b.dataset.face) {
        const face = b.dataset.face;
        const prev = A.face(card.id);
        if (face === prev) return;
        morph(i, () => {
          st.faces[card.id] = face;
          const body = slideEl.querySelector('[data-face-body]');
          body.innerHTML = o.renderFace(card, face, A);
          body.dataset.dir = FACE_IDS.indexOf(face) > FACE_IDS.indexOf(prev) ? 'next' : 'prev';
          body.classList.remove('face-enter');
          void body.offsetWidth;
          body.classList.add('face-enter');
          slideEl.querySelectorAll('[data-face]').forEach((t) => {
            const on = t.dataset.face === face;
            t.classList.toggle('is-active', on);
            t.setAttribute('aria-selected', String(on));
          });
          syncTabs(slideEl);
          o.afterRender?.(slideEl);
        });
      } else if (b.dataset.verdict) {
        const v = b.dataset.verdict;
        st.decisions[card.id] = v;
        st.fresh = card.id;
        morph(i, () => render(i));
        render(last);
        o.onChange?.(A);
        o.onDecide?.(slideEl, v, A);
        clearTimeout(advanceTimer);
        advanceTimer = setTimeout(() => {
          if (st.fresh === card.id) st.fresh = null;
          if (st.target === i && st.decisions[card.id]) go(nextOpen(i));
        }, 1250);
      } else if (b.dataset.undo != null) {
        delete st.decisions[card.id];
        delete st.reasons[card.id];
        st.fresh = null;
        clearTimeout(advanceTimer);
        morph(i, () => render(i));
        render(last);
        o.onChange?.(A);
      } else if (b.dataset.reason != null) {
        st.reasons[card.id] = b.dataset.reason;
        clearTimeout(advanceTimer);
        morph(i, () => render(i));
        advanceTimer = setTimeout(() => { if (st.target === i) go(nextOpen(i)); }, 700);
      } else if (b.dataset.step != null) {
        b.classList.toggle('is-done');
      } else if (b.dataset.goto != null) {
        go(Number(b.dataset.goto));
      } else if (b.dataset.chat != null) {
        toast('效果图：这里会在右侧滑出「先聊两句」对话栏');
      }
    });

    const ro = new ResizeObserver(() => { syncHeight(); els.forEach((el) => { syncTabs(el); o.afterRender?.(el); }); });
    els.forEach((el) => ro.observe(el));
    const onResize = () => paint();
    window.addEventListener('resize', onResize);

    slides.forEach((_, i) => render(i));
    classes();
    paint();
    document.fonts?.ready?.then(() => { els.forEach(syncTabs); syncHeight(); });

    return {
      A, els, go,
      intro() {
        if (reduced()) return;
        stage.classList.add('is-intro');
        setTimeout(() => stage.classList.remove('is-intro'), 1600);
      },
      destroy() {
        cancelAnimationFrame(raf);
        clearTimeout(advanceTimer);
        ro.disconnect();
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', onResize);
        port.removeEventListener('pointerdown', onDown);
        port.removeEventListener('pointermove', onMove);
        port.removeEventListener('pointerup', onUp);
        port.removeEventListener('pointercancel', onUp);
        port.removeEventListener('wheel', onWheel);
        port.removeEventListener('click', onCapture, true);
        const fresh = stage.cloneNode(false);
        stage.replaceWith(fresh);
        o.stage = fresh;
      },
    };
  }

  /* ---------- 扫描模拟 ---------- */
  const DUR = [3400, 1400, 1500, 1500];
  const TOTAL = DUR.reduce((a, b) => a + b, 0);

  function runScan({ hold, tick, done }) {
    const t0 = performance.now();
    let raf = 0;
    const n = SOURCES.length;
    const loop = (now) => {
      let t = now - t0;
      if (hold) t = Math.min(t, 2100);
      let acc = 0;
      let ph = 0;
      while (ph < 3 && t > acc + DUR[ph]) { acc += DUR[ph]; ph += 1; }
      const p = clamp((t - acc) / DUR[ph], 0, 1);
      const fetchP = ph > 0 ? 1 : p;
      let scanned = 0;
      let current = -1;
      const sources = SOURCES.map((s, k) => {
        const lp = clamp((fetchP * (n + 1) - k) / 2, 0, 1);
        const got = Math.round(s.n * lp);
        scanned += got;
        const state = lp >= 1 ? 'done' : lp > 0 ? 'run' : 'wait';
        if (state === 'run' && current < 0) current = k;
        return { ...s, lp, got, state };
      });
      const s = {
        phase: ph, p, fetchP, t,
        overall: clamp((acc + p * DUR[ph]) / TOTAL, 0, 1),
        scanned, sources, current,
        merged: ph > 1 ? 118 : ph === 1 ? Math.round(118 * p) : 0,
        candidates: ph > 2 ? 9 : ph === 2 ? Math.round(9 * p) : 0,
        written: ph === 3 ? Math.min(3, Math.floor(p * 3.3)) : 0,
      };
      s.note = [
        `${PHASES[0].desc}`,
        `同一件事的多条报道合成一件 · 已归成 ${s.merged} 件`,
        `按你的方向和本周精力挑 · 留下 ${s.candidates} 件候选`,
        `把最值得拍板的写成卡 · 已写 ${s.written} / 3 张`,
      ][ph];
      tick(s);
      if (!hold && t >= TOTAL) { done(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }

  /* ---------- 页面引导：#scan 播放扫描后出卡，#hold 停在扫描态，默认直接看卡组 ---------- */
  function boot(o) {
    let stopScan = null;
    let deck = null;
    const modeOf = () => (location.hash === '#scan' ? 'scan' : location.hash === '#hold' ? 'hold' : 'deck');

    const bar = document.createElement('div');
    bar.className = 'mock-bar';
    bar.innerHTML = `<span class="tag">效果图</span>${['A', 'B', 'C', 'D'].map((v) => `<a data-v="${v}" href="${v.toLowerCase()}.html" class="${v === o.variant ? 'on' : ''}">${v}</a>`).join('')}<i></i>
      <button type="button" data-m="scan">▶ 扫描→出卡</button><button type="button" data-m="hold">扫描态</button><button type="button" data-m="deck">卡组</button><i></i><a href="index.html">总览</a>`;
    document.body.appendChild(bar);
    bar.addEventListener('click', (e) => {
      const m = e.target.closest('[data-m]')?.dataset.m;
      if (m) {
        history.replaceState(null, '', m === 'deck' ? location.pathname : `#${m}`);
        show(m);
        return;
      }
      const v = e.target.closest('[data-v]');
      if (v) v.href = `${v.dataset.v.toLowerCase()}.html${location.hash}`;
    });

    function show(mode) {
      stopScan?.();
      stopScan = null;
      deck?.destroy();
      deck = null;
      document.documentElement.dataset.mode = mode === 'deck' ? 'deck' : 'scan';
      o.setMode?.(mode === 'deck' ? 'deck' : 'scan');
      if (mode === 'deck') {
        o.scanEl.hidden = true;
        o.deckEl.hidden = false;
        deck = o.makeDeck();
        deck.intro();
        return;
      }
      o.deckEl.hidden = true;
      o.scanEl.hidden = false;
      o.scanEl.classList.remove('is-leaving');
      const ui = o.mountScan(o.scanEl);
      stopScan = runScan({
        hold: mode === 'hold',
        tick: ui.update,
        done: () => {
          o.scanEl.classList.add('is-leaving');
          setTimeout(() => {
            o.scanEl.classList.remove('is-leaving');
            history.replaceState(null, '', location.pathname);
            show('deck');
          }, reduced() ? 0 : 560);
        },
      });
    }

    addEventListener('hashchange', () => show(modeOf()));
    show(modeOf());
  }

  window.Mock = {
    DAY, CARDS, SOURCES, TITLES, PHASES, FACES, LABEL, MARK, REASONS, AFTER, ICON,
    esc, clamp, pad2, reduced, toast, createDeck, runScan, boot, how: howFace, why: whyFace,
  };
}());
