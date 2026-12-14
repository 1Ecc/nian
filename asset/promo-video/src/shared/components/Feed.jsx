import React from 'react';
import { random } from 'remotion';
import feedData from '../../../data/feed.json';
import { C, F, SRC_COLOR } from '../theme.js';

const PAD = 24;

/** 预先算好每张卡的高度（是否带缩略图）——确定性，不量 DOM */
export const FEED = feedData.map((it, i) => {
  const thumb = random(`thumb-${i}`) < 0.34;
  return { ...it, i, thumb, hue: Math.floor(random(`hue-${i}`) * 360) };
});

export const feedCardHeight = (it, w) => {
  const base = PAD * 2 + 32 + 12 + 84;
  return it.thumb ? base + Math.round((w - PAD * 2) * 0.52) + 14 : base;
};

export const FeedCard = ({ it, w = 300, dim = 0, gold = 0, style }) => {
  const h = feedCardHeight(it, w);
  const dot = SRC_COLOR[it.src] || C.ink3;
  return (
    <div
      style={{
        position: 'absolute',
        width: w,
        height: h,
        boxSizing: 'border-box',
        padding: PAD,
        borderRadius: 22,
        background: gold > 0 ? `linear-gradient(160deg, rgba(229,182,90,${0.18 * gold}) 0%, ${C.surface} 70%)` : C.surface,
        border: `1.5px solid ${gold > 0 ? `rgba(229,182,90,${0.25 + 0.5 * gold})` : C.line}`,
        boxShadow: '0 18px 40px -18px rgba(0,0,0,0.8)',
        overflow: 'hidden',
        opacity: 1 - dim * 0.75,
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 32, fontFamily: F.sans, fontSize: 21, color: C.ink3 }}>
        <span style={{ width: 12, height: 12, borderRadius: 6, background: dot, flex: 'none' }} />
        <span style={{ fontWeight: 600, color: C.ink2, whiteSpace: 'nowrap' }}>{it.src}</span>
        <span style={{ marginLeft: 'auto', whiteSpace: 'nowrap', color: it.hot ? C.gold : C.ink3, fontWeight: it.hot ? 600 : 400 }}>{it.meta}</span>
      </div>
      {it.thumb && (
        <div
          style={{
            marginTop: 14,
            height: Math.round((w - PAD * 2) * 0.52),
            borderRadius: 14,
            background: `linear-gradient(135deg, hsl(${it.hue} 38% 30%) 0%, hsl(${(it.hue + 50) % 360} 42% 16%) 100%)`,
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <div style={{ position: 'absolute', left: '12%', top: '22%', width: '42%', height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.28)' }} />
          <div style={{ position: 'absolute', left: '12%', top: '42%', width: '62%', height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.16)' }} />
          <div style={{ position: 'absolute', right: '10%', bottom: '14%', width: 54, height: 54, borderRadius: 27, background: 'rgba(255,255,255,0.18)' }} />
        </div>
      )}
      <div
        style={{
          marginTop: 12,
          fontFamily: F.sans,
          fontSize: 30,
          lineHeight: 1.38,
          fontWeight: 600,
          color: C.ink,
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        {it.title}
      </div>
    </div>
  );
};

/**
 * 信息流墙：多列卡片循环滚动。offset 是已滚动的像素。
 * 只渲染可见范围内的卡，节省每帧开销。
 */
export const FeedWall = ({ offset = 0, cols = 4, colW = 300, gap = 22, height = 2800, speeds = [0.86, 1.08, 0.94, 1.16], phase = [0, 900, 400, 1500], dimFn, goldFn }) => {
  const width = cols * colW + (cols - 1) * gap;
  const columns = [];
  for (let c = 0; c < cols; c++) {
    const items = FEED.filter((it) => it.i % cols === c);
    let cum = 0;
    const laid = items.map((it) => {
      const h = feedCardHeight(it, colW);
      const y = cum;
      cum += h + gap;
      return { it, y, h };
    });
    const H = cum;
    const off = offset * speeds[c % speeds.length] + phase[c % phase.length];
    for (const { it, y, h } of laid) {
      let yy = (((y - off) % H) + H) % H - 500;
      for (let rep = 0; yy < height + 200; rep++, yy += H) {
        if (yy + h < -200) continue;
        columns.push(
          <FeedCard
            key={`${c}-${it.i}-${rep}`}
            it={it}
            w={colW}
            dim={dimFn ? dimFn(it, c) : 0}
            gold={goldFn ? goldFn(it, c) : 0}
            style={{ left: c * (colW + gap), top: yy }}
          />,
        );
      }
    }
  }
  return <div style={{ position: 'relative', width, height }}>{columns}</div>;
};
