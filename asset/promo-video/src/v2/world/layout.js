// 静态布局：开头四个念头在哪、137 个念头的星系、拱门形状采样、屏幕点反投影回 3D。
import { PerspectiveCamera, Vector3 } from 'three';
import { camAt, applyCam, W, H, DOT } from './camera.js';
import { TAU, gauss, hash } from './math.js';

// 开头四个念头（世界坐标）与它们的心里话标签放在哪一侧
export const HOOK_SPARKS = [
  { p: [-0.95, 2.5, 0.6], side: 'right', die: 4.5 }, // 最上面这句先灭，给 137 腾位置
  { p: [0.82, 1.78, -0.3], side: 'left', die: 5.5 },
  { p: [-0.86, 0.82, 0.25], side: 'right', die: 6.0 },
  { p: [0.5, 0.0, 0.45], side: 'left', die: 5.0 },
];

// 137 个念头 + 星尘，铺成一个三旋臂的星系，中心在拱门脚下
export const GALAXY_Y = -1.2;
export const GALAXY_IDEAS = 137;
export const galaxyIdea = (k) => {
  if (k < HOOK_SPARKS.length) {
    // 开头那四个念头就是星系中心的四颗
    const p = HOOK_SPARKS[k].p;
    return { p: [p[0] * 1.6 - 0.3, GALAXY_Y + 0.15, p[2] * 1.4 + 1.2], r: 1.2 };
  }
  const r = 2.2 + 24 * Math.pow(hash(k, 1), 0.75);
  const arm = k % 3;
  const th = (arm * TAU) / 3 + r * 0.23 + gauss(k, 2) * 0.32;
  return { p: [r * Math.cos(th), GALAXY_Y + gauss(k, 3) * 0.3, r * Math.sin(th) - 1.5], r };
};
export const galaxyDust = (i) => {
  const r = 1.5 + 27 * Math.pow(hash(i, 21), 0.9);
  const arm = i % 3;
  const th = (arm * TAU) / 3 + r * 0.23 + gauss(i, 22) * (0.16 + r * 0.008);
  return [r * Math.cos(th) + gauss(i, 23) * 0.6, GALAXY_Y + gauss(i, 24) * 0.35, r * Math.sin(th) - 1.5 + gauss(i, 25) * 0.6];
};

// 拱门形状（与 web/brand 的 SVG 同比例：48 单位 → 4.8 世界单位，底边 y=0）
// 上半圆环：圆心 (0, 1.2)，半径 1.0–1.8；两条腿：x ∈ ±[1.0, 1.8]，y ∈ [0, 1.2]
export const ARCH = { cy: 1.2, r0: 1.0, r1: 1.8, depth: 0.5 };
export const sampleArch = (i) => {
  const areaRing = (Math.PI / 2) * (ARCH.r1 ** 2 - ARCH.r0 ** 2);
  const areaLegs = 2 * (ARCH.r1 - ARCH.r0) * ARCH.cy;
  const pick = hash(i, 31) * (areaRing + areaLegs);
  const z = (hash(i, 32) - 0.5) * ARCH.depth;
  if (pick < areaRing) {
    const r = Math.sqrt(ARCH.r0 ** 2 + hash(i, 33) * (ARCH.r1 ** 2 - ARCH.r0 ** 2));
    const th = hash(i, 34) * Math.PI;
    return [r * Math.cos(th), ARCH.cy + r * Math.sin(th), z];
  }
  const sx = hash(i, 35) < 0.5 ? -1 : 1;
  return [sx * (ARCH.r0 + hash(i, 36) * (ARCH.r1 - ARCH.r0)), hash(i, 37) * ARCH.cy, z];
};

// 屏幕像素 → 某帧相机下、落在 z = planeZ 平面上的世界坐标
const _cam = new PerspectiveCamera();
const _v = new Vector3();
export const unproject = (frame, px, py, planeZ) => {
  applyCam(_cam, camAt(frame));
  _v.set((px / W) * 2 - 1, -((py / H) * 2 - 1), 0.5).unproject(_cam);
  const o = _cam.position;
  const dx = _v.x - o.x;
  const dy = _v.y - o.y;
  const dz = _v.z - o.z;
  const t = (planeZ - o.z) / dz;
  return [o.x + dx * t, o.y + dy * t, planeZ];
};

// 输入框（DOM 与粒子共用同一套排版参数，字化成粒子时才能严丝合缝）
export const INPUT = { y: 800, fontSize: 52, font: '500 52px "PingFang SC", -apple-system, sans-serif', plane: 1.2 };

// 三张卡在屏幕上的位置（DOM 卡片与汇聚的金光共用）
export const CARD_Y = [1080, 1225, 1370];

// 彗星路径：从信息流之河的右后方，一路冲到金点
export const COMET_PATH = [[3.5, 6.5, -12], [3, 4.6, -7], [1.4, 2, -2.2], DOT];
export const bezier3 = (P, u) => {
  const a = 1 - u;
  const w0 = a * a * a;
  const w1 = 3 * a * a * u;
  const w2 = 3 * a * u * u;
  const w3 = u * u * u;
  return [0, 1, 2].map((k) => w0 * P[0][k] + w1 * P[1][k] + w2 * P[2][k] + w3 * P[3][k]);
};
// 彗星进度：前慢后快，正好在第 36 拍撞上
export const cometU = (beat) => {
  const t = Math.max(0, Math.min(1, (beat - 32) / 4));
  return Math.pow(t, 2.3);
};
