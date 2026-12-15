// 第三支《接住》60 秒版三平台封面：底图是片中「养着」那一场的星轨（第 43 天，北极星就是那颗念头），上面压封面大字。
import React, { useCallback } from 'react';
import { AbsoluteFill } from 'remotion';
import { drawSky, Hills } from './scenes/Sky.jsx';
import { Canvas, FONT, INK } from './lib.jsx';
import { NianLockup } from '../shared/brand.jsx';

const FRAME = 2190; // 36.5 秒：星轨转满、流星还没来

const SkyShot = ({ x = 0, y = 0, scale = 1 }) => {
  const draw = useCallback((ctx, t) => drawSky(ctx, t), []);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 1080, height: 1920, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, #01030a 0%, #040a1c 30%, #08142e 62%, #0e2142 76%, #10213c 100%)' }} />
      <Canvas f={FRAME} draw={draw} />
      <Hills t={FRAME / 60} />
    </div>
  );
};

const headline = { fontFamily: FONT.serif, fontWeight: 900, color: INK.paper, textShadow: '0 4px 40px rgba(0,0,0,0.75)' };
const Gold = ({ children }) => <span style={{ color: INK.goldHot, textShadow: '0 0 40px rgba(232,185,92,0.5)' }}>{children}</span>;

export const Cover3 = ({ w, h }) => {
  if (w > h) {
    // 16:9（B 站）：左字右图
    return (
      <AbsoluteFill style={{ background: '#01030a', overflow: 'hidden' }}>
        <SkyShot x={740} y={-470} scale={1.1} />
        <AbsoluteFill style={{ background: 'linear-gradient(90deg, #01030a 0%, #01030a 40%, rgba(1,3,10,0) 62%)' }} />
        <div style={{ position: 'absolute', left: 120, top: 190 }}>
          <div style={{ ...headline, fontSize: 132, lineHeight: 1.18 }}>
            冒出 <Gold>137</Gold> 个念头
            <br />
            做成 0 个？
          </div>
          <div style={{ marginTop: 44, fontFamily: FONT.serif, fontWeight: 700, fontSize: 54, color: INK.paper }}>这一次，替你接住、养着、叫醒</div>
          <div style={{ marginTop: 24, fontFamily: FONT.sans, fontSize: 34, color: INK.gold, letterSpacing: '0.08em' }}>60 秒 · 全片代码逐帧生成</div>
          <div style={{ marginTop: 64 }}>
            <NianLockup width={330} color={INK.paper} dotColor={INK.gold} />
          </div>
        </div>
      </AbsoluteFill>
    );
  }
  const k = w / 1080;
  const tall = h / w > 1.5;
  return (
    <AbsoluteFill style={{ background: '#01030a', overflow: 'hidden' }}>
      <SkyShot y={(tall ? 0 : -260) * k} scale={k} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(1,3,10,0.88) 0%, rgba(1,3,10,0.35) 22%, rgba(1,3,10,0) 34%, rgba(1,3,10,0) 60%, rgba(1,3,10,0.9) 80%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: (tall ? 130 : 60) * k, textAlign: 'center' }}>
        <div style={{ ...headline, fontSize: (tall ? 118 : 108) * k, lineHeight: 1.2 }}>
          冒出 <Gold>137</Gold> 个念头
          <br />
          做成 0 个？
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: (tall ? 250 : 70) * k, textAlign: 'center' }}>
        <div style={{ fontFamily: FONT.serif, fontWeight: 700, fontSize: 62 * k, color: INK.paper, textShadow: '0 3px 24px rgba(0,0,0,0.8)' }}>这一次，替你接住、养着、叫醒</div>
        <div style={{ marginTop: 40 * k, display: 'flex', justifyContent: 'center' }}>
          <NianLockup width={300 * k} color={INK.paper} dotColor={INK.gold} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
