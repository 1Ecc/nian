/* 「我」v3 效果图共用的演示数据与小工具。纯前端、无构建，file:// 直接打开即可。 */
(function () {
  const Q = new URLSearchParams(location.search);
  const theme = Q.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  const STATE = Q.get('state') === 'new' ? 'new' : 'returning';

  const ICON = {
    career: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
    interest: '<path d="M12 3a9 9 0 1 0 9 9c0-.9-.7-1.5-1.5-1.5h-1.8a1.7 1.7 0 0 1-1.6-2.2l.4-1.2A4 4 0 0 0 12 3Z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="14.5" cy="8.5" r="1"/>',
    efficiency: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
    finance: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9a3 3 0 0 0-5.3-1.2c-.8 1-.3 2.5 1.2 3l2.6.8c1.5.5 2 2 1.2 3a3 3 0 0 1-5.3-1.2M12 6v12"/>',
    health: '<path d="M12 20s-7-4.5-9-9a5.2 5.2 0 0 1 9-3.6A5.2 5.2 0 0 1 21 11c-2 4.5-9 9-9 9Z"/>',
    growth: '<path d="M12 20V9"/><path d="M12 13c-4 0-6-3-6-7 4 0 6 3 6 7Z"/><path d="M12 11c0-4 2-7 6-7 0 4-2 7-6 7Z"/>',
    other: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    today: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/>',
    follow: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    signals: '<path d="M4 19h16M4 15l4-4 4 3 6-7"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    drop: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    check: '<path d="M5 12.5 10 17 19 7"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    hand: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 6V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-5"/>',
    wall: '<path d="M3 6h18M3 12h18M3 18h18M8 6v6M16 6v6M12 12v6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  };
  const icon = (k, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ''}</svg>`;
  const MARK = '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="arch" d="M6 36 V24 A18 18 0 0 1 42 24 V36 H34 V24 A10 10 0 0 0 14 24 V36 Z"/><circle class="dot" cx="24" cy="32" r="4"/></svg>';

  /* ---------- 七个方向 ---------- */
  const DIMS = [
    {
      id: 'career', prompt: '我们先定个大概方向，这样我才知道在职业上替你盯什么。你现在更像哪种状态？', name: '职业', state: 'lit', clarity: 4, updated: '2 小时前',
      summary: '8 年产品底子，想用能跑的原型推动组织内 AI 落地',
      about: '在公司负责核心产品与创新探索，能自己用 Claude Code / Codex 快速搓出可用原型。厌倦只画 PPT 讲概念，更信能现场演示、改变交互抽象层级的真 Demo。',
      goals: ['本季度在组织内推出 2 个让人眼前一亮的 AI 产品样板'],
      sources: { chats: 2, decisions: 6 },
      impact: { cards: 4, note: '近 7 天有 4 张卡因为这条进了今日' },
      timeline: [
        { when: '11月22日', kind: 'milestone', title: '「周报卡点雷达」试做成了', detail: '获产品线认可，可演示样板的经验已记入「你有的」。' },
        { when: '11月18日', kind: 'chat', title: '和小念聊了「职业」', detail: '定下「用可运行原型破局，避开大而全平台立项」。' },
      ],
      options: ['本职工作里想做出能服众的 AI 突破 / 创新项目', '想往更高岗位、转岗或拓宽职业天花板', '还没想具体，先聊聊我现在的工作状态'],
    },
    {
      id: 'interest', prompt: '兴趣往往藏着最持久的创造欲。你现在更接近哪一种？', name: '兴趣', state: 'lit', clarity: 4, updated: '今天',
      summary: '痴迷独立游戏与 AI 叙事短片，想借周末做出能拿反馈的作品',
      about: '对独立游戏、AI 视觉叙事和有设计感的小工具特别上头，喜欢亲手把想法搓成能跑、能看的东西。比起漫长的大工程，更喜欢一个周末就能见真章的切口。',
      goals: ['靠 AI 短片与轻工具做出能拿到真实口碑的个人作品', '攒叙事分镜和角色资产，给将来做 3D 叙事游戏铺路'],
      sources: { chats: 1, decisions: 9 },
      impact: { cards: 5, note: '近 7 天有 5 张卡因为这条进了今日' },
      timeline: [
        { when: '今天', kind: 'auto', revocable: true, title: '收窄到偏产品与视觉作品的切口', detail: '你连续放过 2 个纯图文矩阵号、重运营的切口。' },
        { when: '11月24日', kind: 'chat', title: '和小念聊了「兴趣」', detail: '记下独立游戏与 AI 叙事短片，以及周末先做最小作品的节奏。' },
      ],
      options: ['心里有个一直眼馋想做出来的作品 / 小产品', '想把某个兴趣往副业或内容影响力上试探', '还没想具体，先聊聊我平时真正着迷的事'],
    },
    {
      id: 'efficiency', prompt: '效率最怕泛泛装工具，先找准最卡你的环节。你更想先动哪一块？', name: '效率提升', state: 'lit', clarity: 2, updated: '3 天前',
      summary: '每周写周报和对齐会最耗神，想先把这块交给 AI',
      about: '每周花 4 小时左右在周报、对齐会纪要和跨团队同步上，觉得这是最该被自动化的部分。',
      goals: [],
      sources: { chats: 1, decisions: 2 },
      impact: { cards: 1, note: '近 7 天有 1 张卡因为这条进了今日' },
      timeline: [
        { when: '12月08日', kind: 'chat', title: '和小念聊了「效率提升」', detail: '记下周报与对齐会是最耗神的环节，目标还没定。' },
      ],
      options: ['想用 AI 重构我每天最烦的重复工作流', '想搭一套趁手的个人知识 / 创作 / 协作工具链', '还没想具体，先聊聊我现在最耗精力的事'],
    },
    {
      id: 'growth', prompt: '很多以前要学半年的本事，借 AI 门槛塌了一半。你更想在哪块跃迁？', name: '成长', state: 'guess', clarity: 1, updated: '小念猜的',
      summary: '像是在悄悄攒一项新本事：用 AI 做 3D',
      guess: '你最近 4 次把「借 AI 学 3D 建模 / 绑骨」类的卡放进了「再等等」，却没有一次点「不做」。',
      about: '', goals: [], sources: { chats: 0, decisions: 4 }, impact: { cards: 0, note: '还没生效，等你确认' },
      timeline: [],
      options: ['想借 AI 跨过一项以前觉得门槛很高的硬技能', '想系统拓宽认知视野，打破信息茧房', '还没想具体，先聊聊我最近最想补齐的地方'],
    },
    {
      id: 'finance', name: '金融', state: 'empty', clarity: 0,
      prompt: '聊钱最讲坦诚和风险边界。你目前在收入上更看重哪件事？',
      options: ['想找一个靠个人杠杆、低成本试错的新收入来源', '想盯住 AI 带来的新商业红利或资产机会', '还没想具体，先聊聊我的财务期待和风险偏好'],
    },
    {
      id: 'health', name: '健康', state: 'empty', clarity: 0,
      prompt: '所有长期创造都靠好精力撑着。你最近最先想改善哪方面？',
      options: ['想改善作息、睡眠或日常精力续航', '想建立能长期坚持的运动或饮食习惯', '还没想具体，先聊聊我现在的身体和精力'],
    },
    {
      id: 'other', name: '其他', state: 'empty', clarity: 0,
      prompt: '不设框架也行，很多好方向一开始都说不清属于哪一栏。',
      options: ['心里刚冒出一个说不清归类的新念头', '有一件拖了很久、但总惦记着的事', '还没想具体，先随便聊聊最近的想法'],
    },
  ].map((d) => ({ ...d, icon: ICON[d.id] }));

  /* ---------- 我的条件 ---------- */
  const COND = {
    invest: { hours: 8, budget: 500, slots: [{ d: '周六上午', h: 3 }, { d: '周日下午', h: 3 }, { d: '工作日晚上', h: 2 }] },
    have: [
      { text: '8 年产品设计', src: 'chat' },
      { text: 'Claude Code / Codex 搓原型', src: 'chat' },
      { text: '「周报卡点雷达」可演示作品', src: 'auto', from: '战绩' },
      { text: '游戏行业的朋友圈', src: 'chat' },
    ],
    wont: [
      { text: '不露脸口播', src: 'chat', blocked: 12 },
      { text: '不做重运营的矩阵号', src: 'auto', from: '3 次「不做」', blocked: 7 },
      { text: '不碰加密货币炒作', src: 'chat', blocked: 3 },
    ],
    limits: [
      { text: '工作日较满，主要靠周末整块时间', src: 'chat' },
      { text: '暂不做线下交付', src: 'chat' },
    ],
  };

  /* ---------- 小念从反馈里看出来的（待你拍板） ---------- */
  const DISCOVERIES = [
    {
      id: 'd1', kind: 'wont', target: '不做的', targetDim: null,
      text: '你好像不想碰「要日更」的事。',
      add: '不做需要日更的事',
      evidence: [
        { card: '小红书 AI 绘本矩阵，月入 3 万', act: '不做', reason: '要日更，撑不住' },
        { card: 'AI 口播分身 7 天带货', act: '不做', reason: '要天天发' },
        { card: '公众号 AI 早报代写', act: '不做', reason: '' },
      ],
      effect: '记下后，近 7 天还会再挡掉 5 条同类信号',
    },
    {
      id: 'd2', kind: 'invest', target: '能投入的', targetDim: null,
      text: '你每周能投入的时间，可能不止 8 小时。',
      add: '每周约 10 小时',
      evidence: [
        { card: '周报卡点雷达（在试）', act: '记录', reason: '上周记了 11 小时' },
        { card: 'Seedance 30 秒短片（在试）', act: '记录', reason: '周日 4 小时' },
      ],
      effect: '改成 10 小时后，可以同时开 2 个试做槽位',
    },
    {
      id: 'd3', kind: 'dim', target: '兴趣', targetDim: 'interest',
      text: '比起做内容，你更偏爱「能演示的小工具」。',
      add: '偏爱能演示的工具类作品，胜过内容号',
      evidence: [
        { card: 'Claude 抓包逆向电视', act: '试一下', reason: '' },
        { card: '周报卡点雷达', act: '试一下', reason: '' },
        { card: '小红书 AI 绘本矩阵', act: '不做', reason: '要日更' },
      ],
      effect: '记下后，工具与作品类的卡会排得更靠前',
    },
  ];

  /* ---------- 「我」对卡片的实际影响 ---------- */
  const IMPACT = {
    yesterday: { scanned: 214, shifts: 18, cards: 3 },
    week: { blocked: 22, boosted: 10 },
    cards: [
      { title: '周末用 Seedance 2.5 做一支 30 秒 3D 风格短片', because: '兴趣 · AI 叙事短片', dim: 'interest' },
      { title: '把「周报卡点雷达」改成组织内可演示样板', because: '职业 · 用可运行原型推动 AI 落地', dim: 'career' },
      { title: '让 Claude 把会议纪要自动写进周报草稿', because: '效率提升 · 周报最耗神', dim: 'efficiency' },
    ],
    blocked: [
      { title: 'AI 数字人口播，7 天涨粉 10 万', because: '不露脸口播' },
      { title: '小红书 AI 绘本矩阵号月入 3 万', because: '不做重运营的矩阵号' },
      { title: '某链上 AI 代币一周翻 5 倍', because: '不碰加密货币炒作' },
    ],
  };

  /* ---------- 画像（A 版正文） ---------- */
  const PORTRAIT = {
    headline: '一个想用 AI 亲手把念头做出来的产品人。',
    parts: [
      { t: '你有 8 年产品底子', ref: 'career', src: '11月18日 聊「职业」', fx: '让 4 张卡进了今日' },
      { t: '，比起画 PPT，' },
      { t: '更信能当场跑起来的 Demo', ref: 'career', src: '11月18日 聊「职业」 · 6 次拍板', fx: '让「可演示样板」类排更前' },
      { t: '。业余时间，你' },
      { t: '对独立游戏和 AI 叙事短片着迷', ref: 'interest', src: '11月24日 聊「兴趣」', fx: '让 5 张卡进了今日' },
      { t: '，' },
      { t: '偏爱一个周末就能见真章的小切口', ref: 'interest', src: '你放过了 2 张需要连做 3 个月的卡', fx: '大工程类的卡会被往后排' },
      { t: '。\n\n你' },
      { t: '不想露脸', ref: 'wont', src: '11月18日 你亲口说的', fx: '本周替你挡掉 12 条' },
      { t: '，也' },
      { t: '不碰重运营的矩阵号', ref: 'wont', src: '3 次「不做」后你确认的', fx: '本周替你挡掉 7 条' },
      { t: '——宁可让作品自己说话。你' },
      { t: '每周大概能挤出 8 小时', ref: 'invest', src: '首次建档时填的', fx: '决定了每次最多开 1 个试做槽位' },
      { t: '，' },
      { t: '大多在周末', ref: 'limits', src: '11月18日 聊「职业」', fx: '试做步骤按周末整块时间来拆' },
      { t: '。\n\n最近，你' },
      { t: '像是在悄悄攒一项新本事：用 AI 做 3D', ref: 'growth', guess: true, src: '你 4 次把 3D 建模类的卡放进「再等等」', fx: '还没生效，等你确认' },
      { t: '。' },
    ],
  };

  /* ---------- 对话脚本（演示用，选项点进去会按这个走） ---------- */
  function chatScript(dim, pick, round) {
    const name = dim.name;
    if (round === 1) {
      return {
        reply: pick.includes('还没想具体')
          ? `没关系，先说现状就够我用了。在「${name}」上，你现在最常冒出的念头是什么？`
          : `懂了。那「${name}」这件事，你希望 3 个月后看到的是什么样子？`,
        options: dim.id === 'finance'
          ? ['每月多 2000 左右的稳定小收入', '先跑通一次「有人付钱」就行', '还说不清，想先看看别人怎么做的']
          : ['做出一个能拿给人看的东西', '先摸清门道，不急着出结果', '说不清，你帮我举几个例子'],
      };
    }
    if (round === 2) {
      return {
        reply: '最后一个：哪种方式是你绝对不想用的？这样我替你挡掉的会更准。',
        options: ['需要露脸或天天发内容的', '需要先投一大笔钱的', '没有特别排斥的'],
      };
    }
    const drafts = {
      finance: { summary: '想靠个人杠杆跑通一次「有人付钱」，不投大钱', about: '对收入的期待很务实：不追求暴富，先验证一次有人愿意为你做的东西付钱。风险偏好偏低，不想先投一大笔钱。', goals: ['先跑通一次「有人付钱」的小产品或服务'] },
    };
    const d = drafts[dim.id] || { summary: `在「${name}」上想先做出一个能拿给人看的东西`, about: `你在「${name}」上更看重能落地的小结果，不想被大计划拖住。`, goals: ['3 个月内做出一个能拿给人看的东西'] };
    return { reply: '我先这样记，你看对不对：', draft: d };
  }

  /* ---------- 壳与小工具 ---------- */
  function mountShell(root) {
    const nav = [['today', '今日'], ['follow', '跟进'], ['signals', '信号'], ['me', '我']];
    const app = document.createElement('div');
    app.className = 'app';
    app.innerHTML = `
      <aside class="rail">
        <div class="brand"><img class="b-light" src="brand/nian-horizontal-lockup-light.svg" alt="Nian"><img class="b-dark" src="brand/nian-horizontal-lockup-dark.svg" alt="Nian"></div>
        <nav class="nav" aria-label="主导航">${nav.map(([id, l]) => `<a href="#" class="${id === 'me' ? 'on' : ''}" ${id === 'me' ? 'aria-current="page"' : ''}><span class="nl">${icon(id)}<span>${l}</span></span>${{ today: 4, follow: 2 }[id] ? `<span class="nb">${{ today: 4, follow: 2 }[id]}</span>` : ''}</a>`).join('')}</nav>
        <div class="rail-foot"><button type="button" class="drop">${icon('drop')}丢给小念</button><button type="button" class="set">${icon('gear')}设置</button><div class="who"><span>ecc</span><span class="nb">管理员</span></div></div>
      </aside>
      <main class="main"></main>
      <nav class="mnav" aria-label="移动端主导航">${nav.map(([id, l]) => `<a href="#" class="${id === 'me' ? 'on' : ''}">${icon(id)}<span>${l}</span></a>`).join('')}</nav>
      <div class="toast-wrap" aria-live="polite"></div>`;
    root.appendChild(app);
    return app.querySelector('.main');
  }

  function toast(msg, undo) {
    const wrap = document.querySelector('.toast-wrap');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span>${msg}</span>${undo ? '<button type="button">撤销</button>' : ''}`;
    if (undo) el.querySelector('button').onclick = () => { undo(); el.remove(); };
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  window.NIAN = { STATE, DIMS, COND, DISCOVERIES, IMPACT, PORTRAIT, ICON, MARK, icon, chatScript, mountShell, toast, esc, sleep };
})();
