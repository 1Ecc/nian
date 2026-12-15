// 3D 世界：一个 ThreeCanvas，里面是背景大气、各粒子系统、拱门实体、金点、冲击波，
// 最后过 Bloom + 色散 + 色调映射。相机完全由 camera.js 的 camAt(帧) 决定。
import React, { useLayoutEffect, useMemo } from 'react';
import { useCurrentFrame } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import { Post } from './Post.jsx';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { camAt, applyCam, projector, W, H, DOT } from './camera.js';
import { makePointMaterial, makeRibbonMaterial, makeBackgroundMaterial, makeRingMaterial, makeOrbMaterial } from './materials.js';
import * as S from './systems.js';
import { ARCH, INPUT, unproject } from './layout.js';
import { IDEA } from '../copy.js';
import { clamp, mix, smooth } from './math.js';

const pxPerUnit = (fov) => H / (2 * Math.tan((fov * Math.PI) / 360));

// ---------- 相机 ----------
const Rig = () => {
  const frame = useCurrentFrame();
  const { camera } = useThree();
  useLayoutEffect(() => {
    applyCam(camera, camAt(frame));
  }, [frame, camera]);
  return null;
};

// ---------- 通用粒子云 ----------
const useBuffers = (count, perVertex = 1) =>
  useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3 * perVertex);
    const col = new Float32Array(count * 4 * perVertex);
    const size = new Float32Array(count * perVertex);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    return { g, o: { pos, col, size } };
  }, [count, perVertex]);

const markDirty = (g) => {
  g.attributes.position.needsUpdate = true;
  g.attributes.aColor.needsUpdate = true;
  g.attributes.aSize.needsUpdate = true;
};

const Cloud = ({ count, compute, order = 0 }) => {
  const frame = useCurrentFrame();
  const { g, o } = useBuffers(count);
  const mat = useMemo(() => makePointMaterial(), []);
  useLayoutEffect(() => {
    const c = camAt(frame);
    mat.uniforms.uScale.value = pxPerUnit(c.fov);
    mat.uniforms.uFocus.value = c.focus;
    mat.uniforms.uAperture.value = c.aperture;
    const n = compute(frame, o);
    g.setDrawRange(0, n);
    markDirty(g);
  }, [frame, g, o, mat, compute]);
  return <points geometry={g} material={mat} frustumCulled={false} renderOrder={order} />;
};

// 光带：compute(帧, emit) 每调用一次 emit 生成一条朝向相机的四边形
const Ribbons = ({ count, compute, order = 0 }) => {
  const frame = useCurrentFrame();
  const { g, buf } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 4 * 3);
    const col = new Float32Array(count * 4 * 4);
    const edge = new Float32Array(count * 4);
    const idx = new Uint32Array(count * 6);
    for (let i = 0; i < count; i++) {
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
      edge.set([-1, 1, -1, 1], i * 4);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    return { g: geo, buf: { pos, col } };
  }, [count]);
  const mat = useMemo(() => makeRibbonMaterial(), []);
  useLayoutEffect(() => {
    const cam = camAt(frame).pos;
    const { pos, col } = buf;
    let n = 0;
    const emit = (hx, hy, hz, tx, ty, tz, w, r, gg, b, a) => {
      if (n >= count) return;
      const dx = tx - hx;
      const dy = ty - hy;
      const dz = tz - hz;
      const vx = hx - cam[0];
      const vy = hy - cam[1];
      const vz = hz - cam[2];
      let sx = dy * vz - dz * vy;
      let sy = dz * vx - dx * vz;
      let sz = dx * vy - dy * vx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx = (sx / sl) * w * 0.5;
      sy = (sy / sl) * w * 0.5;
      sz = (sz / sl) * w * 0.5;
      const p = n * 12;
      pos[p] = hx - sx; pos[p + 1] = hy - sy; pos[p + 2] = hz - sz;
      pos[p + 3] = hx + sx; pos[p + 4] = hy + sy; pos[p + 5] = hz + sz;
      pos[p + 6] = tx - sx; pos[p + 7] = ty - sy; pos[p + 8] = tz - sz;
      pos[p + 9] = tx + sx; pos[p + 10] = ty + sy; pos[p + 11] = tz + sz;
      const c = n * 16;
      col[c] = r; col[c + 1] = gg; col[c + 2] = b; col[c + 3] = a;
      col[c + 4] = r; col[c + 5] = gg; col[c + 6] = b; col[c + 7] = a;
      col[c + 8] = r; col[c + 9] = gg; col[c + 10] = b; col[c + 11] = 0;
      col[c + 12] = r; col[c + 13] = gg; col[c + 14] = b; col[c + 15] = 0;
      n++;
    };
    compute(frame, emit);
    g.setDrawRange(0, n * 6);
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
  }, [frame, g, buf, count, compute]);
  return <mesh geometry={g} material={mat} frustumCulled={false} renderOrder={order} />;
};

