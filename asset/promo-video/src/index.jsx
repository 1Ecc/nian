import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { Promo } from './v1/Promo.jsx';
import { Cover } from './v1/Cover.jsx';
import { Sheet, sheetSize } from './Sheet.jsx';

const FPS = 60;
const FRAMES = 1800; // 两支片子都是 30 秒

const Root = () => (
  <>
    {/* 第一支：《别刷了》 */}
    <Composition id="V1" component={Promo} durationInFrames={FRAMES} fps={FPS} width={1080} height={1920} />
    <Composition id="V1-Cover-9x16" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1920} defaultProps={{ w: 1080, h: 1920 }} />
    <Composition id="V1-Cover-3x4" component={Cover} durationInFrames={1} fps={FPS} width={1080} height={1440} defaultProps={{ w: 1080, h: 1440 }} />
    <Composition id="V1-Cover-16x9" component={Cover} durationInFrames={1} fps={FPS} width={1920} height={1080} defaultProps={{ w: 1920, h: 1080 }} />

    {/* 复核用联系表 */}
    <Composition
      id="Sheet"
      component={Sheet}
      durationInFrames={FRAMES}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={{ video: 'v1', frames: [0, 600, 1200, 1799], cols: 4, scale: 0.3 }}
      calculateMetadata={({ props }) => sheetSize(props)}
    />
  </>
);

registerRoot(Root);
