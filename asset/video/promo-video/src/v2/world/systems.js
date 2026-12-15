// 各个粒子系统：每个都是 (帧, 输出缓冲) → 本帧粒子数 的纯函数。
// 颜色是线性 HDR（>1 的部分会被 Bloom 吃成光晕）。
import { DOT, camAt, W, H } from './camera.js';
import {
  HOOK_SPARKS, GALAXY_IDEAS, galaxyIdea, galaxyDust, sampleArch, unproject,
  CARD_Y, COMET_PATH, bezier3, cometU, RELIGHT, relightDrift, hookScreen0, pinToScreen,
} from './layout.js';
import {
  TAU, clamp, mix, smooth, smoother, range, cubicInOut, hash, gauss, noise3, flow3,
} from './math.js';

export const GOLD = [1.0, 0.56, 0.17];
export const GOLD_HOT = [1.0, 0.8, 0.5];
export const COOL = [0.52, 0.66, 1.0];
export const ASH = [0.6, 0.58, 0.55];

const put = (o, n, x, y, z, c, k, a, s) => {
  const i3 = n * 3;
  const i4 = n * 4;
  o.pos[i3] = x;
  o.pos[i3 + 1] = y;
  o.pos[i3 + 2] = z;
  o.col[i4] = c[0] * k;
  o.col[i4 + 1] = c[1] * k;
  o.col[i4 + 2] = c[2] * k;
  o.col[i4 + 3] = a;
  o.size[n] = s;
};
const mixc = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ---------- 0–7.5 拍：开头四个念头 ----------
export const HOOK_COUNT = 4 * 2 + 4 * 80;
export const hookSparks = (frame, o) => {
  const beat = frame / 30;
  if (beat >= 7.5) return 0;
  const t = frame / 60;
  let n = 0;
  HOOK_SPARKS.forEach((s, k) => {
    if (beat < k) return;
    const age = beat - k;
    const dt = beat - s.die;
    const dead = smooth(dt / 0.45);
    const flash = Math.exp(-age * 7);
    const storm = beat > 3.9 ? 1 : 0;
    const jx = noise3(t * 3.1, k * 7.7, 0) * (0.012 + storm * 0.07 * (1 - dead));
    const jy = noise3(t * 3.1, k * 7.7, 9) * (0.012 + storm * 0.05 * (1 - dead));
    const drift = dt > 0 ? smooth(dt / 1.6) : 0;
    const x = s.p[0] + jx - drift * 1.4;
    const y = s.p[1] + jy - drift * 0.35;
    const z = s.p[2];
    const flicker = 0.85 + 0.15 * noise3(t * 4, k, 3);
    const I = mix(4.2 * flicker, 0.35, dead) + flash * 12;
    const col = mixc(GOLD, ASH, dead);
    put(o, n++, x, y, z, col, I, 1, 0.09 + flash * 0.18);
    put(o, n++, x, y, z, col, 0.55 * (I / 4.2), 0.45 * (1 - dead * 0.85), 0.75 + flash * 0.5);
    const live = 1 - smooth(dt / 0.3);
    if (live <= 0) return;
    const born = smooth(age / 0.4);
    for (let j = 0; j < 80; j++) {
      const r = 0.05 + 0.34 * hash(j, 100 + k);
      const sp = (0.5 + hash(j, 200 + k)) * (hash(j, 300 + k) > 0.5 ? 1 : -1);
      const a = hash(j, 400 + k) * TAU + t * sp;
      const rise = (t * (0.22 + 0.2 * hash(j, 500 + k)) + hash(j, 600 + k)) % 1;
      const ex = x + Math.cos(a) * r * (1 + storm * 0.8) - storm * rise * 0.6;
      const ey = y + rise * 0.65 - 0.12;
      const ez = z + Math.sin(a) * r * 0.6;
      put(o, n++, ex, ey, ez, GOLD_HOT, 2.0, Math.sin(rise * Math.PI) * 0.85 * born * live, 0.016 + 0.012 * hash(j, 700 + k));
    }
  });
  return n;
};

