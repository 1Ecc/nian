// 第二支《接住》：画面与配乐共用的唯一节拍表。
// 画面（Remotion）和配乐（audio/v2/build.mjs）都从这里读时间，改一处两边一起变。
// 纯 ESM、零依赖，Node 与浏览器都能直接 import。
//
// 故事：一个念头的一生，一镜到底。
// 你心里冒出的念头一个个被信息流冲没 → 这一次，小念接住它（金点落进拱门，正是标志）
// → 平时替你盯全网、每天只留 3 件 → 你的念头它替你养着 → 世界上缺的那块出现，两者相撞，叫醒你
// → 聊两句定成蓝图 → 交给 AI 开工、做出来了 → 所有熄灭的念头重新亮起：让每个念头都有下文。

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

// 调性：D 大调（开头停在关系小调 Bm，接住之后才回到 D）。每小节一个和弦（小节从 1 开始数）。
// 后半段是 IV–I–V–vi–IV–I 的抒情进行，撞上那一下落在 IV（G）上，最后回到 D。
export const KEY = 'D major';
export const CHORDS = {
  1: 'Bm', 2: 'Bm', 3: 'G', 4: 'D',
  5: 'G', 6: 'D', 7: 'Em', 8: 'A',
  9: 'Bm', 10: 'G', 11: 'D', 12: 'A',
  13: 'Bm', 14: 'G', 15: 'D',
};

// 段落：from / to 单位是拍（含 from，不含 to）。energy 0~1 供配乐参考。
export const SECTIONS = [
  { id: 'spark',     from: 0,  to: 4,  energy: 0.5,  note: '黑场里一个个金色念头亮起，旁边是心里话：这个我也能做 / 周末试试 / 先收藏 / 等有空再说。每拍一个音乐盒音，下行叹息；第 0 个采样必须有瞬态' },
  { id: 'storm',     from: 4,  to: 8,  energy: 0.85, note: '灰白信息流风暴横扫，念头一个个熄灭；镜头急退，满屏都是熄灭的念头；今年冒出的念头 137 / 做成的 0。第 7 拍重击后 7.5 拍硬切静音' },
  { id: 'this',      from: 8,  to: 12, energy: 0.2,  note: '这一次——（心跳）。输入框浮现，逐字打出一个念头，第 11 拍回车，字化成金色粒子，往下聚成一颗金点，四周粒子开始聚成拱门（上升音）' },
  { id: 'catch',     from: 12, to: 16, energy: 0.8,  note: '第 12 拍金点落进拱门：接住。拱门由粒子凝成实体金属，正是 Nian 的标志。冲击 + 长混响 + 合唱式 Pad 绽开；14 拍字标滑入' },
  { id: 'watch',     from: 16, to: 24, energy: 0.7,  note: '平时，它替你盯着全网：拱门背后是一条信息流的河。半速律动进场（1 拍底鼓、3 拍军鼓），17–19 拍信号源一个个点亮；20 拍河水穿过拱门只剩 3 道金光，凝成 3 张卡；22 / 22.5 / 23 拍三记盖章' },
  { id: 'nurture',   from: 24, to: 32, energy: 0.45, note: '你的念头，它替你养着：金点在拱门里呼吸，日子一天天数过去（第 1 天 → 第 43 天），旁边一块虚线拼图写着还缺什么。律动低通、只留滴答声，越数越快' },
  { id: 'wake',      from: 32, to: 40, energy: 0.9,  note: '32 拍世界那头出现一颗彗星（缺的那块：开源方言语音模型，手机离线可跑），一路冲过来，上升音 + 军鼓滚奏，35.75 拍留空；36 拍两者相撞：全曲第一个大 DROP，白光；36.5 拍叫醒提示音；你等了 43 天的事，有动静了' },
  { id: 'blueprint', from: 40, to: 46, energy: 0.9,  note: '撞出来的光散成金线，画出一张蓝图卡；41–44 拍每拍写出一行（核心赌注 / MVP 边界 / 怎么做 / 止损）；45 拍按下「就这么定」' },
  { id: 'build',     from: 46, to: 52, energy: 0.95, note: '46 拍蓝图折成开工指令发射进终端，46–48 拍快速键盘声；48 拍做出来了：手机上一个大按钮和一段金色语音波形（提醒音乐句）；50–51.75 拍上升' },
  { id: 'bloom',     from: 52, to: 56, energy: 1.0,  note: '51.5 拍开头四个念头带着原来那四句话，在当初的屏幕位置倒序重新亮起；52 拍镜头拉远，52.5 拍它们被拽进星系中心、53.3 拍落定，52.85 拍起其余念头一圈圈重新亮成金色：让每个念头，都有下文。52、54 拍全曲最大重击；55.75 拍留空' },
  { id: 'end',       from: 56, to: 60, energy: 0.4,  note: '标志落定：接住你心里一闪而过的念头。56 拍终结重击长混响，57 / 57.5 / 58 拍铃音 F#5-A5-D6（开头下行叹息的回答），30.0 秒前完全衰减' },
];

