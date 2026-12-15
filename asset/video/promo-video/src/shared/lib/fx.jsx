import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C } from '../theme.js';

/** 胶片颗粒：每帧换种子，低分辨率生成再放大，省渲染时间 */
export const Grain = ({ opacity = 0.07 }) => {
  const f = useCurrentFrame();
  const seed = f % 9;
  const id = `grain-${seed}`;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity, mixBlendMode: 'screen' }}>
      <svg width={540} height={960} style={{ width: '100%', height: '100%' }} viewBox="0 0 540 960" preserveAspectRatio="none">
        <filter id={id} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed + 1} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="540" height="960" filter={`url(#${id})`} />
      </svg>
    </AbsoluteFill>
  );
};

export const Vignette = ({ strength = 0.6 }) => (
  <AbsoluteFill
    style={{
      pointerEvents: 'none',
      background: `radial-gradient(ellipse 75% 60% at 50% 48%, rgba(0,0,0,0) 45%, rgba(0,0,0,${strength}) 100%)`,
    }}
  />
);

/** 全屏闪白 / 闪金 */
export const Flash = ({ amount, color = '#fff' }) =>
  amount > 0.004 ? <AbsoluteFill style={{ background: color, opacity: amount, pointerEvents: 'none' }} /> : null;

/** 色散文字：红 / 青两层错位叠在原文字下 */
export const Split = ({ children, amount = 0, style }) => {
  if (amount < 0.3) return <span style={style}>{children}</span>;
  return (
    <span style={{ position: 'relative', display: 'inline-block', ...style }}>
      <span style={{ position: 'absolute', inset: 0, color: '#FF3B30', transform: `translate(${-amount}px, ${amount * 0.3}px)`, mixBlendMode: 'screen', opacity: 0.85 }}>
        {children}
      </span>
      <span style={{ position: 'absolute', inset: 0, color: '#22D3EE', transform: `translate(${amount}px, ${-amount * 0.3}px)`, mixBlendMode: 'screen', opacity: 0.85 }}>
        {children}
      </span>
      <span style={{ position: 'relative' }}>{children}</span>
    </span>
  );
};

/** 背景：近黑底 + 一点暖色光晕 */
export const Backdrop = ({ glow = 0.25, glowY = 50, color = C.gold }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(ellipse 70% 45% at 50% ${glowY}%, ${hexA(color, glow * 0.35)} 0%, rgba(0,0,0,0) 70%), ${C.bg}`,
    }}
  />
);

export function hexA(hex, a) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}