// ---------- 背景大气 ----------
const Atmosphere = () => {
  const frame = useCurrentFrame();
  const mat = useMemo(() => makeBackgroundMaterial(), []);
  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useLayoutEffect(() => {
    const beat = frame / 30;
    const proj = projector(frame);
    const a = proj([0, 1.2, 0]);
    mat.uniforms.uWarmPos.value.set(a.x / W, 1 - a.y / H);
    let warm = beat < 7.5 ? 0.5 + 0.5 * smooth((beat - 0.2) / 3) : beat < 11 ? 0 : smooth((beat - 11.5) / 1.2);
    if (beat >= 36) warm = 1.3 + 1.6 * Math.exp(-(beat - 36) * 2.6);
    if (beat >= 52) warm = 1.6;
    if (beat >= 7.45 && beat < 7.55) warm = 0;
    const cool = beat < 3.6 ? 0 : beat < 7.5 ? smooth((beat - 3.6) / 0.6) : beat < 14 ? 0 : beat < 52 ? smooth((beat - 14) / 3) * (beat > 40 ? 0.5 : 1) : 0;
    mat.uniforms.uWarm.value = warm;
    mat.uniforms.uCool.value = cool;
    mat.uniforms.uLift.value = beat >= 7.5 && beat < 11 ? 0.2 : 1;
    mat.uniforms.uTime.value = frame / 60;
  }, [frame, mat]);
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={-1000} />;
};

// ---------- 拱门实体 + 金点 ----------
const archGeometry = () => {
  const s = new THREE.Shape();
  const { cy, r0, r1, depth } = ARCH;
  s.moveTo(-r1, 0);
  s.lineTo(-r1, cy);
  s.absarc(0, cy, r1, Math.PI, 0, true);
  s.lineTo(r1, 0);
  s.lineTo(r0, 0);
  s.lineTo(r0, cy);
  s.absarc(0, cy, r0, 0, Math.PI, false);
  s.lineTo(-r0, 0);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 6,
    curveSegments: 96,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
};

const Environment = () => {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.22;
    return () => {
      env.dispose();
      pm.dispose();
    };
  }, [gl, scene]);
  return null;
};

// 拱门正面不是一块平的灰米色：左上迎光略亮、右下略暗偏暖（约 15% 的明暗差）
const shadeArch = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vArchPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArchPos = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vArchPos;')
    .replace(
      'vec4 diffuseColor = vec4( diffuse, opacity );',
      `vec4 diffuseColor = vec4( diffuse, opacity );
      {
        float gx = clamp((vArchPos.x + ${(ARCH.r1 + 0.05).toFixed(2)}) / ${(2 * ARCH.r1 + 0.1).toFixed(2)}, 0.0, 1.0);
        float gy = clamp(1.0 - vArchPos.y / ${(ARCH.cy + ARCH.r1 + 0.05).toFixed(2)}, 0.0, 1.0);
        float g = smoothstep(0.0, 1.0, (gx + gy) * 0.5); // 0 = 左上，1 = 右下
        diffuseColor.rgb *= mix(vec3(1.13, 1.12, 1.1), vec3(0.87, 0.84, 0.79), g); // 漫反射差 ~25%，叠上环境反射后看起来约 15%
      }`
    );
};