// ---------- 3.6–7.5 拍：信息流风暴（光带） ----------
// emit(头 xyz, 尾 xyz, 宽, r, g, b, a)
export const STORM_COUNT = 4000;
const stormFront = (beat) => mix(17, -17, smooth((beat - 3.6) / 0.75));
const stormFade = (beat) => (beat > 6.0 ? clamp(1 - (beat - 6.0) / 1.2) : 1); // 6 拍后退潮，让 137 / 0 站在干净的底上
export const storm = (frame, emit) => {
  const beat = frame / 30;
  if (beat < 3.55 || beat >= 7.5) return;
  const t = frame / 60;
  const front = stormFront(beat);
  const fade = stormFade(beat);
  for (let i = 0; i < STORM_COUNT; i++) {
    const h1 = hash(i, 1);
    const v = 8 + 24 * h1 * h1;
    const L = 34;
    const x = 17 - ((v * t + hash(i, 2) * L) % L);
    if (x < front) continue;
    const y = 1.4 + gauss(i, 3) * 2.2 + noise3(x * 0.1, i * 0.013, t * 0.4) * 0.9;
    const z = -9 + 14 * hash(i, 4);
    const h5 = hash(i, 5);
    const crest = Math.exp(-(((x - front) / 1.4) ** 2));
    const k = (h5 > 0.96 ? 4 : 0.5 + 1.1 * h5) * 0.6 + crest * 2.4; // 前沿亮、身后压暗，像一道浪而不是满屏雪花
    const len = v * 0.08 * (1 + crest);
    const w = 0.01 + 0.03 * hash(i, 6) ** 2;
    emit(x, y, z, x + len, y + len * 0.03, z, w, COOL[0] * k * 0.8, COOL[1] * k * 0.85, COOL[2] * k, (0.22 + 0.3 * hash(i, 7)) * fade);
  }
};

// 风暴里翻滚的「信息碎片」：大而虚的光斑，给风暴纵深
export const STORM_BITS = 700;
export const stormBits = (frame, o) => {
  const beat = frame / 30;
  if (beat < 3.55 || beat >= 7.5) return 0;
  const t = frame / 60;
  const front = stormFront(beat);
  const fade = stormFade(beat);
  let n = 0;
  for (let i = 0; i < STORM_BITS; i++) {
    const v = 6 + 12 * hash(i, 11);
    const L = 40;
    const x = 20 - ((v * t + hash(i, 12) * L) % L);
    if (x < front) continue;
    const y = 1.4 + gauss(i, 13) * 2.6;
    const z = -10 + 18 * hash(i, 14);
    put(o, n++, x, y, z, [0.75, 0.82, 1.0], 0.35 + 0.5 * hash(i, 15), 0.5 * fade, 0.05 + 0.1 * hash(i, 16));
  }
  return n;
};

