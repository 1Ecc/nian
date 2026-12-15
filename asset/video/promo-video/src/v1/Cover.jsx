import React from 'react';
import { AbsoluteFill } from 'remotion';
import { C, F } from '../shared/theme.js';
import { WallLayer, BlurDefs } from './scenes/Act1.jsx';
import { NianLockup } from '../shared/brand.jsx';
import { Grain, Vignette } from '../shared/lib/fx.jsx';

// 平台封面：抖音 9:16、小红书 3:4、B 站 16:9。同一套元素，按画幅排版。
export const Cover = ({ w, h }) => {
  const horizontal = w > h;
  const k = horizontal ? h / 1080 : w / 1080; // 以 1080 为基准缩放字号
  const tall = !horizontal && h / w > 1.6;
  const Text = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: horizontal ? 'flex-start' : 'center', textAlign: horizontal ? 'left' : 'center' }}>
      <div style={{ fontFamily: F.sans, fontWeight: 600, fontSize: 64 * k, color: C.ink2, letterSpacing: 4 * k }}>
        你今天刷了 <span style={{ fontFamily: F.num, fontWeight: 800, color: C.gold, fontSize: 92 * k }}>2,847</span> 条
      </div>
      <div style={{ fontFamily: F.serif, fontWeight: 900, fontSize: (horizontal ? 250 : 226) * k, lineHeight: 1.05, color: C.ink, marginTop: 24 * k, letterSpacing: 8 * k, textShadow: '0 20px 60px rgba(0,0,0,0.8)' }}>
        别刷了。
      </div>
      <div style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 76 * k, color: C.gold, marginTop: 28 * k, letterSpacing: 4 * k }}>刷，是机器的活。</div>
    </div>
  );
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <BlurDefs />
      <AbsoluteFill style={{ left: horizontal ? '42%' : 0, opacity: 0.85 }}>
        <WallLayer offset={1800} blur={3} bright={0.6} sat={0.7} scale={horizontal ? 0.9 : tall ? 1.18 : 1.05} />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          background: horizontal
            ? 'linear-gradient(90deg, rgba(11,11,13,1) 0%, rgba(11,11,13,0.96) 40%, rgba(11,11,13,0.35) 75%, rgba(11,11,13,0.1) 100%)'
            : 'radial-gradient(ellipse 85% 55% at 50% 48%, rgba(11,11,13,0.96) 0%, rgba(11,11,13,0.8) 50%, rgba(11,11,13,0.25) 100%)',
        }}
      />
      {horizontal ? (
        <AbsoluteFill style={{ padding: `${110 * k}px ${130 * k}px`, justifyContent: 'center' }}>
          {Text}
          <div style={{ marginTop: 70 * k, display: 'flex', alignItems: 'center', gap: 36 * k }}>
            <NianLockup width={330 * k} />
            <span style={{ fontFamily: F.sans, fontSize: 40 * k, color: C.ink2, letterSpacing: 3 * k }}>替你盯世界，养念头</span>
          </div>
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ marginTop: tall ? -60 * k : -20 * k }}>{Text}</div>
          <div style={{ position: 'absolute', bottom: (tall ? 420 : 120) * k, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 26 * k }}>
            <NianLockup width={420 * k} />
            <span style={{ fontFamily: F.sans, fontSize: 40 * k, color: C.ink2, letterSpacing: 4 * k }}>替你盯世界，养念头</span>
          </div>
        </AbsoluteFill>
      )}
      <Vignette strength={0.55} />
      <Grain opacity={0.05} />
    </AbsoluteFill>
  );
};
