import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, getStaticFiles, useCurrentFrame } from 'remotion';
import { SECTIONS, b, FRAMES_PER_BEAT, sectionAt } from './timeline.js';
import { hit } from '../shared/lib/anim.js';
import { C } from '../shared/theme.js';
import { Grain } from '../shared/lib/fx.jsx';
import { InkDefs } from '../shared/components/Paper.jsx';
import { BlurDefs, Hook, Slams, Break, Logo } from './scenes/Act1.jsx';
import { Funnel, Cards, Stamps } from './scenes/Act2.jsx';
import { Wait, Forge, Launch, Climax, End } from './scenes/Act3.jsx';

// 段落 id → 画面。wait + wake 合成一个镜头，forge / launch 各一个。
const SCENES = [
  { id: 'hook', C: Hook },
  { id: 'slams', C: Slams },
  { id: 'break', C: Break },
  { id: 'logo', C: Logo },
  { id: 'funnel', C: Funnel },
  { id: 'cards', C: Cards },
  { id: 'stamps', C: Stamps },
  { id: 'wait', to: 'wake', C: Wait },
  { id: 'forge', C: Forge },
  { id: 'launch', C: Launch },
  { id: 'climax', C: Climax },
  { id: 'end', C: End },
];

const span = (id, toId) => {
  const s = SECTIONS.find((x) => x.id === id);
  const e = SECTIONS.find((x) => x.id === (toId || id));
  return { from: b(s.from), dur: b(e.to) - b(s.from) };
};

const hasAudio = () => getStaticFiles().some((f) => f.name === 'v1.wav');

// 高能段每拍轻微弹一下（跟底鼓），让画面「踩在拍子上」
const GROOVE = new Set(['funnel', 'cards', 'stamps', 'forge', 'launch', 'climax']);

export const Promo = () => {
  const f = useCurrentFrame();
  const sec = sectionAt(f / FRAMES_PER_BEAT);
  const bounce = sec && GROOVE.has(sec.id) ? hit(f % FRAMES_PER_BEAT, 0, 9) : 0;
  return (
  <AbsoluteFill style={{ background: C.bg }}>
    <InkDefs />
    <BlurDefs />
    <AbsoluteFill style={{ transform: `scale(${1 + 0.014 * bounce})` }}>
    {SCENES.map(({ id, to, C: Scene }) => {
      const { from, dur } = span(id, to);
      return (
        <Sequence key={id} from={from} durationInFrames={dur} name={id}>
          <Scene />
        </Sequence>
      );
    })}
    </AbsoluteFill>
    <Grain opacity={0.06} />
    {hasAudio() && <Audio src={staticFile('v1.wav')} />}
  </AbsoluteFill>
  );
};