const Arch = ({ P0 }) => {
  const frame = useCurrentFrame();
  const beat = frame / 30;
  const geo = useMemo(() => archGeometry(), []);
  const mat = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#D8D3C9'),
      roughness: 0.46,
      metalness: 0,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
      sheen: 0.4,
      sheenColor: new THREE.Color('#ffe7c2'),
      transparent: true,
    });
    m.onBeforeCompile = shadeArch;
    return m;
  }, []);
  const dotMat = useMemo(() => makeOrbMaterial(), []);
  const hero = S.heroAt(frame, P0);
  // 拱门在接住的那一刻（12 拍）由粒子凝成实体
  const solid = beat < 11.9 ? 0 : smooth((beat - 11.9) / 0.35);
  // 40–52 拍蓝图与开工时拱门退场，把画面让给界面；52.6 拍随星系回来
  // （晚于 52 拍：拉远时拱门会往上滑，正好穿过重新亮起的「这个，我也能做。」，等那句话退了再出来）
  const presence = beat < 52 ? 1 - smooth((beat - 39.4) / 1.2) : smooth((beat - 52.6) / 0.45);
  const op = solid * presence;
  mat.opacity = op;
  mat.visible = op > 0.001;
  // 半透明时不写深度：否则刚开始凝固的拱门会挡住同位置的金色粒子，出现一帧暗褐色断层
  mat.depthWrite = op > 0.95;
  // 凝成瞬间的自发光，随后退去
  const glow = beat >= 11.9 ? Math.exp(-Math.max(0, beat - 12) * 4.5) * 0.6 : 0;
  mat.emissive = new THREE.Color(1, 0.75, 0.45);
  mat.emissiveIntensity = glow;
  const dotI = hero ? hero.I : 0;
  dotMat.uniforms.uI.value = Math.min(1.0 + dotI * 0.14, 5.5);
  // 金点照亮拱门内侧
  // 封顶：36 拍相撞时别把整座拱门照成白板；衰减更快，只照亮离金点近的一圈内沿
  const lightI = hero && beat >= 11.9 ? clamp(dotI, 0, 7) * 4 : 0;
  return (
    <group>
      <mesh geometry={geo} material={mat} renderOrder={1} />
      {hero && (
        <mesh position={hero.p} material={dotMat} renderOrder={2}>
          <sphereGeometry args={[hero.r, 48, 32]} />
        </mesh>
      )}
      <pointLight position={[DOT[0], DOT[1], DOT[2] + 0.35]} color={new THREE.Color(1, 0.76, 0.42)} intensity={lightI} distance={4} decay={2} />
      <directionalLight position={[-5, 7, 4]} intensity={0.55 * op} color={new THREE.Color('#fff1de')} />
      <directionalLight position={[6, 3, -5]} intensity={0.5 * op} color={new THREE.Color('#9db4ee')} />
    </group>
  );
};

// ---------- 冲击波环（12 拍接住、36 拍相撞） ----------
const Ring = ({ at, color, speed, maxR, width, alpha, decay = 2.2 }) => {
  const frame = useCurrentFrame();
  const mat = useMemo(() => makeRingMaterial(), []);
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const { camera } = useThree();
  const beat = frame / 30;
  const dt = (beat - at) * 0.5;
  const on = dt >= 0 && dt < 2.5;
  useLayoutEffect(() => {
    mat.uniforms.uR.value = 0.92;
    mat.uniforms.uWidth.value = width;
    mat.uniforms.uColor.value.setRGB(color[0], color[1], color[2]);
    mat.uniforms.uAlpha.value = on ? alpha * Math.exp(-dt * decay) : 0;
  }, [frame, mat, on, dt, alpha, width, color, decay]);
  const R = on ? 0.2 + maxR * (1 - Math.exp(-speed * dt)) : 0.01;
  return (
    <mesh geometry={geo} material={mat} position={DOT} scale={[R * 2, R * 2, 1]} quaternion={camera.quaternion} visible={on} frustumCulled={false} renderOrder={3} />
  );
};

