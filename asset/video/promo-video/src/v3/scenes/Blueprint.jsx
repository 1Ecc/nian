// 44–51 秒：按下「先聊两句」，整屏铺成晒图蓝的蓝图纸。两句对话，再用工程线画出
// 核心做法 / 成立标准 / 止损线；就这么定 → 已定稿 → 一键复制指令 → 已复制开工指令。
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { BLUEPRINT } from '../copy.js';
import { ARCH_PATH } from '../../shared/brand.jsx';
import { CHAT_BTN, T_TAP } from './Sky.jsx';
import { W, H, FONT, INK, abs, Reveal, ramp, win, clamp, smooth, expOut, expIn, cubicInOut, hash, mix } from '../lib.jsx';

const T_OPEN0 = T_TAP + 0.22;
const T_OPEN1 = 44.0;
const T_ME = 44.8; // 89.6 拍
const T_NIAN = 45.6; // 91.2 拍
const T_FRAME = 45.0;
const T_ROWS = [46.6, 47.3, 48.0]; // 93.2 / 94.6 / 96 拍
const T_CTA = 48.8; // 97.6 拍
const T_SEAL = 49.2; // 98.4 拍
const T_COPY = 49.8; // 99.6 拍
const T_COPIED = 50.2; // 100.4 拍
export const T_BP_OUT = 51.4;

const LINE = 'rgba(235,244,255,0.92)';
const LINE_DIM = 'rgba(220,235,255,0.5)';
const MONO = '"SF Mono", ui-monospace, Menlo, monospace';

// 画线：p 0→1
const Draw = ({ d, p, w = 2.2, color = LINE, dash }) =>
  p <= 0 ? null : (
    <path d={d} pathLength={1} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash ? undefined : '1 1'} strokeDashoffset={dash ? undefined : 1 - clamp(p)} style={dash ? { strokeDasharray: dash, opacity: clamp(p * 3) } : undefined} />
  );

const SHEET = { x: 60, y: 600, w: W - 120, h: 1020 };

const Paper = ({ t }) => {
  const g = expOut(ramp(t, T_OPEN1 - 0.3, T_OPEN1 + 0.6));
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 120% 90% at 50% 40%, #16508f 0%, #0f3f78 45%, #0a2d58 100%)' }} />
      {/* 纸纹 */}
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: 0.22, mixBlendMode: 'overlay' }}>
        <filter id="paperNoise">
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="7" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width={W} height={H} filter="url(#paperNoise)" />
      </svg>
      {/* 网格 */}
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: g, transform: `scale(${1.04 - 0.04 * g})` }}>
        {Array.from({ length: 37 }, (_, i) => (
          <line key={`v${i}`} x1={i * 30} y1={0} x2={i * 30} y2={H} stroke="rgba(220,235,255,1)" strokeOpacity={i % 5 === 0 ? 0.13 : 0.05} strokeWidth={1} />
        ))}
        {Array.from({ length: 65 }, (_, i) => (
          <line key={`h${i}`} x1={0} y1={i * 30} x2={W} y2={i * 30} stroke="rgba(220,235,255,1)" strokeOpacity={i % 5 === 0 ? 0.13 : 0.05} strokeWidth={1} />
        ))}
      </svg>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 80% 70% at 50% 45%, rgba(0,0,0,0) 55%, rgba(2,10,25,0.55) 100%)' }} />
    </AbsoluteFill>
  );
};

