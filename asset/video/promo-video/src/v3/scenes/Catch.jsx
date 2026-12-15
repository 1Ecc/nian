// 12.5–17 秒：这一次—— / 输入框逐字打出念头，回车，整句缩成一颗金点。
// 17–21 秒：金点落进拱门，粒子凝成 Nian 标志：接住。然后镜头冲进门洞，穿到下一个世界。
import React, { useCallback, useMemo } from 'react';
import { AbsoluteFill } from 'remotion';
import { THIS_TIME, IDEA, CATCH } from '../copy.js';
import { ARCH_PATH, WORD_PATHS } from '../../shared/brand.jsx';
import {
  W, H, FONT, INK, abs, Canvas, glowSprite, blit, Reveal, ramp, win, clamp, smooth, expOut, expIn, cubicInOut, hash, hashS, mix,
} from '../lib.jsx';

export const T_THIS = 12.5;
const T_TYPE0 = 13.2; // 26.4 拍
const T_TYPE1 = 14.8; // 29.6 拍
const T_ENTER = 15.5; // 31 拍
const T_DROP = 16.5; // 33 拍
export const T_CATCH = 17.0; // 34 拍
const T_WORD = 18.05; // 36.1 拍（whoosh 在 36.5 拍跟上标语）
export const T_PUSH = 19.5; // 39 拍起冲进门洞
export const T_THROUGH = 20.75; // 41.5 拍穿过去
export const T_CATCH_OUT = 21.0;

// 输入框
const BOX = { y: 900, h: 132, w: 940 };
const BOX_CY = BOX.y + BOX.h / 2;
const CHAR = 46;
const charX = (i) => W / 2 + (i - (Array.from(IDEA).length - 1) / 2) * CHAR;

// 拱门：48×48 的标志坐标，放大 K 倍，金点 (24,32) 落在 (540, 1190)
const K = 15.5;
export const DOT_S = { x: 540, y: 1190 };
const OX = DOT_S.x - 24 * K;
const OY = DOT_S.y - 32 * K;
const toS = (X, Y) => [OX + X * K, OY + Y * K];
// 门洞中心（冲进去的焦点）
const DOOR = [DOT_S.x, DOT_S.y];

// 推镜：19.5 秒开始，指数加速放大到 60 倍
const zoomAt = (t) => (t < T_PUSH ? 1 + 0.035 * ramp(t, T_CATCH, T_PUSH) : 1.035 * Math.exp(Math.log(60 / 1.035) * expIn(ramp(t, T_PUSH, T_THROUGH + 0.15))));

// 拱门粒子：在标志形状里均匀采样
const useArchSamples = () =>
  useMemo(() => {
    if (typeof document === 'undefined') return [];
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d');
    const p = new Path2D(ARCH_PATH);
    const out = [];
    for (let y = 4; y < 38; y += 0.62) {
      for (let x = 4; x < 44; x += 0.62) {
        if (ctx.isPointInPath(p, x, y)) out.push([x, y]);
      }
    }
    return out;
  }, []);

