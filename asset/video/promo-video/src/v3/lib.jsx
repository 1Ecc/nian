// v3 的公共小工具：秒制时间、出入场包络、2D 画布、发光精灵、字体与颜色。
// 全部是帧的纯函数：Remotion 会乱序、多标签页并行渲染，任何状态都必须由帧号直接算出来。
import React, { useLayoutEffect, useRef } from 'react';
import { clamp, smooth, expOut, hash } from '../v2/world/math.js';

export * from '../v2/world/math.js';

export const W = 1080;
export const H = 1920;
export const FPS = 60;

/** 秒 → 帧 */
export const S = (sec) => sec * FPS;
/** a→b 秒之间的 0→1 进度 */
export const ramp = (t, a, b) => clamp((t - a) / (b - a));
/** 出入场包络：a 起 fi 秒淡入，b 起 fo 秒淡出 */
export const win = (t, a, b, fi = 0.35, fo = 0.35) => {
  const i = fi <= 0 ? (t >= a ? 1 : 0) : smooth((t - a) / fi);
  const o = b === undefined ? 1 : fo <= 0 ? (t < b ? 1 : 0) : 1 - smooth((t - b) / fo);
  return Math.max(0, Math.min(i, o));
};

export const FONT = {
  serif: '"Songti SC", "STSong", serif',
  sans: '"PingFang SC", -apple-system, system-ui, sans-serif',
  num: '"SF Pro Display", -apple-system, system-ui, "Helvetica Neue", sans-serif',
  mono: '"SF Mono", ui-monospace, Menlo, monospace',
};

export const INK = {
  paper: '#F6F1E7',
  dim: 'rgba(246,241,231,0.66)',
  faint: 'rgba(246,241,231,0.4)',
  gold: '#E8B95C',
  goldHot: '#FFD58A',
  goldDeep: '#B8862D',
  ash: '#6B6862',
  cool: '#A9C2FF',
};

export const abs = (style) => ({ position: 'absolute', ...style });

// ---------- 发光精灵（预渲染的径向渐变，画布里用 lighter 叠加，看起来像 Bloom） ----------
const spriteCache = new Map();
/** 颜色 rgb 0–255；hard 0–1 越大核心越实 */
export const glowSprite = (r, g, b, hard = 0.35) => {
  const key = `${r},${g},${b},${hard}`;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const n = 128;
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  const core = Math.min(1, 0.06 + hard * 0.3);
  grd.addColorStop(0, `rgba(255,255,255,1)`);
  grd.addColorStop(core * 0.5, `rgba(${Math.min(255, r + 60)},${Math.min(255, g + 60)},${Math.min(255, b + 60)},1)`);
  grd.addColorStop(core, `rgba(${r},${g},${b},${0.55 + hard * 0.3})`);
  grd.addColorStop(Math.min(0.95, core + 0.2), `rgba(${r},${g},${b},0.14)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, n, n);
  spriteCache.set(key, c);
  return c;
};
/** 实心圆斑（散景光斑） */
export const discSprite = (r, g, b) => {
  const key = `disc${r},${g},${b}`;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const n = 128;
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  grd.addColorStop(0, `rgba(${r},${g},${b},0.55)`);
  grd.addColorStop(0.78, `rgba(${r},${g},${b},0.62)`);
  grd.addColorStop(0.9, `rgba(${r},${g},${b},0.8)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, n, n);
  spriteCache.set(key, c);
  return c;
};

/** 在 (x,y) 画一个直径 d 的精灵，透明度 a */
export const blit = (ctx, sprite, x, y, d, a = 1) => {
  if (a <= 0.003 || d <= 0.2) return;
  ctx.globalAlpha = Math.min(1, a);
  ctx.drawImage(sprite, x - d / 2, y - d / 2, d, d);
};

/** 2D 画布层：draw(ctx, t, f) 每帧重画 */
export const Canvas = ({ draw, f, style, w = W, h = H, blend = 'lighter' }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = blend;
    draw(ctx, f / FPS, f);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }, [f, draw, w, h, blend]);
  return <canvas ref={ref} width={w} height={h} style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, ...style }} />;
};

// ---------- 文字 ----------
/**
 * 逐字显现：每个字从下方、带模糊、透明里浮上来。时间单位是秒。
 * out：出场秒（可选）。accent：需要标金的子串。
 */
export const Reveal = ({ text, t, at, stagger = 0.035, dur = 0.42, out, outDur = 0.3, accent, accentColor = INK.gold, style, charStyle, rise = 0.3, blur = 14 }) => {
  const chars = Array.from(text);
  let range = null;
  if (accent) {
    const i = text.indexOf(accent);
    if (i >= 0) {
      const s = Array.from(text.slice(0, i)).length;
      range = [s, s + Array.from(accent).length];
    }
  }
  const outP = out === undefined ? 0 : smooth((t - out) / outDur);
  if (outP >= 1 || t < at) return null;
  return (
    <span style={{ display: 'inline-block', whiteSpace: 'pre', ...style }}>
      {chars.map((ch, i) => {
        const p = expOut(clamp((t - at - i * stagger) / dur));
        const acc = range && i >= range[0] && i < range[1];
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: p * (1 - outP),
              transform: `translateY(${(1 - p) * rise - outP * 0.2}em)`,
              filter: `blur(${(1 - p) * blur + outP * 10}px)`,
              color: acc ? accentColor : undefined,
              textShadow: acc ? `0 0 34px ${accentColor}66` : undefined,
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

/** 居中大标题 */
export const Title = ({ y, children, size = 74, weight = 700, family = FONT.serif, color = INK.paper, spacing = '0.04em', style }) => (
  <div
    style={abs({
      left: 0,
      right: 0,
      top: y,
      textAlign: 'center',
      fontFamily: family,
      fontWeight: weight,
      fontSize: size,
      lineHeight: 1.2,
      letterSpacing: spacing,
      color,
      textShadow: '0 2px 36px rgba(0,0,0,0.6)',
      ...style,
    })}
  >
    {children}
  </div>
);

/** 小号字距拉开的标签 */
export const Label = ({ children, size = 30, color = INK.dim, spacing = '0.34em', style }) => (
  <div style={{ fontFamily: FONT.sans, fontSize: size, letterSpacing: spacing, color, fontWeight: 500, ...style }}>{children}</div>
);

export const fmt = (n) => Math.round(n).toLocaleString('en-US');

/** 确定性的 0–1 闪烁 */
export const flicker = (i, t, speed = 7) => 0.85 + 0.15 * Math.sin(t * speed + hash(i, 9) * 6.28) * Math.sin(t * speed * 0.37 + hash(i, 10) * 6.28);

