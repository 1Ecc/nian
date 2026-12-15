// 55.5–57.5 秒：开头那张 137 点阵回来，从一个点开始金色涟漪亮遍全部：让每个念头，都有下文。
// 57.5–60 秒：137 个点收进 Nian 标志的那颗金点，落版。
import React, { useCallback } from 'react';
import { AbsoluteFill } from 'remotion';
import { BLOOM, END } from '../copy.js';
import { NianLockup } from '../../shared/brand.jsx';
import { gridDots, drawGrid, MonthLabels, GRID } from './Year.jsx';
import { W, H, FONT, INK, abs, Canvas, glowSprite, blit, Reveal, ramp, win, clamp, smooth, expOut, expIn, cubicInOut, hash, hashS, mix } from '../lib.jsx';

export const T_FIN = 55.35;
const T_RIPPLE = 55.7; // 111.4 拍
const T_GATHER = 57.15;
export const T_LOGO = 57.5; // 115 拍

// 涟漪源头：12 月的最后一个点（就是「给妈妈的方言吃药提醒」）
const SRC = gridDots.length - 1;
const SPEED = 560; // 像素 / 秒
const relightAt = (i) => {
  const d = Math.hypot(gridDots[i].x - gridDots[SRC].x, gridDots[i].y - gridDots[SRC].y);
  return T_RIPPLE + d / SPEED;
};

// 落版标志的位置
const LOCK = { w: 640, x: (W - 640) / 2, y: 760 };
const LOCK_S = LOCK.w / 498;
const LOGO_DOT = { x: LOCK.x + (60 + 8) * LOCK_S, y: LOCK.y + (94.6666667 + 13) * LOCK_S };

const drawFinale = (ctx, t) => {
  const gold = glowSprite(255, 186, 92, 0.45);
  if (t < T_GATHER) {
    const appear = (i) => T_FIN + 0.05 + 0.25 * (gridDots[i].y - GRID.top) / (GRID.pitchY * 11);
    drawGrid(ctx, t, { appear, relight: relightAt, warmth: 0 });
    return;
  }
  // 收拢：每个点沿弧线飞进标志的金点，拖一点尾巴
  for (let i = 0; i < gridDots.length; i++) {
    const d = gridDots[i];
    const t0 = T_GATHER + 0.12 * hash(i, 41);
    const p = expIn(ramp(t, t0, T_LOGO));
    if (p >= 1) continue;
    const bend = hashS(i, 42) * 220;
    for (let j = 0; j < 5; j++) {
      const q = expIn(ramp(t - j * 0.012, t0, T_LOGO));
      const x = mix(d.x, LOGO_DOT.x, q) + Math.sin(q * Math.PI) * bend;
      const y = mix(d.y, LOGO_DOT.y, q);
      blit(ctx, gold, x, y, (j === 0 ? 46 : 26) * (1 - q * 0.5), (j === 0 ? 1 : 0.35) * (1 - j / 5));
    }
  }
  // 落定的那一下
  if (t >= T_LOGO) {
    const a = t - T_LOGO;
    blit(ctx, gold, LOGO_DOT.x, LOGO_DOT.y, 900 * Math.exp(-a * 2.5) + 120, 0.5 * Math.exp(-a * 1.6) + 0.12);
    const R = 30 + 1200 * (1 - Math.exp(-a * 2.2));
    for (let i = 0; i < 100; i++) {
      const ang = (i / 100) * Math.PI * 2;
      blit(ctx, gold, LOGO_DOT.x + Math.cos(ang) * R, LOGO_DOT.y + Math.sin(ang) * R, 40, 0.14 * Math.exp(-a * 2.4));
    }
    // 一圈缓慢漂浮的金尘
    for (let i = 0; i < 70; i++) {
      const r = 260 + 520 * hash(i, 51);
      const ang = hash(i, 52) * Math.PI * 2 + a * (0.05 + 0.05 * hash(i, 53));
      blit(ctx, gold, LOGO_DOT.x + 200 + Math.cos(ang) * r * 1.2, LOGO_DOT.y + 260 + Math.sin(ang) * r * 0.9, 8 + 10 * hash(i, 54), 0.25 * smooth(a / 0.8));
    }
  }
};