// ---------- 星系：开头是熄灭的灰烬，52 拍之后一圈圈重新亮起 ----------
export const GALAXY_DUST = 16000;
export const GALAXY_COUNT = GALAXY_IDEAS * 2 + GALAXY_DUST;
const ideaCache = Array.from({ length: GALAXY_IDEAS }, (_, k) => galaxyIdea(k));
const dustCache = Array.from({ length: GALAXY_DUST }, (_, i) => galaxyDust(i));
// 52.85 拍起从里往外亮（先让开头那四个点做唯一的运动主体），54 拍重击时外圈接着亮
const litAt = (r, salt) => (r < 12 ? 52.85 + (r / 12) * 1.15 : 54.0 + ((r - 12) / 16) * 1.5) + hash(salt, 77) * 0.12;
export const galaxy = (frame, o) => {
  const beat = frame / 30;
  const ash = beat >= 5.0 && beat < 7.5;
  const bloom = beat >= 52.1;
  if (!ash && !bloom) return 0;
  const appear = ash ? smooth((beat - 5.2) / 1.3) : smooth((beat - 52.1) / 0.9);
  let n = 0;
  for (let k = 0; k < GALAXY_IDEAS; k++) {
    // 开头那四个念头：熄灭时不留灰；结尾由 relight 带着从屏幕上落进来，落定之后才归星系画
    if (k < HOOK_SPARKS.length && (ash || beat < RELIGHT.land)) continue;
    const { p, r } = ideaCache[k];
    if (ash) {
      put(o, n++, p[0], p[1], p[2], ASH, 1.1, appear * 0.95, 0.14);
      continue;
    }
    const L = k < HOOK_SPARKS.length ? RELIGHT.land : litAt(r, k);
    const dl = beat - L;
    if (dl < 0) {
      put(o, n++, p[0], p[1], p[2], ASH, 0.8, appear * 0.85, 0.1);
      continue;
    }
    const pulse = Math.exp(-dl * 4);
    put(o, n++, p[0], p[1], p[2], GOLD, 4.2 + 12 * pulse, 1, 0.17 + 0.6 * pulse);
    put(o, n++, p[0], p[1], p[2], GOLD, 0.45 + pulse, 0.55, 1.3 + 1.6 * pulse);
  }
  for (let i = 0; i < GALAXY_DUST; i++) {
    const p = dustCache[i];
    if (ash) {
      put(o, n++, p[0], p[1], p[2], [0.42, 0.45, 0.55], 0.8, appear * 0.6, 0.05);
      continue;
    }
    const r = Math.hypot(p[0], p[2] + 1.5);
    const warm = smooth((beat - litAt(r, i + 999)) / 0.6);
    const endDim = beat >= 56 ? 0.55 : 1;
    put(o, n++, p[0], p[1], p[2], mixc([0.32, 0.34, 0.4], GOLD, warm), (0.7 + warm * 1.3) * endDim, appear * (0.45 + warm * 0.4), 0.05 + warm * 0.02);
  }
  return n;
};

// ---------- 51.5–53.3 拍：开头那四个念头在当初的屏幕位置重新亮起，再被拽进星系中心 ----------
const RELIGHT_EMBERS = 36;
const RELIGHT_TRAIL = 24;
export const RELIGHT_COUNT = HOOK_SPARKS.length * (2 + RELIGHT_EMBERS + RELIGHT_TRAIL);
const pxPerUnitAt1 = (fov) => H / (2 * Math.tan((fov * Math.PI) / 360));
// 第 k 个点此刻的位置与「开头的 1 世界单位，现在合多少世界单位」（ks）。
// 松手前钉在屏幕上、放在对焦面（不被景深糊掉），屏幕上的大小和开头一样；松手后加速滑进星系。
const relightPos = (frame, k) => {
  const s = hookScreen0()[k];
  const c = camAt(frame);
  const d = relightDrift(frame / 30);
  const sx = s.x + (W / 2 - s.x) * 0.015 * d;
  const sy = s.y + (H / 2 - s.y) * 0.015 * d;
  const pin = pinToScreen(frame, sx, sy, c.focus);
  const ks0 = ((s.scale * c.focus) / pxPerUnitAt1(c.fov)) * (1 - 0.05 * d);
  const u = range(frame / 30, RELIGHT.release, RELIGHT.land);
  const e = u * u * (1.6 - 0.6 * u); // 先慢后快，带着速度落进去
  const g = ideaCache[k].p;
  return {
    p: [mix(pin.p[0], g[0], e), mix(pin.p[1], g[1], e), mix(pin.p[2], g[2], e)],
    ks: mix(ks0, 1, e),
    e,
    pin,
  };
};
export const relight = (frame, o) => {
  const beat = frame / 30;
  if (beat < HOOK_SPARKS[3].relight || beat >= RELIGHT.land) return 0;
  const t = frame / 60;
  let n = 0;
  HOOK_SPARKS.forEach((s, k) => {
    if (beat < s.relight) return;
    const age = beat - s.relight;
    const flash = Math.exp(-age * 7);
    const { p, ks, e, pin } = relightPos(frame, k);
    const flicker = 0.85 + 0.15 * noise3(t * 4, k, 3);
    const I = 4.2 * flicker + flash * 12;
    put(o, n++, p[0], p[1], p[2], GOLD, I, 1, (0.09 + flash * 0.18) * ks);
    put(o, n++, p[0], p[1], p[2], GOLD, 0.55 * (I / 4.2), 0.45, (0.75 + flash * 0.5) * ks);
    // 和开头一样的上升火星，贴着屏幕平面；松手时散掉
    const live = (1 - smooth((beat - RELIGHT.release) / 0.2)) * smooth(age / 0.3);
    if (live > 0) {
      const { right: R, up: U } = pin;
      for (let j = 0; j < RELIGHT_EMBERS; j++) {
        const r = (0.05 + 0.34 * hash(j, 100 + k)) * ks;
        const sp = (0.5 + hash(j, 200 + k)) * (hash(j, 300 + k) > 0.5 ? 1 : -1);
        const a = hash(j, 400 + k) * TAU + t * sp;
        const rise = (t * (0.22 + 0.2 * hash(j, 500 + k)) + hash(j, 600 + k)) % 1;
        const dx = Math.cos(a) * r;
        const dy = (rise * 0.65 - 0.12) * ks + Math.sin(a) * r * 0.25;
        put(o, n++, p[0] + R[0] * dx + U[0] * dy, p[1] + R[1] * dx + U[1] * dy, p[2] + R[2] * dx + U[2] * dy,
          GOLD_HOT, 2.0, Math.sin(rise * Math.PI) * 0.85 * live, (0.016 + 0.012 * hash(j, 700 + k)) * ks);
      }
    }
    // 被拽进星系时拖一条金色尾巴
    if (e > 0) {
      for (let j = 1; j <= RELIGHT_TRAIL; j++) {
        const fb = frame - j * 0.5;
        if (fb / 30 < RELIGHT.release) break;
        const q = relightPos(fb, k).p;
        const fade = 1 - j / (RELIGHT_TRAIL + 1);
        put(o, n++, q[0], q[1], q[2], GOLD_HOT, 3 * fade, fade * 0.85, 0.05 * ks * (0.4 + 0.6 * fade));
      }
    }
  });
  return n;
};

