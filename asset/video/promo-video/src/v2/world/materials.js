// 着色器材质：柔光粒子（带景深光斑）、拖尾线、背景大气。
import * as THREE from 'three';

// 粒子：尺寸按世界单位给，离焦越远光斑越大、能量越摊薄（像真镜头的散景）。
const POINT_VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
uniform float uScale;
uniform float uFocus;
uniform float uAperture;
uniform float uMaxSize;
varying vec4 vColor;
varying float vSharp;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float depth = max(0.05, -mv.z);
  float base = aSize * uScale / depth;
  float coc = uAperture * abs(depth - uFocus) / depth;
  float size = min(sqrt(base * base + coc * coc), uMaxSize);
  size = max(size, 1.5);
  float spread = clamp(base / size, 0.0, 1.0);
  // 能量守恒但留点底，免得远处的小光斑完全消失
  float energy = mix(0.18, 1.0, spread * spread) ;
  vSharp = spread;
  vColor = vec4(aColor.rgb, aColor.a * energy * min(1.0, base / 1.5 + 0.35));
  gl_PointSize = size;
  gl_Position = projectionMatrix * mv;
}`;

const POINT_FRAG = /* glsl */ `
varying vec4 vColor;
varying float vSharp;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float core = exp(-r * 5.0);
  float disc = smoothstep(1.0, 0.82, r) * (0.72 + 0.28 * smoothstep(0.35, 0.95, r));
  float a = mix(disc * 0.85, core, smoothstep(0.25, 0.85, vSharp));
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}`;

export const makePointMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 1000 },
      uFocus: { value: 10 },
      uAperture: { value: 0 },
      uMaxSize: { value: 220 },
    },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });

// 拖尾线：每个粒子两个顶点（头、尾），颜色带 alpha，尾部透明。
const LINE_VERT = /* glsl */ `
attribute vec4 aColor;
varying vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const LINE_FRAG = /* glsl */ `
varying vec4 vColor;
void main() { gl_FragColor = vColor; }`;

export const makeLineMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: LINE_VERT,
    fragmentShader: LINE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

// 背景：深墨色渐变 + 拱门处的暖光 + 右上方信息流的冷光 + 极淡的星云噪声。
const BG_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;
const BG_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec2 uWarmPos;
uniform float uWarm;
uniform float uCool;
uniform float uTime;
uniform float uLift;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p *= 2.03; a *= 0.5; } return s; }
void main() {
  vec2 uv = vUv;
  vec2 asp = vec2(1.0, 1920.0 / 1080.0);
  vec3 col = mix(vec3(0.0015, 0.0015, 0.0025), vec3(0.004, 0.0042, 0.007), uv.y);
  float neb = fbm(uv * vec2(2.2, 3.6) + vec2(uTime * 0.012, -uTime * 0.008));
  neb = smoothstep(0.42, 0.95, neb);
  vec2 d = (uv - uWarmPos) * asp;
  float warm = exp(-dot(d, d) * 4.5);
  vec2 dc = (uv - vec2(0.85, 0.82)) * asp;
  float cool = exp(-dot(dc, dc) * 1.6);
  col += vec3(0.030, 0.016, 0.005) * warm * uWarm * (0.7 + 0.6 * neb);
  col += vec3(0.006, 0.011, 0.026) * cool * uCool * (0.5 + 0.9 * neb);
  col += vec3(0.003, 0.0035, 0.006) * neb * uLift;
  gl_FragColor = vec4(col, 1.0);
}`;

export const makeBackgroundMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: {
      uWarmPos: { value: new THREE.Vector2(0.5, 0.5) },
      uWarm: { value: 0 },
      uCool: { value: 0 },
      uTime: { value: 0 },
      uLift: { value: 1 },
    },
    vertexShader: BG_VERT,
    fragmentShader: BG_FRAG,
    depthWrite: false,
    depthTest: false,
  });

// 冲击波环：一个面片，片元里画一圈发光的环
const RING_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RING_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uR;
uniform float uWidth;
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float ring = exp(-pow((r - uR) / uWidth, 2.0));
  float inner = smoothstep(uR * 0.55, uR, r) * step(r, uR) * 0.03; // 只在环内缘留一圈很淡的余光，整片填充会把画面冲灰
  gl_FragColor = vec4(uColor, (ring + inner) * uAlpha);
}`;

export const makeRingMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: {
      uR: { value: 0.5 },
      uWidth: { value: 0.05 },
      uColor: { value: new THREE.Color(1, 1, 1) },
      uAlpha: { value: 0 },
    },
    vertexShader: RING_VERT,
    fragmentShader: RING_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

// 光带：每个粒子一个朝向相机的四边形（头亮尾暗、两侧柔边），比 1 像素的线更像真实的运动模糊。
const RIBBON_VERT = /* glsl */ `
attribute vec4 aColor;
attribute float aEdge;
varying vec4 vColor;
varying float vEdge;
void main() {
  vColor = aColor;
  vEdge = aEdge;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const RIBBON_FRAG = /* glsl */ `
varying vec4 vColor;
varying float vEdge;
void main() {
  float e = 1.0 - vEdge * vEdge;
  gl_FragColor = vec4(vColor.rgb, vColor.a * e * e);
}`;

export const makeRibbonMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

// 金点（念头）：中心偏白热、边缘偏橙，带菲涅尔边光，像一颗会呼吸的光球而不是一张平面圆片。
const ORB_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const ORB_FRAG = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
uniform float uI;
uniform float uTime;
void main() {
  float c = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float core = pow(c, 2.2);
  // 球心暖白 → 金，单调过渡（中间不能有 G 先降后升的一圈，压缩后会发粉）；橙色只留最外一圈细边
  vec3 hot = vec3(1.0, 0.93, 0.7);
  vec3 gold = vec3(1.0, 0.79, 0.33);
  vec3 deep = vec3(1.0, 0.6, 0.16);
  vec3 col = mix(gold, hot, smoothstep(0.2, 1.0, c));
  col = mix(deep, col, smoothstep(0.0, 0.22, c));
  // 中心最亮、往边缘渐暗（像太阳的临边昏暗），边光只留一点
  float k = uI * (0.42 + 0.5 * core) + pow(1.0 - c, 3.0) * uI * 0.06;
  vec3 rgb = col * k;
  // Bloom 用的是 SCREEN 混合：底色超过 1 的通道会被往下拉、低的（蓝）被往上抬，球上就出一圈粉。
  // 平时把球按峰值整体软压到 1 以内（保色相）；接住、相撞的闪光时再放开成 HDR。
  float peak = max(rgb.r, max(rgb.g, rgb.b));
  float cap = mix(1.0, 8.0, smoothstep(2.2, 4.5, uI));
  float knee = 0.8 * cap;
  if (peak > knee) {
    float soft = knee + (cap - knee) * (1.0 - exp(-(peak - knee) / (cap - knee)));
    rgb *= soft / peak;
  }
  gl_FragColor = vec4(rgb, 1.0);
}`;

export const makeOrbMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uI: { value: 1 }, uTime: { value: 0 } },
    vertexShader: ORB_VERT,
    fragmentShader: ORB_FRAG,
  });