// ---------- 这一次—— + 输入框 ----------
const Input = ({ t }) => {
  if (t < T_THIS || t > T_DROP + 0.2) return null;
  const chars = Array.from(IDEA);
  const typed = Math.floor(clamp((t - T_TYPE0) / (T_TYPE1 - T_TYPE0)) * chars.length + (t >= T_TYPE0 ? 1 : 0));
  const n = Math.min(chars.length, typed);
  const enter = t >= T_ENTER;
  const boxOut = smooth((t - T_ENTER - 0.1) / 0.5);
  const press = enter ? Math.exp(-(t - T_ENTER) * 9) : 0;
  const caretOn = !enter && Math.floor(t * 2.4) % 2 === 0;
  return (
    <>
      <div style={abs({ left: 0, right: 0, top: 640, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 900, fontSize: 128, letterSpacing: '0.06em', color: INK.paper, textShadow: '0 4px 40px rgba(0,0,0,0.8)', opacity: 1 - smooth((t - T_ENTER) / 0.6) })}>
        <Reveal text={THIS_TIME} t={t} at={T_THIS + 0.05} stagger={0.07} dur={0.5} />
      </div>
      <div
        style={abs({
          left: (W - BOX.w) / 2,
          top: BOX.y,
          width: BOX.w,
          height: BOX.h,
          borderRadius: BOX.h / 2,
          background: 'linear-gradient(180deg, rgba(255,255,255,0.085), rgba(255,255,255,0.04))',
          border: '1.5px solid rgba(232,185,92,0.38)',
          boxShadow: `0 0 ${50 + 60 * press}px rgba(232,185,92,${0.12 + 0.4 * press}), inset 0 1px 0 rgba(255,255,255,0.12)`,
          opacity: win(t, T_THIS + 0.7, undefined, 0.4) * (1 - boxOut),
          transform: `translateY(${(1 - expOut(ramp(t, T_THIS + 0.7, T_THIS + 1.3))) * 30}px) scale(${1 - 0.06 * boxOut})`,
        })}
      >
        {n === 0 && t < T_TYPE0 && (
          <div style={abs({ left: 60, top: 0, lineHeight: `${BOX.h}px`, fontFamily: FONT.sans, fontSize: 36, color: 'rgba(246,241,231,0.32)' })}>记下一句一闪而过的念头…</div>
        )}
        {/* 发送键 */}
        <div style={abs({ right: 18, top: 18, width: 96, height: 96, borderRadius: 48, background: n === chars.length ? INK.gold : 'rgba(255,255,255,0.08)', transform: `scale(${1 - 0.12 * press})`, display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
          <svg width="40" height="40" viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7" stroke={n === chars.length ? '#1a1206' : 'rgba(255,255,255,0.5)'} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
      </div>
      {/* 字：打出来时是白的，回车后变金、往中心收成一个点 */}
      {chars.slice(0, n).map((ch, i) => {
        const k = smooth((t - T_ENTER - i * 0.012) / 0.55);
        const x = mix(charX(i) - 40, W / 2, expIn(k) * 0.4 + k * 0.6);
        const s = 1 - 0.85 * k;
        const fresh = Math.exp(-Math.max(0, t - (T_TYPE0 + (i / chars.length) * (T_TYPE1 - T_TYPE0))) * 8);
        return (
          <div
            key={i}
            style={abs({
              left: x - CHAR / 2,
              top: BOX_CY - 30,
              width: CHAR,
              textAlign: 'center',
              fontFamily: FONT.sans,
              fontWeight: 600,
              fontSize: 44,
              lineHeight: '60px',
              color: k > 0 ? INK.goldHot : INK.paper,
              transform: `scale(${s}) translateY(${-6 * fresh}px)`,
              opacity: (1 - smooth((k - 0.7) / 0.3)) * (0.6 + 0.4 * (1 - fresh)),
              textShadow: k > 0 ? `0 0 ${20 + 30 * k}px rgba(255,200,110,0.9)` : 'none',
            })}
          >
            {ch}
          </div>
        );
      })}
      {!enter && n > 0 && (
        <div style={abs({ left: charX(n - 1) - 40 + CHAR / 2 + 4, top: BOX_CY - 26, width: 3, height: 52, background: INK.gold, opacity: caretOn ? 1 : 0 })} />
      )}
    </>
  );
};

// 金点的位置与大小（12.5–21 秒）
const dotAt = (t) => {
  if (t < T_ENTER + 0.45) return null;
  if (t < T_DROP) {
    const p = smooth((t - T_ENTER - 0.45) / 0.3);
    return { x: W / 2, y: BOX_CY, r: 6 + 10 * p, I: 1.4 + 0.3 * Math.sin(t * 9) };
  }
  if (t < T_CATCH) {
    const p = expIn(ramp(t, T_DROP, T_CATCH)) * 0.7 + ramp(t, T_DROP, T_CATCH) * 0.3;
    return { x: W / 2, y: mix(BOX_CY, DOT_S.y, p), r: mix(16, 30, p), I: 1.5 };
  }
  // 落进拱门：压扁一下再弹回，长到标志里的大小（4 个单位）
  const a = t - T_CATCH;
  const settle = 1 - Math.exp(-a * 7) * Math.cos(a * 22);
  return { x: DOT_S.x, y: DOT_S.y, r: mix(30, 4 * K, clamp(settle)), I: 1 + 2.2 * Math.exp(-a * 3) };
};

// ---------- 画布：粒子凝成拱门、金点光晕、冲击波 ----------
const makeDraw = (samples) => (ctx, t) => {
  const gold = glowSprite(255, 186, 92, 0.45);
  const warm = glowSprite(255, 214, 150, 0.6);
  const z = zoomAt(t);
  const tx = (x, y) => [DOOR[0] + (x - DOOR[0]) * z, DOOR[1] + (y - DOOR[1]) * z];
  // 粒子：16.0 秒从四周汇聚，17.0 秒凝成实体后散去
  if (t >= 15.9 && t < T_CATCH + 0.6) {
    const fadeOut = 1 - smooth((t - T_CATCH) / 0.5);
    for (let i = 0; i < samples.length; i++) {
      const [X, Y] = samples[i];
      const [tx0, ty0] = toS(X, Y);
      const d0 = 15.9 + 0.5 * hash(i, 11);
      const p = expOut(ramp(t, d0, T_CATCH - 0.02));
      const ang = hash(i, 12) * 6.283;
      const rad = 500 + 700 * hash(i, 13);
      const sx = DOT_S.x + Math.cos(ang) * rad;
      const sy = DOT_S.y - 120 + Math.sin(ang) * rad * 0.8;
      // 绕金点打旋进来
      const swirl = (1 - p) * 1.8;
      const cx = mix(sx, tx0, p);
      const cy = mix(sy, ty0, p);
      const rx = DOT_S.x + (cx - DOT_S.x) * Math.cos(swirl) - (cy - DOT_S.y) * Math.sin(swirl);
      const ry = DOT_S.y + (cx - DOT_S.x) * Math.sin(swirl) + (cy - DOT_S.y) * Math.cos(swirl);
      const [qx, qy] = tx(rx, ry);
      blit(ctx, gold, qx, qy, 10 + 8 * (1 - p), (0.25 + 0.55 * p) * fadeOut * ramp(t, d0, d0 + 0.2));
    }
  }
  // 冲击波：贴地的一圈柔光涟漪
  if (t >= T_CATCH && t < T_CATCH + 1.4) {
    const a = t - T_CATCH;
    const R = 80 + 900 * (1 - Math.exp(-a * 2.4));
    const [cx, cy] = tx(DOT_S.x, toS(0, 36)[1]);
    const n = 90;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const x = cx + Math.cos(ang) * R * z;
      const y = cy + Math.sin(ang) * R * 0.16 * z;
      blit(ctx, gold, x, y, 40 + 40 * Math.exp(-a * 3), 0.16 * Math.exp(-a * 2.6) * (0.6 + 0.4 * Math.abs(Math.sin(ang))));
    }
  }
  // 金点光晕
  const d = dotAt(t);
  if (d && t < T_THROUGH) {
    const [qx, qy] = tx(d.x, d.y);
    const r = d.r * z;
    blit(ctx, gold, qx, qy, r * 14, 0.22 * d.I);
    blit(ctx, warm, qx, qy, r * 5, 0.5 * d.I);
    blit(ctx, warm, qx, qy, r * 2.6, 0.9);
  }
};

// ---------- 拱门实体（SVG），外面是黑幕、门洞是透明的：冲进去时看到下一个世界 ----------
const ArchLayer = ({ t }) => {
  if (t < T_THIS || t >= T_THROUGH + 0.3) return null;
  const z = zoomAt(t);
  const solid = smooth((t - T_CATCH + 0.04) / 0.32);
  const d = dotAt(t);
  const glowI = d ? d.I : 0;
  // 门洞（屏幕坐标）
  const [ax, ay] = toS(14, 36);
  const [bx] = toS(34, 36);
  const [, cy] = toS(24, 24);
  const r = 10 * K;
  const door = `M${ax} ${ay} V${cy} A${r} ${r} 0 0 1 ${bx} ${cy} V${ay} Z`;
  const through = ramp(t, T_PUSH + 0.6, T_THROUGH);
  return (
    <AbsoluteFill style={{ opacity: 1 - smooth((t - T_THROUGH + 0.2) / 0.45) }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <radialGradient id="catchBg" cx="540" cy="1100" r="1300" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#1d140a" />
            <stop offset="0.45" stopColor="#0a0806" />
            <stop offset="1" stopColor="#030304" />
          </radialGradient>
          <linearGradient id="archFill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F4EFE6" />
            <stop offset="0.55" stopColor="#DCD5C8" />
            <stop offset="1" stopColor="#B9B0A0" />
          </linearGradient>
          <radialGradient id="doorLight" cx={DOOR[0]} cy={DOOR[1]} r={900 / z} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FFF6E2" />
            <stop offset="0.5" stopColor="#FFD58A" />
            <stop offset="1" stopColor="#E8B95C" />
          </radialGradient>
          <radialGradient id="dotFill" cx="0.5" cy="0.45" r="0.6">
            <stop offset="0" stopColor="#FFF8E6" />
            <stop offset="0.45" stopColor="#FFD992" />
            <stop offset="1" stopColor="#E3AE50" />
          </radialGradient>
          <filter id="innerGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="10" />
          </filter>
        </defs>
        <g transform={`translate(${DOOR[0]} ${DOOR[1]}) scale(${z}) translate(${-DOOR[0]} ${-DOOR[1]})`}>
          {/* 黑幕带门洞 */}
          <path d={`M-4000 -4000 H5080 V5920 H-4000 Z ${t >= T_PUSH ? door : ''}`} fill="url(#catchBg)" fillRule="evenodd" opacity={win(t, T_THIS, undefined, 0.5)} />
          {/* 地面的暖光 */}
          <ellipse cx={DOT_S.x} cy={toS(0, 36)[1] + 6} rx={420} ry={40} fill="#E8B95C" opacity={0.16 * solid} filter="url(#innerGlow)" />
          {/* 拱门 */}
          <g opacity={solid * (1 - smooth((t - T_PUSH - 0.35) / 0.5))}>
            <path d={ARCH_PATH} transform={`translate(${OX} ${OY}) scale(${K})`} fill="url(#archFill)" />
            {/* 内沿被金点照亮 */}
            <path d="M14 36 V24 A10 10 0 0 1 34 24 V36" transform={`translate(${OX} ${OY}) scale(${K})`} fill="none" stroke="#FFC978" strokeWidth={1.1} opacity={0.35 + 0.25 * Math.min(1, glowI - 1)} filter="url(#innerGlow)" />
            {/* 外沿一道细高光 */}
            <path d="M6 36 V24 A18 18 0 0 1 42 24 V36" transform={`translate(${OX} ${OY}) scale(${K})`} fill="none" stroke="#FFFFFF" strokeWidth={0.12} opacity={0.45} />
          </g>
          {/* 金点本体 */}
          {d && (
            <circle cx={d.x} cy={d.y} r={d.r} fill="url(#dotFill)" opacity={t >= T_CATCH ? 1 : 0} />
          )}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

// ---------- 接住。 / Nian / 标语 ----------
const CatchWords = ({ t }) => {
  if (t < T_CATCH || t >= T_PUSH + 0.5) return null;
  const out = smooth((t - T_PUSH) / 0.45);
  const wordP = expOut(ramp(t, T_WORD, T_WORD + 0.6));
  return (
    <AbsoluteFill style={{ opacity: 1 - out, filter: `blur(${out * 12}px)` }}>
      <div style={abs({ left: 0, right: 0, top: 300, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 900, fontSize: 168, letterSpacing: '0.08em', color: INK.paper, textShadow: '0 0 60px rgba(232,185,92,0.35)' })}>
        <Reveal text={CATCH.word} t={t} at={T_CATCH + 0.08} stagger={0.12} dur={0.5} rise={0.2} blur={20} />
      </div>
      {/* Nian 字标 */}
      <div style={abs({ left: (W - 400) / 2, top: 1330, opacity: wordP, transform: `translateY(${(1 - wordP) * 24}px)` })}>
        <svg width={400} height={96} viewBox="120 0 372 116">
          {WORD_PATHS.map((p, i) => (
            <path key={i} d={p.d} transform={p.t} fill={INK.paper} fillRule={p.evenodd ? 'evenodd' : 'nonzero'} />
          ))}
          <circle cx="245" cy="2" r="7" fill={INK.gold} />
        </svg>
      </div>
      <div style={abs({ left: 0, right: 0, top: 1500, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 600, fontSize: 50, letterSpacing: '0.08em', color: INK.paper })}>
        <Reveal text={CATCH.tagline} t={t} at={T_WORD + 0.35} stagger={0.03} dur={0.45} />
      </div>
    </AbsoluteFill>
  );
};

export const Catch = ({ f }) => {
  const t = f / 60;
  const samples = useArchSamples();
  const draw = useCallback(makeDraw(samples), [samples]);
  if (t < T_THIS || t >= T_THROUGH + 0.3) return null;
  return (
    <AbsoluteFill style={{ opacity: 1 - smooth((t - T_THROUGH + 0.2) / 0.45) }}>
      <ArchLayer t={t} />
      <Canvas f={f} draw={draw} />
      <Input t={t} />
      <CatchWords t={t} />
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 60%, #FFFDF6 0%, #FFE6B4 40%, #F0C677 75%, #C99540 100%)', mixBlendMode: 'screen', opacity: 0.95 * smooth((t - T_PUSH - 0.65) / 0.45) }} />
    </AbsoluteFill>
  );
};
