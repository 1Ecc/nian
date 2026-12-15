// 30–37 秒：「再等等」那颗金点升上天成了北极星，星轨一圈圈转，从第 1 天数到第 43 天；地平线上一块虚线积木：还缺一块。
// 37–44 秒：流星带着「方言语音模型开源了，手机离线能跑」撞上北极星，积木补齐（DROP）；
//           手机升起，「今日」最上面是叫醒卡，手指按下「先聊两句」。
import React, { useCallback } from 'react';
import { AbsoluteFill } from 'remotion';
import { NURTURE, WAKE, DAILY } from '../copy.js';
import { dayBeat } from '../timeline.js';
import { WAIT_DOT } from './River.jsx';
import {
  W, H, FONT, INK, abs, Canvas, glowSprite, blit, Reveal, ramp, win, clamp, smooth, expOut, expIn, cubicInOut, hash, hashS, mix,
} from '../lib.jsx';

export const T_SKY = 29.6;
const T_RISE0 = 29.8;
const T_RISE1 = 31.0;
const T_DAY0 = dayBeat(1) / 2; // 第 1 天
const T_DAY43 = dayBeat(43) / 2;
const T_MISSING = 32.0;
export const T_METEOR = 37.0; // 74 拍
export const T_HIT = 40.0; // 80 拍
const T_PHONE = 40.75; // 81.5 拍
const T_WAKECARD = 41.25; // 82.5 拍
export const T_TAP = 43.0; // 86 拍
export const T_SKY_OUT = 44.4;

const POLE = { x: 540, y: 700 };
const HILL_Y = 1480;
const M0 = { x: 1200, y: -120 };

// 第几天（连续值，用来转星轨）
const dayAt = (t) => {
  if (t < T_DAY0) return 0;
  const x = clamp((t - 31) / 4.5);
  return clamp(43 * Math.pow(x, 1 / 0.55), 1, 43) + Math.max(0, t - T_DAY43) * 1.2;
};
const dayInt = (t) => {
  let k = 0;
  for (let i = 1; i <= 43; i++) if (dayBeat(i) / 2 <= t) k = i;
  return k;
};

// 流星头的位置
const meteorU = (t) => {
  if (t < T_METEOR) return -1;
  if (t < 39.55) return 0.5 * expOut(ramp(t, T_METEOR, 39.55)) ;
  return mix(0.5, 1, expIn(ramp(t, 39.55, T_HIT)));
};
const meteorAt = (u) => ({ x: mix(M0.x, POLE.x, u) + Math.sin(u * Math.PI) * -60, y: mix(M0.y, POLE.y, u) });

// 「先聊两句」按钮的位置（交给蓝图转场）
export const PHONE = { x: 130, y: 320, w: 820, r: 96 };
export const CHAT_BTN = { x: W / 2, y: 975 };

