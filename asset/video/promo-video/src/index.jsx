import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { Promo } from './v1/Promo.jsx';
import { Cover } from './v1/Cover.jsx';
import { Promo2 } from './v2/Promo2.jsx';
import { Cover2 } from './v2/Cover2.jsx';
import { Promo3 } from './v3/Promo3.jsx';
import { Cover3 } from './v3/Cover3.jsx';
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

    {/* 第二支：《接住》。封面冻结片中第 384 帧的 3D 画面，所以时长要覆盖到那一帧 */}
    <Composition id="V2" component={Promo2} durationInFrames={FRAMES} fps={FPS} width={1080} height={1920} />
    <Composition id="V2-Cover-9x16" component={Cover2} durationInFrames={FRAMES} fps={FPS} width={1080} height={1920} defaultProps={{ w: 1080, h: 1920 }} />
    <Composition id="V2-Cover-3x4" component={Cover2} durationInFrames={FRAMES} fps={FPS} width={1080} height={1440} defaultProps={{ w: 1080, h: 1440 }} />
    <Composition id="V2-Cover-16x9" component={Cover2} durationInFrames={FRAMES} fps={FPS} width={1920} height={1080} defaultProps={{ w: 1920, h: 1080 }} />

    {/* 第三支：《接住》60 秒版 */}
    <Composition id="V3" component={Promo3} durationInFrames={3600} fps={FPS} width={1080} height={1920} />
    <Composition id="V3-Cover-9x16" component={Cover3} durationInFrames={1} fps={FPS} width={1080} height={1920} defaultProps={{ w: 1080, h: 1920 }} />
    <Composition id="V3-Cover-3x4" component={Cover3} durationInFrames={1} fps={FPS} width={1080} height={1440} defaultProps={{ w: 1080, h: 1440 }} />
    <Composition id="V3-Cover-16x9" component={Cover3} durationInFrames={1} fps={FPS} width={1920} height={1080} defaultProps={{ w: 1920, h: 1080 }} />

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
