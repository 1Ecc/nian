// 第三支（《接住》60 秒版）：画面与配乐共用的唯一节拍表。
// 画面（Remotion）和配乐（audio/v3/build.mjs）都从这里读时间，改一处两边一起变。
// 纯 ESM、零依赖，Node 与浏览器都能直接 import。
//
// 和 30 秒版的区别：每一场都给够读字的时间；拱门标志只在「接住」4 秒和落版出现，
// 中段换成十个不同的画面世界（信息流、年历点阵、信息之河、星轨、晒图蓝图、暖灯下的手机），
// 用同一颗金点串起来。

export const FPS = 60;
export const BPM = 120;
export const BEAT_S = 60 / BPM; // 0.5 秒一拍
export const FRAMES_PER_BEAT = FPS * BEAT_S; // 30 帧一拍
export const BEATS_PER_BAR = 4;
export const TOTAL_BEATS = 120; // 30 小节
export const DURATION_S = TOTAL_BEATS * BEAT_S; // 60 秒
export const DURATION_FRAMES = DURATION_S * FPS; // 3600 帧
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const SAMPLE_RATE = 48000;

/** 拍 → 帧 */
export const b = (beat) => Math.round(beat * FRAMES_PER_BEAT);
/** 拍 → 秒 */
export const bs = (beat) => beat * BEAT_S;

// 调性：D 大调。开头停在关系小调 Bm（失落），接住回到 D，叫醒那一下落在 G（豁然打开），最后回 D。
// 每小节一个和弦（小节从 1 开始数，第 n 小节 = 第 4(n-1) ~ 4n 拍）。
export const KEY = 'D major';
export const CHORDS = {
  1: 'Bm', 2: 'Bm', 3: 'G', 4: 'G', // 念头 → 信息流
  5: 'Bm', 6: 'Bm', // 137 / 0
  7: 'G', 8: 'A', // 这一次
  9: 'D', 10: 'D', // 接住（34 拍落点在第 9 小节中间）
  11: 'G', 12: 'D', 13: 'A', 14: 'Bm', 15: 'G', // 信息之河 → 3 张卡 → 盖章
  16: 'D', 17: 'Em', 18: 'G', // 养着（星轨）
  19: 'A', 20: 'A', // 流星逼近，上升
  21: 'G', 22: 'D', 23: 'A', 24: 'Bm', // 叫醒 DROP → 叫醒卡
  25: 'G', 26: 'A', // 蓝图
  27: 'D', 28: 'A', // 开工 → 做出来
  29: 'G', 30: 'D', // 下文 → 落版
};