// ---------- 画布：星空 ----------
export const drawSky = (ctx, t) => {
  const appear = smooth((t - T_SKY) / 0.9);
  const days = dayAt(t);
  const hit = t >= T_HIT ? Math.exp(-(t - T_HIT) * 2.2) : 0;
  const phoneDim = 1 - 0.55 * smooth((t - T_PHONE) / 0.6);
  // 星轨
  const L = Math.min(Math.PI * 2 - 0.02, Math.PI * 2 * Math.pow(days / 43, 0.85));
  ctx.lineCap = 'round';
  for (let i = 0; i < 1100; i++) {
    const r = 30 + 1550 * Math.sqrt(hash(i, 1));
    const th = hash(i, 2) * Math.PI * 2;
    const mag = Math.pow(hash(i, 3), 3);
    const warm = hash(i, 4) > 0.82;
    const col = warm ? [255, 214, 170] : hash(i, 4) > 0.5 ? [200, 215, 255] : [235, 238, 250];
    const a = (0.11 + 0.5 * mag) * appear * phoneDim * (1 + hit * 1.6);
    const spin = Math.max(0, t - T_DAY43) * 0.12;
    const end = th - L - spin;
    if (L > 0.01) {
      ctx.globalAlpha = Math.min(1, a * 0.85);
      ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      ctx.lineWidth = 0.9 + 2.2 * mag;
      ctx.beginPath();
      ctx.arc(POLE.x, POLE.y, r, end, th - spin, false);
      ctx.stroke();
    }
    // 星星当前的位置（弧头）
    const hx = POLE.x + Math.cos(end) * r;
    const hy = POLE.y + Math.sin(end) * r;
    if (hy < HILL_Y + 40) {
      ctx.globalAlpha = Math.min(1, a);
      ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      ctx.beginPath();
      ctx.arc(hx, hy, 0.9 + 1.8 * mag, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 北极星：那颗念头
  const gold = glowSprite(255, 190, 96, 0.45);
  const warm = glowSprite(255, 220, 160, 0.7);
  let px = POLE.x;
  let py = POLE.y;
  if (t < T_RISE1) {
    const p = cubicInOut(ramp(t, T_RISE0, T_RISE1));
    px = mix(WAIT_DOT.x, POLE.x, p);
    py = mix(WAIT_DOT.y, POLE.y, p);
    // 升起时拖一道金色尾迹
    for (let j = 1; j < 14; j++) {
      const q = cubicInOut(ramp(t - j * 0.018, T_RISE0, T_RISE1));
      blit(ctx, gold, mix(WAIT_DOT.x, POLE.x, q), mix(WAIT_DOT.y, POLE.y, q), 40 - j * 2, 0.35 * (1 - j / 14) * (p < 1 ? 1 : 0));
    }
  }
  const breathe = 1 + 0.12 * Math.sin(t * 2.6);
  const I = (t < T_RISE1 ? 1.3 : breathe) * (1 + hit * 3) * appear;
  blit(ctx, gold, px, py, 520 * (1 + hit * 1.5), 0.16 * I);
  blit(ctx, gold, px, py, 150, 0.6 * I);
  blit(ctx, warm, px, py, 44, Math.min(1, I));

  // 流星
  const u = meteorU(t);
  if (u >= 0 && t < T_HIT + 0.05) {
    const m = meteorAt(u);
    const white = glowSprite(225, 235, 255, 0.6);
    const tailLen = 700 + 900 * (u > 0.5 ? (u - 0.5) * 2 : 0);
    const dx = POLE.x - M0.x;
    const dy = POLE.y - M0.y;
    const dl = Math.hypot(dx, dy);
    const ux = dx / dl;
    const uy = dy / dl;
    for (let j = 0; j < 90; j++) {
      const k = j / 90;
      blit(ctx, white, m.x - ux * tailLen * k, m.y - uy * tailLen * k, 70 * (1 - k) + 8, 0.42 * (1 - k) * (1 - k));
    }
    blit(ctx, white, m.x, m.y, 420, 0.35);
    blit(ctx, white, m.x, m.y, 130, 0.8);
    blit(ctx, white, m.x, m.y, 50, 1);
    // 尾巴后的火星
    for (let j = 0; j < 30; j++) {
      const k = hash(j, 21);
      const off = (t * 3 + hash(j, 22)) % 1;
      blit(ctx, gold, m.x - ux * (tailLen * 0.6 * off) + hashS(j, 23) * 30 * off, m.y - uy * (tailLen * 0.6 * off) + hashS(j, 24) * 30 * off + 40 * off * off, 9, 0.6 * (1 - off) * k);
    }
  }
  // 撞击：光环 + 迸射
  if (t >= T_HIT && t < T_HIT + 1.6) {
    const a = t - T_HIT;
    const white = glowSprite(230, 238, 255, 0.5);
    const R = 40 + 1300 * (1 - Math.exp(-a * 2.2));
    for (let i = 0; i < 120; i++) {
      const ang = (i / 120) * Math.PI * 2;
      blit(ctx, white, POLE.x + Math.cos(ang) * R, POLE.y + Math.sin(ang) * R, 70, 0.22 * Math.exp(-a * 2.5));
    }
    for (let i = 0; i < 160; i++) {
      const ang = hash(i, 31) * Math.PI * 2;
      const sp = 300 + 1200 * hash(i, 32);
      const d = sp * (1 - Math.exp(-a * 2));
      blit(ctx, i % 3 ? gold : white, POLE.x + Math.cos(ang) * d, POLE.y + Math.sin(ang) * d + 120 * a * a, 14, 0.9 * Math.exp(-a * 1.8));
    }
  }
};

// ---------- 山丘剪影 + 地平线的光（每过一天亮一下） ----------
export const Hills = ({ t }) => {
  const days = dayAt(t);
  const pulse = days > 0 && days < 43 ? 0.5 + 0.5 * Math.cos(days * Math.PI * 2) : 0.5;
  const glow = 0.35 + 0.25 * pulse * (t > T_DAY0 && t < T_DAY43 + 0.3 ? 1 : 0);
  return (
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <linearGradient id="hz" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b4a7a" stopOpacity="0" />
          <stop offset="0.7" stopColor="#3b5f94" stopOpacity={glow} />
          <stop offset="1" stopColor="#f0b870" stopOpacity={glow * 0.55} />
        </linearGradient>
        <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#05070d" />
          <stop offset="1" stopColor="#010102" />
        </linearGradient>
      </defs>
      <rect x="0" y={HILL_Y - 420} width={W} height={440} fill="url(#hz)" />
      <path d={`M0 ${HILL_Y + 10} C 180 ${HILL_Y - 70}, 330 ${HILL_Y - 40}, 470 ${HILL_Y + 2} S 760 ${HILL_Y - 90}, 880 ${HILL_Y - 38} S 1040 ${HILL_Y - 10}, 1080 ${HILL_Y - 26} V ${H} H 0 Z`} fill="#03050a" />
      <path d={`M0 ${HILL_Y + 60} C 220 ${HILL_Y + 10}, 420 ${HILL_Y + 70}, 600 ${HILL_Y + 46} S 900 ${HILL_Y + 6}, 1080 ${HILL_Y + 50} V ${H} H 0 Z`} fill="url(#hill)" />
    </svg>
  );
};

// ---------- 还缺一块积木 → 补齐了 ----------
const Missing = ({ t }) => {
  if (t < T_MISSING) return null;
  const p = expOut(ramp(t, T_MISSING, T_MISSING + 0.6));
  const filled = t >= T_HIT + 0.08;
  const fp = filled ? expOut(ramp(t, T_HIT + 0.08, T_HIT + 0.5)) : 0;
  const out = smooth((t - T_PHONE) / 0.4);
  return (
    <div
      style={abs({
        left: 150,
        top: 1640,
        width: W - 300,
        height: 150,
        borderRadius: 24,
        boxSizing: 'border-box',
        border: filled ? `2.5px solid rgba(232,185,92,${0.6 + 0.4 * fp})` : '2.5px dashed rgba(246,241,231,0.42)',
        background: filled ? `rgba(232,185,92,${0.16 * fp})` : 'rgba(255,255,255,0.02)',
        boxShadow: filled ? `0 0 ${80 * fp}px rgba(232,185,92,${0.4 * fp})` : 'none',
        opacity: p * (1 - out),
        transform: `translateY(${(1 - p) * 20}px) scale(${1 + 0.06 * Math.exp(-(t - T_HIT - 0.08) * 6) * (filled ? 1 : 0)})`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <div style={{ fontFamily: FONT.sans, fontSize: 28, letterSpacing: '0.3em', color: filled ? INK.goldHot : 'rgba(232,185,92,0.8)' }}>{filled ? `✓ ${WAKE.filled}` : NURTURE.missingLabel}</div>
      <div style={{ marginTop: 10, fontFamily: FONT.serif, fontWeight: 600, fontSize: 42, color: INK.paper }}>{NURTURE.missing}</div>
    </div>
  );
};

// ---------- 字 ----------
const SkyWords = ({ t }) => {
  const out1 = smooth((t - T_METEOR + 0.4) / 0.4);
  const day = dayInt(t);
  const dOut = smooth((t - T_PHONE) / 0.3);
  return (
    <>
      <div style={abs({ left: 0, right: 0, top: 200, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 700, fontSize: 84, letterSpacing: '0.04em', color: INK.paper, opacity: 1 - out1, filter: `blur(${out1 * 10}px)`, textShadow: '0 4px 30px rgba(0,0,0,0.7)' })}>
        <Reveal text={NURTURE.title} t={t} at={30.5} stagger={0.05} dur={0.45} accent={NURTURE.titleAccent} />
      </div>
      {/* 念头的名字 */}
      <div style={abs({ left: 0, right: 0, top: POLE.y + 90, textAlign: 'center', opacity: win(t, T_RISE1 - 0.1, T_PHONE, 0.4, 0.3) })}>
        <span style={{ display: 'inline-block', padding: '10px 28px', borderRadius: 30, background: 'rgba(232,185,92,0.12)', border: '1px solid rgba(232,185,92,0.4)', fontFamily: FONT.sans, fontSize: 34, color: INK.goldHot }}>{NURTURE.idea}</span>
      </div>
      <div style={abs({ left: 140, right: 140, top: POLE.y + 60, height: 420, borderRadius: '50%', background: 'radial-gradient(ellipse at 50% 50%, rgba(2,4,10,0.72) 0%, rgba(2,4,10,0) 70%)', opacity: (1 - dOut) * win(t, T_RISE1, undefined, 0.6) })} />
      {/* 第 N 天 */}
      {day > 0 && (
        <div style={abs({ left: 0, right: 0, top: POLE.y + 200, textAlign: 'center', fontFamily: FONT.serif, color: INK.paper, opacity: (1 - dOut) * win(t, T_DAY0 - 0.05, undefined, 0.2), whiteSpace: 'nowrap' })}>
          <span style={{ fontSize: 56, fontWeight: 600, verticalAlign: 'middle' }}>第 </span>
          <span style={{ fontFamily: FONT.num, fontWeight: 200, fontSize: 190, verticalAlign: 'middle', display: 'inline-block', minWidth: 220, fontVariantNumeric: 'tabular-nums', color: day === 43 ? INK.goldHot : INK.paper }}>{day}</span>
          <span style={{ fontSize: 56, fontWeight: 600, verticalAlign: 'middle' }}> 天</span>
        </div>
      )}
      {/* 新动静（流星带来的） */}
      <div style={abs({ left: 70, right: 70, top: 190, opacity: win(t, T_METEOR + 0.1, T_HIT - 0.1, 0.4, 0.2), transform: `translateY(${(1 - expOut(ramp(t, T_METEOR + 0.1, T_METEOR + 0.7))) * -30}px)` })}>
        <div style={{ padding: '30px 40px', borderRadius: 30, background: 'rgba(14,18,30,0.72)', border: '1px solid rgba(190,210,255,0.3)', boxShadow: '0 0 60px rgba(150,180,255,0.18)' }}>
          <div style={{ fontFamily: FONT.sans, fontSize: 28, letterSpacing: '0.3em', color: INK.cool }}>● {WAKE.cometTag}</div>
          <div style={{ marginTop: 14, fontFamily: FONT.serif, fontWeight: 700, fontSize: 50, lineHeight: 1.3, color: INK.paper }}>
            <Reveal text={WAKE.comet} t={t} at={T_METEOR + 0.3} stagger={0.03} dur={0.4} accent={WAKE.cometAccent} />
          </div>
        </div>
      </div>
    </>
  );
};

// ---------- 手机：「今日」叫醒卡（亮色主题，和产品默认一致） ----------
const P = { bg: '#F7F7F5', surface: '#FFFFFF', ink: '#161618', ink2: '#4A4C52', ink3: '#6E7179', line: 'rgba(22,22,24,0.085)', accent: '#B8862D', accentSoft: 'rgba(184,134,45,0.10)' };

const Phone = ({ t }) => {
  if (t < T_PHONE) return null;
  const rise = expOut(ramp(t, T_PHONE, T_PHONE + 0.75));
  const y = mix(H + 60, PHONE.y, rise);
  const card = expOut(ramp(t, T_WAKECARD, T_WAKECARD + 0.6));
  const press = t >= T_TAP ? Math.exp(-(t - T_TAP) * 7) : 0;
  const pressed = t >= T_TAP;
  return (
    <div style={abs({ left: PHONE.x, top: y, width: PHONE.w, height: 1720, borderRadius: PHONE.r, background: '#0b0b0d', padding: 14, boxSizing: 'border-box', boxShadow: '0 60px 140px rgba(0,0,0,0.7), 0 0 0 2px rgba(255,255,255,0.08), 0 0 120px rgba(232,185,92,0.12)' })}>
      <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: PHONE.r - 14, background: P.bg, overflow: 'hidden' }}>
        {/* 状态栏 */}
        <div style={abs({ left: 56, top: 30, fontFamily: FONT.num, fontWeight: 600, fontSize: 30, color: P.ink })}>8:30</div>
        <div style={abs({ left: (PHONE.w - 28 - 220) / 2, top: 22, width: 220, height: 56, borderRadius: 28, background: '#0b0b0d' })} />
        {/* 标题 */}
        <div style={abs({ left: 56, top: 120, fontFamily: FONT.serif, fontWeight: 700, fontSize: 68, color: P.ink })}>{WAKE.today}</div>
        <div style={abs({ left: 56, top: 212, fontFamily: FONT.sans, fontSize: 28, color: P.ink3 })}>{WAKE.date}</div>
        {/* 叫醒卡 */}
        <div
          style={abs({
            left: 36,
            right: 36,
            top: 290,
            padding: '36px 40px 40px',
            borderRadius: 34,
            background: P.surface,
            border: `2px solid rgba(184,134,45,${0.35 + 0.4 * card})`,
            boxShadow: `0 20px 50px rgba(0,0,0,0.08), 0 0 ${50 * card}px rgba(232,185,92,${0.35 * card})`,
            opacity: card,
            transform: `translateY(${(1 - card) * 40}px) scale(${0.96 + 0.04 * card})`,
          })}
        >
          <div style={{ fontFamily: FONT.sans, fontSize: 30, fontWeight: 600, color: P.accent, letterSpacing: '0.06em' }}>● {WAKE.eyebrow}</div>
          <div style={{ marginTop: 18, fontFamily: FONT.serif, fontWeight: 700, fontSize: 50, lineHeight: 1.28, color: P.ink }}>{WAKE.card}</div>
          <div style={{ marginTop: 16, fontFamily: FONT.sans, fontSize: 33, lineHeight: 1.5, color: P.ink2 }}>{WAKE.body}</div>
          <div
            style={{
              marginTop: 30,
              height: 96,
              borderRadius: 48,
              background: pressed ? '#9c7224' : P.accent,
              color: '#fff',
              fontFamily: FONT.sans,
              fontWeight: 600,
              fontSize: 36,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transform: `scale(${1 - 0.05 * press})`,
              boxShadow: `0 10px 30px rgba(184,134,45,0.35)`,
            }}
          >
            {WAKE.chat}
          </div>
          <div style={{ marginTop: 18, display: 'flex', gap: 16 }}>
            {WAKE.verdicts.map((v) => (
              <div key={v} style={{ flex: 1, height: 80, borderRadius: 40, border: `1.5px solid ${P.line}`, background: '#F1F0EC', fontFamily: FONT.sans, fontSize: 31, color: P.ink2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {v}
              </div>
            ))}
          </div>
        </div>
        {/* 今天的 3 件（淡） */}
        <div style={abs({ left: 56, top: 880, fontFamily: FONT.sans, fontSize: 27, color: P.ink3, letterSpacing: '0.1em', opacity: card })}>今天的 3 件</div>
        {DAILY.map((c, j) => (
          <div key={j} style={abs({ left: 36, right: 36, top: 930 + j * 150, height: 128, borderRadius: 28, background: P.surface, border: `1.5px solid ${P.line}`, opacity: 0.85 * card, padding: '0 40px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', fontFamily: FONT.serif, fontWeight: 600, fontSize: 38, color: P.ink2 })}>
            {c.title}
          </div>
        ))}
      </div>
    </div>
  );
};

// 手指
const Finger = ({ t }) => {
  if (t < T_TAP - 0.5 || t > T_TAP + 0.8) return null;
  const p = expOut(ramp(t, T_TAP - 0.5, T_TAP - 0.05));
  const x = mix(CHAT_BTN.x + 260, CHAT_BTN.x + 40, p);
  const y = mix(CHAT_BTN.y + 420, CHAT_BTN.y + 10, p);
  const press = t >= T_TAP ? 1 - smooth((t - T_TAP) / 0.25) * 0.4 : 1;
  const ring = t >= T_TAP ? t - T_TAP : -1;
  return (
    <>
      {ring >= 0 && <div style={abs({ left: x - 60 - ring * 260, top: y - 60 - ring * 260, width: 120 + ring * 520, height: 120 + ring * 520, borderRadius: '50%', border: '3px solid rgba(255,255,255,0.7)', opacity: Math.max(0, 0.8 - ring * 1.4) })} />}
      <div style={abs({ left: x - 55, top: y - 55, width: 110, height: 110, borderRadius: 55, background: 'rgba(255,255,255,0.35)', border: '3px solid rgba(255,255,255,0.85)', boxShadow: '0 10px 40px rgba(0,0,0,0.35)', transform: `scale(${press * (t >= T_TAP ? 0.82 : 1)})`, opacity: p * (1 - smooth((t - T_TAP - 0.4) / 0.3)) })} />
    </>
  );
};

export const Sky = ({ f }) => {
  const t = f / 60;
  const draw = useCallback((ctx, tt) => drawSky(ctx, tt), []);
  if (t < T_SKY || t >= T_SKY_OUT) return null;
  const appear = smooth((t - T_SKY) / 0.7);
  const flash = t >= T_HIT ? Math.exp(-(t - T_HIT) * 4) * 0.85 : 0;
  return (
    <AbsoluteFill style={{ opacity: appear }}>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, #01030a 0%, #040a1c 30%, #08142e 62%, #0e2142 76%, #10213c 100%)' }} />
      <Canvas f={f} draw={draw} />
      <Hills t={t} />
      <Missing t={t} />
      <SkyWords t={t} />
      {/* 手机升起时，背景压暗 */}
      <AbsoluteFill style={{ background: 'rgba(0,0,0,0.45)', opacity: smooth((t - T_PHONE) / 0.6) }} />
      <div style={abs({ left: 0, right: 0, top: 120, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 700, fontSize: 86, letterSpacing: '0.04em', color: INK.paper, textShadow: '0 4px 30px rgba(0,0,0,0.8)' })}>
        <Reveal text={WAKE.title} t={t} at={T_PHONE + 0.1} stagger={0.05} dur={0.45} accent={WAKE.titleAccent} />
      </div>
      <Phone t={t} />
      <Finger t={t} />
      {flash > 0.004 && <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 36%, #ffffff 0%, #fff3da 40%, rgba(255,240,210,0.6) 100%)', opacity: flash }} />}
    </AbsoluteFill>
  );
};
