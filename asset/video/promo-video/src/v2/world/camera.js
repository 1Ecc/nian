// 一镜到底的机位表：按拍给关键帧，帧间用平滑插值。画面（three.js）和 DOM 叠层共用同一个相机，
// 所以文字、卡片可以精确贴在 3D 里的某个点上。
import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, hash, noise3, smoother, mix } from './math.js';

export const W = 1080;
export const H = 1920;

// 世界坐标：拱门底边在 y=0，宽 3.6（x ∈ [-1.8, 1.8]），顶 y=3.0，金点（念头）在 DOT。
export const DOT = [0, 0.4, 0];
export const ARCH_CENTER = [0, 1.5, 0];

// beat：到这一拍时机位到位；ease：从上一个关键帧过来的缓动（默认 smoother）。
// focus：对焦点（景深），aperture：光圈（越大背景越糊），fov：竖直视角。
const K = [
  { beat: 0,     pos: [0.0, 1.6, 9.5],   look: [0, 1.4, 0],    fov: 34, focus: [0, 1.4, 0.4], aperture: 30 },
  { beat: 3.6,   pos: [0.3, 1.6, 8.6],   look: [0, 1.35, 0],   fov: 34, focus: [0, 1.4, 0.4], aperture: 30 },
  { beat: 4.6,   pos: [0.6, 1.7, 8.9],   look: [0.1, 1.3, 0],  fov: 36, focus: [0, 1.4, 0.4], aperture: 26 },
  { beat: 6.0,   pos: [0.4, 2.2, 10.5],  look: [0, 1.0, 0],    fov: 38, focus: [0, 1.0, 0], aperture: 22 },
  { beat: 7.5,   pos: [0, 21, 31],       look: [0, -1, -2],    fov: 40, focus: [0, -1, 0], aperture: 6, ease: 'expOut' },
  // 7.5 拍熄灯，暗场里把机位挪回拱门前
  { beat: 7.55,  pos: [0, 2.3, 14.5],    look: [0, 1.5, 0],    fov: 32, focus: [0, 1.5, 0], aperture: 14, ease: 'cut' },
  { beat: 11.0,  pos: [0, 2.3, 13.8],    look: [0, 1.6, 0],    fov: 32, focus: [0, 1.5, 0], aperture: 14 },
  { beat: 12.0,  pos: [0, 2.0, 14.2],    look: [0, 1.15, 0],   fov: 32, focus: [0, 1.0, 0], aperture: 14 },
  { beat: 16.0,  pos: [2.6, 2.3, 13.0],  look: [0, 1.15, 0],   fov: 32, focus: [0, 1.2, 0], aperture: 16, ease: 'linearish' },
  // 镜头升起，看到拱门背后的信息流之河
  { beat: 19.0,  pos: [0.4, 5.2, 18.5],  look: [0, 1.0, -5],   fov: 38, focus: [0, 1, -3], aperture: 8 },
  { beat: 22.0,  pos: [0, 2.6, 16.5],    look: [0, -0.3, -1],  fov: 38, focus: [0, 1, 0], aperture: 10 },
  { beat: 24.0,  pos: [0, 2.5, 16.0],    look: [0, -0.3, -1],  fov: 38, focus: [0, 1, 0], aperture: 10, ease: 'linearish' },
  // 养着：推近金点，背景的河虚化成光斑
  { beat: 25.5,  pos: [-0.4, 1.05, 15.4], look: [0, 0.9, 0],    fov: 32, focus: [0, 0.4, 0], aperture: 22 },
  { beat: 32.0,  pos: [0.3, 1.0, 14.6],  look: [0, 0.9, 0],    fov: 32, focus: [0, 0.4, 0], aperture: 24, ease: 'linearish' },
  // 叫醒：拉开、侧过去，看彗星冲过来
  { beat: 34.0,  pos: [-3.2, 2.2, 13.5], look: [1.4, 1.1, -2.5], fov: 36, focus: [0, 0.4, 0], aperture: 14 },
  { beat: 35.75, pos: [-1.8, 1.5, 11.6], look: [0.6, 0.9, -0.8], fov: 34, focus: [0, 0.4, 0], aperture: 18 },
  { beat: 36.0,  pos: [-1.4, 1.35, 12.4], look: [0.3, 0.85, 0], fov: 33, focus: [0, 0.4, 0], aperture: 18, ease: 'expIn' },
  { beat: 38.0,  pos: [0, 1.3, 16.8],    look: [0, 1.2, 0],   fov: 32, focus: [0, 0.6, 0], aperture: 16, ease: 'expOut' },
  { beat: 40.0,  pos: [0, 1.6, 14.5],    look: [0, 1.3, 0],    fov: 34, focus: [0, 1.0, 5], aperture: 26 },
  { beat: 46.0,  pos: [0.5, 1.5, 14.0],  look: [0, 1.3, 0],    fov: 34, focus: [0, 1.0, 5], aperture: 26, ease: 'linearish' },
  { beat: 52.0,  pos: [-0.6, 1.9, 14.8], look: [0, 1.3, 0],    fov: 34, focus: [0, 1.0, 5], aperture: 26, ease: 'linearish' },
  // 拉远：开头熄灭的 137 个念头重新亮起
  { beat: 54.5,  pos: [0, 23, 26],       look: [0, -1.2, 7],   fov: 44, focus: [0, -1, 0], aperture: 5, ease: 'expOut' },
  { beat: 55.0,  pos: [0, 22, 24.6],     look: [0, -1.2, 6.8], fov: 44, focus: [0, -1, 0], aperture: 5, ease: 'linearish' },
  // 用一整拍俯冲回拱门正面，拱门中心始终在画面竖中线上，56 拍终结重击时落定
  { beat: 56.0,  pos: [0, 1.3, 21.0],    look: [0, -0.2, 0],   fov: 32, focus: [0, 1.5, 0], aperture: 8 },
  { beat: 60.0,  pos: [0, 1.25, 20.2],   look: [0, -0.22, 0],  fov: 32, focus: [0, 1.5, 0], aperture: 8, ease: 'linearish' },
];

