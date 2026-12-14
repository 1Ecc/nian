// 第二支《接住》三平台封面：底图就是片中「接住」那一刻的 3D 画面（冻结在第 384 帧），上面压封面大字。
import React from 'react';
import { AbsoluteFill, Freeze } from 'remotion';
import { World } from './world/World.jsx';
import { FONT, INK } from './overlay/kit.jsx';
import { WORD_PATHS } from '../shared/brand.jsx';

const FRAME = 384;

const Wordmark = ({ width }) => (
  <svg width={width} height={(width * 129) / 370} viewBox="120 -13 370 129">
    {WORD_PATHS.map((p, i) => (
      <path key={i} d={p.d} transform={p.t} fill={INK.paper} fillRule={p.evenodd ? 'evenodd' : 'nonzero'} />
    ))}
    <circle cx="245" cy="2" r="7" fill={INK.gold} />
  </svg>
);

const Shot = ({ x = 0, y = 0, scale = 1 }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: 1080, height: 1920, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
    <Freeze frame={FRAME}>
      <World />
    </Freeze>
  </div>
);

const headline = { fontFamily: FONT.serif, fontWeight: 900, color: INK.paper, textShadow: '0 4px 40px rgba(0,0,0,0.6)' };

export const Cover2 = ({ w, h }) => {
  if (w > h) {
    // 16:9（B 站）：左字右图
    return (
      <AbsoluteFill style={{ background: '#030304', overflow: 'hidden' }}>
        <Shot x={1020} y={-250} scale={0.78} />
        <AbsoluteFill style={{ background: 'linear-gradient(90deg, #030304 0%, #030304 46%, rgba(3,3,4,0) 66%)' }} />
        <div style={{ position: 'absolute', left: 120, top: 210 }}>
          <div style={{ ...headline, fontSize: 200, lineHeight: 1 }}>接住。</div>
          <div style={{ marginTop: 40, fontFamily: FONT.serif, fontWeight: 700, fontSize: 64, color: INK.paper }}>你心里一闪而过的念头</div>
          <div style={{ marginTop: 26, fontFamily: FONT.sans, fontSize: 38, color: INK.gold, letterSpacing: '0.08em' }}>一镜到底 · 全片代码逐帧生成</div>
          <div style={{ marginTop: 70 }}><Wordmark width={240} /></div>
        </div>
      </AbsoluteFill>
    );
  }
  const k = w / 1080;
  const tall = h / w > 1.5;
  return (
    <AbsoluteFill style={{ background: '#030304', overflow: 'hidden' }}>
      <Shot y={tall ? 0 : -150 * k} scale={k} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(3,3,4,0.85) 0%, rgba(3,3,4,0) 26%, rgba(3,3,4,0) 62%, rgba(3,3,4,0.92) 84%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: (tall ? 150 : 70) * k, textAlign: 'center' }}>
        <div style={{ ...headline, fontSize: 210 * k, lineHeight: 1 }}>接住。</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: (tall ? 330 : 90) * k, textAlign: 'center' }}>
        <div style={{ fontFamily: FONT.serif, fontWeight: 700, fontSize: (tall ? 66 : 60) * k, color: INK.paper }}>
          {tall ? '你心里一闪而过的念头' : '冒出过 137 个念头，做成了 0 个？'}
        </div>
        <div style={{ marginTop: 24 * k, fontFamily: FONT.sans, fontSize: 36 * k, color: INK.gold, letterSpacing: '0.1em' }}>
          {tall ? '小念 · 替你养着，时机到了叫醒你' : '小念 · 接住你心里一闪而过的念头'}
        </div>
      </div>
    </AbsoluteFill>
  );
};