const Bubble = ({ t, at, who, text }) => {
  const p = expOut(ramp(t, at, at + 0.45));
  if (p <= 0) return null;
  const me = who === 'me';
  return (
    <div style={abs({ top: me ? 300 : 430, ...(me ? { right: 70 } : { left: 70 }), display: 'flex', alignItems: 'center', gap: 18, flexDirection: me ? 'row-reverse' : 'row', opacity: p, transform: `translateY(${(1 - p) * 24}px)` })}>
      {!me && (
        <div style={{ width: 76, height: 76, borderRadius: 38, border: `2px solid ${LINE}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width={50} height={50} viewBox="0 0 48 48">
            <path d={ARCH_PATH} fill="none" stroke={LINE} strokeWidth={2.4} />
            <circle cx="24" cy="32" r="4" fill={INK.goldHot} />
          </svg>
        </div>
      )}
      <div style={{ padding: '22px 34px', borderRadius: 34, border: `2px solid ${me ? LINE_DIM : LINE}`, background: me ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)', fontFamily: FONT.sans, fontWeight: 500, fontSize: 42, color: '#F4F8FF', whiteSpace: 'nowrap' }}>
        {text}
      </div>
    </div>
  );
};

// 小草图：一台手机、一个大按钮、声波
const Sketch = ({ t }) => {
  const p = (a, b) => ramp(t, a, b);
  const ox = 150;
  const oy = 1272;
  return (
    <g>
      <Draw d={`M${ox} ${oy + 30} q0 -30 30 -30 h120 q30 0 30 30 v200 q0 30 -30 30 h-120 q-30 0 -30 -30 Z`} p={p(46.9, 47.6)} w={2.4} />
      <Draw d={`M${ox + 90} ${oy + 110} m-48 0 a48 48 0 1 0 96 0 a48 48 0 1 0 -96 0`} p={p(47.3, 47.8)} w={2.4} color="#FFD58A" />
      <Draw d={`M${ox + 250} ${oy + 90} q22 30 0 60`} p={p(47.6, 47.9)} />
      <Draw d={`M${ox + 280} ${oy + 70} q38 50 0 100`} p={p(47.7, 48.0)} />
      <Draw d={`M${ox + 310} ${oy + 50} q54 70 0 140`} p={p(47.8, 48.1)} />
      {/* 尺寸线：一个周末 */}
      <Draw d={`M${ox} ${oy + 262} h560 M${ox} ${oy + 250} v24 M${ox + 560} ${oy + 250} v24`} p={p(47.9, 48.5)} w={1.6} color={LINE_DIM} />
      {/* 手机里写的字 */}
      <text x={ox + 90} y={oy + 118} textAnchor="middle" fontFamily={FONT.sans} fontSize={22} fill="#FFD58A" opacity={p(47.7, 48)}>吃药</text>
      <text x={ox + 430} y={oy + 110} fontFamily={FONT.sans} fontSize={30} fill={LINE} opacity={p(47.9, 48.2)}>离线 · 家乡话</text>
      <text x={ox + 430} y={oy + 160} fontFamily={MONO} fontSize={24} fill={LINE_DIM} opacity={p(48, 48.3)}>TTS on-device</text>
      <text x={ox + 280} y={oy + 302} textAnchor="middle" fontFamily={FONT.sans} fontSize={26} fill={LINE_DIM} opacity={p(48.2, 48.5)}>一个周末</text>
    </g>
  );
};

const Sheet = ({ t }) => {
  const f = ramp(t, T_FRAME, T_FRAME + 0.7);
  const { x, y, w, h } = SHEET;
  const seal = t >= T_SEAL ? clamp((t - T_SEAL) / 0.12) : 0;
  return (
    <>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, filter: 'drop-shadow(0 0 6px rgba(200,225,255,0.35))' }}>
        <Draw d={`M${x} ${y} h${w} v${h} h${-w} Z`} p={f} w={2.6} />
        <Draw d={`M${x + 16} ${y + 16} h${w - 32} v${h - 32} h${-(w - 32)} Z`} p={ramp(t, T_FRAME + 0.15, T_FRAME + 0.8)} w={1} color={LINE_DIM} />
        {/* 角标 */}
        {[[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([cx, cy], i) => (
          <Draw key={i} d={`M${cx - 26} ${cy} h52 M${cx} ${cy - 26} v52`} p={ramp(t, T_FRAME + 0.3, T_FRAME + 0.6)} w={1.4} color={LINE_DIM} />
        ))}
        {/* 标题下的线 */}
        <Draw d={`M${x + 50} ${y + 150} h${w - 100}`} p={ramp(t, T_FRAME + 0.3, T_FRAME + 0.8)} w={1.6} />
        {/* 三行：引线 + 分隔 */}
        {T_ROWS.map((r0, i) => {
          const ry = y + 230 + i * 150;
          return (
            <g key={i}>
              <Draw d={`M${x + 50} ${ry + 110} h${w - 100}`} p={ramp(t, r0, r0 + 0.5)} w={1} color={LINE_DIM} />
              <Draw d={`M${x + 50} ${ry + 8} l14 0`} p={ramp(t, r0, r0 + 0.15)} w={3} color="#FFD58A" />
            </g>
          );
        })}
        <Sketch t={t} />
      </svg>
      {/* 标题与编号 */}
      <div style={abs({ left: x + 50, top: y + 50, fontFamily: FONT.serif, fontWeight: 700, fontSize: 58, color: '#F6FAFF', opacity: ramp(t, T_FRAME + 0.2, T_FRAME + 0.6) })}>
        <Reveal text={BLUEPRINT.sheet} t={t} at={T_FRAME + 0.2} stagger={0.03} dur={0.4} />
      </div>
      <div style={abs({ right: x + 50, top: y + h - 56, fontFamily: MONO, fontSize: 22, letterSpacing: '0.12em', color: LINE_DIM, opacity: ramp(t, T_FRAME + 0.4, T_FRAME + 0.8) })}>{BLUEPRINT.sheetNo}</div>
      {/* 三行 */}
      {BLUEPRINT.rows.map((row, i) => {
        const r0 = T_ROWS[i];
        const ry = y + 230 + i * 150;
        return (
          <div key={i} style={abs({ left: x + 82, top: ry - 12 })}>
            <div style={{ fontFamily: FONT.sans, fontSize: 28, letterSpacing: '0.3em', color: '#FFD58A', opacity: ramp(t, r0, r0 + 0.25) }}>{row.k}</div>
            <div style={{ marginTop: 10, fontFamily: FONT.serif, fontWeight: 600, fontSize: 50, color: '#F6FAFF' }}>
              <Reveal text={row.v} t={t} at={r0 + 0.08} stagger={0.03} dur={0.35} />
            </div>
          </div>
        );
      })}
      {/* 已定稿：朱红印 */}
      {seal > 0 && (
        <div
          style={abs({
            right: x + 50,
            top: y + 36,
            transform: `rotate(-10deg) scale(${1 + (1 - expOut(seal)) * 1.3})`,
            opacity: 0.95 * seal,
            border: '5px solid #E2553F',
            borderRadius: 16,
            padding: '10px 22px',
            color: '#E2553F',
            fontFamily: FONT.serif,
            fontWeight: 900,
            fontSize: 54,
            letterSpacing: '0.1em',
            boxShadow: `0 0 ${30 * Math.exp(-(t - T_SEAL) * 5)}px #E2553F`,
            background: 'rgba(226,85,63,0.08)',
          })}
        >
          {BLUEPRINT.fixed}
        </div>
      )}
    </>
  );
};

