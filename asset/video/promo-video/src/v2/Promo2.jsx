import React from 'react';
import { AbsoluteFill, Audio, staticFile, getStaticFiles, useCurrentFrame } from 'remotion';
import { World } from './world/World.jsx';
import { Overlay } from './overlay/Overlay.jsx';
import { Grain } from '../shared/lib/fx.jsx';

const hasAudio = () => getStaticFiles().some((f) => f.name === 'v2.wav');

export const Promo2 = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#020203' }}>
      <World />
      <Overlay f={f} />
      <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(ellipse 85% 65% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)' }} />
      <Grain opacity={0.05} />
      {hasAudio() && <Audio src={staticFile('v2.wav')} />}
    </AbsoluteFill>
  );
};