// ---------- 10.8–16 拍：粒子聚成拱门 ----------
export const ARCH_SWARM = 9000;
const archTargets = Array.from({ length: ARCH_SWARM }, (_, i) => sampleArch(i));
const archStarts = Array.from({ length: ARCH_SWARM }, (_, i) => {
  const th = hash(i, 41) * TAU;
  const cp = 2 * hash(i, 42) - 1;
  const sp = Math.sqrt(1 - cp * cp);
  const R = 4.5 + 6 * hash(i, 43);
  return [Math.cos(th) * sp * R, 1.5 + cp * R * 0.55, Math.sin(th) * sp * R - 1];
});
export const archSwarm = (frame, o) => {
  const beat = frame / 30;
  if (beat < 10.7 || beat >= 15.5) return 0;
  const t = frame / 60;
  const appear = smooth((beat - 10.7) / 0.35);
  const after = beat >= 12 ? clamp(1 - (beat - 12) / 0.5) * 0.85 + 0.15 * clamp(1 - (beat - 12) / 3.5) : 1;
  let n = 0;
  const tmp = [0, 0, 0];
  for (let i = 0; i < ARCH_SWARM; i++) {
    const s = 10.8 + hash(i, 44) * 0.5;
    const e = cubicInOut(range(beat, s, 12.0));
    const S = archStarts[i];
    const T = archTargets[i];
    let x = mix(S[0], T[0], e);
    let y = mix(S[1], T[1], e);
    let z = mix(S[2], T[2], e);
    const ang = (1 - e) * 2.4 * (hash(i, 45) > 0.5 ? 1 : -1);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const dx = x;
    const dz = z;
    x = dx * ca - dz * sa;
    z = dx * sa + dz * ca;
    flow3(x * 0.4, y * 0.4, t * 0.3, tmp);
    const w = (1 - e) * 0.45 + 0.01;
    x += tmp[0] * w;
    y += tmp[1] * w;
    z += tmp[2] * w;
    const glint = beat >= 12 ? (hash(i, 46) > 0.985 ? 1.0 + 2 * Math.max(0, noise3(i, t * 2, 0)) : 0.4) : 1;
    put(o, n++, x, y, z, GOLD, (0.9 + 1.5 * e) * glint, appear * after * 0.6, 0.028);
  }
  return n;
};

