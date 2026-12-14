import React from 'react';
import { AbsoluteFill, Freeze } from 'remotion';
import { Promo } from './v1/Promo.jsx';
import { VIDEOS } from './videos.js';

// 复核用：把某支片子的若干帧冻结、缩小、排成网格，渲一张图看整片。
const GAP = 10;
const LABEL = 34;
const W = 1080;
const H = 1920;

export const sheetSize = ({ frames, cols, scale }) => {
  const rows = Math.ceil(frames.length / cols);
  return {
    width: Math.round(cols * W * scale + (cols + 1) * GAP),
    height: Math.round(rows * (H * scale + LABEL) + (rows + 1) * GAP),
  };
};

export const Sheet = ({ video = 'v1', frames, cols, scale }) => {
  const Comp = VIDEOS[video] || Promo;
  const w = W * scale;
  const h = H * scale;
  return (
    <AbsoluteFill style={{ background: '#2A2A2E' }}>
      {frames.map((fr, i) => {
        const x = GAP + (i % cols) * (w + GAP);
        const y = GAP + Math.floor(i / cols) * (h + LABEL + GAP);
        return (
          <div key={i} style={{ position: 'absolute', left: x, top: y, width: w, height: h + LABEL }}>
            <div style={{ height: LABEL, font: '600 24px -apple-system', color: '#ddd' }}>
              f{fr} · {(fr / 60).toFixed(2)}s · 拍 {(fr / 30).toFixed(2)}
            </div>
            <div style={{ width: w, height: h, overflow: 'hidden', position: 'relative' }}>
              <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'absolute' }}>
                <Freeze frame={fr}>
                  <Comp />
                </Freeze>
              </div>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
