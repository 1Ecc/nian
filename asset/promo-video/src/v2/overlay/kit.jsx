// 叠层的排版与动效小部件：逐字显现、玻璃面板、印章、滚动数字。
import React from 'react';
import { clamp, smooth, expOut, hash } from '../world/math.js';

export const FONT = {
  serif: '"Songti SC", "STSong", serif',
  sans: '"PingFang SC", -apple-system, system-ui, sans-serif',
  num: '-apple-system, system-ui, "SF Pro Display", "Helvetica Neue", sans-serif',
  mono: '"SF Mono", ui-monospace, Menlo, monospace',
};
export const INK = {
  paper: '#F6F1E7',
  dim: 'rgba(246,241,231,0.62)',
  faint: 'rgba(246,241,231,0.38)',
  gold: '#E8B95C',
  goldHot: '#FFD58A',
  cool: '#A9C2FF',
};

/** 拍 → 帧 */
export const B = (beat) => beat * 30;

/**
 * 逐字显现：每个字从下方、带模糊、透明里浮上来，按 stagger 帧错开。
 * out：出场拍（可选），出场时整体上飘 + 模糊消失。
 * accent：需要标金的子串。
 */
export const Reveal = ({ text, f, at, stagger = 2.2, dur = 16, out, outDur = 10, accent, style, charStyle, rise = 0.32, blur = 14 }) => {
  const chars = Array.from(text);
  const accentRange = accent ? (() => {
    const i = text.indexOf(accent);
    return i < 0 ? null : [Array.from(text.slice(0, i)).length, Array.from(text.slice(0, i)).length + Array.from(accent).length];
  })() : null;
  const outP = out === undefined ? 0 : smooth((f - B(out)) / outDur);
  if (outP >= 1) return null;
  return (
    <span style={{ display: 'inline-block', whiteSpace: 'pre', ...style }}>
      {chars.map((ch, i) => {
        const p = expOut(clamp((f - B(at) - i * stagger) / dur));
        const isAccent = accentRange && i >= accentRange[0] && i < accentRange[1];
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: p * (1 - outP),
              transform: `translateY(${(1 - p) * rise + -outP * 0.25}em)`,
              filter: `blur(${(1 - p) * blur + outP * 10}px)`,
              color: isAccent ? INK.gold : undefined,
              textShadow: isAccent ? '0 0 28px rgba(232,185,92,0.45)' : undefined,
              ...charStyle,
            }}
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
};

/** 字被风吹散：每个字往左飘、旋转、模糊、消失 */
export const BlowAway = ({ text, f, at, style }) => {
  const chars = Array.from(text);
  return (
    <span style={{ display: 'inline-block', whiteSpace: 'pre', ...style }}>
      {chars.map((ch, i) => {
        const p = smooth((f - B(at) - i * 1.6) / 16);
        const dx = -(140 + 220 * hash(i, 3)) * p * p;
        const dy = (hash(i, 4) - 0.5) * 90 * p;
        const rot = (hash(i, 5) - 0.5) * 50 * p;
        return (
          <span key={i} style={{ display: 'inline-block', opacity: 1 - p, transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg)`, filter: `blur(${p * 9}px)` }}>
            {ch}
          </span>
        );
      })}
    </span>
  );
};

/** 居中的一行大字（屏幕坐标） */
export const Line = ({ y, children, size = 76, weight = 700, family = FONT.serif, color = INK.paper, spacing = '0.02em', style }) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      right: 0,
      top: y,
      textAlign: 'center',
      fontFamily: family,
      fontWeight: weight,
      fontSize: size,
      lineHeight: 1.15,
      letterSpacing: spacing,
      color,
      textShadow: '0 2px 30px rgba(0,0,0,0.55)',
      ...style,
    }}
  >
    {children}
  </div>
);

/** 玻璃面板：透出后面 3D 世界的模糊、细描边、内高光 */
export const Glass = ({ children, style, tint = 'rgba(22,22,26,0.42)', border = 'rgba(255,255,255,0.14)', blur = 22, glow }) => (
  <div
    style={{
      position: 'absolute',
      background: tint,
      border: `1px solid ${border}`,
      backdropFilter: `blur(${blur}px) saturate(140%)`,
      WebkitBackdropFilter: `blur(${blur}px) saturate(140%)`,
      boxShadow: `inset 0 1px 0 rgba(255,255,255,0.10), 0 24px 60px rgba(0,0,0,0.45)${glow ? `, 0 0 ${glow}px rgba(232,185,92,0.35)` : ''}`,
      ...style,
    }}
  >
    {children}
  </div>
);

/** 朱文印：盖下去的瞬间从大到小、带一点旋转 */
export const SEALS = {
  try: { text: '试一下', color: '#D4503A' },
  wait: { text: '再等等', color: '#6F86AD' },
  skip: { text: '不做', color: '#8A8378' },
};
export const Seal = ({ kind, f, at, size = 34 }) => {
  const s = SEALS[kind];
  const d = f - B(at);
  if (d < 0) return null;
  const p = clamp(d / 7);
  const scale = 1 + (1 - expOut(p)) * 0.9;
  const ink = 0.92 * Math.min(1, d / 3);
  return (
    <div
      style={{
        transform: `rotate(-8deg) scale(${scale})`,
        opacity: ink,
        border: `3px solid ${s.color}`,
        borderRadius: 10,
        color: s.color,
        padding: '6px 14px',
        fontFamily: FONT.serif,
        fontWeight: 900,
        fontSize: size,
        letterSpacing: '0.08em',
        boxShadow: `0 0 ${18 * Math.exp(-d / 6)}px ${s.color}`,
        background: 'rgba(0,0,0,0.12)',
        whiteSpace: 'nowrap',
      }}
    >
      {s.text}
    </div>
  );
};

/** 数字滚动（千分位） */
export const fmt = (n) => Math.round(n).toLocaleString('en-US');

/** 0→1 的出入场包络：at 起 inDur 帧淡入，out 起 outDur 帧淡出 */
export const env = (f, at, out, inDur = 10, outDur = 10) => {
  const a = smooth((f - B(at)) / inDur);
  const b = out === undefined ? 1 : 1 - smooth((f - B(out)) / outDur);
  return Math.max(0, Math.min(a, b));
};
