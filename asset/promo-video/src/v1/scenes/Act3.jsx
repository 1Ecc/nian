import React from 'react';
import { AbsoluteFill, random, useCurrentFrame } from 'remotion';
import { C, F } from '../../shared/theme.js';
import { CARDS, CLIMAX, END, FORGE, LAUNCH, WAIT } from '../copy.js';
import { ease, hit, hits, lerp, pop, prog, shake, clamp01, drift } from '../../shared/lib/anim.js';
import { Backdrop, Flash, Split, Vignette, hexA } from '../../shared/lib/fx.jsx';
import { FEED, FeedCard } from '../../shared/components/Feed.jsx';
import { CARD_H, CARD_W, PaperCard } from '../../shared/components/Paper.jsx';
import { NianLockup, NianMark } from '../../shared/brand.jsx';
import TERMINAL from '../../../data/terminal.json';

// —— 8. 养着 → 叫醒 ——
const CENTER = { x: 540, y: 1000 };
const RING_R = 250;

export const Wait = () => {
  const f = useCurrentFrame();
  const wake = f >= 120;
  const shrink = ease.inOut(prog(f, 0, 18));
  const day = Math.round(1 + (WAIT.days - 1) * ease.inOut(prog(f, 10, 108)));
  const ringP = (day - 1) / (WAIT.days - 1);
  const alarm = hits(f, [120, 127, 150, 157], 16);
  const flare = wake ? 1 + 0.5 * hit(f, 120, 30) : 1;
  const breathe = 1 + 0.08 * Math.sin(f / 12);
  const [sx, sy] = shake(f, 14 * hits(f, [120, 150], 12), 'wake');
  // 最后 1 拍：通知放大，带进下一镜
  const toCard = ease.inExpo(prog(f, 196, 44));
  const notifyIn = pop(f, 128, { damping: 14 });
  const circ = 2 * Math.PI * RING_R;
  const mid = CARDS[1];
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={wake ? 0.6 + 0.4 * alarm : 0.25} glowY={52} />
      {/* 时间流逝的浮尘 */}
      {Array.from({ length: 34 }, (_, i) => {
        const x = random(`mx${i}`) * 1080 + drift(f, `md${i}`, 80, 30);
        const y = (random(`my${i}`) * 2100 - f * (0.6 + random(`mv${i}`) * 1.4) * (wake ? 3 : 1)) % 2100;
        return <div key={i} style={{ position: 'absolute', left: x, top: (y + 2100) % 2100 - 100, width: 6, height: 6, borderRadius: 3, background: C.gold, opacity: 0.12 + 0.25 * random(`mo${i}`) }} />;
      })}
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)`, opacity: 1 - toCard }}>
        {/* 「再等等」那张卡缩成一个念头 */}
        {f < 20 && (
          <div style={{ position: 'absolute', left: CENTER.x, top: lerp(1060, CENTER.y, shrink), width: CARD_W, height: CARD_H, transform: `translate(-50%,-50%) scale(${lerp(0.37, 0.02, shrink)})`, opacity: 1 - shrink * 0.8 }}>
            <PaperCard card={mid} />
          </div>
        )}
        {/* 进度环 */}
        <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
          <circle cx={CENTER.x} cy={CENTER.y} r={RING_R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={8} />
          <circle
            cx={CENTER.x}
            cy={CENTER.y}
            r={RING_R}
            fill="none"
            stroke={C.gold}
            strokeWidth={wake ? 12 : 8}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - (wake ? 1 : ringP))}
            transform={`rotate(-90 ${CENTER.x} ${CENTER.y})`}
            opacity={prog(f, 8, 10)}
            style={{ filter: wake ? `drop-shadow(0 0 ${20 + 30 * alarm}px rgba(229,182,90,0.9))` : 'none' }}
          />
          {/* 刻度 */}
          {Array.from({ length: WAIT.days }, (_, i) => {
            const a = (i / WAIT.days) * Math.PI * 2 - Math.PI / 2;
            const on = wake || i < day;
            return <line key={i} x1={CENTER.x + Math.cos(a) * (RING_R + 26)} y1={CENTER.y + Math.sin(a) * (RING_R + 26)} x2={CENTER.x + Math.cos(a) * (RING_R + 40)} y2={CENTER.y + Math.sin(a) * (RING_R + 40)} stroke={on ? C.gold : 'rgba(255,255,255,0.15)'} strokeWidth={4} strokeLinecap="round" />;
          })}
        </svg>
        {/* 闹铃波纹 */}
        {[120, 127, 150, 157].map((at, i) => {
          const p = prog(f, at, 40);
          if (p <= 0 || p >= 1) return null;
          const R = lerp(60, 620, ease.out(p));
          return <div key={i} style={{ position: 'absolute', left: CENTER.x - R, top: CENTER.y - R, width: 2 * R, height: 2 * R, borderRadius: '50%', border: `${6 * (1 - p) + 1}px solid rgba(245,208,122,${0.8 * (1 - p)})` }} />;
        })}
        {/* 念头 */}
        <div
          style={{
            position: 'absolute',
            left: CENTER.x - 42,
            top: CENTER.y - 42,
            width: 84,
            height: 84,
            borderRadius: '50%',
            background: wake ? C.goldBright : C.gold,
            transform: `scale(${shrink * (wake ? flare : breathe)})`,
            boxShadow: `0 0 ${wake ? 120 : 50}px ${wake ? 40 : 10}px rgba(229,182,90,${wake ? 0.65 : 0.35})`,
          }}
        />
        {/* 缺的那块 */}
        <div style={{ position: 'absolute', top: CENTER.y - RING_R - 150, left: 0, right: 0, textAlign: 'center', opacity: prog(f, 14, 12) }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 16,
              padding: '14px 30px',
              borderRadius: 16,
              fontFamily: F.sans,
              fontSize: 40,
              border: `2px solid ${wake ? C.gold : 'rgba(255,255,255,0.18)'}`,
              background: wake ? 'rgba(229,182,90,0.14)' : 'rgba(255,255,255,0.04)',
              color: wake ? C.goldBright : C.ink3,
              transform: `scale(${1 + 0.2 * hit(f, 120, 12)})`,
            }}
          >
            <span style={{ fontWeight: 700 }}>{wake ? '✓' : '✕'}</span>
            {wake ? `${WAIT.missing}：补齐了` : `还缺一块：${WAIT.missing}`}
          </span>
        </div>
        {/* 天数 */}
        <div style={{ position: 'absolute', top: CENTER.y + RING_R + 70, left: 0, right: 0, textAlign: 'center', fontFamily: F.sans, fontSize: 50, color: C.ink2, opacity: wake ? 0 : prog(f, 10, 10), letterSpacing: 2 }}>
          在等 · 第 <span style={{ fontFamily: F.num, fontWeight: 800, fontSize: 76, color: C.gold, fontVariantNumeric: 'tabular-nums' }}>{day}</span> 天
        </div>
        {/* 通知 */}
        {notifyIn > 0 && (
          <div
            style={{
              position: 'absolute',
              left: 70,
              right: 70,
              top: CENTER.y + RING_R + 60,
              padding: '30px 36px',
              borderRadius: 26,
              background: C.paper,
              boxShadow: '0 30px 60px -20px rgba(0,0,0,0.8), 0 0 60px rgba(229,182,90,0.35)',
              transform: `translateY(${(1 - notifyIn) * 120}px) scale(${0.9 + 0.1 * notifyIn})`,
              opacity: Math.min(1, notifyIn),
              display: 'flex',
              alignItems: 'center',
              gap: 26,
            }}
          >
            <span style={{ width: 26, height: 26, borderRadius: 13, border: `5px solid ${C.goldDeep}`, flex: 'none', boxSizing: 'border-box' }} />
            <div>
              <div style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 48, color: C.paperInk }}>{WAIT.notify}</div>
              <div style={{ fontFamily: F.sans, fontSize: 32, color: C.paperInk2, marginTop: 6 }}>{WAIT.notifySub}</div>
            </div>
          </div>
        )}
        {/* 字幕 */}
        <div style={{ position: 'absolute', top: 210, left: 0, right: 0, textAlign: 'center', fontFamily: F.serif, fontWeight: 900, letterSpacing: 4 }}>
          {!wake ? (
            <>
              <div style={{ fontSize: 70, color: C.ink2, opacity: ease.out(prog(f, 4, 12)) }}>{WAIT.cap1}</div>
              <div style={{ fontSize: 120, color: C.ink, marginTop: 10, opacity: ease.out(prog(f, 60, 10)), transform: `scale(${1 + 0.1 * hit(f, 60, 10)})` }}>{WAIT.cap2}</div>
            </>
          ) : (
            <div style={{ fontSize: 112, color: C.ink, marginTop: 50, transform: `scale(${1 + 0.15 * hit(f, 120, 10)})` }}>
              <Split amount={14 * hit(f, 120, 12)}>
                时机到了，<span style={{ color: C.gold }}>叫醒你</span>
              </Split>
            </div>
          )}
        </div>
      </AbsoluteFill>
      {/* 收尾：一张纸卡从通知位置放大到画面中央 */}
      {toCard > 0 && (
        <div style={{ position: 'absolute', left: 540, top: lerp(1400, 1060, toCard), width: CARD_W, height: CARD_H, transform: `translate(-50%,-50%) scale(${lerp(0.25, 0.9, toCard)}) rotateY(${toCard * 90}deg)`, opacity: Math.min(1, toCard * 4) }}>
          <PaperCard card={mid} />
        </div>
      )}
      <Flash amount={0.35 * hit(f, 120, 8)} color={C.goldBright} />
      <Vignette strength={wake ? 0.6 : 0.8} />
    </AbsoluteFill>
  );
};

// —— 9. 锻造蓝图金卡 ——
const BlueprintCard = ({ f, rowsAt = [12, 20, 28, 36], press = 90 }) => {
  const sheen = prog(f, 15, 20);
  const pressed = f >= press;
  return (
    <div
      style={{
        width: CARD_W,
        height: CARD_H,
        boxSizing: 'border-box',
        padding: '52px 56px 48px',
        borderRadius: 30,
        background: 'linear-gradient(155deg, #2B2416 0%, #1A160E 55%, #120F09 100%)',
        border: `3px solid rgba(229,182,90,0.75)`,
        boxShadow: `0 0 0 1px rgba(255,255,255,0.05) inset, 0 50px 100px -30px rgba(0,0,0,0.9), 0 0 ${80 + 60 * hit(f, 0, 20)}px rgba(229,182,90,0.4)`,
        color: '#F4E9D2',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontFamily: F.mono, fontSize: 24, color: C.gold, letterSpacing: 2 }}>
        <span>BLUEPRINT</span>
        <span style={{ fontFamily: F.sans, color: hexA(C.gold, 0.8), letterSpacing: 0 }}>蓝图卡</span>
        <span style={{ marginLeft: 'auto', color: hexA(C.gold, 0.6) }}>No.02</span>
      </div>
      <div style={{ marginTop: 40, fontFamily: F.sans, fontSize: 25, color: C.gold, fontWeight: 600 }}>兴趣 · 3D 作品线</div>
      <div style={{ marginTop: 16, fontFamily: F.serif, fontWeight: 900, fontSize: 70, lineHeight: 1.2, color: '#FFF3DA' }}>{FORGE.title}</div>
      <div style={{ marginTop: 36 }}>
        {FORGE.rows.map(([k, v], i) => {
          const p = ease.out(prog(f, rowsAt[i], 8));
          return (
            <div key={k} style={{ display: 'flex', alignItems: 'baseline', gap: 26, padding: '20px 0', borderTop: `1.5px solid rgba(229,182,90,${0.25 * p})`, opacity: p, transform: `translateX(${(1 - p) * 40}px)` }}>
              <span style={{ width: 190, flex: 'none', fontFamily: F.sans, fontSize: 31, color: hexA(C.gold, 0.85) }}>{k}</span>
              <span style={{ fontFamily: F.serif, fontWeight: 700, fontSize: 42, color: '#F4E9D2' }}>{v}</span>
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end' }}>
        <span
          style={{
            padding: '20px 44px',
            borderRadius: 18,
            fontFamily: F.sans,
            fontWeight: 700,
            fontSize: 34,
            background: pressed ? C.goldBright : C.gold,
            color: '#1A160E',
            transform: `scale(${pressed ? 1 - 0.08 * hit(f, press, 10) : 1})`,
            boxShadow: pressed ? `0 0 ${50 * hit(f, press, 20) + 10}px rgba(245,208,122,0.9)` : 'none',
          }}
        >
          {FORGE.cta} ✓
        </span>
      </div>
      {/* 光泽扫过 */}
      {sheen > 0 && sheen < 1 && (
        <div style={{ position: 'absolute', top: -200, bottom: -200, width: 260, left: lerp(-400, 1200, ease.inOut(sheen)), transform: 'rotate(18deg)', background: 'linear-gradient(90deg, rgba(255,236,190,0) 0%, rgba(255,236,190,0.35) 50%, rgba(255,236,190,0) 100%)' }} />
      )}
    </div>
  );
};

export const Forge = () => {
  const f = useCurrentFrame();
  const flip = ease.outExpo(prog(f, 0, 12));
  const cap = ease.out(prog(f, 4, 12));
  const [sx, sy] = shake(f, 16 * hit(f, 0, 14), 'forge');
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden', perspective: 2400 }}>
      <Backdrop glow={0.9} glowY={58} />
      {/* 金色光线 */}
      <AbsoluteFill style={{ opacity: 0.16 + 0.1 * hit(f, 0, 30), background: `repeating-conic-gradient(from ${f * 0.4}deg at 50% 56%, rgba(229,182,90,0.55) 0deg 4deg, rgba(229,182,90,0) 4deg 18deg)`, maskImage: 'radial-gradient(circle at 50% 56%, black 0%, transparent 62%)', WebkitMaskImage: 'radial-gradient(circle at 50% 56%, black 0%, transparent 62%)' }} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        <div style={{ position: 'absolute', left: 540, top: 1080, width: CARD_W, height: CARD_H, transform: `translate(-50%,-50%) scale(${0.9 + 0.03 * hit(f, 0, 16)}) rotateY(${(1 - flip) * -90}deg)` }}>
          <BlueprintCard f={f} />
        </div>
        <div style={{ position: 'absolute', top: 210, left: 0, right: 0, textAlign: 'center', fontFamily: F.serif, fontWeight: 900, fontSize: 92, lineHeight: 1.3, color: C.ink, letterSpacing: 2, opacity: cap, transform: `translateY(${(1 - cap) * 30}px)` }}>
          心动了？聊两句，
          <div style={{ color: C.gold }}>定成蓝图</div>
        </div>
      </AbsoluteFill>
      <Flash amount={0.5 * hit(f, 0, 8)} color={C.goldBright} />
      <Vignette strength={0.6} />
    </AbsoluteFill>
  );
};

// —— 10. 一键交给 AI 开工 ——
const KIND = {
  cmd: { color: C.ink, prefix: '' },
  ok: { color: C.ink2, prefix: '' },
  run: { color: C.gold, prefix: '' },
  dim: { color: C.ink3, prefix: '' },
};

export const Launch = () => {
  const f = useCurrentFrame();
  const collapse = ease.inExpo(prog(f, 0, 8));
  const fly = ease.inOut(prog(f, 6, 12));
  const term = ease.outExpo(prog(f, 4, 14));
  const lineGap = 5.6;
  const start = 16;
  const shown = TERMINAL.filter((_, i) => f >= start + i * lineGap);
  const LH = 50;
  const maxLines = 12;
  const scroll = Math.max(0, shown.length - maxLines) * LH;
  const smoothScroll = scroll; // 逐行跳动即可，像真终端
  const done = f >= start + (TERMINAL.length - 1) * lineGap;
  const cap = ease.out(prog(f, 2, 12));
  const [sx, sy] = shake(f, 18 * hit(f, 8, 12), 'launch');
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={0.55} glowY={60} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        {/* 金卡收成文件 */}
        {f < 20 && (
          <div style={{ position: 'absolute', left: 540, top: lerp(1080, 720, fly), transform: `translate(-50%,-50%) scale(${lerp(0.9, 0.12, collapse) * lerp(1, 0.6, fly)})`, opacity: 1 - prog(f, 14, 6), width: CARD_W, height: CARD_H }}>
            <BlueprintCard f={60} rowsAt={[0, 0, 0, 0]} press={0} />
          </div>
        )}
        {f >= 6 && f < 22 && (
          <div style={{ position: 'absolute', left: 540, top: lerp(1080, 690, fly), transform: `translate(-50%,-50%) scale(${1 - 0.3 * fly})`, display: 'flex', alignItems: 'center', gap: 16, padding: '18px 30px', borderRadius: 18, background: '#2A2316', border: `2px solid ${C.gold}`, fontFamily: F.mono, fontSize: 36, color: C.goldBright, boxShadow: `0 ${fly * 80}px ${fly * 60}px -10px rgba(229,182,90,0.5)`, opacity: 1 - prog(f, 18, 4) }}>
            📄 {LAUNCH.file}
          </div>
        )}
        {/* 终端窗口 */}
        <div
          style={{
            position: 'absolute',
            left: 50,
            right: 50,
            top: 640,
            height: 840,
            borderRadius: 28,
            background: '#0E0F12',
            border: `1.5px solid ${C.lineStrong}`,
            boxShadow: `0 60px 120px -30px rgba(0,0,0,0.9), 0 0 ${done ? 80 : 30}px rgba(229,182,90,${done ? 0.35 : 0.12})`,
            transform: `translateY(${(1 - term) * 900}px)`,
            overflow: 'hidden',
          }}
        >
          <div style={{ height: 70, display: 'flex', alignItems: 'center', gap: 14, padding: '0 28px', borderBottom: `1.5px solid ${C.line}`, background: '#16171B' }}>
            {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => (
              <span key={c} style={{ width: 20, height: 20, borderRadius: 10, background: c }} />
            ))}
            <span style={{ marginLeft: 20, fontFamily: F.mono, fontSize: 26, color: C.ink3 }}>~/pilot — agent</span>
          </div>
          <div style={{ padding: '26px 36px', height: 840 - 70, boxSizing: 'border-box', overflow: 'hidden' }}>
            <div style={{ transform: `translateY(${-smoothScroll}px)` }}>
              {shown.map((ln, i) => {
                const age = f - (start + i * lineGap);
                const chars = Math.ceil(ln.t.length * clamp01(age / 4));
                const k = KIND[ln.kind] || KIND.dim;
                const last = i === TERMINAL.length - 1;
                let txt = ln.t.slice(0, chars);
                let color = k.color;
                if (ln.kind === 'ok' && txt.startsWith('✓')) {
                  return (
                    <div key={i} style={{ height: LH, fontFamily: F.mono, fontSize: 31, whiteSpace: 'pre', color: last ? C.goldBright : color, fontWeight: last ? 700 : 400 }}>
                      <span style={{ color: last ? C.goldBright : '#4ADE80' }}>✓</span>
                      {txt.slice(1)}
                    </div>
                  );
                }
                if (ln.kind === 'cmd') {
                  return (
                    <div key={i} style={{ height: LH, fontFamily: F.mono, fontSize: 31, whiteSpace: 'pre', color }}>
                      <span style={{ color: C.gold }}>{txt.slice(0, 1)}</span>
                      {txt.slice(1)}
                    </div>
                  );
                }
                return (
                  <div key={i} style={{ height: LH, fontFamily: F.mono, fontSize: 31, whiteSpace: 'pre', color }}>
                    {txt}
                  </div>
                );
              })}
              {!done && <span style={{ display: 'inline-block', width: 18, height: 34, background: C.gold, opacity: Math.floor(f / 6) % 2 ? 1 : 0.2 }} />}
            </div>
          </div>
        </div>
        <div style={{ position: 'absolute', top: 230, left: 0, right: 0, textAlign: 'center', opacity: cap, transform: `translateY(${(1 - cap) * 30}px)` }}>
          <div style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 96, color: C.ink, letterSpacing: 2 }}>
            一键交给你的 <span style={{ color: C.gold }}>AI</span> 开工
          </div>
          <div style={{ marginTop: 22, fontFamily: F.sans, fontSize: 38, color: C.ink3, letterSpacing: 2 }}>{LAUNCH.sub}</div>
        </div>
      </AbsoluteFill>
      <Flash amount={0.3 * hit(f, 8, 8)} color={C.goldBright} />
      <Vignette strength={0.6} />
    </AbsoluteFill>
  );
};

// —— 11. 高潮：替你花掉注意力 / 把创造还给你 ——
export const Climax = () => {
  const f = useCurrentFrame();
  const h1 = hit(f, 0, 14);
  const h2 = hit(f, 60, 14);
  const [sx, sy] = shake(f, 30 * Math.max(h1, h2) + 6 * prog(f, 80, 32), 'climax');
  const zoom = 1 + 0.08 * ease.in(prog(f, 60, 52));
  const l1 = ease.outExpo(prog(f, 0, 8));
  const l2 = ease.outExpo(prog(f, 60, 8));
  const black = f >= 112;
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={1} glowY={50} />
      <AbsoluteFill style={{ opacity: 0.22 + 0.2 * Math.max(h1, h2), background: `repeating-conic-gradient(from ${f * 0.8}deg at 50% 50%, rgba(229,182,90,0.6) 0deg 3deg, rgba(229,182,90,0) 3deg 15deg)`, maskImage: 'radial-gradient(circle at 50% 50%, black 0%, transparent 70%)', WebkitMaskImage: 'radial-gradient(circle at 50% 50%, black 0%, transparent 70%)' }} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(${zoom})` }}>
        {/* 信息流碎片向外炸开 */}
        {Array.from({ length: 26 }, (_, i) => {
          const ang = random(`ca${i}`) * Math.PI * 2;
          const dist = 500 + random(`cd${i}`) * 900;
          const p = ease.outExpo(prog(f, 0, 50));
          const x = 540 + Math.cos(ang) * dist * p;
          const y = 960 + Math.sin(ang) * dist * p * 1.3;
          const it = FEED[(i * 7) % FEED.length];
          return (
            <div key={i} style={{ position: 'absolute', left: x, top: y, transform: `translate(-50%,-50%) scale(${lerp(0.1, 0.55 + random(`cs${i}`) * 0.4, p)}) rotate(${(random(`cr${i}`) - 0.5) * 90 * p}deg)`, opacity: (1 - prog(f, 30, 60)) * 0.85, filter: 'blur(1px) grayscale(0.6)' }}>
              <FeedCard it={it} w={300} style={{ position: 'relative' }} />
            </div>
          );
        })}
        {Array.from({ length: 40 }, (_, i) => {
          const ang = random(`ga${i}`) * Math.PI * 2;
          const dist = 200 + random(`gd${i}`) * 700;
          const p = ease.outExpo(prog(f, 60, 40));
          if (f < 60) return null;
          return <div key={`g${i}`} style={{ position: 'absolute', left: 540 + Math.cos(ang) * dist * p, top: 960 + Math.sin(ang) * dist * p, width: 10, height: 10, borderRadius: 5, background: C.goldBright, opacity: 1 - p * 0.7, boxShadow: '0 0 20px rgba(245,208,122,0.9)' }} />;
        })}
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 40 }}>
          <div style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 124, color: C.ink, opacity: f >= 60 ? 0.75 : 1, transform: `scale(${lerp(1.5, 1, l1)})`, letterSpacing: 4, textShadow: '0 10px 40px rgba(0,0,0,0.8)' }}>
            <Split amount={20 * h1}>{CLIMAX.a}</Split>
          </div>
          <div style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 140, color: C.gold, opacity: f >= 60 ? 1 : 0, transform: `scale(${lerp(1.6, 1, l2)})`, letterSpacing: 6, textShadow: '0 0 60px rgba(229,182,90,0.55)' }}>
            <Split amount={22 * h2}>{CLIMAX.b}</Split>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
      <Flash amount={0.45 * hits(f, [0, 60], 8)} />
      {black && <AbsoluteFill style={{ background: '#000' }} />}
      <Vignette strength={0.55} />
    </AbsoluteFill>
  );
};

