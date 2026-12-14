// 片中所有文字集中在这里，改文案不用动动画代码。
// 数字是示意：开场「你今天刷了 2,847 条」说的是观众自己；漏斗数字取一个合理量级，
// 只有「每天最多 3 张」是产品写死的规则（ADR-0002）。

export const HOOK = { lead: '你今天刷了', from: 1186, to: 2847, unit: '条' };

export const SLAMS = [
  { a: '刷得', b: '越多' },
  { a: '知道得', b: '越多' },
  { a: '羡慕得', b: '越多' },
  { a: '做得', b: '越少', down: true },
];

export const BREAK = { main: '别刷了。', sub: '刷，是机器的活。' };

export const LOGO = { tagline: '替你盯世界，养念头', nick: '小念' };

export const FUNNEL = [
  { label: '替你看完', n: 2847, unit: '条' },
  { label: '归并成', n: 128, unit: '个新变化' },
  { label: '对照你的目标', n: 12, unit: '个机会' },
  { label: '最后只留', n: 3, unit: '张卡' },
];
export const FUNNEL_SUB = '每天最多 3 件，值得你拍板';
export const LEVERS = ['作品', '能力', '工具', '渠道', '规则'];

// 三张卡讲一个连贯的故事：
// 01 现在就能做 → 试一下；02 缺一块拼图 → 再等等（后面被叫醒、锻造成蓝图、交给 AI）；03 全网爆火但不适合你 → 不做（敢说不）
export const CARDS = [
  {
    no: '01',
    lane: '副业 · 视频频道',
    lever: '工具',
    title: '用分层编辑，把你频道的封面重做一遍',
    because: '新出的分层编辑能单独改字、换背景，不用再开设计软件。',
    cost: '2 小时',
    pass: '点击率涨一成',
    advice: '试一下',
    stamp: 'try',
  },
  {
    no: '02',
    lane: '兴趣 · 3D 作品线',
    lever: '能力',
    title: '30 秒 3D 角色短片：等角色一致性再成熟一点',
    because: '现在换个镜头角色就变脸，硬做要返工好几轮。',
    cost: '2 个周末',
    pass: '角色全程不变脸',
    advice: '再等等',
    stamp: 'wait',
  },
  {
    no: '03',
    lane: '副业 · 敢说不',
    lever: '渠道',
    title: '全网都在卷 AI 带货直播，但它现在不适合你',
    because: '你每周只有 6 小时，这件事每天要守 3 小时直播间。',
    cost: '每天 3 小时',
    pass: '一个月回本？难',
    advice: '不做',
    stamp: 'skip',
  },
];
export const CARDS_CAPTION = { a: '不是新闻，', b: '是「你的版本」' };
export const CARDS_CAPTION2 = '怎么做、为什么，一张卡说清';

export { STAMPS } from '../shared/theme.js';
export const STAMPS_CAPTION = '30 秒拍板，拍完就走';

export const WAIT = {
  cap1: '今天做不了的念头',
  cap2: '替你养着',
  days: 28,
  missing: '角色一致性',
  cap3: '时机到了，叫醒你',
  notify: '你等了 28 天的事有动静了',
  notifySub: '角色一致性插件今天开源了',
};

export const FORGE = {
  caption: '心动了？聊两句，定成蓝图',
  title: '周末做出 30 秒 3D 角色样片',
  rows: [
    ['核心赌注', '开源插件 + 你现有的模型'],
    ['MVP 边界', '1 角色 · 3 镜头 · 30 秒'],
    ['怎么做', '4 步，1 个周末'],
    ['算成 / 止损', '不变脸 / 周日还崩就停'],
  ],
  cta: '就这么定',
};

export const LAUNCH = {
  caption: '一键交给你的 AI 开工',
  sub: 'Claude Code · Codex · 任何 AI 工具',
  file: '开工指令.md',
};

export const CLIMAX = { a: '替你花掉注意力', b: '把创造还给你' };

export const END = {
  slogan: '今天不用再刷了，去创造吧。',
  url: 'nian.eccxai.com',
  nick: '小念 Nian',
  promise: '接住你心里一闪而过的念头',
};