export const Finale = ({ f }) => {
  const t = f / 60;
  const draw = useCallback((ctx, tt) => drawFinale(ctx, tt), []);
  if (t < T_FIN) return null;
  const sloganOut = smooth((t - T_GATHER) / 0.3);
  const lock = expOut(ramp(t, T_LOGO, T_LOGO + 0.7));
  return (
    <AbsoluteFill style={{ opacity: smooth((t - T_FIN) / 0.3) }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 90% 60% at 50% 45%, #140e07 0%, #070605 60%, #030303 100%)' }} />
      <MonthLabels opacity={win(t, T_FIN + 0.1, T_GATHER - 0.1, 0.3, 0.3) * 0.8} />
      <Canvas f={f} draw={draw} />
      {/* 让每个念头，都有下文。 */}
      <div style={abs({ left: 0, right: 0, top: 240, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 900, fontSize: 112, lineHeight: 1.3, letterSpacing: '0.05em', color: INK.paper, opacity: 1 - sloganOut, filter: `blur(${sloganOut * 12}px)`, textShadow: '0 0 50px rgba(232,185,92,0.3)' })}>
        <Reveal text={BLOOM[0]} t={t} at={55.75} stagger={0.06} dur={0.45} />
        <br />
        <Reveal text={BLOOM[1]} t={t} at={56.2} stagger={0.08} dur={0.45} accent="下文" accentColor={INK.goldHot} />
      </div>
      {/* 落版 */}
      {t >= T_LOGO - 0.05 && (
        <>
          <div style={abs({ left: LOCK.x, top: LOCK.y, opacity: lock, transform: `scale(${0.96 + 0.04 * lock})`, transformOrigin: `${LOGO_DOT.x - LOCK.x}px ${LOGO_DOT.y - LOCK.y}px` })}>
            <NianLockup width={LOCK.w} color={INK.paper} dotColor={INK.gold} reveal={clamp((t - T_LOGO - 0.05) / 0.5)} markOpacity={1} />
          </div>
          <div style={abs({ left: 0, right: 0, top: 1060, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 700, fontSize: 60, letterSpacing: '0.06em', color: INK.paper })}>
            <Reveal text={END.promise} t={t} at={T_LOGO + 0.4} stagger={0.03} dur={0.45} />
          </div>
          <div style={abs({ left: 0, right: 0, top: 1160, textAlign: 'center', fontFamily: FONT.sans, fontSize: 38, letterSpacing: '0.12em', color: INK.dim })}>
            <Reveal text={END.sub} t={t} at={T_LOGO + 0.7} stagger={0.02} dur={0.4} />
          </div>
          <div style={abs({ left: 0, right: 0, top: 1290, textAlign: 'center', opacity: expOut(ramp(t, T_LOGO + 0.95, T_LOGO + 1.4)) })}>
            <span style={{ display: 'inline-block', padding: '18px 48px', borderRadius: 50, border: '2px solid rgba(232,185,92,0.65)', background: 'rgba(232,185,92,0.08)', fontFamily: FONT.mono, fontSize: 46, letterSpacing: '0.04em', color: INK.goldHot }}>{END.url}</span>
          </div>
          <div style={abs({ left: 0, right: 0, top: 1430, textAlign: 'center', fontFamily: FONT.sans, fontSize: 30, letterSpacing: '0.3em', color: INK.faint, opacity: expOut(ramp(t, T_LOGO + 1.2, T_LOGO + 1.6)) })}>{END.foot}</div>
        </>
      )}
    </AbsoluteFill>
  );
};