// ---------- 11–11.55 拍：输入框里的字化成金色粒子 ----------
// samples 由 World 在浏览器里用 canvas 采样文字得到（见 textSamples）
export const TEXT_MAX = 2600;
export const textSwarm = (frame, o, samples, P0) => {
  const beat = frame / 30;
  if (!samples || beat < 11.0 || beat >= 11.6) return 0;
  const t = range(beat, 11.0, 11.52);
  const tmp = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < samples.length; i++) {
    const g = samples[i];
    const d = smooth(t / 0.3);
    flow3(g[0] * 1.3, g[1] * 1.3, i * 0.01, tmp);
    let x = g[0] + tmp[0] * 0.18 * d;
    let y = g[1] + tmp[1] * 0.18 * d + d * 0.05;
    let z = g[2] + tmp[2] * 0.18 * d;
    const c = Math.pow(range(t, 0.18 + hash(i, 61) * 0.25, 1.0), 2.2);
    const ang = (1 - c) * 1.6 * c;
    const dx = x - P0[0];
    const dy = y - P0[1];
    x = P0[0] + (dx * Math.cos(ang) - dy * Math.sin(ang)) * (1 - c);
    y = P0[1] + (dx * Math.sin(ang) + dy * Math.cos(ang)) * (1 - c);
    z = mix(z, P0[2], c);
    put(o, n++, x, y, z, GOLD_HOT, 1.6 + c * 3, 0.9, 0.02);
  }
  return n;
};

// ---------- 金点（念头）本体的位置、大小、亮度 ----------
export const heroAt = (frame, P0) => {
  const beat = frame / 30;
  if (beat < 11.3) return null;
  if (beat < 11.5) {
    const u = range(beat, 11.3, 11.5);
    return { p: P0, r: 0.07 * smooth(u), I: 4 + 10 * u };
  }
  if (beat < 12) {
    const u = range(beat, 11.5, 12);
    const e = u * u * u;
    return { p: [mix(P0[0], DOT[0], e), mix(P0[1], DOT[1], e), mix(P0[2], DOT[2], e)], r: 0.07, I: 8, falling: u };
  }
  const dt = beat - 12;
  const grow = 1 - Math.pow(1 - clamp(dt / 0.35), 3);
  let I = 3.0 + 10 * Math.exp(-dt * 3);
  if (beat >= 24 && beat < 36) I = 2.4 + 0.9 * Math.sin((beat - 24) * Math.PI * 0.5) ** 2 + Math.max(0, beat - 32) * 0.6;
  if (beat >= 36) I = 3.2 + 28 * Math.exp(-(beat - 36) * 2.2);
  if (beat >= 52) I = 3.4 + 4 * Math.exp(-(beat - 52) * 3) + 4 * Math.exp(-Math.max(0, beat - 56) * 3) * (beat >= 56 ? 1 : 0);
  return { p: DOT, r: mix(0.07, 0.4, grow), I };
};