// ---------- 输入框文字采样（在浏览器里用 canvas 画字取像素） ----------
const sampleText = () => {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = 200;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.font = INPUT.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(IDEA, W / 2, 100);
  const data = ctx.getImageData(0, 0, W, 200).data;
  const hits = [];
  for (let y = 0; y < 200; y += 2) {
    for (let x = 0; x < W; x += 2) {
      if (data[(y * W + x) * 4 + 3] > 120) hits.push([x, y]);
    }
  }
  const step = Math.max(1, hits.length / S.TEXT_MAX);
  const out = [];
  for (let i = 0; i < hits.length && out.length < S.TEXT_MAX; i += step) {
    const [x, y] = hits[Math.floor(i)];
    out.push(unproject(330, x, INPUT.y - 100 + y, INPUT.plane));
  }
  return out;
};

// ---------- 后期：Bloom / 色散随冲击变化 ----------
const PostFx = () => {
  const frame = useCurrentFrame();
  const beat = frame / 30;
  const hitAt = (b0, len) => (beat >= b0 ? Math.exp(-(beat - b0) / len) : 0);
  const chroma = 0.0007 + 0.006 * Math.max(hitAt(4, 0.5), hitAt(12, 0.4) * 0.6, hitAt(36, 0.6), hitAt(52, 0.4) * 0.5, hitAt(56, 0.4) * 0.5);
  return <Post width={W} height={H} chroma={chroma} />;
};

const Scene = () => {
  const P0 = useMemo(() => unproject(330, W / 2, INPUT.y, INPUT.plane), []);
  const samples = useMemo(() => (typeof document === 'undefined' ? null : sampleText()), []);
  const text = useMemo(() => (f, o) => S.textSwarm(f, o, samples, P0), [samples, P0]);
  const glow = useMemo(() => (f, o) => S.heroGlow(f, o, P0), [P0]);
  return (
    <>
      <Rig />
      <Environment />
      <Atmosphere />
      <Cloud count={S.GALAXY_COUNT} compute={S.galaxy} />
      <Cloud count={S.RIVER_COUNT} compute={S.river} />
      <Cloud count={S.MOTE_COUNT} compute={S.motes} />
      <Ribbons count={S.STORM_COUNT} compute={S.storm} />
      <Cloud count={S.STORM_BITS} compute={S.stormBits} />
      <Ribbons count={S.RIVER_STREAKS} compute={S.riverStreaks} />
      <Cloud count={S.HOOK_COUNT} compute={S.hookSparks} order={5} />
      <Cloud count={S.RELIGHT_COUNT} compute={S.relight} order={5} />
      <Arch P0={P0} />
      <Cloud count={S.ARCH_SWARM} compute={S.archSwarm} order={6} />
      <Cloud count={S.TEXT_MAX} compute={text} order={7} />
      <Cloud count={S.COMET_COUNT} compute={S.comet} order={8} />
      <Cloud count={S.BURST_COUNT} compute={S.burst} order={9} />
      <Cloud count={S.HERO_COUNT} compute={glow} order={10} />
      <Ring at={12} color={[1.6, 1.0, 0.45]} speed={3} maxR={2.6} width={0.035} alpha={1.0} decay={4} />
      <Ring at={36} color={[2.2, 2.4, 2.8]} speed={4} maxR={7} width={0.025} alpha={1.2} />
      <PostFx />
    </>
  );
};

export const World = () => (
  <ThreeCanvas
    width={W}
    height={H}
    style={{ position: 'absolute', inset: 0 }}
    gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
    dpr={1}
    flat
    camera={{ fov: 34, near: 0.05, far: 400, position: [0, 1.6, 9.5] }}
  >
    <Scene />
  </ThreeCanvas>
);