const EASES = {
  smoother,
  linearish: (t) => mix(t, smoother(t), 0.35),
  expOut: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -9 * t)),
  expIn: (t) => (t <= 0 ? 0 : Math.pow(2, 9 * (t - 1))),
  cut: () => 1,
};

const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// 冲击时的镜头抖动：拍点、强度、衰减拍数
const SHAKES = [
  { beat: 4, amp: 0.10, len: 1.2 },
  { beat: 6.3, amp: 0.06, len: 0.6 },
  { beat: 12, amp: 0.07, len: 1.0 },
  { beat: 36, amp: 0.22, len: 1.6 },
  { beat: 46, amp: 0.05, len: 0.6 },
  { beat: 52, amp: 0.08, len: 0.8 },
  { beat: 56, amp: 0.06, len: 0.8 },
];

/** 某一帧的机位（纯函数） */
export const camAt = (frame) => {
  const beat = frame / 30;
  let i = 0;
  while (i < K.length - 1 && K[i + 1].beat <= beat) i++;
  const a = K[i];
  const b = K[Math.min(i + 1, K.length - 1)];
  const raw = a === b ? 1 : clamp((beat - a.beat) / (b.beat - a.beat));
  const t = (EASES[b.ease] || smoother)(raw);
  let pos = lerp3(a.pos, b.pos, t);
  let look = lerp3(a.look, b.look, t);
  const fov = mix(a.fov, b.fov, t);
  const focusPt = lerp3(a.focus, b.focus, t);
  const aperture = mix(a.aperture, b.aperture, t);

  // 手持感：非常轻的漂浮
  const s = frame / 60;
  pos = [pos[0] + noise3(s * 0.35, 1.3, 0) * 0.05, pos[1] + noise3(s * 0.35, 7.1, 0) * 0.04, pos[2]];
  // 冲击抖动
  let sx = 0;
  let sy = 0;
  for (const k of SHAKES) {
    const d = beat - k.beat;
    if (d < 0 || d > k.len) continue;
    const env = Math.exp(-d / k.len * 4) * k.amp;
    const q = Math.floor(frame / 2);
    sx += (hash(q, 11) * 2 - 1) * env;
    sy += (hash(q, 12) * 2 - 1) * env;
  }
  pos = [pos[0] + sx, pos[1] + sy, pos[2]];
  look = [look[0] + sx * 0.6, look[1] + sy * 0.6, look[2]];
  const focus = Math.hypot(focusPt[0] - pos[0], focusPt[1] - pos[1], focusPt[2] - pos[2]);
  return { pos, look, fov, focus, aperture };
};

/** 把 camAt 的结果套到一个 three 相机上 */
export const applyCam = (camera, c) => {
  camera.fov = c.fov;
  camera.aspect = W / H;
  camera.near = 0.05;
  camera.far = 400;
  camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
  camera.lookAt(c.look[0], c.look[1], c.look[2]);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
};

// DOM 叠层用：世界坐标 → 屏幕像素，以及该点处 1 个世界单位等于多少像素
const _cam = new PerspectiveCamera(34, W / H, 0.05, 400);
const _v = new Vector3();
export const projector = (frame) => {
  const c = camAt(frame);
  applyCam(_cam, c);
  const pxPerUnitAt1 = H / (2 * Math.tan((c.fov * Math.PI) / 360));
  return (p) => {
    _v.set(p[0], p[1], p[2]);
    const dist = _v.clone().applyMatrix4(_cam.matrixWorldInverse).z * -1;
    _v.project(_cam);
    return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, scale: pxPerUnitAt1 / dist, behind: dist <= 0, dist };
  };
};