// 金点的光晕与下落拖尾
export const HERO_COUNT = 2 + 70;
export const heroGlow = (frame, o, P0) => {
  const h = heroAt(frame, P0);
  if (!h) return 0;
  const beat = frame / 30;
  let n = 0;
  const k = Math.min(h.I, 12);
  // 球本身平时压在 1 以内（见 materials.js 金点着色器），外圈的光晕靠这两层补回来
  put(o, n++, h.p[0], h.p[1], h.p[2] + 0.02, GOLD, 0.22 * k, 0.6, 0.9 + h.r * 3.2);
  put(o, n++, h.p[0], h.p[1], h.p[2] + 0.02, GOLD_HOT, 0.11 * k, 0.42, 2.6 + h.r * 5);
  if (h.falling !== undefined || (beat >= 12 && beat < 12.1)) {
    const land = beat >= 12 ? clamp(1 - (beat - 12) / 0.1) : 1;
    for (let j = 0; j < 70; j++) {
      const tb = frame - j * 0.12;
      if (tb < 11.5 * 30) break;
      const hh = heroAt(tb, P0);
      if (!hh) break;
      const fade = (1 - j / 70) * land;
      put(o, n++, hh.p[0], hh.p[1], hh.p[2], GOLD_HOT, 3 * fade, fade * 0.9, 0.06 * (1 - j / 100));
    }
  }
  return n;
};

// ---------- 13.5–53 拍：信息流之河（含 19.4–22.6 拍穿过拱门、只剩 3 道金光） ----------
export const RIVER_COUNT = 22000;
const GATE_N = 2800;
// 河水的「时钟」：养着的时候越流越快（日子一天天过去），撞上之后恢复
const RIVER_T = (() => {
  const arr = new Float32Array(1801);
  let acc = 0;
  for (let f = 0; f <= 1800; f++) {
    arr[f] = acc;
    const beat = f / 30;
    const mult = beat < 28 ? 1 : beat < 32 ? mix(1, 4.5, smooth((beat - 28) / 4)) : beat < 36 ? mix(4.5, 0.4, smooth((beat - 32) / 3.8)) : mix(0.4, 1, smooth((beat - 36) / 2));
    acc += mult / 60;
  }
  return arr;
})();
export const riverT = (frame) => {
  const f = clamp(frame, 0, 1800);
  const i = Math.floor(f);
  return mix(RIVER_T[i], RIVER_T[Math.min(1800, i + 1)], f - i);
};
export const riverPos = (i, T, out) => {
  const v = 1.6 + 2.6 * hash(i, 1);
  const L = 48;
  const x = -24 + ((hash(i, 2) * L + v * T) % L);
  const h3 = hash(i, 3);
  const z = -6 - 8 * h3;
  let y = 1.4 + Math.sin(x * 0.13 + T * 0.25 + h3 * 2) * 0.9 + gauss(i, 4) * (0.55 + 0.5 * h3);
  y += noise3(x * 0.2, z * 0.2, T * 0.2) * 0.4;
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
};
let cardTargets = null;
const getCardTargets = () => {
  if (!cardTargets) cardTargets = CARD_Y.map((y) => unproject(Math.round(21.5 * 30), 540, y, 3.0));
  return cardTargets;
};
// 24–32 拍「养着」：音乐低通，画面也要真的安静下来；32 拍前恢复，等彗星从河里冲出来
const quiet = (beat) => (beat < 24 || beat >= 33 ? 0 : smooth((beat - 24) / 1) * (1 - smooth((beat - 31.6) / 1.2)));
export const river = (frame, o) => {
  const beat = frame / 30;
  if (beat < 13.5 || beat >= 53.5) return 0;
  const T = riverT(frame);
  let vis = smooth((beat - 13.5) / 2.5);
  vis *= 1 - 0.72 * quiet(beat);
  if (beat >= 40) vis *= mix(1, 0.35, smooth((beat - 40) / 1.5));
  // 51.25 拍起河压到两成，给开头四个念头的回声腾出干净的底；52.1 拍前退净
  if (beat >= 51.25) vis *= beat < 51.75 ? mix(1, 0.2, smooth((beat - 51.25) / 0.5)) : 0.2 * clamp(1 - (beat - 51.75) / 0.35);
  const boom = beat >= 36 ? Math.exp(-(beat - 36) * 1.5) : 0;
  const targets = getCardTargets();
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < RIVER_COUNT; i++) {
    const signal = hash(i, 5) > 0.93;
    if (i < GATE_N && beat >= 19.4 && beat < 22.8) {
      const s = 19.4 + hash(i, 50) * 1.1;
      if (beat >= s) {
        riverPos(i, riverT(s * 30), p);
        const survivor = hash(i, 51) < 0.13;
        const k = i % 3;
        const mid = [(hash(i, 52) - 0.5) * 1.4, 0.5 + hash(i, 53) * 1.6, 0.3];
        const tg = targets[k];
        const end = survivor
          ? [tg[0] + gauss(i, 54) * 0.5, tg[1] + gauss(i, 55) * 0.12, tg[2] + gauss(i, 56) * 0.1]
          : [mid[0] * 3 + (hash(i, 57) - 0.5) * 5, -2.5 - hash(i, 58) * 2, 4 + hash(i, 59) * 4];
        const u = smoother(range(beat, s, s + 1.3));
        const a = 1 - u;
        q[0] = a * a * p[0] + 2 * a * u * mid[0] + u * u * end[0];
        q[1] = a * a * p[1] + 2 * a * u * mid[1] + u * u * end[1];
        q[2] = a * a * p[2] + 2 * a * u * mid[2] + u * u * end[2];
        if (survivor) {
          const g = smooth((u - 0.35) / 0.3);
          const out = clamp(1 - (beat - 21.8) / 0.8);
          put(o, n++, q[0], q[1], q[2], mixc(COOL, GOLD, g), 0.9 + g * 2.6, 0.9 * out, 0.05);
        } else {
          const out = 1 - smooth((u - 0.5) / 0.4);
          if (out > 0.01) put(o, n++, q[0], q[1], q[2], COOL, 0.8, 0.5 * out, 0.035);
        }
        continue;
      }
    }
    riverPos(i, T, p);
    const k = signal ? 2.1 : 0.5 + 0.45 * hash(i, 6);
    put(o, n++, p[0], p[1] + boom * gauss(i, 7) * 0.6, p[2], COOL, k + boom * 2.5, 0.55 * vis, signal ? 0.07 : 0.036);
  }
  return n;
};

