// 后期链：直接用 postprocessing 库同步建好（@react-three/postprocessing 在 useEffect 里才挂 pass，
// Remotion 渲第一帧时还没挂上，静帧会是空的）。Bloom → 色散 → Khronos Neutral 色调映射（比 AgX / ACES 更保色相，金色不会被冲白）。
import { useLayoutEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, ChromaticAberrationEffect,
  ToneMappingEffect, ToneMappingMode,
} from 'postprocessing';

export const Post = ({ width, height, bloom = {}, chroma = 0 }) => {
  const { gl, scene, camera } = useThree();
  const chain = useMemo(() => {
    const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
    composer.addPass(new RenderPass(scene, camera));
    const bloomFx = new BloomEffect({ mipmapBlur: true, intensity: 1.15, luminanceThreshold: 0.62, luminanceSmoothing: 0.25, radius: 0.78 });
    const caFx = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.0007, 0.0004), radialModulation: true, modulationOffset: 0.25 });
    const tmFx = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
    composer.addPass(new EffectPass(camera, bloomFx));
    const last = new EffectPass(camera, caFx, tmFx);
    last.renderToScreen = true;
    composer.addPass(last);
    composer.setSize(width, height);
    return { composer, bloomFx, caFx };
  }, [gl, scene, camera, width, height]);
  useLayoutEffect(() => {
    if (bloom.intensity !== undefined) chain.bloomFx.intensity = bloom.intensity;
    if (bloom.threshold !== undefined) chain.bloomFx.luminanceMaterial.threshold = bloom.threshold;
    chain.caFx.offset.set(chroma, chroma * 0.6);
  });
  useFrame(() => {
    chain.composer.render();
  }, 1);
  return null;
};
