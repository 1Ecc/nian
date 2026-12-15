// 小念 Nian 30 秒宣传片：画面与配乐共用的唯一节拍表。
// 画面（Remotion）和配乐（audio/build.mjs）都从这里读时间，改一处两边一起变。
// 纯 ESM、零依赖，Node 与浏览器都能直接 import。

export const FPS = 60;
export const BPM = 120;
export const BEAT_S = 60 / BPM; // 0.5 秒一拍
export const FRAMES_PER_BEAT = FPS * BEAT_S; // 30 帧一拍
export const BEATS_PER_BAR = 4;
export const TOTAL_BEATS = 60; // 15 小节
export const DURATION_S = TOTAL_BEATS * BEAT_S; // 30 秒
export const DURATION_FRAMES = DURATION_S * FPS; // 1800 帧
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const SAMPLE_RATE = 48000;

/** 拍 → 帧 */
export const b = (beat) => Math.round(beat * FRAMES_PER_BEAT);
/** 拍 → 秒 */
export const bs = (beat) => beat * BEAT_S;

// 调性：F 小调。每小节一个和弦（小节从 1 开始数）。
export const KEY = 'F minor';
export const CHORDS = {
  1: 'Fm', 2: 'Fm', 3: 'Fm', 4: 'Db',
  5: 'Fm', 6: 'Db', 7: 'Ab', 8: 'Eb', 9: 'Fm',
  10: 'Db', 11: 'Eb',
  12: 'Ab', 13: 'Eb',
  14: 'Db', 15: 'Fm',
};

// 段落：from / to 单位是拍（含 from，不含 to）。energy 0~1 供配乐参考。
export const SECTIONS = [
  { id: 'hook',    from: 0,  to: 4,  energy: 0.7, note: '信息洪流 + 计数器：你今天刷了 2,847 条。16 分音符滚动声加速、通知提示音、滤波噪声上升。第 0 拍必须有强瞬态（开场即抓耳）' },
  { id: 'slams',   from: 4,  to: 8,  energy: 0.9, note: '刷得越多 / 知道得越多 / 羡慕得越多 / 做得越少：每拍一记重击；第 4 记音高下坠；7.5 拍反向吸气收进静默' },
  { id: 'break',   from: 8,  to: 12, energy: 0.15, note: '别刷了。（几乎静音，一记深沉低频）刷，是机器的活。（第 10 拍一个金色铃音，Pad 渐入）' },
  { id: 'logo',    from: 12, to: 16, energy: 0.5, note: 'Nian 标志成形。军鼓滚奏 8→16→32 分音符加速、噪声上升；15.75 拍留空等落点' },
  { id: 'funnel',  from: 16, to: 24, energy: 1.0, note: 'DROP。替你看完 → 去重归并 → 对照目标 → 只留 3 张。四踩底鼓、2/4 拍拍手、反拍开镲、侧链贝斯、16 分琶音' },
  { id: 'cards',   from: 24, to: 32, energy: 0.95, note: '三张纸卡飞入，「你的版本」。卡片落位用 whoosh' },
  { id: 'stamps',  from: 32, to: 36, energy: 1.0, note: '试一下 / 再等等 / 不做 三记盖章重音，第 4 拍短 whoosh' },
  { id: 'wait',    from: 36, to: 40, energy: 0.35, note: '念头替你养着：整体低通、只留第 36 拍底鼓、8 分音符钟表滴答' },
  { id: 'wake',    from: 40, to: 44, energy: 0.7, note: '叫醒你：第 40 拍明亮闹铃动机，滤波重新打开，42–43 拍军鼓滚奏上升' },
  { id: 'forge',   from: 44, to: 48, energy: 1.0, note: '蓝图金卡：第 44 拍落点 + 第 44.5 拍金属光泽扫过' },
  { id: 'launch',  from: 48, to: 52, energy: 1.0, note: '一键交给 AI 开工：第 48 拍发射 whoosh + 冲击，48–51 拍 16 分键盘敲击声' },
  { id: 'climax',  from: 52, to: 56, energy: 1.0, note: '替你花掉注意力 / 把创造还给你：52、54 拍最大重击，超锯齿 lead，55.75 拍留空' },
  { id: 'end',     from: 56, to: 60, energy: 0.4, note: '标志 + 今天不用再刷了，去创造吧。第 56 拍终结重击长混响，57/58 拍铃音 F-C-F，30.0 秒前完全衰减' },
];