// —— 12. 收尾：标志 + 口号 + 网址 ——
export const End = () => {
  const f = useCurrentFrame();
  const land = ease.outExpo(prog(f, 0, 14));
  const slogan = ease.out(prog(f, 10, 16));
  const url = pop(f, 30, { damping: 14 });
  const tail = ease.out(prog(f, 60, 16));
  const bells = hits(f, [30, 45, 60], 14);
  const settle = 1 + 0.015 * prog(f, 14, 106);
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={0.7 + 0.3 * hit(f, 0, 40)} glowY={45} />
      <AbsoluteFill style={{ transform: `scale(${settle})` }}>
        <div style={{ position: 'absolute', left: 540, top: 780, transform: `translate(-50%,-50%) scale(${lerp(1.35, 1, land)})`, opacity: Math.min(1, land * 2), filter: `drop-shadow(0 0 ${30 + 30 * bells}px rgba(229,182,90,${0.25 + 0.3 * bells}))` }}>
          <NianLockup width={820} />
        </div>
        <div style={{ position: 'absolute', top: 1000, left: 0, right: 0, textAlign: 'center', fontFamily: F.serif, fontWeight: 900, fontSize: 72, color: C.ink, letterSpacing: 4, opacity: slogan, transform: `translateY(${(1 - slogan) * 30}px)` }}>
          {END.slogan}
        </div>
        <div style={{ position: 'absolute', top: 1170, left: 0, right: 0, textAlign: 'center', opacity: Math.min(1, url), transform: `scale(${0.8 + 0.2 * Math.min(1.05, url)})` }}>
          <span style={{ display: 'inline-block', padding: '18px 44px', borderRadius: 999, border: `2.5px solid ${hexA(C.gold, 0.7)}`, background: 'rgba(229,182,90,0.1)', fontFamily: F.mono, fontSize: 50, color: C.goldBright, letterSpacing: 1 }}>{END.url}</span>
        </div>
        <div style={{ position: 'absolute', top: 1330, left: 0, right: 0, textAlign: 'center', fontFamily: F.sans, fontSize: 38, color: C.ink3, letterSpacing: 4, opacity: tail }}>
          {END.promise}
        </div>
      </AbsoluteFill>
      <Flash amount={0.6 * hit(f, 0, 10)} />
      <Vignette strength={0.6} />
    </AbsoluteFill>
  );
};
