/* 跟进页效果图共用：模拟数据（取自你账号里现在这几件事，补齐到能看出效果）+ 小工具 + 外框。 */
(function () {
  const DAY = { iso: '2026-12-10', label: '12 月 10 日 · 周四', md: '12-10' };
  const WEEK = [
    { d: '一', md: '12-07' }, { d: '二', md: '12-08' }, { d: '三', md: '12-09' }, { d: '四', md: '12-10', today: true },
    { d: '五', md: '12-11' }, { d: '六', md: '12-12' }, { d: '日', md: '12-13' },
  ];
  const BUDGET = 8;

  const TRIALS = [
    {
      id: 't0', no: 0, goal: '副业 · 内容', title: '把长播客切成 AI 短视频', day: 7, total: 7, hours: 3, due: true,
      startMd: '12-04', endMd: '12-10',
      steps: [
        { t: '挑一期 90 分钟的播客，用 Whisper 转出带时间轴的字幕。', done: true },
        { t: '让模型按话题切出 5 段高光，各配一句钩子标题。', done: true },
        { t: '用剪映模板批量出竖屏，字幕对齐、加进度条。', done: true },
        { t: '发 3 条，记下每条的剪辑耗时和 48 小时播放。', done: false },
      ],
      pass: '一周内剪出 3 条，单条剪辑不超过 30 分钟',
      stop: '第 4 天还剪不出第一条就停',
      notes: [
        { at: '12-08', t: '第二条剪完，22 分钟，比第一条快了一半' },
        { at: '12-06', t: '第一条 41 分钟，最费时的是字幕对齐' },
      ],
    },
    {
      id: 't1', no: 1, goal: '副业 · 内容', title: '用分层编辑重做你频道的封面', day: 1, total: 2, hours: 2,
      startMd: '12-10', endMd: '12-11',
      steps: [
        { t: '挑出你频道最近三条封面，存到一个文件夹。', done: false },
        { t: '在 Gemini 里用分层编辑把三张的主色改成同一个 HEX 值。', done: false },
        { t: '逐张检查文字字形和排版有没有被改坏，坏的重新生成。', done: false },
        { t: '导出 8K，压成平台要求的尺寸上传，比较改动前后的点开率。', done: false },
      ],
      pass: '三条封面主色 HEX 一致，且单张改动时间压到 10 分钟以内',
      stop: '两小时内做不出第一张满意的封面就先停',
      notes: [],
      why: {
        hook: 'Nano Banana 3 今天起在 Gemini 免费开放，能选中画面里的单个元素重新着色、缩放或擦除，其余部分保持不变，支持精确 HEX 色值和最高 8K 导出。',
        cost: '两小时 · ¥0', advice: '试一下', adviceWhy: '封面统一是最省力的一次性改动，免费且当场能出图。',
        signals: [{ src: 'Google Blog', t: 'Nano Banana 3 in Gemini: layered editing', when: '12-10' }, { src: 'Hacker News', t: '分层编辑实测：字形几乎不变形', when: '12-10' }],
        fit: ['你的频道正在找统一视觉', '这周只剩 2 小时余量，刚好够'], against: ['点开率受标题影响更大，封面不一定是瓶颈'],
      },
    },
    {
      id: 't2', no: 2, goal: '兴趣 · 科普短片', title: '用一次查询的电耗做条对比短片', day: 1, total: 3, hours: 3,
      startMd: '12-10', endMd: '12-12',
      steps: [
        { t: '读谷歌公开的数据集，提取 0.33 瓦时、0.002 毫升、27%、49% 四个数字。', done: false },
        { t: '找三个生活里的参照物（烧水、手机充电、刷短视频）换算出来。', done: false },
        { t: '写 60 秒脚本，每 10 秒一个数字。', done: false },
        { t: '用模板做出 4 张对比图，配旁白合成。', done: false },
        { t: '发出去，看评论里有没有人追问数据来源。', done: false },
      ],
      pass: '60 秒内讲清 4 个数字，评论区至少 5 条在讨论数字本身',
      stop: '第 2 天还找不到靠谱参照物就停',
      notes: [],
      why: {
        hook: '谷歌首次公开 Gemini 单次文本查询的能耗与用水：0.33 瓦时、0.002 毫升，一年内单位能耗下降 27%、碳排下降 49%。',
        cost: '三个晚上 · ¥0', advice: '试一下', adviceWhy: '数字新鲜、反直觉，正适合你在做的科普短片线。',
        signals: [{ src: 'Google Research', t: 'Measuring the environmental impact of AI inference', when: '12-09' }],
        fit: ['你上个月的科普短片完播率最高'], against: ['数据口径有争议，容易被挑刺'],
      },
    },
    {
      id: 't3', no: 3, goal: '职业 · AI 产品方向', title: '在自己机器上跑一个端侧小模型 Agent', day: 2, total: 5, hours: 2.5,
      startMd: '12-09', endMd: '12-13',
      steps: [
        { t: '在 VPS 或本机装 Ollama，拉 qwen3 4B 和 MiniCPM。', done: true },
        { t: '测两者的速度和中文工具调用正确率，记一张表。', done: true },
        { t: '接一个最小 Agent：读本地文件夹、回答「上周做了什么」。', done: false },
        { t: '加一个工具：把回答写回 Markdown 日志。', done: false },
        { t: '断网跑一遍，确认完全离线可用。', done: false },
        { t: '录 90 秒演示，发给组里。', done: false },
      ],
      pass: '断网状态下 10 秒内答出「上周做了什么」，且答案对',
      stop: '第 4 天工具调用正确率还低于 60% 就停',
      notes: [
        { at: '12-10', t: 'MiniCPM 中文工具调用 7/10，qwen3 4B 9/10，先用 qwen' },
        { at: '12-09', t: 'VPS 上装好 Ollama，qwen3 4B 约 9 token/s，够用' },
      ],
      why: {
        hook: '端侧小模型本周集中更新，4B 级别已经能稳定做工具调用，笔记本离线就能跑一个能读文件的小 Agent。',
        cost: '一个周末 · ¥0', advice: '试一下', adviceWhy: '和你在推的组内 AI 方向直接相关，能拿去当演示。',
        signals: [{ src: 'GitHub', t: 'qwen3 4B tool-calling benchmark', when: '12-08' }, { src: 'AIHOT', t: '端侧 Agent 周报', when: '12-08' }],
        fit: ['组里在讨论数据不出内网的方案'], against: ['4B 模型长上下文仍然吃力'],
      },
    },
  ];
  // t0 是到期的那件，复用原卡快照
  TRIALS[0].why = {
    hook: '新出的长音频分段模型能按话题自动切片，配合剪映模板，单人一周能稳定出 3 条短视频。',
    cost: '一周 · 每天 30 分钟', advice: '试一下', adviceWhy: '你的播客素材已经攒了 20 多期，切片是零成本的再利用。',
    signals: [{ src: 'Product Hunt', t: 'Podcast-to-shorts auto clipper', when: '12-03' }],
    fit: ['素材现成', '短视频是你今年想补的渠道'], against: ['切片号同质化严重'],
  };

  const WAITS = [
    {
      id: 'w3', kind: 'wish', title: '一个人做一款 3D 叙事独立游戏 Demo', since: 42, seal: 'wait',
      ready: ['角色一致性插件可用', '中文 AI 配音够自然'], missing: ['单人可用的轻量关卡生成管线'],
      hot: { t: 'Blender 4.3 出了几何节点关卡模板，可能补上「关卡生成」这一块', at: '今天 06:00' },
      scans: [{ at: '12-10 06:00', t: '发现 1 条可能对得上的：Blender 关卡模板' }, { at: '12-09 06:00', t: '看了 318 条，没有新进展' }, { at: '12-08 06:00', t: '看了 296 条，没有新进展' }],
    },
    {
      id: 'w1', kind: 'today', title: '把多模型自动选型讲成一页提案', since: 1, seal: 'wait',
      ready: ['Gemini 企业版已能调 Claude / OpenAI 模型'], missing: ['出现第一个公开的企业采购落地案例'],
      scans: [{ at: '12-10 06:00', t: '看了 332 条，还没有公开案例' }],
    },
    {
      id: 'w2', kind: 'today', title: '用 Artifacts 做个人小工具原型', since: 2, seal: 'wait',
      ready: ['Artifacts 支持多文件与本地预览'], missing: ['社区模板数超过 50 个', '支持读写本地文件'],
      scans: [{ at: '12-10 06:00', t: '社区模板现在 31 个' }, { at: '12-09 06:00', t: '社区模板 27 个' }],
    },
  ];
  const DROPS = [{ id: 'd1', text: 'GitHub 新出的本地录音转结构化纪要 CLI', status: '已收下，明早 06:00 筛选时一起看', at: '今天 20:14' }];

  const RECORDS = [
    { id: 'r1', kind: 'win', title: '用 Whisper 本地转写做会议纪要', date: '11-30', detail: '单场纪要从 40 分钟降到 8 分钟', work: 2 },
    { id: 'r2', kind: 'reopen', title: '浏览器插件做网页片段知识图谱', date: '11-20', detail: '放早了：本周出现开源方案，门槛降到一个周末' },
    { id: 'r3', kind: 'win', title: '团队周报自动拆解出跨部门卡点雷达', date: '11-18', detail: '两周省下约 6 小时，组里沿用至今', work: 1 },
    { id: 'r4', kind: 'stop', title: '全自动小红书图文批量起号脚本', date: '11-15', detail: '第 3 天触发止损：账号被限流' },
    { id: 'r5', kind: 'pass', title: '纯 Prompt 包装的 AI 周报生成器', date: '11-12', detail: '放对了：同类产品一个月内全部免费' },
    { id: 'r6', kind: 'pass', title: '跟风做 Steam 小游戏', date: '11-09', detail: '放对了：上架量翻倍，平均收入腰斩' },
  ];
  const REC_LABEL = { win: '成了', stop: '止损', pass: '放对了', reopen: '可捡回' };

  // 最近 35 天每天拍了什么：t 试 · w 等 · p 放
  const SEAL_DAYS = ['t', '', 'pw', 't', '', 'p', 'tw', 'p', '', 't', 'pw', '', 'tp', 'w', 't', 'p', '', 'tw', 'p', 't', '', 'pw', 't', '', 'p', 'tw', 'w', '', 't', 'p', 'pw', '', 't', 'w', 'tpw'];
  const SEAL_DATES = SEAL_DAYS.map((_, i) => {
    const d = new Date(2026, 10, 6 + i);
    return { md: `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, dow: (d.getDay() + 6) % 7 };
  });

  const STATS = { decided: 36, filtered: 1420, saved: 25, works: 2 };

  const BADGES = [
    { id: 'first', fam: '出手', name: '第一炮', rare: '常规', on: true, date: '11-18', how: '做成第一件作品' },
    { id: 'night', fam: '出手', name: '一晚出活', rare: '进阶', on: false, how: '用一个晚上做完一件', prog: [0, 1] },
    { id: 'cut', fam: '出手', name: '手起刀落', rare: '进阶', on: false, how: '拍板当天就开工并完成第一步', prog: [2, 3] },
    { id: 'borrow', fam: '出手', name: '借力开工', rare: '常规', on: true, date: '11-28', how: '用开工指令启动一件事' },
    { id: 'calm', fam: '清醒', name: '没被带节奏', rare: '常规', on: true, date: '11-12', how: '放过一件，一个月后证明放对了' },
    { id: 'five', fam: '清醒', name: '五连拒坑', rare: '稀有', on: false, how: '连续放对 5 件', prog: [3, 5] },
    { id: 'stop', fam: '清醒', name: '及时收手', rare: '常规', on: true, date: '11-15', how: '按止损线停掉一件' },
    { id: 'back', fam: '清醒', name: '回头捡漏', rare: '进阶', on: false, how: '把放早了的一件捡回来做成', prog: [0, 1] },
    { id: 'seed', fam: '守候', name: '种下种子', rare: '常规', on: true, date: '10-29', how: '种下第一个长期念头' },
    { id: 'wind', fam: '守候', name: '等到风来', rare: '稀有', on: false, how: '等的条件到齐并被叫醒', prog: [0, 1] },
    { id: 'shape', fam: '守候', name: '盯到成形', rare: '进阶', on: false, how: '一个念头等满 60 天仍在追', prog: [42, 60] },
    { id: 'field', fam: '破圈', name: '换个战场', rare: '进阶', on: false, how: '在一个新方向做成一件', prog: [0, 1] },
    { id: 'wild', fam: '破圈', name: '野卡猎手', rare: '稀有', on: false, how: '把一张野卡做成', prog: [0, 1] },
    { id: 'twin', fam: '破圈', name: '双线开花', rare: '稀有', on: false, how: '同一周在两个方向各做成一件', prog: [0, 1] },
  ];
  const BADGE_SVG = {
    first: '<path d="M12 3l2.6 5.6 6 .7-4.5 4 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.5-4 6-.7z"/>',
    night: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    cut: '<path d="M5 19 19 5M14 5h5v5"/>',
    borrow: '<path d="M5 15c-1 2-1 4-1 4s2 0 4-1M9 15l-3-3 6-7c2.5-2 6-2 6-2s0 3.5-2 6z"/><circle cx="14.5" cy="9.5" r="1.5"/>',
    calm: '<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>',
    five: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    stop: '<path d="M8 4h8l4 4v8l-4 4H8l-4-4V8z"/><path d="M9 12h6"/>',
    back: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    seed: '<path d="M12 20v-8M12 12c0-4 3-7 7-7 0 4-3 7-7 7zM12 14c0-3-2.5-5.5-6-5.5 0 3.5 2.5 5.5 6 5.5z"/>',
    wind: '<path d="M3 9h12a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3"/>',
    shape: '<path d="M12 3 21 8v8l-9 5-9-5V8z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
    field: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 3 2.5 13 0 16M12 4c-2.5 3-2.5 13 0 16"/>',
    wild: '<path d="M12 3c1 4 4 7 8 8-4 1-7 4-8 8-1-4-4-7-8-8 4-1 7-4 8-8z"/>',
    twin: '<path d="M8 20V10M16 20V6M8 10c-3 0-4-3-4-5 3 0 4 2 4 5zM16 6c0-2 1-4 4-4 0 2-1 4-4 4z"/>',
  };
  const WORKS = [
    { no: 1, title: '跨部门卡点雷达', impact: '两周省下约 6 小时', date: '11-18', svg: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12 18 6"/><circle cx="16" cy="9" r="1" fill="currentColor"/>' },
    { no: 2, title: '本地会议纪要', impact: '40 分钟 → 8 分钟', date: '11-30', svg: '<path d="M4 12h2M8 8v8M12 5v14M16 9v6M20 11v2"/>' },
  ];

  const ICON = {
    today: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/>',
    follow: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    signals: '<path d="M4 19h16M4 15l4-4 4 3 6-7"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    rocket: '<path d="M5 15c-1 2-1 4-1 4s2 0 4-1M9 15l-3-3 6-7c2.5-2 6-2 6-2s0 3.5-2 6z"/><circle cx="14.5" cy="9.5" r="1.5"/>',
    check: '<path d="M4 12.5 9 17 20 6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    back: '<path d="m15 6-6 6 6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  };
  const svg = (name, cls = 'svg-ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || BADGE_SVG[name] || ''}</svg>`;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  let toastEl = null;
  let toastT = 0;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('on'), 2200);
  }

  const progress = (t) => {
    const done = t.steps.filter((s) => s.done).length;
    const next = t.steps.findIndex((s) => !s.done);
    return { done, total: t.steps.length, next, left: Math.max(0, t.total - t.day) };
  };
  const daysHtml = (t) => `<span class="days${t.due ? ' is-due' : ''}" aria-label="第 ${t.day} 天，共 ${t.total} 天">${
    Array.from({ length: t.total }, (_, i) => `<i class="${i < t.day - 1 ? 'on' : i === t.day - 1 ? 'now' : ''}"></i>`).join('')}</span>`;
  const daysText = (t) => (t.due ? '到期了，该验收' : progress(t).left ? `还剩 ${progress(t).left} 天` : '今天最后一天');
  const stepsHtml = (t, { only } = {}) => {
    const p = progress(t);
    return t.steps.map((s, i) => (only != null && !only.includes(i) ? '' : `
      <label class="chk${i === p.next ? ' is-next' : ''}">
        <input type="checkbox" data-step="${t.id}:${i}" ${s.done ? 'checked' : ''}>
        <span class="box"><svg viewBox="0 0 24 24">${ICON.check}</svg></span>
        <span class="t">${esc(s.t)}</span>
      </label>`)).join('');
  };
  const logHtml = (notes) => notes.map((n) => `<li${n.fresh ? ' class="is-new"' : ''}><time>${esc(n.at)}</time><span>${esc(n.t)}</span></li>`).join('');
  const sealHtml = (v, { size = 56, cls = '' } = {}) => {
    const ch = { try: '试', wait: '等', pass: '放', win: '成' }[v] || '试';
    return `<span class="seal v-${v} ${cls}" style="--s:${size}px" aria-label="已拍板：${ch}">${ch}</span>`;
  };
  const condDots = (w) => `<span class="dots-cond" aria-label="已备 ${w.ready.length} 个，还差 ${w.missing.length} 个">${
    w.ready.map(() => '<i class="on"></i>').join('')}${w.missing.map((_, i) => `<i class="${w.hot && i === 0 ? 'hot' : ''}"></i>`).join('')}</span>`;
  const launchMd = (t) => `# ${t.title}

## 目标
${t.pass}

## 分步动作
${t.steps.map((s, i) => `${i + 1}. ${s.done ? '~~' : ''}${s.t}${s.done ? '~~（已完成）' : ''}`).join('\n')}

## 成立标准与止损线
- 算成立：${t.pass}
- 止损线：${t.stop}

## 明确不做
- 不追求一次做到完美，先跑通最小版本`;

  /** 勾步骤、写随手记：各版共用的事件委托。onChange 用来刷新页面上依赖进度的地方。 */
  function bindTrialInputs(root, trials, onChange) {
    root.addEventListener('change', (e) => {
      const key = e.target.dataset?.step;
      if (!key) return;
      const [id, i] = key.split(':');
      const t = trials.find((x) => x.id === id);
      t.steps[+i].done = e.target.checked;
      const p = progress(t);
      if (e.target.checked) toast(p.done === p.total ? '步骤都完成了，可以验收了' : `记下了，第 ${p.done} / ${p.total} 步`);
      onChange?.(t, 'step');
    });
    root.addEventListener('keydown', (e) => {
      const id = e.target.dataset?.note;
      if (!id || e.key !== 'Enter' || e.isComposing) return;
      const text = e.target.value.trim();
      if (!text) return;
      const t = trials.find((x) => x.id === id);
      t.notes.unshift({ at: DAY.md, t: text, fresh: true });
      e.target.value = '';
      toast('记下了');
      onChange?.(t, 'note');
    });
  }

  /** 外框：左侧导航 / 手机顶栏底栏 / 效果图切换条。 */
  function chrome(variant) {
    const nav = [['today', '今日', 1], ['follow', '跟进', 0], ['signals', '信号', 0], ['me', '我', 0]];
    const due = TRIALS.filter((t) => t.due).length + WAITS.filter((w) => w.hot).length;
    document.body.insertAdjacentHTML('afterbegin', `
      <aside class="rail" aria-label="主导航">
        <a class="brand" href="#"><i></i>Nian</a>
        <nav class="nav">${nav.map(([k, l]) => `<a href="#" class="${k === 'follow' ? 'on' : ''}">${svg(k)}<span>${l}</span>${k === 'follow' && due ? `<b>${due}</b>` : ''}</a>`).join('')}</nav>
        <div class="rail-foot"><span class="gold">↓ 丢给小念</span><span>设置</span></div>
      </aside>
      <header class="mtop"><a class="brand" href="#"><i></i>Nian</a><span>+ 丢给小念</span></header>`);
    document.body.insertAdjacentHTML('beforeend', `
      <nav class="mnav" aria-label="移动端主导航">${nav.map(([k, l]) => `<a href="#" class="${k === 'follow' ? 'on' : ''}">${svg(k)}<span>${l}</span>${k === 'follow' && due ? `<b>${due}</b>` : ''}</a>`).join('')}</nav>
      <div class="mock-bar"><span class="tag">跟进效果图</span>${['A', 'B', 'C'].map((v) => `<a href="${v.toLowerCase()}.html" class="${v === variant ? 'on' : ''}">${v}</a>`).join('')}<i></i><a href="index.html">总览</a></div>`);
    document.querySelectorAll('a[href="#"]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
  }

  window.F = {
    DAY, WEEK, BUDGET, STATS, REC_LABEL, SEAL_DAYS, SEAL_DATES, BADGE_SVG, ICON,
    data: () => ({ trials: clone(TRIALS), waits: clone(WAITS), drops: clone(DROPS), records: clone(RECORDS), badges: clone(BADGES), works: clone(WORKS) }),
    esc, svg, toast, reduced, progress, daysHtml, daysText, stepsHtml, logHtml, sealHtml, condDots, launchMd, bindTrialInputs, chrome,
  };
}());
