// 8–12.5 秒：一年 12 个月排成 12 行点阵，数到 137，每个点亮一下又熄成灰；「做成的 0」砸下来。
// 55.5–57.5 秒的「下文」复用同一张点阵（gridDots），从一个点开始金色涟漪亮遍全部。
import React, { useCallback } from 'react';
import { AbsoluteFill } from 'remotion';
import { YEAR, MONTHS } from '../copy.js';
import { dotBeat } from '../timeline.js';
import { W, FONT, INK, abs, Canvas, glowSprite, blit, Reveal, ramp, win, clamp, smooth, expOut, hash } from '../lib.jsx';

export const T_YEAR = 8.0;
export const T_ZERO = 10.5; // 21 拍
export const T_YEAR_OUT = 12.5;

// 点阵布局
export const GRID = { top: 700, pitchY: 54, left: 250, pitchX: 46, r: 10 };
export const gridDots = (() => {
  const out = [];
  MONTHS.forEach((n, m) => {
    for (let j = 0; j < n; j++) {
      out.push({ m, j, x: GRID.left + j * GRID.pitchX + (hash(out.length, 3) - 0.5) * 6, y: GRID.top + m * GRID.pitchY });
    }
  });
  return out;
})();
// 第 i 个点出现的时刻（秒），和配乐滴答一致
export const dotTime = (i) => dotBeat(i) / 2;
const litCount = (t) => {
  let n = 0;
  for (let i = 0; i < gridDots.length; i++) if (dotTime(i) <= t) n++;
  return n;
};

/** 画点阵：born 时刻亮金色再冷成灰；relight(i) 返回该点重新亮金的时刻（可无） */
export const drawGrid = (ctx, t, { appear = (i) => dotTime(i), relight, alpha = 1, warmth = 1 } = {}) => {
  const gold = glowSprite(255, 186, 92, 0.45);
  const ash = glowSprite(150, 144, 136, 0.7);
  ctx.globalCompositeOperation = 'lighter';
  gridDots.forEach((d, i) => {
    const t0 = appear(i);
    if (t < t0) return;
    const age = t - t0;
    const hot = Math.exp(-age * 4.5) * warmth;
    blit(ctx, ash, d.x, d.y, 34, (0.5 * (1 - hot) + 0.12) * alpha);
    if (hot > 0.01) {
      blit(ctx, gold, d.x, d.y, 70 * hot + 20, 0.9 * hot * alpha);
      blit(ctx, gold, d.x, d.y, 22, hot * alpha);
    }
    if (relight) {
      const r0 = relight(i);
      if (r0 !== undefined && t >= r0) {
        const ra = t - r0;
        const flash = Math.exp(-ra * 5);
        blit(ctx, gold, d.x, d.y, 120 * flash + 46, (0.55 + 0.45 * flash) * alpha);
        blit(ctx, gold, d.x, d.y, 24, alpha);
      }
    }
  });
};

export const MonthLabels = ({ opacity = 1 }) =>
  MONTHS.map((_, m) => (
    <div key={m} style={abs({ left: 96, top: GRID.top + m * GRID.pitchY - 17, width: 110, textAlign: 'right', fontFamily: FONT.sans, fontSize: 26, color: 'rgba(246,241,231,0.42)', opacity, fontVariantNumeric: 'tabular-nums' })}>
      {m + 1} 月
    </div>
  ));

export const Year = ({ f }) => {
  const t = f / 60;
  const draw = useCallback((ctx, tt) => drawGrid(ctx, tt), []);
  if (t < T_YEAR || t >= T_YEAR_OUT + 0.6) return null;
  const out = smooth((t - T_YEAR_OUT) / 0.5); // 退场：往上、变模糊
  const n = litCount(t);
  const zp = clamp((t - T_ZERO) / 0.12);
  return (
    <AbsoluteFill style={{ background: '#050506' }}>
      <AbsoluteFill style={{ opacity: 1 - out, transform: `translateY(${-out * 80}px) scale(${1 - out * 0.04})`, filter: `blur(${out * 12}px)` }}>
        {/* 137 */}
        <div style={abs({ left: 0, right: 0, top: 210, textAlign: 'center', opacity: win(t, T_YEAR + 0.1, undefined, 0.4) })}>
          <div style={{ fontFamily: FONT.sans, fontSize: 36, letterSpacing: '0.36em', color: INK.dim }}>{YEAR.label}</div>
          <div style={{ fontFamily: FONT.num, fontWeight: 200, fontSize: 250, lineHeight: 1.0, marginTop: 14, color: INK.paper, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>{n}</div>
        </div>
        <MonthLabels opacity={win(t, T_YEAR + 0.2, undefined, 0.4)} />
        <Canvas f={f} draw={draw} />
        {/* 做成的 0 */}
        {t >= T_ZERO && (
          <div style={abs({ left: 0, right: 0, top: 1400, textAlign: 'center' })}>
            <div style={{ fontFamily: FONT.sans, fontSize: 36, letterSpacing: '0.36em', color: INK.dim, opacity: zp }}>{YEAR.doneLabel}</div>
            <div
              style={{
                fontFamily: FONT.num,
                fontWeight: 600,
                fontSize: 250,
                lineHeight: 1.0,
                marginTop: 14,
                color: INK.paper,
                transform: `scale(${1 + (1 - expOut(zp)) * 0.8})`,
                filter: `blur(${(1 - zp) * 12}px)`,
                opacity: zp,
              }}
            >
              {YEAR.done}
            </div>
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
