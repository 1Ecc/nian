// 21–30 秒：俯瞰夜里的信息之河。五个信源的支流汇成一条河（今天的新动静 2,847），
// 一道金线横扫：只挑跟你有关的，3 颗金光升起，展开成 3 张卡，依次盖章：试一下 / 再等等 / 不做。
import React, { useCallback } from 'react';
import { AbsoluteFill } from 'remotion';
import { SRC_COLOR } from '../../shared/theme.js';
import { WATCH, DAILY } from '../copy.js';
import { SEALS } from '../../v2/overlay/kit.jsx';
import {
  W, H, FONT, INK, abs, Canvas, glowSprite, blit, Reveal, ramp, win, clamp, smooth, expOut, expIn, cubicInOut, hash, hashS, mix, noise3, fmt,
} from '../lib.jsx';

export const T_RIVER = 20.4; // 在门洞里就开始画
const T_SRC = 21.5; // 43 拍起信源点亮
const T_COUNT0 = 22.5; // 45 拍
const T_COUNT1 = 23.5; // 47 拍
export const T_SIEVE = 24.0; // 48 拍
const T_GLINT = [25.0, 25.25, 25.5]; // 50 / 50.5 / 51 拍
export const T_CARDS = 26.0; // 52 拍
const T_STAMP = [27.5, 28.0, 28.5]; // 55 / 56 / 57 拍
export const T_WAIT_FOLD = 29.3; // 「再等等」那张收成金点
export const T_RIVER_OUT = 30.4;

// ---------- 透视：相机高 1、俯视，地平线在屏幕 y=HY ----------
const HY = 560;
const FL = 900;
const proj = (X, D) => [W / 2 + (FL * X) / D, HY + FL / D];
const unD = (y) => FL / (y - HY);

// 信源（屏幕上的源头位置 → 地面坐标）
const SRC_SCREEN = [
  { name: 'GitHub', x: 170, y: 700 },
  { name: 'Hacker News', x: 400, y: 625 },
  { name: 'Product Hunt', x: 660, y: 612 },
  { name: 'X', x: 880, y: 676 },
  { name: '公众号', x: 960, y: 800 },
];
const SOURCES = SRC_SCREEN.map((s) => {
  const D = unD(s.y);
  return { ...s, D, X: ((s.x - W / 2) * D) / FL };
});
const CONF = { X: 0, D: unD(1010) }; // 汇流点
const NEAR = { X: -0.25, D: 0.42 };
const SIEVE_Y = 1330;
const SIEVE_D = unD(SIEVE_Y);

const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const SRC_RGB = SOURCES.map((s) => {
  const c = hexRgb(SRC_COLOR[s.name] || '#cccccc');
  // 和冷白混一下，别太艳
  return c.map((v, i) => Math.round(mix(v, [205, 216, 245][i], 0.45)));
});

const bez = (a, b, c, u) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;
// 支流 k 上参数 u∈[0,1] 的地面位置；u>1 进入主河
const pathAt = (k, s) => {
  if (s < 0.5) {
    const u = s / 0.5;
    const src = SOURCES[k];
    return [bez(src.X, src.X * 0.55, CONF.X, u), bez(src.D, (src.D + CONF.D) / 2 + 1, CONF.D, u), 0.18 + 0.05 * k];
  }
  const u = (s - 0.5) / 0.5;
  return [bez(CONF.X, -0.55, NEAR.X, u), bez(CONF.D, 1.3, NEAR.D, u), 0.42 + 0.5 * u];
};

const N_PER = 1100;
const FLOW = 0.075; // 每秒走过的路径比例