// 河里的光带：一部分粒子画成拖尾，日子越过越快时拖尾越长
export const RIVER_STREAKS = 5000;
export const riverStreaks = (frame, emit) => {
  const beat = frame / 30;
  if (beat < 13.5 || beat >= 53.5) return;
  const T = riverT(frame);
  const T0 = riverT(frame - 9);
  let vis = smooth((beat - 13.5) / 2.5);
  vis *= 1 - 0.88 * quiet(beat);
  if (beat >= 40) vis *= mix(1, 0.2, smooth((beat - 40) / 1.5));
  // 51.25 拍起河压到两成，给开头四个念头的回声腾出干净的底；52.1 拍前退净
  if (beat >= 51.25) vis *= beat < 51.75 ? mix(1, 0.2, smooth((beat - 51.25) / 0.5)) : 0.2 * clamp(1 - (beat - 51.75) / 0.35);
  const p = [0, 0, 0];
  const q = [0, 0, 0];
  for (let j = 0; j < RIVER_STREAKS; j++) {
    const i = GATE_N + j * 3;
    if (i >= RIVER_COUNT) break;
    riverPos(i, T, p);
    riverPos(i, T0, q);
    if (q[0] > p[0]) continue;
    const signal = hash(i, 5) > 0.93;
    const k = signal ? 2.4 : 0.55;
    emit(p[0], p[1], p[2], q[0], q[1], q[2], signal ? 0.03 : 0.014, COOL[0] * k, COOL[1] * k, COOL[2] * k, 0.55 * vis);
  }
};