// 与画面逐一对齐的音效点。beat 可以是小数（0.25 = 16 分音符）。
// type 是配乐生成器要实现的音色；画面那边同一时刻有对应的动作。
export const CUES = [
  // spark：念头亮起，每个都是一声音乐盒 + 细小的火花噼啪
  { beat: 0,    type: 'spark', pitch: 'F#5', note: '第一帧：第一个念头亮起（这个我也能做）。要有瞬态：亮的拨弦 + 一记很软的次低频' },
  { beat: 1,    type: 'spark', pitch: 'D5',  note: '周末试试' },
  { beat: 2,    type: 'spark', pitch: 'B4',  note: '先收藏' },
  { beat: 3,    type: 'spark', pitch: 'F#4', note: '等有空再说' },
  { beat: 0,    type: 'heartbeat-bed', until: 4, note: '很轻的心跳 / 次低频脉冲垫底，每拍一次' },
  { beat: 3.5,  type: 'reverse-swell', until: 4, note: '风暴吸气' },
  // storm
  { beat: 4,    type: 'storm-hit', note: '风暴撞进来：宽频噪声爆破 + 次低频 boom，之后是呼啸噪声床直到 7.5 拍' },
  { beat: 4,    type: 'storm-bed', until: 7.5 },
  { beat: 4.5,  type: 'spark-die' }, { beat: 5, type: 'spark-die' }, { beat: 5.5, type: 'spark-die' }, { beat: 6, type: 'spark-die' },
  { beat: 5.45, type: 'counter-ticks', until: 6.15, note: '137 快速数字滚动声（和画面计数同步）' },
  { beat: 6.3,  type: 'slam-zero', pitch: 'B1', note: '做成的 0：一记很重的闷击；137 和 0 一起停到 7.5 拍熄灯' },
  { beat: 7.5,  type: 'cut', note: '硬切静音（磁带急停感），7.5–8 拍几乎无声' },
  // this
  { beat: 8,    type: 'heartbeat', note: '这一次——：一声清晰的心跳（双击）' },
  { beat: 8.3,  type: 'glass-appear', note: '输入框浮现' },
  { beat: 8.7,  type: 'typing', until: 10.0, count: 13, note: '逐字打出 13 个字，每字一声轻键；打完整句停够 1 拍再回车' },
  { beat: 11,   type: 'enter', note: '回车：清脆按键 + 字化成粒子的闪光' },
  { beat: 11,   type: 'riser', until: 12, note: '粒子聚拢的吸气上升' },
  // catch
  { beat: 12,   type: 'catch-impact', note: '接住：次低频 drop + 金属钟 / 镲的长尾 + D 大调合唱式 Pad 绽开' },
  { beat: 14,   type: 'whoosh', note: '字标滑入' },
  // watch
  { beat: 16,   type: 'groove-in', note: '半速律动进场' },
  { beat: 17,   type: 'blip' }, { beat: 17.5, type: 'blip' }, { beat: 18, type: 'blip' }, { beat: 18.5, type: 'blip' }, { beat: 19, type: 'blip' },
  { beat: 20,   type: 'gate-whoosh', note: '信息流穿过拱门' },
  { beat: 20.5, type: 'chime', pitch: 'D6' }, { beat: 21, type: 'chime', pitch: 'F#6' }, { beat: 21.5, type: 'chime', pitch: 'A6', note: '3 张卡凝成' },
  { beat: 22,   type: 'stamp', note: '试一下' }, { beat: 22.5, type: 'stamp', note: '再等等' }, { beat: 23, type: 'stamp', note: '不做' },
  // nurture
  { beat: 24,   type: 'filter-down', note: '整体低通到 ~900 Hz，进入「安静地养着」' },
  { beat: 24,   type: 'day-ticks', until: 32, note: '数日子的滴答：24–28 拍 8 分，28–30 拍 16 分，30–32 拍 32 分，越数越快' },
  // wake
  { beat: 32,   type: 'comet', note: '彗星出现：明亮的下扫 zap，从右往中间声像移动' },
  { beat: 32,   type: 'riser', until: 35.75 },
  { beat: 33.5, type: 'snare-roll', until: 35.75 },
  { beat: 36,   type: 'collision', note: '相撞 = DROP：全曲第一次最响，白噪声爆破 + crash + 次低频 + G 和弦大 stab' },
  { beat: 36.5, type: 'wake-chime', pitches: ['D6', 'A6'], note: '叫醒提示音：两音，明亮温暖，不刺耳' },
  // blueprint
  { beat: 40,   type: 'sheen', note: '金线画出蓝图卡' },
  { beat: 40.5, type: 'blip', note: '对话：我' }, { beat: 40.9, type: 'blip', note: '对话：小念' },
  { beat: 41.3, type: 'row' }, { beat: 41.7, type: 'row' }, { beat: 42.1, type: 'row', note: '蓝图三行：核心做法 / 成立标准 / 止损线' },
  { beat: 45,   type: 'confirm', note: '就这么定：按键 + 上行双音' },
  { beat: 45.75, type: 'blip', note: '一键复制指令' },
  // build
  { beat: 46,   type: 'launch', note: '发射 whoosh + 冲击' },
  { beat: 46,   type: 'typing-fast', until: 48 },
  { beat: 48,   type: 'reveal', note: '做出来了：大和弦落点' },
  { beat: 48.5, type: 'reminder-tune', pitches: ['A5', 'F#5', 'D5', 'E5', 'D5'], note: '手机提醒铃声的小乐句（像在唱「妈，该吃药咯」），音色温暖可爱' },
  { beat: 50,   type: 'riser', until: 51.75 },
  { beat: 50,   type: 'snare-roll', until: 51.75 },
  // relight：开头四个念头在当初的位置重新亮起，倒序、32 分音符一个，用的就是开头那四个音
  { beat: 51.5,   type: 'relight', pitch: 'F#4', note: '等有空再说' },
  { beat: 51.625, type: 'relight', pitch: 'B4',  note: '先收藏' },
  { beat: 51.75,  type: 'relight', pitch: 'D5',  note: '周末试试' },
  { beat: 51.875, type: 'relight', pitch: 'F#5', note: '这个，我也能做。' },
  // bloom
  { beat: 52,   type: 'slam-big' },
  { beat: 54,   type: 'slam-big' },
  { beat: 54,   type: 'riser', until: 55.75 },
  // end
  { beat: 56,   type: 'final-hit', note: '标志落定，长混响，D 大调' },
  { beat: 57,   type: 'bell', pitch: 'F#5' }, { beat: 57.5, type: 'bell', pitch: 'A5' }, { beat: 58, type: 'bell', pitch: 'D6' },
];

export const sectionAt = (beat) => SECTIONS.find((s) => beat >= s.from && beat < s.to);
