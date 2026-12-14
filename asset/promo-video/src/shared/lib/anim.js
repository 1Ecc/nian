import { Easing, random, spring } from 'remotion';
// 两支片子都是 60fps
export const FPS = 60;

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** f 从 start 开始、持续 dur 帧的 0→1 进度 */
export const prog = (f, start, dur) => (dur <= 0 ? (f >= start ? 1 : 0) : clamp01((f - start) / dur));

export const ease = {
  out: Easing.bezier(0.22, 1, 0.36, 1),
  outExpo: Easing.bezier(0.16, 1, 0.3, 1),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  in: Easing.bezier(0.55, 0, 1, 0.45),
  inExpo: Easing.bezier(0.7, 0, 0.84, 0),
  outBack: Easing.bezier(0.34, 1.56, 0.64, 1),
};

/** 冲击包络：at 帧瞬间为 1，随后指数衰减；len 约为衰减到 2% 的帧数 */
export const hit = (f, at, len = 14) => (f < at ? 0 : Math.exp(-((f - at) / len) * 4));

/** 多个冲击点叠加取最大 */
export const hits = (f, ats, len = 14) => ats.reduce((m, a) => Math.max(m, hit(f, a, len)), 0);

/** 弹簧入场（0→1，会轻微过冲） */
export const pop = (f, at, config = {}) =>
  f < at ? 0 : spring({ frame: f - at, fps: FPS, config: { damping: 13, stiffness: 190, mass: 0.7, ...config } });

/** 抖动位移 */
export const shake = (f, amp, seed = 'shake') => {
  if (amp < 0.05) return [0, 0];
  const k = Math.floor(f / 2); // 每 2 帧换一次方向，抖得更「实」
  return [(random(`${seed}x${k}`) - 0.5) * 2 * amp, (random(`${seed}y${k}`) - 0.5) * 2 * amp];
};

/** 平滑噪声（一维），用于漂浮 */
export const drift = (f, seed = 'd', period = 90, amp = 1) => {
  const t = f / period;
  const i = Math.floor(t);
  const fr = t - i;
  const s = fr * fr * (3 - 2 * fr);
  const a = random(`${seed}${i}`) * 2 - 1;
  const b2 = random(`${seed}${i + 1}`) * 2 - 1;
  return (a + (b2 - a) * s) * amp;
};

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