// ---------- 32–36 拍：彗星（世界上缺的那块） ----------
export const COMET_COUNT = 2 + 420 + 260;
const COMET_C = [0.62, 0.8, 1.0];
export const comet = (frame, o) => {
  const beat = frame / 30;
  if (beat < 31.8 || beat >= 36.02) return 0;
  const appear = smooth((beat - 31.8) / 0.4);
  const head = bezier3(COMET_PATH, cometU(beat));
  let n = 0;
  put(o, n++, head[0], head[1], head[2], COMET_C, 9 * appear, 1, 0.24);
  put(o, n++, head[0], head[1], head[2], COMET_C, 1.1 * appear, 0.7, 2.2);
  for (let k = 1; k <= 420; k++) {
    const tb = beat - k * 0.009;
    if (tb < 31.8) break;
    const p = bezier3(COMET_PATH, cometU(tb));
    const f = 1 - k / 420;
    const j = Math.sqrt(k) * 0.0025;
    put(o, n++, p[0] + gauss(k, 81) * j, p[1] + gauss(k, 82) * j, p[2] + gauss(k, 83) * j, COMET_C, 3.2 * f ** 1.4 * appear, 0.9, 0.02 + 0.09 * f);
  }
  for (let j = 0; j < 260; j++) {
    const tb = 32 + hash(j, 91) * Math.max(0, beat - 32);
    const age = beat - tb;
    if (age > 1.3) continue;
    const p = bezier3(COMET_PATH, cometU(tb));
    const dx = gauss(j, 92) * 0.35 * age;
    const dy = gauss(j, 93) * 0.35 * age - age * 0.1;
    const dz = gauss(j, 94) * 0.35 * age;
    put(o, n++, p[0] + dx, p[1] + dy, p[2] + dz, COMET_C, 1.6, (1 - age / 1.3) * appear, 0.02);
  }
  return n;
};

// ---------- 36–40 拍：相撞炸开 ----------
export const BURST_COUNT = 4000;
const WHITE = [1, 1, 1];
export const burst = (frame, o) => {
  const beat = frame / 30;
  if (beat < 36 || beat >= 40.5) return 0;
  const dt = (beat - 36) * 0.5;
  let n = 0;
  for (let i = 0; i < BURST_COUNT; i++) {
    const th = hash(i, 71) * TAU;
    const cp = 2 * hash(i, 72) - 1;
    const sp = Math.sqrt(1 - cp * cp);
    let dx = Math.cos(th) * sp;
    let dy = cp * 0.6;
    let dz = Math.sin(th) * sp;
    const h = hash(i, 73);
    const s = 1.2 + 9.5 * Math.pow(h, 2.2);
    const k = 2.2;
    const d = (s * (1 - Math.exp(-k * dt))) / k;
    const w = Math.exp(-dt * 7);
    const a = Math.exp(-dt * (0.8 + 1.4 * hash(i, 74)));
    if (a < 0.02) continue;
    put(o, n++, DOT[0] + dx * d, DOT[1] + dy * d - 0.25 * dt * dt, DOT[2] + dz * d, mixc(GOLD, WHITE, w), 2.6 + 5 * w, a, 0.03 + 0.03 * hash(i, 75));
  }
  return n;
};

// ---------- 全片：空气里的微尘（给画面纵深与散景） ----------
export const MOTE_COUNT = 2400;
export const motes = (frame, o) => {
  const beat = frame / 30;
  let vis = 0.75;
  if (beat >= 7.45 && beat < 10.8) vis = 0;
  else if (beat >= 10.8 && beat < 12) vis = 0.75 * smooth((beat - 10.8) / 1.2);
  else if (beat < 7.45 && beat > 6.8) vis = 0.75 * (1 - smooth((beat - 6.8) / 0.65));
  if (vis <= 0) return 0;
  const t = frame / 60;
  const tmp = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < MOTE_COUNT; i++) {
    let x = (hash(i, 11) - 0.5) * 20;
    let y = -2 + 9 * hash(i, 12);
    let z = -12 + 21 * hash(i, 13);
    flow3(x * 0.08, y * 0.08, t * 0.05 + i * 0.001, tmp);
    x += tmp[0] * 0.7 + t * 0.05;
    y += tmp[1] * 0.5 + t * 0.03;
    z += tmp[2] * 0.7;
    const warm = hash(i, 14) < 0.6;
    put(o, n++, x, y, z, warm ? [0.95, 0.66, 0.34] : [0.5, 0.62, 0.9], 0.3 + 0.35 * hash(i, 15), 0.4 * vis, 0.024);
  }
  return n;
};