// 段落：from / to 单位是拍（含 from，不含 to）。energy 0~1 供配乐参考。
export const SECTIONS = [
  { id: 'spark',  from: 0,   to: 7,   energy: 0.45, note: '黑场里金色念头一个个亮起，旁边是心里话：这个，我也能做。/ 周末试试 / 先收藏 / 等有空再说……第 0 个采样必须有瞬态。像深夜一个人的心里话' },
  { id: 'scroll', from: 7,   to: 16,  energy: 0.7,  note: '信息流从屏幕下方涌上来，越刷越快，把念头一颗颗盖灭；11 拍起字幕「刷着刷着，就没了。」；15.5 拍之后磁带急停般硬切静音' },
  { id: 'count',  from: 16,  to: 25,  energy: 0.25, note: '安静。一年 12 个月排成 12 行点阵，数字从 0 滚到 137，每个点亮一下又熄成灰（137 声极轻的滴答）；21 拍「做成的 0」一记闷击，然后留白' },
  { id: 'this',   from: 25,  to: 34,  energy: 0.2,  note: '「这一次——」心跳。输入框里逐字打出「给我妈做个方言版的吃药提醒」，31 拍回车，整句缩成一颗金点，33 拍金点往下落（上升音吸气）' },
  { id: 'catch',  from: 34,  to: 42,  energy: 0.8,  note: '34 拍金点落进拱门：接住。粒子凝成标志，D 大调绽开；36.5 拍字标与标语；39–41.5 拍镜头冲进拱门门洞（吸气上升），41.5 拍穿过去' },
  { id: 'watch',  from: 42,  to: 60,  energy: 0.7,  note: '俯瞰夜里的信息之河，半速律动进场。43–45 拍五个信源一个个点亮，45–47 拍今天的新动静数到 2,847；48 拍一道金线横扫筛选，50–51 拍只剩 3 颗金光升起；52 拍 3 张卡；55 / 56 / 57 拍三记盖章' },
  { id: 'nurture',from: 60,  to: 74,  energy: 0.4,  note: '「再等等」那颗金点升上天成了北极星，星轨一圈圈转，第 1 天数到第 43 天。整体低通、只留滴答，越数越快；安静、辽阔、在等' },
  { id: 'wake',   from: 74,  to: 88,  energy: 0.9,  note: '74 拍流星出现（方言语音模型开源了，手机离线能跑），上升 + 军鼓滚奏，79.75 拍留空；80 拍撞上北极星：全曲第一个大 DROP；81.5 拍手机升起，82.5 拍叫醒卡出现（叫醒提示音），86 拍手指按下「先聊两句」' },
  { id: 'blueprint', from: 88, to: 102, energy: 0.75, note: '整屏变成晒图蓝的蓝图纸：两句对话（89.6 / 91.2 拍），93.2 / 94.6 / 96 拍三行用工程线画出来；97.6 拍按下「就这么定」，98.4 拍盖「已定稿」，99.6 拍一键复制指令，100.4 拍已复制' },
  { id: 'build',  from: 102, to: 111, energy: 0.9,  note: '102 拍粘贴进 Claude Code，快速键盘；104.4 / 105.6 拍两行跑通；106.4 拍暖灯下的手机做出来了（大和弦落点），107.5 拍手机提醒铃声乐句（像在唱「妈，该吃药咯」）' },
  { id: 'bloom',  from: 111, to: 115, energy: 1.0,  note: '开头那张 137 点阵回来，从一个点开始金色涟漪扩散到全部（111.4–114 拍一串上行的亮音），字幕：让每个念头，都有下文。111 拍重击，114.75 拍留空' },
  { id: 'end',    from: 115, to: 120, energy: 0.35, note: '落版：Nian 标志、接住你心里一闪而过的念头、nian.eccxai.com。115 拍终结重击长混响，116 / 116.5 / 117 拍铃音 F#5-A5-D6（开头下行叹息的回答），60.0 秒前完全衰减' },
];

