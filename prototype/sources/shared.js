// 信源 & 丢给小念效果图：两版共用的数据、识别与读取模拟、小工具。
// 页面参数：?role=admin|member &x=ok|down &view=sources|drop &theme=light|dark
(() => {
  const q = new URLSearchParams(window.__Q || location.search);
  const P = {
    role: q.get('role') || 'admin',
    x: q.get('x') || 'ok',
    view: q.get('view') || 'sources',
    theme: q.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  };
  document.documentElement.dataset.theme = P.theme;
  const admin = P.role === 'admin';
  const xDown = P.x === 'down';
  const ME = admin ? { name: 'ecc', role: '站长' } : { name: '小林', role: '成员' };

  // ---------- 公共信源池 ----------
  // seen7 / used7 / cards7：近 7 天看了 / 用上 / 进卡；watch：几个人开着；spark：近 7 天每天用上条数
  const POOL = [
    { id: 'aihot', kind: 'agg', name: 'AIHOT', desc: 'X、公众号、博客等数百个 AI 信源的聚合，自带评分', seen7: 1484, used7: 96, cards7: 11, watch: 6, spark: [14, 12, 16, 11, 15, 13, 15], builtin: true },
    { id: 'hn', kind: 'agg', name: 'Hacker News', desc: 'Show HN 新作品与当天高分讨论', seen7: 640, used7: 31, cards7: 4, watch: 6, spark: [4, 5, 3, 6, 4, 5, 4], builtin: true },
    { id: 'github', kind: 'agg', name: 'GitHub', desc: '一周内新建、涨星最快的项目', seen7: 210, used7: 18, cards7: 3, watch: 5, spark: [2, 3, 2, 4, 2, 3, 2], builtin: true },
    { id: 'ph', kind: 'agg', name: 'Product Hunt', desc: '当天上线的新产品', seen7: 280, used7: 6, cards7: 0, watch: 3, spark: [1, 0, 1, 2, 1, 0, 1], builtin: true },
    { id: 'x-karpathy', kind: 'x', name: '@karpathy', title: 'Andrej Karpathy', desc: '前一天和当天没有新原帖', seen7: 2, used7: 1, cards7: 1, watch: 3, spark: [0, 0, 1, 0, 0, 0, 0],
      funnel: { got: 19, rt: 9, reply: 1, old: 9, keep: 0 } },
    { id: 'x-dotey', kind: 'x', name: '@dotey', title: '宝玉', desc: '中文圈 AI 工具实测', seen7: 23, used7: 7, cards7: 2, watch: 4, spark: [1, 2, 0, 1, 1, 2, 0],
      funnel: { got: 19, rt: 6, reply: 3, old: 6, keep: 4 } },
    { id: 'x-openai', kind: 'x', name: '@OpenAI', title: 'OpenAI', desc: '官方发布', seen7: 9, used7: 3, cards7: 1, watch: 5, spark: [0, 1, 0, 0, 1, 1, 0],
      funnel: { got: 17, rt: 2, reply: 0, old: 13, keep: 2 } },
    { id: 'x-anthropic', kind: 'x', name: '@AnthropicAI', title: 'Anthropic', desc: '官方发布', seen7: 8, used7: 3, cards7: 1, watch: 5, spark: [1, 0, 0, 1, 0, 1, 0],
      funnel: { got: 12, rt: 1, reply: 0, old: 9, keep: 2 } },
    { id: 'wx-qbitai', kind: 'wx', name: '量子位', desc: 'Wechat2RSS 目录 · 最近一篇：昨天 18:08', seen7: 41, used7: 9, cards7: 1, watch: 4, spark: [1, 2, 1, 1, 2, 1, 1] },
    { id: 'wx-jiqizhixin', kind: 'wx', name: '机器之心', desc: 'Wechat2RSS 目录 · 最近一篇：12-09 12:00', seen7: 38, used7: 7, cards7: 1, watch: 4, spark: [1, 1, 1, 0, 2, 1, 1] },
    { id: 'wx-aiera', kind: 'wx', name: '新智元', desc: 'Wechat2RSS 目录 · 最近一篇：昨天 07:13', seen7: 44, used7: 4, cards7: 0, watch: 2, spark: [0, 1, 1, 0, 1, 0, 1] },
    { id: 'wx-geekpark', kind: 'wx', name: '极客公园', desc: 'Wechat2RSS 目录 · 最近一篇：今天 08:33', seen7: 30, used7: 5, cards7: 1, watch: 3, spark: [1, 0, 1, 1, 0, 1, 1] },
    { id: 'rss-simon', kind: 'rss', name: 'Simon Willison', desc: 'simonwillison.net 全站订阅', seen7: 52, used7: 12, cards7: 2, watch: 3, spark: [2, 1, 2, 3, 1, 2, 1] },
    { id: 'kw-skill', kind: 'kw', name: 'Agent Skill', desc: '关键词 · 在 AIHOT 和 Hacker News 里搜', seen7: 64, used7: 8, cards7: 1, watch: 2, spark: [1, 1, 2, 1, 1, 1, 1] },
  ];
  const KIND = {
    agg: { label: '聚合', long: '聚合平台', note: '内置，全站共用' },
    x: { label: 'X', long: 'X 账号', note: '经 fxtwitter 免费读取 · 只收前一天和当天的原帖，去掉转发和回复' },
    wx: { label: '公众号', long: '公众号', note: '来自 Wechat2RSS 公开目录，站长从目录里挑' },
    rss: { label: '订阅', long: '订阅地址', note: '' },
    kw: { label: '关键词', long: '关键词', note: '' },
  };
  // 当前用户自己的开关（成员可以关掉不想看的公共源）
  const myOff = new Set(admin ? [] : ['ph', 'wx-aiera']);

  // ---------- 申请 ----------
  const REQUESTS = [
    { id: 'r1', who: '小林', at: '今天 09:12', raw: '@simonw', kind: 'x', name: '@simonw', title: 'Simon Willison',
      probe: { ok: '读到 21 条，前一天和当天的原帖 3 条', latest: '最新原帖：昨天 23:49' }, why: '他每天写 LLM 工具实测，和「做小工具」很近', status: 'pending' },
    { id: 'r2', who: '阿杰', at: '今天 08:40', raw: '量子位', kind: 'wx', name: '量子位', inCatalog: true, already: true, status: 'pending',
      probe: { ok: '在 Wechat2RSS 目录里，已在公共池', latest: '最近一篇：昨天 18:08《南开博导提出的数学猜想，被谷歌用Gemini 4证出来了！》' } },
    { id: 'r3', who: '小林', at: '昨天 22:05', raw: 'https://mp.weixin.qq.com/s/DJbTeSLYLn3qVMPA2O_5_g', kind: 'wx', name: '数字生命卡兹克', inCatalog: false, status: 'pending',
      probe: { bad: '读出了公众号「数字生命卡兹克」，但它不在 Wechat2RSS 目录里，暂时订不了', latest: '' }, why: '想看他的 AI 工作流分享' },
    { id: 'r4', who: '阿杰', at: '昨天 19:31', raw: 'https://sspai.com/feed', kind: 'rss', name: '少数派', status: 'pending',
      probe: { ok: '订阅地址可用，近 7 天 31 篇', latest: '最新：今天 15:00《Things 没有 Windows 客户端怎么办？这是我的跨生态解决方案》' } },
  ];
  const MY_REQUESTS = [
    { id: 'm1', raw: '@simonw', name: '@simonw', kind: 'x', at: '今天 09:12', status: 'pending' },
    { id: 'm2', raw: 'https://mp.weixin.qq.com/s/DJbT…', name: '数字生命卡兹克', kind: 'wx', at: '昨天 22:05', status: 'pending' },
    { id: 'm3', raw: '@dotey', name: '@dotey', kind: 'x', at: '12-08', status: 'approved', note: '已加入公共池，你和另外 3 人在看' },
    { id: 'm4', raw: 'https://example-deals.cn/rss', name: '某优惠信息站', kind: 'rss', at: '12-06', status: 'rejected', note: '站长：内容主要是商品优惠，和「做东西」关系不大' },
  ];
  const REJECT_REASONS = ['和「做东西」关系不大', '已有同类信源', '抓不到 / 不稳定', '营销号'];

  // ---------- 识别（加信源时实时） ----------
  const inPool = (name) => POOL.find((s) => s.name.toLowerCase() === name.toLowerCase());
  const catalogHit = (name) => (window.CATALOG || []).find((c) => c[0] === name);
  function recognize(raw) {
    const t = raw.trim();
    if (!t) return null;
    let m;
    if ((m = t.match(/^@([A-Za-z0-9_]{2,15})$/)) || (m = t.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{2,15})\/?$/i))) {
      const h = '@' + m[1];
      const pool = inPool(h);
      if (pool) return { kind: 'x', name: h, dup: pool, lines: [['ok', `已在公共池，${pool.watch} 人在看`]] };
      if (xDown) return { kind: 'x', name: h, lines: [['ok', '认出：X 账号 ' + h], ['bad', '现在试抓不到：fxtwitter 返回 404（服务暂时挂了）'], ['muted', '申请照样记下，恢复后站长再试']] };
      return { kind: 'x', name: h, lines: [['ok', '认出：X 账号 ' + h], ['ok', 'fxtwitter 试抓：21 条，前一天和当天的原帖 3 条'], ['muted', '去掉转发 7、回复 4、更早的 7']] };
    }
    if (/mp\.weixin\.qq\.com\/s/.test(t)) {
      return { kind: 'wx', name: '数字生命卡兹克', lines: [['ok', '读了这篇文章，认出：公众号「数字生命卡兹克」'], ['bad', '不在 Wechat2RSS 目录里，暂时订不了'], ['muted', '可以先提交，站长会记下这个需求']] };
    }
    if (/^https?:\/\//.test(t)) {
      if (/sspai/.test(t)) return { kind: 'rss', name: '少数派', lines: [['ok', '认出：订阅地址 · 少数派'], ['ok', '试抓：近 7 天 31 篇'], ['muted', '最新：今天 15:00《Things 没有 Windows 客户端怎么办？》']] };
      if (/simonwillison/.test(t)) return { kind: 'rss', name: 'Simon Willison', dup: inPool('Simon Willison'), lines: [['ok', '已在公共池，3 人在看']] };
      return { kind: 'rss', name: new URL(t).hostname.replace(/^www\./, ''), lines: [['ok', '在页面里找到了订阅地址'], ['ok', '试抓：近 7 天 12 篇']] };
    }
    const pool = inPool(t);
    if (pool) return { kind: pool.kind, name: t, dup: pool, lines: [['ok', `已在公共池，${pool.watch} 人在看`]] };
    const hit = catalogHit(t);
    if (hit) return { kind: 'wx', name: t, catalog: true, lines: [['ok', `在 Wechat2RSS 目录里（${hit[1]}）`], ['ok', admin ? '可以直接上架到公共池' : '站长点一下就能加']] };
    if (/[一-龥]/.test(t) && t.length <= 8) return { kind: 'wx?', name: t, lines: [['muted', `没在目录里找到叫「${t}」的公众号`], ['muted', '如果它是公众号，贴一篇它的文章链接更准；否则按关键词处理']] };
    return { kind: 'kw', name: t, lines: [['ok', '按关键词处理：在 AIHOT 和 Hacker News 里搜'], ['ok', '近 7 天能搜到 23 条']] };
  }
  const EXAMPLES = [['@simonw', 'X 账号'], ['量子位', '目录里的公众号'], ['https://mp.weixin.qq.com/s/DJbTeSLYLn3qVMPA2O_5_g', '不在目录的公众号'], ['https://sspai.com/feed', '订阅地址'], ['@karpathy', '已在池里']];

  // ---------- 丢给小念：读取 ----------
  const R = window.REAL || {};
  const wx = R.wx || { title: '', text: '' };
  const kp = (R.karpathy || []).find((p) => p.by === 'karpathy') || {};
  const DROP_EXAMPLES = [
    ['https://mp.weixin.qq.com/s/DJbTeSLYLn3qVMPA2O_5_g', '公众号文章'],
    ['https://x.com/karpathy/status/2125779541952246039', 'X 单帖'],
    ['https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/', '博客'],
    ['https://www.bilibili.com/video/BV1GJ411x7h7', 'B 站视频'],
    ['https://zhuanlan.zhihu.com/p/2012810675609699554', '知乎（要登录）'],
    ['周末想做个把晨报转成播客的小工具', '一句念头'],
  ];
  // steps：读取过程逐步出现；result.quality：full 全文 / partial 部分 / wall 读不到
  function readPlan(raw) {
    const t = raw.trim();
    const url = (t.match(/https?:\/\/\S+/) || [])[0];
    if (!url) return { thought: true, text: t };
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (/mp\.weixin\.qq\.com/.test(host)) {
      return { url, host, site: '微信公众号', steps: ['认出：公众号文章', '用「公众号正文」读取器', `读到全文 5,956 字 · 13 张配图`],
        result: { quality: 'full', title: wx.title, by: wx.author, at: '12-10 07:56', chars: 5956, total: 5956, imgs: 13, text: wx.text, reader: '公众号读取器',
          gist: '作者开源了一个叫 Agent Cast 的 Skill：在 Claude Code、Codex 等原有客户端里，一句话把活派给另一个 Agent，干完自动拿回结果再核实。', rel: '和你「在试」的「多模型协同写卡」直接相关', sub: { name: '数字生命卡兹克', inCatalog: false } } };
    }
    if (/^(x|twitter)\.com$/.test(host)) {
      if (xDown) return { url, host, site: 'X', steps: ['认出：X 单帖', '用「X 单帖」读取器 → fxtwitter 返回 404', '换官方 oEmbed：读到正文 ✓'],
        result: { quality: 'full', title: 'Andrej Karpathy 的帖子', by: 'X：@karpathy', at: '11-26 10:31', chars: kp.text?.length || 220, total: kp.text?.length || 220, text: kp.text || '', reader: '官方 oEmbed（fxtwitter 挂了，自动换路）', gist: 'Karpathy 让 Claude 下载解析美国公开数据，7 小时写了 4.5 万行代码，做出了一张真实数据的文明风格游戏地图。', rel: '可当「一个人 + AI 做出大东西」的配方样本', sub: { name: '@karpathy', inPool: true } } };
      return { url, host, site: 'X', steps: ['认出：X 单帖', '用「X 单帖」读取器（fxtwitter）', '读到正文、29,925 赞、1 张图'],
        result: { quality: 'full', title: 'Andrej Karpathy 的帖子', by: 'X：@karpathy', at: '11-26 10:31', chars: kp.text?.length || 220, total: kp.text?.length || 220, text: kp.text || '', reader: 'X 单帖读取器', gist: 'Karpathy 让 Claude 下载解析美国公开数据，7 小时写了 4.5 万行代码，做出了一张真实数据的文明风格游戏地图。', rel: '可当「一个人 + AI 做出大东西」的配方样本', sub: { name: '@karpathy', inPool: true } } };
    }
    if (/zhihu\.com/.test(host)) {
      return { url, host, site: '知乎', steps: ['认出：知乎专栏', '直接读：返回 403（要登录）', '换 Jina 兜底：只拿到导航，没有正文'],
        result: { quality: 'wall', title: '微信公众号RSS订阅方案汇总', by: '知乎', reader: '—', why: '知乎要登录才给看全文，服务器上读不到。', fix: '把正文复制进来，小念照样会读。' } };
    }
    if (/bilibili\.com/.test(host)) {
      return { url, host, site: 'B 站', steps: ['认出：B 站视频', '网页是前端渲染，读不到正文', '换 B 站公开接口：读到标题、简介、标签'],
        result: { quality: 'partial', title: '【官方 MV】Never Gonna Give You Up - Rick Astley', by: 'B 站：Rick Astley 官方', at: '2019-12-24', chars: 86, total: null, text: '视频简介：Rick Astley 官方 MV。视频没有公开字幕。', reader: 'B 站接口', why: '视频没有公开字幕，只读到简介。', fix: '如果你想让小念看内容，贴几句你记下的要点。' } };
    }
    return { url, host, site: host, steps: [`认出：普通网页 · ${host}`, '用「通用正文」读取器（Readability）', '读到全文 约 9,400 字'],
      result: { quality: 'full', title: 'The lethal trifecta for AI agents: private data, untrusted content, and external communication', by: 'Simon Willison', at: '2025-06-16', chars: 9400, total: 9400, reader: '通用正文读取器',
        text: 'If you are a user of LLM systems that use tools (you can call them “AI agents” if you like) it is critically important that you understand the risk of combining tools with the following three characteristics. Failing to understand this can let an attacker steal your data. The lethal trifecta of capabilities is: Access to your private data… Exposure to untrusted content… The ability to externally communicate…',
        gist: '给 Agent 同时开「读私人数据 + 接触外部内容 + 能往外发」三种能力，就可能被提示注入偷走数据。', rel: '小念自己也在做「读链接」，值得对照一下', sub: { name: 'Simon Willison', inPool: true } } };
  }
  const RECENT_DROPS = [
    { title: '分享一个我自己的Agent调度Skill，让Claude、GPT和Gemini完美协同。', by: '公众号：数字生命卡兹克', at: '今天 10:02', q: 'full', st: '明早优先评估' },
    { title: '周末想做个把晨报转成播客的小工具', by: '你的念头', at: '昨天 23:10', q: 'thought', st: '已评估 · 写成了今天的野卡' },
    { title: 'The lethal trifecta for AI agents', by: 'Simon Willison', at: '12-09', q: 'full', st: '已评估 · 没入选：和本周目标关系弱' },
  ];

  // ---------- 小工具 ----------
  const I = {
    rss: '<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    chev: '<path d="m6 9 6 6 6-6"/>', chevR: '<path d="m9 6 6 6-6 6"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    inbox: '<path d="M3 13h5l1 3h6l1-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    cube: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
    db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 20a6.5 6.5 0 0 0-2.5-5.1"/>',
    drop: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
    scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
    book: '<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"/>',
    today: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
    follow: '<path d="M4 6h16M4 12h10M4 18h7"/>',
    signal: '<path d="M2 12h3l3-8 4 16 3-8h7"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    paste: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>',
  };
  const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${I[n] || ''}</svg>`;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('en-US');
  let tt;
  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.append(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2400);
  }
  const spark = (arr, w = 64, h = 18) => {
    const max = Math.max(...arr, 1); const bw = w / arr.length;
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${arr.map((v, i) => `<rect x="${i * bw + 1}" y="${h - Math.max(2, (v / max) * h)}" width="${bw - 2}" height="${Math.max(2, (v / max) * h)}" rx="1.5"/>`).join('')}</svg>`;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  window.S = { P, admin, xDown, ME, POOL, KIND, myOff, REQUESTS, MY_REQUESTS, REJECT_REASONS, recognize, EXAMPLES, readPlan, DROP_EXAMPLES, RECENT_DROPS, icon, esc, fmt, toast, spark, sleep, CATALOG: window.CATALOG || [] };
})();
