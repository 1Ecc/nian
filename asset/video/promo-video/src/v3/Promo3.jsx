// 第三支：《接住》60 秒版。十场戏按时间叠放，每场在自己的时间窗外返回 null。
import React from 'react';
import { AbsoluteFill, Audio, staticFile, getStaticFiles, useCurrentFrame } from 'remotion';
import { Grain } from '../shared/lib/fx.jsx';
import { Thoughts } from './scenes/Thoughts.jsx';
import { Year } from './scenes/Year.jsx';
import { Catch } from './scenes/Catch.jsx';
import { River } from './scenes/River.jsx';
import { Sky } from './scenes/Sky.jsx';
import { Blueprint } from './scenes/Blueprint.jsx';
import { Build } from './scenes/Build.jsx';
import { Finale } from './scenes/Finale.jsx';

const hasAudio = () => getStaticFiles().some((f) => f.name === 'v3.wav');

// 每场一个很慢的推镜（只缩放，不改构图），让静的画面也有呼吸
const Push = ({ f, from, to, amount = 0.03, ox = 540, oy = 960, children }) => {
  const t = f / 60;
  const p = Math.max(0, Math.min(1, (t - from) / (to - from)));
  const e = p * p * (3 - 2 * p) * 0.35 + p * 0.65;
  return <AbsoluteFill style={{ transform: `scale(${1 + amount * e})`, transformOrigin: `${ox}px ${oy}px` }}>{children}</AbsoluteFill>;
};

export const Promo3 = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#030304' }}>
      <Push f={f} from={0} to={7.75} amount={0.04} oy={900}><Thoughts f={f} /></Push>
      <Push f={f} from={8} to={13} amount={0.03} oy={900}><Year f={f} /></Push>
      <River f={f} />
      <Catch f={f} />
      <Push f={f} from={29.6} to={40.75} amount={0.06} oy={700}><Sky f={f} /></Push>
      <Push f={f} from={44} to={51.4} amount={0.025} oy={1100}><Blueprint f={f} /></Push>
      <Push f={f} from={53.2} to={55.7} amount={0.03} oy={1000}><Build f={f} /></Push>
      <Push f={f} from={55.35} to={60} amount={0.025} oy={900}><Finale f={f} /></Push>
      <Grain opacity={0.045} />
      {hasAudio() && <Audio src={staticFile('v3.wav')} />}
    </AbsoluteFill>
  );
};
