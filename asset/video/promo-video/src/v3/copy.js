// 第三支（《接住》60 秒版）片中全部文字。改文案只动这里。
// 产品事实对得上产品原话：每天最多 3 件、试一下 / 再等等 / 不做、种下念头写清楚缺哪块积木、
// 条件齐备叫醒回「今日」（叫醒卡，不是推送，ADR-0014）、先聊两句、蓝图的核心做法 / 成立标准 / 止损线、
// 就这么定 → 已定稿 → 一键复制指令 → 已复制开工指令、交给 Claude Code / Codex 或任何 AI 工具。
// 数字（137、2,847、43 天）是示意。

// 0–8 秒：心里冒出来的念头
export const VOICES = [
  { text: '这个，我也能做。', x: 150, y: 560, side: 'right', size: 84, at: 0 },
  { text: '周末试试', x: 820, y: 820, side: 'left', size: 54, at: 0.9 },
  { text: '先收藏', x: 230, y: 1060, side: 'right', size: 54, at: 1.6 },
  { text: '等有空再说', x: 860, y: 1290, side: 'left', size: 54, at: 2.3 },
  { text: '回头研究一下', x: 170, y: 1500, side: 'right', size: 40, at: 2.7 },
  { text: '下次一定', x: 900, y: 400, side: 'left', size: 40, at: 2.95 },
];
export const SCROLL_CAPTION = ['刷着刷着，', '就没了。'];

// 8–12.5 秒
export const YEAR = { label: '今年冒出的念头', count: 137, doneLabel: '做成的', done: 0 };
// 12 个月各冒出几个念头（加起来 137）
export const MONTHS = [14, 9, 12, 16, 8, 13, 11, 15, 10, 9, 12, 8];

// 12.5–17 秒
export const THIS_TIME = '这一次——';
export const IDEA = '给我妈做个方言版的吃药提醒';

// 17–21 秒
export const CATCH = { word: '接住。', tagline: '接住你心里一闪而过的念头' };

// 21–30 秒。信源只写产品真接了的那几个（公共信源池，ADR-0013）
export const WATCH = {
  title: '平时，它替你盯着世界',
  titleAccent: '盯着世界',
  countLabel: '今天的新动静',
  count: 2847,
  sources: ['GitHub', 'Hacker News', 'Product Hunt', 'X', '公众号'],
  sieve: '只挑跟你有关的',
  keep: '每天最多 3 件',
  decide: '你只管拍板',
};
export const DAILY = [
  { src: 'GitHub', meta: '⭐ 3.2k', title: '录屏自动剪成教程', why: '你想做教程号，周末两小时够试', stamp: 'try' },
  { src: 'Hacker News', meta: '412 points', title: '方言语音合成，还得联网', why: '跟你的念头有关：给妈妈的吃药提醒', stamp: 'wait' },
  { src: '公众号', meta: '10万+ 阅读', title: 'AI 带货直播又火了', why: '碰了你写下的「不做」', stamp: 'skip' },
];

// 30–37 秒。产品原话：种下念头时写清楚缺哪块积木，小念替你盯着
export const NURTURE = {
  title: '你的念头，它替你养着',
  titleAccent: '养着',
  idea: '给妈妈的方言吃药提醒',
  days: 43,
  missingLabel: '还缺一块积木',
  missing: '手机上离线就能跑的方言语音',
};

// 37–44 秒。叫醒是「今日」最上面那张叫醒卡（不占 3 件名额），不是系统推送（ADR-0014）
export const WAKE = {
  cometTag: '新动静',
  comet: '方言语音模型开源了，手机离线能跑',
  cometAccent: '离线能跑',
  filled: '补齐了',
  title: '时机到了，叫醒你',
  titleAccent: '叫醒你',
  today: '今日',
  date: '12 月 15 日 · 周二',
  eyebrow: '叫醒 · 不占今天 3 件的名额',
  card: '你等了 43 天的事，有动静了',
  body: '给妈妈的方言吃药提醒：缺的那块补齐了，方言语音模型开源，手机离线能跑。',
  chat: '先聊两句',
  verdicts: ['试一下', '再等等', '不做'],
};

// 44–51 秒。蓝图字段用产品里的叫法：核心做法 / 成立标准 / 止损线
export const BLUEPRINT = {
  title: '聊两句，定成能动手的蓝图',
  titleAccent: '蓝图',
  chat: [
    { who: 'me', text: '我只有一个周末。' },
    { who: 'nian', text: '那就先让妈妈听懂一句。' },
  ],
  sheet: '给妈妈的方言吃药提醒',
  sheetNo: 'NIAN · 蓝图 No.043',
  rows: [
    { k: '核心做法', v: '把写好的话，离线念成家乡话' },
    { k: '成立标准', v: '妈妈一听就懂' },
    { k: '止损线', v: '一个周末跑不通，就停' },
  ],
  cta: '就这么定',
  fixed: '已定稿',
  copy: '一键复制指令',
  copied: '已复制开工指令',
};

// 51–55.5 秒。开工指令是你自己复制、粘贴给自己的 AI 工具，不是小念替你开发
export const BUILD = {
  title: '开工指令，交给你自己的 AI',
  titleAccent: '你自己的 AI',
  sub: 'Claude Code、Codex 或任何 AI 工具',
  window: 'Claude Code',
  paste: '› 已粘贴开工指令 · 给妈妈的方言吃药提醒',
  steps: ['读取蓝图：核心做法 / 成立标准 / 止损线', '把开源方言语音模型装进手机'],
  terminal: ['✓ 离线方言语音：跑通', '✓ 大按钮提醒页：好了'],
  phoneTime: '20:00',
  phoneLabel: '给妈妈的提醒',
  phoneButton: '该吃药咯',
  phoneLine: '「妈，八点咯，该吃药咯～」',
  done: '一个周末，做出来了。',
  doneAccent: '做出来了',
};

// 55.5–57.5 秒
export const BLOOM = ['让每个念头，', '都有下文。'];

// 57.5–60 秒
export const END = {
  promise: '接住你心里一闪而过的念头',
  sub: '平时替你养着，时机到了叫醒你',
  url: 'nian.eccxai.com',
  foot: '开源 · 自带模型',
};