// ---------- 画布 ----------
const drawRiver = (ctx, t) => {
  const intro = expOut(ramp(t, T_RIVER, T_RIVER + 1.6));
  // 进场时从更高处俯冲下来一点
  ctx.save();
  const zoom = mix(1.18, 1, intro);
  ctx.translate(W / 2, HY + 300);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2, -(HY + 300));
  const dimBehindCards = 1 - 0.72 * smooth((t - T_CARDS + 0.3) / 0.6);

  // 地形等高线：很淡的冷色细线，给大地一点尺度感
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    const D = 0.7 * Math.pow(1.17, i);
    const y0 = HY + FL / D;
    if (y0 > H + 200) continue;
    ctx.strokeStyle = `rgba(150,170,220,${0.07 * Math.min(1, D / 3 + 0.3) * intro * dimBehindCards})`;
    ctx.beginPath();
    for (let x = -60; x <= W + 60; x += 30) {
      const X = ((x - W / 2) * D) / FL;
      const bump = noise3(X * 0.35, D * 0.4, 1.7) * 0.22 + noise3(X * 1.1, D * 1.2, 4.1) * 0.06;
      const y = HY + FL / (D + bump);
      if (x === -60) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // 地平线的冷光
  const hz = glowSprite(120, 150, 230, 0.1);
  for (let x = 0; x <= W; x += 60) blit(ctx, hz, x, HY + 6, 260, 0.05 * intro);

  // 河床的光晕
  const bed = glowSprite(150, 175, 255, 0.05);
  for (let k = 0; k < 5; k++) {
    for (let s = 0.02; s < 1; s += 0.012) {
      if (k > 0 && s > 0.5) break;
      const [X, D, wdt] = pathAt(k, s);
      const [x, y] = proj(X, D);
      const px = (FL * wdt) / D;
      blit(ctx, bed, x, y, px * 2.2 + 20, 0.05 * intro * dimBehindCards);
    }
  }

  // 粒子
  const sieveOn = t >= T_SIEVE + 0.3;
  for (let k = 0; k < 5; k++) {
    const [r, g, b] = SRC_RGB[k];
    const spr = glowSprite(r, g, b, 0.5);
    const ash = glowSprite(110, 112, 120, 0.6);
    const white = glowSprite(215, 225, 255, 0.55);
    const lit = win(t, T_SRC + k * 0.25 - 0.6, undefined, 0.8) * 0.85 + 0.15;
    for (let i = 0; i < N_PER; i++) {
      const id = k * N_PER + i;
      const s = (hash(id, 1) + t * FLOW * (0.8 + 0.4 * hash(id, 2))) % 1;
      const [X0, D0, wdt] = pathAt(k, s);
      const lat = hashS(id, 3) * 0.5 + hashS(id, 4) * 0.5;
      const X = X0 + lat * wdt + noise3(s * 6, id * 0.01, t * 0.3) * wdt * 0.25;
      const D = D0 + hashS(id, 5) * 0.04 * D0;
      if (D < 0.3) continue;
      const [x, y] = proj(X, D);
      if (y > H + 40 || x < -40 || x > W + 40) continue;
      const size = Math.max(1.6, (FL * (0.008 + 0.012 * hash(id, 6))) / D);
      const far = clamp((D - 1) / 22);
      let a = (0.55 - 0.4 * far) * (0.5 + 0.5 * hash(id, 7)) * lit * intro * dimBehindCards;
      // 主河上的粒子偶尔带着源头的颜色，大部分是冷白
      const main = s >= 0.5;
      let sp = main && hash(id, 8) > 0.35 ? white : spr;
      // 金线以下：没被挑中的变灰、变暗
      if (sieveOn && D < SIEVE_D) {
        sp = ash;
        a *= 0.35;
      }
      blit(ctx, sp, x, y, size * 3.2, a);
      // 近处拉出一点运动拖尾
      if (D < 2.4 && hash(id, 9) > 0.45) {
        const [Xp, Dp] = pathAt(k, Math.max(0, s - 0.014));
        const [x2, y2] = proj(Xp + (X - X0), Dp);
        ctx.globalAlpha = Math.min(1, a * 0.45);
        ctx.strokeStyle = sp === ash ? 'rgb(120,122,130)' : main ? 'rgb(200,212,250)' : `rgb(${r},${g},${b})`;
        ctx.lineWidth = Math.max(1, size * 0.45);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
  }

  // 金线：从左到右划过
  if (t >= T_SIEVE) {
    const p = expOut(ramp(t, T_SIEVE, T_SIEVE + 0.5));
    const fade = 1 - smooth((t - T_CARDS + 0.2) / 0.5);
    const gold = glowSprite(255, 196, 100, 0.6);
    const xEnd = mix(-20, W + 20, p);
    for (let x = -20; x < xEnd; x += 7) {
      blit(ctx, gold, x, SIEVE_Y, 22, 0.5 * fade);
    }
    blit(ctx, gold, xEnd, SIEVE_Y, 160, 0.9 * fade * (p < 1 ? 1 : 0));
    ctx.globalAlpha = 0.9 * fade;
    ctx.fillStyle = 'rgb(255,220,150)';
    ctx.fillRect(-20, SIEVE_Y - 1.5, xEnd + 20, 3);
  }
  ctx.restore();

  // 3 颗金光：从金线升起，飞到卡片左侧
  const gold = glowSprite(255, 190, 96, 0.5);
  T_GLINT.forEach((t0, j) => {
    if (t < t0 || t > T_CARDS + 0.5) return;
    const sx = [430, 560, 690][j];
    const cardY = CARD_Y[j] + CARD_H / 2;
    const p = cubicInOut(ramp(t, t0, T_CARDS));
    const x = mix(sx, 128, p);
    const y = mix(SIEVE_Y, cardY, p) - Math.sin(p * Math.PI) * 180;
    const flash = Math.exp(-(t - t0) * 6);
    const end = 1 - smooth((t - T_CARDS) / 0.4);
    blit(ctx, gold, x, y, 140 + 160 * flash, 0.6 * end);
    blit(ctx, gold, x, y, 34, end);
  });
};

// ---------- 卡片 ----------
const CARD_Y = [700, 952, 1204];
const CARD_H = 224;

const Card = ({ t, j }) => {
  const c = DAILY[j];
  const t0 = T_CARDS + j * 0.12;
  const p = expOut(ramp(t, t0, t0 + 0.6));
  if (p <= 0) return null;
  const stamped = t >= T_STAMP[j];
  const sp = stamped ? clamp((t - T_STAMP[j]) / 0.12) : 0;
  const seal = SEALS[c.stamp];
  // 盖完章：试一下往右滑走（进 7 天验证），不做沉下去变灰，再等等留下来发光
  const away = smooth((t - T_WAIT_FOLD) / 0.5);
  const isWait = c.stamp === 'wait';
  const fold = isWait ? smooth((t - T_WAIT_FOLD - 0.25) / 0.45) : 0;
  const dx = c.stamp === 'try' ? away * 700 : 0;
  const dy = c.stamp === 'skip' ? away * 120 : 0;
  const op = (isWait ? 1 - fold : 1 - away) * p;
  const glow = isWait ? smooth((t - T_STAMP[1] - 0.1) / 0.4) : 0;
  return (
    <div
      style={abs({
        left: 80,
        top: CARD_Y[j],
        width: W - 160,
        height: CARD_H,
        borderRadius: 30,
        boxSizing: 'border-box',
        padding: '0 0 0 64px',
        background: 'linear-gradient(135deg, rgba(30,30,36,0.92), rgba(18,18,22,0.92))',
        border: `1.5px solid ${glow > 0 ? `rgba(232,185,92,${0.25 + 0.55 * glow})` : 'rgba(255,255,255,0.12)'}`,
        boxShadow: `0 30px 70px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.08)${glow > 0 ? `, 0 0 ${60 * glow}px rgba(232,185,92,${0.35 * glow})` : ''}`,
        opacity: op,
        transform: `translate(${dx + (1 - p) * -40}px, ${dy + (1 - p) * 30}px) scale(${(0.94 + 0.06 * p) * (1 - 0.55 * fold)})`,
        filter: c.stamp === 'skip' && away > 0 ? `grayscale(${away}) blur(${away * 4}px)` : undefined,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      })}
    >
      {/* 左侧的金色光条 */}
      <div style={abs({ left: 30, top: 48, width: 5, height: CARD_H - 96, borderRadius: 3, background: INK.gold, boxShadow: '0 0 18px rgba(232,185,92,0.8)' })} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: FONT.sans, fontSize: 27, color: 'rgba(246,241,231,0.55)' }}>
        <span style={{ width: 12, height: 12, borderRadius: 6, background: SRC_COLOR[c.src] }} />
        {c.src} · {c.meta}
      </div>
      <div style={{ marginTop: 10, fontFamily: FONT.serif, fontWeight: 700, fontSize: 48, color: INK.paper, letterSpacing: '0.02em', whiteSpace: 'nowrap', maxWidth: 640, overflow: 'hidden' }}>{c.title}</div>
      <div style={{ marginTop: 10, fontFamily: FONT.sans, fontSize: 33, color: INK.dim, whiteSpace: 'nowrap' }}>{c.why}</div>
      {stamped && (
        <div
          style={abs({
            right: 34,
            top: 74,
            transform: `rotate(-9deg) scale(${1 + (1 - expOut(sp)) * 1.1})`,
            opacity: 0.95 * sp,
            border: `4px solid ${seal.color}`,
            borderRadius: 12,
            color: seal.color,
            padding: '6px 16px',
            fontFamily: FONT.serif,
            fontWeight: 900,
            fontSize: 44,
            letterSpacing: '0.08em',
            whiteSpace: 'nowrap',
            boxShadow: `0 0 ${26 * Math.exp(-(t - T_STAMP[j]) * 5)}px ${seal.color}`,
          })}
        >
          {seal.text}
        </div>
      )}
    </div>
  );
};