// 与画面逐一对齐的音效点。beat 可以是小数（0.25 = 16 分音符）。
// type 是配乐生成器要实现的音色；画面那边同一时刻有对应的动作。
export const CUES = [
  // hook
  { beat: 0,    type: 'impact-soft', note: '开场第一帧：滑动 whoosh + 底鼓' },
  { beat: 0,    type: 'scroll-ticks', until: 4, note: '滚动声：0–2 拍 16 分，2–4 拍 32 分，越来越密' },
  { beat: 0.75, type: 'notify' }, { beat: 1.5, type: 'notify' }, { beat: 2.25, type: 'notify' },
  { beat: 2.75, type: 'notify' }, { beat: 3.25, type: 'notify' }, { beat: 3.5, type: 'notify' },
  { beat: 0,    type: 'riser', until: 4 },
  // slams
  { beat: 4, type: 'slam', pitch: 'F2' },
  { beat: 5, type: 'slam', pitch: 'F2' },
  { beat: 6, type: 'slam', pitch: 'Ab2' },
  { beat: 7, type: 'slam-fall', pitch: 'C2', note: '做得越少：音高下坠' },
  { beat: 7.5, type: 'reverse-swell', until: 8 },
  // break
  { beat: 8,  type: 'boom', note: '别刷了。几乎只有这一声' },
  { beat: 10, type: 'bell', pitch: 'F5', note: '金色念头出现' },
  // logo
  { beat: 12, type: 'chime-arp', pitches: ['F4', 'Ab4', 'C5', 'F5'], note: '标志描边' },
  { beat: 12, type: 'snare-roll', until: 15.75 },
  { beat: 12, type: 'riser', until: 15.75 },
  { beat: 14, type: 'whoosh', note: '字标滑入' },
  // funnel
  { beat: 16, type: 'drop', note: 'DROP + crash' },
  { beat: 18, type: 'count-blip' }, { beat: 20, type: 'count-blip' }, { beat: 22, type: 'count-blip-big', note: '落到 3' },
  // cards
  { beat: 24, type: 'crash' },
  { beat: 24, type: 'whoosh' }, { beat: 25, type: 'whoosh' }, { beat: 26, type: 'whoosh' },
  { beat: 28, type: 'paper-flip' }, { beat: 29, type: 'paper-flip' }, { beat: 30, type: 'paper-flip' },
  // stamps
  { beat: 32, type: 'stamp', note: '试一下 朱印' },
  { beat: 33, type: 'stamp', note: '再等等 靛印' },
  { beat: 34, type: 'stamp', note: '不做 灰印' },
  { beat: 35, type: 'whoosh' },
  // wait
  { beat: 36, type: 'clock-ticks', until: 40 },
  // wake
  { beat: 40, type: 'alarm', pitches: ['C6', 'F6'], note: '叫醒你' },
  { beat: 41, type: 'alarm', pitches: ['C6', 'F6'] },
  { beat: 42, type: 'snare-roll', until: 43.75 },
  { beat: 42, type: 'riser', until: 43.75 },
  // forge
  { beat: 44, type: 'drop' },
  { beat: 44.5, type: 'sheen', note: '金卡光泽扫过' },
  // launch
  { beat: 48, type: 'launch', note: '发射 whoosh + 冲击' },
  { beat: 48, type: 'typing', until: 52 },
  // climax
  { beat: 52, type: 'slam-big' },
  { beat: 54, type: 'slam-big' },
  { beat: 54, type: 'riser', until: 55.75 },
  // end
  { beat: 56, type: 'final-hit', note: '标志落定，长混响' },
  { beat: 57, type: 'bell', pitch: 'F5' }, { beat: 57.5, type: 'bell', pitch: 'C6' }, { beat: 58, type: 'bell', pitch: 'F6' },
];

export const sectionAt = (beat) => SECTIONS.find((s) => beat >= s.from && beat < s.to);