// 与画面逐一对齐的音效点。beat 可以是小数（0.25 = 16 分音符）。
// type 是配乐生成器要实现的音色；画面那边同一时刻有对应的动作。
export const CUES = [
  // spark：念头亮起，每个都是一声音乐盒 + 细小的火花噼啪。前四个是下行叹息
  { beat: 0,    type: 'spark', pitch: 'F#5', note: '第一帧：这个，我也能做。要有瞬态：亮的拨弦 + 一记很软的次低频' },
  { beat: 1.8,  type: 'spark', pitch: 'D5',  note: '周末试试' },
  { beat: 3.2,  type: 'spark', pitch: 'B4',  note: '先收藏' },
  { beat: 4.6,  type: 'spark', pitch: 'F#4', note: '等有空再说' },
  { beat: 5.4,  type: 'spark-soft', pitch: 'A4', note: '回头研究一下（更轻）' },
  { beat: 5.9,  type: 'spark-soft', pitch: 'E5', note: '下次一定（更轻）' },
  { beat: 0,    type: 'heartbeat-bed', until: 7, note: '很轻的心跳 / 次低频脉冲垫底，每拍一次' },
  // scroll：信息流越刷越快
  { beat: 7,    type: 'scroll-in', note: '信息流从下方涌入：一口气的 whoosh + 低频推入，之后是越来越密的滑动声' },
  { beat: 7,    type: 'scroll-bed', until: 15.5, note: '刷屏声床：卡片掠过的嗖嗖声，密度和音高随速度上升（7 拍慢、15 拍极快），带左右运动' },
  { beat: 8.4,  type: 'spark-die' }, { beat: 9.2, type: 'spark-die' }, { beat: 9.9, type: 'spark-die' },
  { beat: 10.5, type: 'spark-die' }, { beat: 11.0, type: 'spark-die' }, { beat: 11.4, type: 'spark-die' },
  { beat: 11,   type: 'caption-hit', note: '字幕「刷着刷着，就没了。」一记很轻的低频，不要抢' },
  { beat: 15.5, type: 'cut', note: '硬切静音（磁带急停感），15.5–16 拍几乎无声' },
  // count：137 / 0
  { beat: 16,   type: 'room-tone', until: 25, note: '安静的房间底噪 + 一个持续的 Bm 低音，非常克制' },
  { beat: 16.8, type: 'dot-ticks', until: 20, count: 137, note: '137 声极轻的滴答（像钟表齿轮），和画面点阵逐个对齐：第 i 个在 16.8 + 3.2 × easeOut(i/137) 拍' },
  { beat: 21,   type: 'slam-zero', pitch: 'B1', note: '做成的 0：一记很重的闷击，然后 2 秒留白' },
  // this
  { beat: 25,   type: 'heartbeat', note: '这一次——：一声清晰的心跳（双击）' },
  { beat: 26,   type: 'glass-appear', note: '输入框浮现' },
  { beat: 26.4, type: 'typing', until: 29.6, count: 13, note: '逐字打出 13 个字，每字一声轻键；打完停够 1.4 拍再回车' },
  { beat: 31,   type: 'enter', note: '回车：清脆按键 + 字缩成金点的闪光' },
  { beat: 31,   type: 'riser', until: 34, note: '金点下落前的吸气上升' },
  // catch
  { beat: 34,   type: 'catch-impact', note: '接住：次低频 drop + 金属钟 / 碗钟的长尾 + D 大调合唱式 Pad 绽开' },
  { beat: 36.5, type: 'whoosh', note: '字标与标语滑入' },
  { beat: 39,   type: 'riser', until: 41.5, note: '镜头冲进拱门门洞' },
  { beat: 41.5, type: 'portal', note: '穿过门洞：一声明亮的 whoosh + 反向镲，落到 42 拍的新世界' },
  // watch
  { beat: 42,   type: 'groove-in', note: '半速律动进场（1 拍底鼓、3 拍军鼓 / 拍手）' },
  { beat: 43,   type: 'blip' }, { beat: 43.5, type: 'blip' }, { beat: 44, type: 'blip' }, { beat: 44.5, type: 'blip' }, { beat: 45, type: 'blip', note: '五个信源依次点亮' },
  { beat: 45,   type: 'counter-ticks', until: 47, note: '今天的新动静滚到 2,847' },
  { beat: 48,   type: 'sieve', note: '一道金线横扫信息之河：明亮的滤波扫频，从左到右' },
  { beat: 50,   type: 'chime', pitch: 'D6' }, { beat: 50.5, type: 'chime', pitch: 'F#6' }, { beat: 51, type: 'chime', pitch: 'A6', note: '只剩 3 颗金光升起' },
  { beat: 52,   type: 'cards-in', note: '3 张卡展开：柔和的纸 / 玻璃声' },
  { beat: 55,   type: 'stamp', note: '试一下' }, { beat: 56, type: 'stamp', note: '再等等' }, { beat: 57, type: 'stamp', note: '不做' },
  // nurture
  { beat: 60,   type: 'seed-rise', note: '「再等等」那颗金点升上天：柔和的上行滑音' },
  { beat: 61,   type: 'filter-down', note: '整体低通到 ~900 Hz，进入「安静地养着」' },
  { beat: 62,   type: 'day-ticks', until: 71, note: '数日子：第 1 天到第 43 天共 43 下，越来越快（第 k 下在 62 + 9 × (k/43)^0.55 拍）' },
  // wake
  { beat: 74,   type: 'comet', note: '流星出现：明亮的 zap，从右上往中间声像移动' },
  { beat: 74,   type: 'filter-up', until: 79.5, note: '滤波重新打开' },
  { beat: 74,   type: 'riser', until: 79.75 },
  { beat: 77,   type: 'snare-roll', until: 79.75 },
  { beat: 80,   type: 'collision', note: '撞上北极星 = DROP：全曲第一次最响，白噪声爆破 + crash + 次低频 + G 和弦大 stab，之后整个乐队进来' },
  { beat: 80.5, type: 'chime', pitch: 'D6', note: '积木补齐' },
  { beat: 81.5, type: 'whoosh', note: '手机升起' },
  { beat: 82.5, type: 'wake-chime', pitches: ['D6', 'A6'], note: '叫醒卡出现：两音，明亮温暖，不刺耳' },
  { beat: 86,   type: 'tap', note: '手指按下「先聊两句」' },
  // blueprint
  { beat: 88,   type: 'sheen', note: '整屏铺成蓝图纸：纸张展开 + 光泽扫频' },
  { beat: 89.6, type: 'blip', note: '对话：我' }, { beat: 91.2, type: 'blip', note: '对话：小念' },
  { beat: 93.2, type: 'row' }, { beat: 94.6, type: 'row' }, { beat: 96, type: 'row', note: '蓝图三行：核心做法 / 成立标准 / 止损线（画线声）' },
  { beat: 97.6, type: 'confirm', note: '就这么定：按键 + 上行双音' },
  { beat: 98.4, type: 'stamp', note: '已定稿' },
  { beat: 99.6, type: 'blip', note: '一键复制指令' },
  { beat: 100.4, type: 'confirm-soft', note: '已复制开工指令' },
  // build
  { beat: 102,  type: 'launch', note: '粘贴进 Claude Code：发射 whoosh + 冲击' },
  { beat: 102,  type: 'typing-fast', until: 104 },
  { beat: 104.4, type: 'ok' }, { beat: 105.6, type: 'ok', note: '两行跑通' },
  { beat: 106.4, type: 'reveal', note: '做出来了：大和弦落点' },
  { beat: 107.5, type: 'reminder-tune', pitches: ['A5', 'F#5', 'D5', 'E5', 'D5'], note: '手机提醒铃声的小乐句（像在唱「妈，该吃药咯」），音色温暖可爱' },
  { beat: 109,  type: 'riser', until: 110.75 },
  // bloom
  { beat: 111,  type: 'slam-big' },
  { beat: 111.4, type: 'relight', until: 114, note: '137 个点由一个点开始一圈圈亮成金色：一串上行的音乐盒亮音（D 大调五声音阶），越来越密' },
  { beat: 113,  type: 'riser', until: 114.75 },
  // end
  { beat: 115,  type: 'final-hit', note: '标志落定，长混响，D 大调' },
  { beat: 116,  type: 'bell', pitch: 'F#5' }, { beat: 116.5, type: 'bell', pitch: 'A5' }, { beat: 117, type: 'bell', pitch: 'D6' },
];

// 137 个点逐个出现的时刻（拍）：画面点阵和配乐滴答共用
export const dotBeat = (i) => 16.8 + 3.2 * (1 - (1 - i / 137) ** 2);
// 第 k 天（1–43）的时刻（拍）：画面计数和配乐滴答共用
export const dayBeat = (k) => 62 + 9 * (k / 43) ** 0.55;

export const sectionAt = (beat) => SECTIONS.find((s) => beat >= s.from && beat < s.to);