// 「再等等」收成的那颗金点（交给下一场）
export const WAIT_DOT = { x: W / 2, y: CARD_Y[1] + CARD_H / 2 };

const SourceLabels = ({ t }) =>
  SOURCES.map((s, k) => {
    const t0 = T_SRC + k * 0.25;
    const p = expOut(ramp(t, t0, t0 + 0.4));
    if (p <= 0) return null;
    const out = 1 - smooth((t - T_SIEVE - 0.6) / 0.6);
    return (
      <div key={k} style={abs({ left: s.x, top: s.y - 66, transform: `translate(-50%, ${(1 - p) * 16}px)`, opacity: p * out, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 22px', borderRadius: 30, background: 'rgba(12,14,20,0.62)', border: '1px solid rgba(255,255,255,0.14)', fontFamily: FONT.sans, fontSize: 34, fontWeight: 500, color: INK.paper, whiteSpace: 'nowrap' })}>
        <span style={{ width: 14, height: 14, borderRadius: 7, background: SRC_COLOR[s.name], boxShadow: `0 0 14px ${SRC_COLOR[s.name]}` }} />
        {s.name}
      </div>
    );
  });

const Headline = ({ t }) => {
  const n = WATCH.count * expOut(ramp(t, T_COUNT0, T_COUNT1));
  const out1 = smooth((t - T_CARDS + 0.5) / 0.4);
  return (
    <>
      <div style={{ opacity: 1 - out1, filter: `blur(${out1 * 10}px)` }}>
        <div style={abs({ left: 0, right: 0, top: 150, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 700, fontSize: 80, letterSpacing: '0.04em', color: INK.paper, textShadow: '0 4px 30px rgba(0,0,0,0.7)' })}>
          <Reveal text={WATCH.title} t={t} at={T_RIVER + 0.9} stagger={0.045} dur={0.45} accent={WATCH.titleAccent} />
        </div>
        <div style={abs({ left: 0, right: 0, top: 300, textAlign: 'center', opacity: win(t, T_COUNT0 - 0.2, undefined, 0.3) })}>
          <div style={{ fontFamily: FONT.sans, fontSize: 32, letterSpacing: '0.34em', color: INK.dim }}>{WATCH.countLabel}</div>
          <div style={{ fontFamily: FONT.num, fontWeight: 200, fontSize: 150, lineHeight: 1.05, color: INK.paper, fontVariantNumeric: 'tabular-nums' }}>{fmt(n)}</div>
        </div>
      </div>
      {/* 金线下面的字 */}
      <div style={abs({ left: 0, right: 0, top: SIEVE_Y + 40, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 700, fontSize: 64, letterSpacing: '0.06em', color: INK.goldHot, textShadow: '0 0 30px rgba(232,185,92,0.5), 0 3px 20px rgba(0,0,0,0.8)', opacity: 1 - smooth((t - T_CARDS + 0.3) / 0.4) })}>
        <Reveal text={WATCH.sieve} t={t} at={T_SIEVE + 0.25} stagger={0.05} dur={0.45} />
      </div>
      {/* 每天最多 3 件 / 你只管拍板 */}
      <div style={abs({ left: 0, right: 0, top: 380, textAlign: 'center', opacity: 1 - smooth((t - T_WAIT_FOLD) / 0.5) })}>
        <div style={{ fontFamily: FONT.serif, fontWeight: 900, fontSize: 100, letterSpacing: '0.04em', color: INK.paper, textShadow: '0 4px 30px rgba(0,0,0,0.8)' }}>
          <Reveal text={WATCH.keep} t={t} at={T_CARDS - 0.15} stagger={0.06} dur={0.45} accent="3 件" />
        </div>
        <div style={{ marginTop: 26, fontFamily: FONT.sans, fontWeight: 500, fontSize: 46, letterSpacing: '0.3em', color: INK.dim }}>
          <Reveal text={WATCH.decide} t={t} at={T_STAMP[0] - 0.7} stagger={0.05} dur={0.4} accent="拍板" />
        </div>
      </div>
    </>
  );
};

export const River = ({ f }) => {
  const t = f / 60;
  const draw = useCallback((ctx, tt) => drawRiver(ctx, tt), []);
  if (t < T_RIVER || t >= T_RIVER_OUT) return null;
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, #03050b 0%, #070b18 26%, #0b1226 30%, #060914 60%, #030407 100%)' }}>
      <AbsoluteFill style={{ filter: `blur(${5 * smooth((t - T_CARDS + 0.2) / 0.6)}px)` }}>
        <Canvas f={f} draw={draw} />
      </AbsoluteFill>
      <SourceLabels t={t} />
      <Headline t={t} />
      {[0, 1, 2].map((j) => (
        <Card key={j} t={t} j={j} />
      ))}
    </AbsoluteFill>
  );
};
