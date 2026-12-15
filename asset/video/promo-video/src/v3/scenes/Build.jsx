// 51–55.5 秒：开工指令粘贴进你自己的 Claude Code，两步跑通；
// 暖灯下的手机：20:00「该吃药咯」，波形跟着提醒铃声跳。一个周末，做出来了。
import React, { useCallback } from 'react';
import { AbsoluteFill } from 'remotion';
import { BUILD } from '../copy.js';
import { W, H, FONT, INK, abs, Canvas, glowSprite, discSprite, blit, Reveal, ramp, win, clamp, smooth, expOut, hash, hashS, mix } from '../lib.jsx';

export const T_BUILD = 50.85;
const T_PASTE = 51.0; // 102 拍
const T_OK = [52.2, 52.8]; // 104.4 / 105.6 拍
export const T_REVEAL = 53.2; // 106.4 拍
const T_TUNE = 53.75; // 107.5 拍
const TUNE = [0, 0.435, 0.715, 0.945, 1.275]; // 提醒乐句五个音（相对 T_TUNE 的秒数，和 audio/v3 的 reminder-tune 音节一致）
export const T_BUILD_OUT = 55.7;

const MONO = '"SF Mono", ui-monospace, Menlo, monospace';

const Terminal = ({ t }) => {
  const a = expOut(ramp(t, T_BUILD, T_BUILD + 0.45));
  const out = smooth((t - T_REVEAL + 0.15) / 0.4);
  if (a <= 0 || out >= 1) return null;
  const spin = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[Math.floor(t * 14) % 10];
  const pasted = t >= T_PASTE;
  const pp = pasted ? expOut(ramp(t, T_PASTE, T_PASTE + 0.25)) : 0;
  return (
    <div style={abs({ left: 60, right: 60, top: 560, height: 640, borderRadius: 30, background: 'linear-gradient(180deg, #1b1b20, #121215)', border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 50px 120px rgba(0,0,0,0.6), 0 0 80px rgba(232,185,92,0.08)', opacity: a * (1 - out), transform: `translateY(${(1 - a) * 60 - out * 40}px) scale(${1 - 0.05 * out})`, overflow: 'hidden' })}>
      <div style={{ height: 76, display: 'flex', alignItems: 'center', gap: 14, padding: '0 30px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
        {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => (
          <span key={c} style={{ width: 20, height: 20, borderRadius: 10, background: c }} />
        ))}
        <span style={{ marginLeft: 20, fontFamily: FONT.sans, fontSize: 28, color: 'rgba(255,255,255,0.55)' }}>{BUILD.window}</span>
      </div>
      <div style={{ padding: '40px 44px', fontFamily: MONO, fontSize: 31, lineHeight: 1.95, color: 'rgba(240,240,240,0.9)' }}>
        <div style={{ opacity: pp }}>
          <span style={{ display: 'inline-block', padding: '4px 16px', borderRadius: 10, background: `rgba(232,185,92,${0.2 * pp})`, color: INK.goldHot, transform: `scale(${1 + (1 - pp) * 0.1})`, transformOrigin: '0 50%', fontSize: 31 }}>{BUILD.paste}</span>
        </div>
        {BUILD.steps.map((line, i) =>
          t >= T_PASTE + 0.35 + i * 0.35 ? (
            <div key={i} style={{ color: 'rgba(240,240,240,0.62)', opacity: expOut(ramp(t, T_PASTE + 0.35 + i * 0.35, T_PASTE + 0.55 + i * 0.35)) }}>
              {t < T_OK[0] + i * 0.6 ? spin : '·'} {line}
            </div>
          ) : null,
        )}
        {BUILD.terminal.map((line, i) =>
          t >= T_OK[i] ? (
            <div key={i} style={{ color: '#7EE2A0', opacity: expOut(ramp(t, T_OK[i], T_OK[i] + 0.2)), fontFamily: FONT.sans, fontWeight: 600, fontSize: 40 }}>
              {line}
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
};

// 暖光散景
const drawWarm = (ctx, t) => {
  const a = smooth((t - T_REVEAL + 0.1) / 0.5);
  if (a <= 0) return;
  const disc = discSprite(255, 190, 120);
  const disc2 = discSprite(255, 150, 90);
  for (let i = 0; i < 26; i++) {
    const x = hash(i, 1) * W;
    const y = 200 + hash(i, 2) * (H - 300);
    const d = 90 + 260 * hash(i, 3);
    blit(ctx, hash(i, 4) > 0.5 ? disc : disc2, x + Math.sin(t * 0.6 + i) * 14, y + Math.cos(t * 0.5 + i) * 10, d, (0.05 + 0.08 * hash(i, 5)) * a);
  }
};

const Wave = ({ t }) => {
  const bars = 34;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 120 }}>
      {Array.from({ length: bars }, (_, i) => {
        let e = 0.08;
        TUNE.forEach((dt) => {
          const a = t - T_TUNE - dt;
          if (a >= 0) e += 0.9 * Math.exp(-a * 5) * (0.55 + 0.45 * Math.sin(i * 1.3 + dt * 9) ** 2);
        });
        e += 0.05 * Math.sin(t * 7 + i);
        const h = 10 + 100 * clamp(e);
        return <span key={i} style={{ width: 9, height: h, borderRadius: 5, background: `rgba(232,185,92,${0.45 + 0.55 * clamp(e)})` }} />;
      })}
    </div>
  );
};

const Made = ({ t }) => {
  const a = expOut(ramp(t, T_REVEAL, T_REVEAL + 0.6));
  if (a <= 0) return null;
  // 按钮随提醒乐句的每个音脉动
  let pulse = 0;
  TUNE.forEach((dt) => {
    const x = t - T_TUNE - dt;
    if (x >= 0) pulse = Math.max(pulse, Math.exp(-x * 6));
  });
  const ring = (t - T_REVEAL) % 1.1;
  return (
    <>
      <div style={abs({ left: 190, top: 430, width: 700, height: 1260, borderRadius: 90, background: '#0b0a09', padding: 12, boxSizing: 'border-box', boxShadow: '0 60px 140px rgba(0,0,0,0.55), 0 0 0 2px rgba(255,255,255,0.08), 0 0 160px rgba(255,180,100,0.18)', opacity: a, transform: `translateY(${(1 - a) * 80}px) scale(${0.94 + 0.06 * a})` })}>
        <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 78, overflow: 'hidden', background: 'radial-gradient(ellipse at 50% 42%, #3a2614 0%, #1c130b 55%, #100b07 100%)' }}>
          <div style={abs({ left: 0, right: 0, top: 110, textAlign: 'center', fontFamily: FONT.num, fontWeight: 200, fontSize: 140, color: '#FFF3E0', letterSpacing: '-0.01em' })}>{BUILD.phoneTime}</div>
          <div style={abs({ left: 0, right: 0, top: 290, textAlign: 'center', fontFamily: FONT.sans, fontSize: 34, color: 'rgba(255,243,224,0.65)', letterSpacing: '0.2em' })}>{BUILD.phoneLabel}</div>
          {/* 大按钮 */}
          <div style={abs({ left: (676 - 420) / 2, top: 410, width: 420, height: 420 })}>
            <div style={abs({ inset: 0, borderRadius: '50%', border: '3px solid rgba(255,205,130,0.6)', transform: `scale(${1 + ring * 0.45})`, opacity: 0.7 * (1 - ring / 1.1) })} />
            <div style={abs({ inset: 0, borderRadius: '50%', background: 'radial-gradient(circle at 45% 38%, #FFE7B0 0%, #F2C46C 50%, #D49B3E 100%)', boxShadow: `0 0 ${60 + 80 * pulse}px rgba(255,190,100,${0.45 + 0.4 * pulse})`, transform: `scale(${1 + 0.05 * pulse})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT.serif, fontWeight: 900, fontSize: 84, color: '#3a2510', letterSpacing: '0.04em' })}>
              {BUILD.phoneButton}
            </div>
          </div>
          <div style={abs({ left: 0, right: 0, top: 900 })}>
            <Wave t={t} />
          </div>
        </div>
      </div>
      {/* 气泡：家乡话 */}
      <div style={abs({ left: 0, right: 0, top: 1560, textAlign: 'center', opacity: expOut(ramp(t, T_TUNE - 0.1, T_TUNE + 0.3)), transform: `translateY(${(1 - expOut(ramp(t, T_TUNE - 0.1, T_TUNE + 0.3))) * 20}px)` })}>
        <span style={{ display: 'inline-block', padding: '24px 44px', borderRadius: 40, background: 'rgba(255,240,215,0.96)', color: '#3a2510', fontFamily: FONT.serif, fontWeight: 700, fontSize: 48, boxShadow: '0 20px 50px rgba(0,0,0,0.4)' }}>{BUILD.phoneLine}</span>
      </div>
    </>
  );
};

export const Build = ({ f }) => {
  const t = f / 60;
  const draw = useCallback((ctx, tt) => drawWarm(ctx, tt), []);
  if (t < T_BUILD || t >= T_BUILD_OUT) return null;
  const a = smooth((t - T_BUILD) / 0.35);
  const warm = smooth((t - T_REVEAL + 0.1) / 0.5);
  const out = smooth((t - T_BUILD_OUT + 0.35) / 0.35);
  const capOut = smooth((t - T_REVEAL + 0.2) / 0.25);
  return (
    <AbsoluteFill style={{ opacity: a * (1 - out) }}>
      <AbsoluteFill style={{ background: '#0b0b0d' }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 100% 80% at 50% 45%, #4a2c12 0%, #24150a 50%, #0e0905 100%)', opacity: warm }} />
      <Canvas f={f} draw={draw} />
      {/* 开工 */}
      <div style={{ opacity: 1 - capOut }}>
        <div style={abs({ left: 0, right: 0, top: 220, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 700, fontSize: 80, letterSpacing: '0.04em', color: INK.paper })}>
          <Reveal text={BUILD.title} t={t} at={T_BUILD + 0.1} stagger={0.04} dur={0.4} accent={BUILD.titleAccent} />
        </div>
        <div style={abs({ left: 0, right: 0, top: 350, textAlign: 'center', fontFamily: FONT.sans, fontSize: 38, color: INK.dim, opacity: win(t, T_BUILD + 0.4, undefined, 0.3) })}>{BUILD.sub}</div>
      </div>
      <Terminal t={t} />
      {/* 做出来了 */}
      <div style={abs({ left: 0, right: 0, top: 200, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 900, fontSize: 96, letterSpacing: '0.04em', color: '#FFF3E0', textShadow: '0 4px 40px rgba(0,0,0,0.5)' })}>
        <Reveal text={BUILD.done} t={t} at={T_REVEAL + 0.1} stagger={0.05} dur={0.45} accent={BUILD.doneAccent} accentColor={INK.goldHot} />
      </div>
      <Made t={t} />
    </AbsoluteFill>
  );
};