const Buttons = ({ t }) => {
  const a = expOut(ramp(t, T_CTA - 0.6, T_CTA - 0.2));
  if (a <= 0) return null;
  const phase2 = t >= T_SEAL + 0.1;
  const pressAt = phase2 ? T_COPY : T_CTA;
  const press = t >= pressAt ? Math.exp(-(t - pressAt) * 8) : 0;
  const swap = phase2 ? expOut(ramp(t, T_SEAL + 0.1, T_SEAL + 0.45)) : 1;
  const label = phase2 ? BLUEPRINT.copy : BLUEPRINT.cta;
  const copied = t >= T_COPIED;
  const cp = copied ? expOut(ramp(t, T_COPIED, T_COPIED + 0.4)) : 0;
  return (
    <>
      <div
        style={abs({
          left: 190,
          right: 190,
          top: 1672,
          height: 110,
          borderRadius: 55,
          background: copied ? 'rgba(255,213,138,0.18)' : '#FFD58A',
          border: copied ? '2px solid #FFD58A' : 'none',
          color: copied ? '#FFD58A' : '#1b2a44',
          fontFamily: FONT.sans,
          fontWeight: 700,
          fontSize: 42,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          opacity: a,
          transform: `translateY(${(1 - a) * 30}px) scale(${(1 - 0.06 * press) * (0.92 + 0.08 * swap)})`,
          boxShadow: `0 16px 40px rgba(0,0,0,0.3), 0 0 ${40 + 60 * press}px rgba(255,213,138,${0.3 + 0.5 * press})`,
        })}
      >
        {copied ? `✓ ${BLUEPRINT.copied}` : label}
      </div>
    </>
  );
};

export const Blueprint = ({ f }) => {
  const t = f / 60;
  if (t < T_OPEN0 || t >= T_BP_OUT) return null;
  // 从「先聊两句」按钮那一点圆形展开
  const R = 2300 * expIn(ramp(t, T_OPEN0, T_OPEN1)) + 40 * ramp(t, T_OPEN0, T_OPEN0 + 0.1);
  const out = smooth((t - T_BP_OUT + 0.6) / 0.6);
  return (
    <AbsoluteFill style={{ clipPath: t < T_OPEN1 ? `circle(${R}px at ${CHAT_BTN.x}px ${CHAT_BTN.y}px)` : undefined, filter: out > 0 ? `blur(${out * 10}px) brightness(${1 - out * 0.5})` : undefined }}>
      <Paper t={t} />
      <div style={abs({ left: 0, right: 0, top: 130, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 700, fontSize: 78, letterSpacing: '0.04em', color: '#F6FAFF', textShadow: '0 4px 24px rgba(0,10,30,0.5)' })}>
        <Reveal text={BLUEPRINT.title} t={t} at={T_OPEN1 + 0.05} stagger={0.045} dur={0.45} accent={BLUEPRINT.titleAccent} accentColor="#FFD58A" />
      </div>
      <Bubble t={t} at={T_ME} who="me" text={BLUEPRINT.chat[0].text} />
      <Bubble t={t} at={T_NIAN} who="nian" text={BLUEPRINT.chat[1].text} />
      <Sheet t={t} />
      <Buttons t={t} />
    </AbsoluteFill>
  );
};
