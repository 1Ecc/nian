// 第二支《接住》片中全部文字。改文案只动这里。
// 产品事实（每天最多 3 件、试一下 / 再等等 / 不做、叫醒、蓝图、开工指令交给 AI 工具、开源、自带模型）
// 都对得上产品；数字（137、2,847、43 天）是示意。

// 0–4 拍：心里冒出来的念头，每拍一个
export const VOICES = ['这个，我也能做。', '周末试试', '先收藏', '等有空再说'];

// 4–8 拍：熄灭之后
export const ASH = { label: '今年冒出的念头', count: 137, doneLabel: '做成的', done: 0 };

// 8–12 拍
export const THIS_TIME = '这一次——';
export const IDEA = '给我妈做个方言版的吃药提醒';

// 12–16 拍
export const CATCH = { word: '接住。', tagline: '接住你心里一闪而过的念头' };

// 16–24 拍。信源只写产品真接了的那几个（公共信源池，ADR-0013）
export const WATCH = {
  title: '平时，它替你盯着世界',
  titleAccent: '盯着世界',
  scan: '从每天的新动静里，挑跟你有关的',
  sources: ['GitHub', 'Hacker News', 'Product Hunt', 'X', '公众号'],
  keep: '每天最多 3 件，跟你有关的',
  keepAccent: '最多 3 件',
  decide: '你只管拍板',
};
// 第二张「再等等」就是后面那个念头缺的那块：方言语音能用，但还得联网
export const DAILY = [
  { no: '01', title: '录屏自动剪成教程', stamp: 'try' },
  { no: '02', title: '方言合成还得联网', stamp: 'wait' },
  { no: '03', title: 'AI 带货直播又火了', stamp: 'skip' },
];

// 24–32 拍
export const NURTURE = {
  title: '你的念头，它替你养着',
  days: 43,
  missingLabel: '还缺一块',
  missing: '手机上离线就能跑的方言语音',
};

// 32–40 拍。叫醒是「今日」最上面那张叫醒卡（不占 3 件名额），不是系统推送（推送已下线，ADR-0014）
export const WAKE = {
  cometTag: '新动静',
  comet: '方言语音模型开源了，手机离线能跑',
  cometAccent: '离线',
  cardTag: '今日 · 叫醒卡 · 不占 3 件名额',
  card: '你等了 43 天的事有动静了',
  chat: '先聊两句',
  verdicts: ['试一下', '再等等', '不做'],
  title: '时机到了，叫醒你',
};

// 40–46 拍。蓝图字段用产品里的叫法：核心做法 / 成立标准 / 止损线
export const BLUEPRINT = {
  title: '聊两句，定成能动手的蓝图',
  card: '给妈妈的方言吃药提醒',
  chat: [
    { who: 'me', text: '只有一个周末。' },
    { who: 'nian', text: '先让妈妈听懂一句。' },
  ],
  rows: [
    { k: '核心做法', v: '把写的话离线念成家乡话' },
    { k: '成立标准', v: '妈妈一听就懂' },
    { k: '止损线', v: '周末跑不通就停' },
  ],
  // 按钮和提示都用产品里的原话：就这么定 → 已定稿 → 一键复制指令 → 已复制开工指令
  cta: '就这么定',
  fixed: '已定稿',
  copy: '一键复制指令',
  copied: '已复制开工指令',
};

// 46–52 拍。开工指令是你自己复制、粘贴给自己的 AI 工具，不是小念替你开发
export const BUILD = {
  title: '开工指令，交给你的 AI',
  titleAccent: 'AI',
  window: 'Claude Code',
  paste: '› [已粘贴开工指令 · 给妈妈的方言吃药提醒]',
  terminal: ['✓ 离线方言语音：跑通', '✓ 大按钮提醒页：好了'],
  phoneTime: '20:00',
  phoneButton: '该吃药咯',
  phoneLine: '「妈，八点咯，该吃药咯～」',
  done: '一个周末，做出来了',
};

// 52–56 拍
export const BLOOM = ['让每个念头，', '都有下文。'];

// 56–60 拍
export const END = {
  promise: '接住你心里一闪而过的念头',
  sub: '平时替你养着，时机到了叫醒你',
  url: 'nian.eccxai.com',
  foot: '开源 · 自带模型',
};
