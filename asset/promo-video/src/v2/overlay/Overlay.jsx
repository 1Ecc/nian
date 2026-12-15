// DOM 叠层：所有文字与界面。屏幕坐标的直接写像素；贴在 3D 物体上的用 projector(帧) 投影过来。
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { projector, DOT, W } from '../world/camera.js';
import { HOOK_SPARKS, INPUT, CARD_Y, COMET_PATH, bezier3, cometU, RELIGHT, relightDrift, hookScreen0 } from '../world/layout.js';
import { clamp, smooth, expOut, range, hash, backOut } from '../world/math.js';
import { WORD_PATHS } from '../../shared/brand.jsx';
import { SRC_COLOR } from '../../shared/theme.js';
import {
  VOICES, ASH, THIS_TIME, IDEA, CATCH, WATCH, DAILY, NURTURE, WAKE, BLUEPRINT, BUILD, BLOOM, END,
} from '../copy.js';
import { FONT, INK, B, Reveal, BlowAway, Line, Glass, Seal, env } from './kit.jsx';

const abs = (style) => ({ position: 'absolute', ...style });

// ---------- 0–7.5 拍：念头旁边的心里话 ----------
const HookVoices = ({ f }) => {
  const beat = f / 30;
  if (beat >= 7.5) return null;
  const P = projector(f);
  return HOOK_SPARKS.map((s, k) => {
    if (beat < k) return null;
    const q = P(s.p);
    const right = s.side === 'right';
    const size = k === 0 ? 72 : 46;
    const style = abs({
      top: q.y - size * 0.62,
      ...(right ? { left: q.x + 36 } : { right: W - q.x + 36 }),
      fontFamily: FONT.serif,
      fontWeight: k === 0 ? 700 : 400,
      fontSize: size,
      color: INK.paper,
      textShadow: '0 0 26px rgba(232,185,92,0.4), 0 2px 12px rgba(0,0,0,0.6)',
      whiteSpace: 'nowrap',
    });
    return (
      <div key={k} style={style}>
        {beat >= s.die ? <BlowAway text={VOICES[k]} f={f} at={s.die} /> : <Reveal text={VOICES[k]} f={f} at={k === 0 ? -1 : k} stagger={1.6} dur={12} />}
      </div>
    );
  });
};

// ---------- 51.5–52.6 拍：同样四句话，回到开头的位置，这次是金色的 ----------
const RelitVoices = ({ f }) => {
  const beat = f / 30;
  if (beat < HOOK_SPARKS[3].relight || beat >= RELIGHT.voicesOut + 0.2) return null;
  const pos = hookScreen0();
  const d = relightDrift(beat); // 和金点一起往画面中心挪一点、缩 5%
  return HOOK_SPARKS.map((s, k) => {
    if (beat < s.relight) return null;
    const q = pos[k];
    const right = s.side === 'right';
    const size = k === 0 ? 72 : 46;
    const dx = (W / 2 - q.x) * 0.015 * d;
    const dy = (960 - q.y) * 0.015 * d;
    const style = abs({
      top: q.y - size * 0.62,
      ...(right ? { left: q.x + 36 } : { right: W - q.x + 36 }),
      transform: `translate(${dx}px, ${dy}px) scale(${1 - 0.05 * d})`,
      transformOrigin: right ? `${-36}px 50%` : `calc(100% + 36px) 50%`,
      fontFamily: FONT.serif,
      fontWeight: k === 0 ? 700 : 500,
      fontSize: size,
      color: INK.goldHot,
      textShadow: '0 0 30px rgba(232,185,92,0.65), 0 2px 12px rgba(0,0,0,0.6)',
      whiteSpace: 'nowrap',
    });
    return (
      <div key={k} style={style}>
        {/* 整句一起亮（4 帧），四句同时清楚的时间尽量长；退场压到 4.5 帧 */}
        <Reveal text={VOICES[k]} f={f} at={s.relight} stagger={0} dur={4} out={RELIGHT.voicesOut} outDur={4.5} rise={0.08} blur={8} />
      </div>
    );
  });
};

// ---------- 5.4–7.5 拍：137 / 0（首句吹散后才进，0 在 6.3 拍砸下，两个数一起停 0.6 秒） ----------
const AshCount = ({ f }) => {
  const beat = f / 30;
  if (beat < 5.4 || beat >= 7.5) return null;
  const n = ASH.count * expOut(range(beat, 5.45, 6.15));
  const zero = beat >= 6.3;
  const zp = zero ? clamp((f - B(6.3)) / 6) : 0;
  return (
    <>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 55%)', opacity: env(f, 5.4, undefined, 10) }} />
      <div style={abs({ top: 300, left: 0, right: 0, textAlign: 'center', opacity: env(f, 5.42, undefined, 8) })}>
        <div style={{ fontFamily: FONT.sans, fontSize: 34, letterSpacing: '0.32em', color: INK.dim }}>{ASH.label}</div>
        <div style={{ fontFamily: FONT.num, fontWeight: 200, fontSize: 240, lineHeight: 1.05, color: INK.paper, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>{Math.round(n)}</div>
      </div>
      {zero && (
        <div style={abs({ top: 680, left: 0, right: 0, textAlign: 'center' })}>
          <div style={{ fontFamily: FONT.sans, fontSize: 34, letterSpacing: '0.32em', color: INK.dim, opacity: zp }}>{ASH.doneLabel}</div>
          <div
            style={{
              fontFamily: FONT.num,
              fontWeight: 700,
              fontSize: 240,
              lineHeight: 1.05,
              color: INK.paper,
              transform: `scale(${1 + (1 - expOut(zp)) * 0.7})`,
              filter: `blur(${(1 - zp) * 10}px)`,
              textShadow: '0 0 40px rgba(255,255,255,0.25)',
            }}
          >
            {ASH.done}
          </div>
        </div>
      )}
    </>
  );
};

// ---------- 8–11.4 拍：这一次—— / 输入框 ----------
const ThisTime = ({ f }) => {
  const beat = f / 30;
  if (beat < 7.95 || beat >= 11.2) return null;
  return (
    <Line y={570} size={112} weight={900} spacing="0.04em">
      <Reveal text={THIS_TIME} f={f} at={8} stagger={4} dur={16} out={10.95} outDur={8} rise={0.2} blur={20} />
    </Line>
  );
};

const InputBar = ({ f }) => {
  const beat = f / 30;
  if (beat < 8.25 || beat >= 11.45) return null;
  const a = env(f, 8.3, 11.05, 12, 9);
  // 8.7–10 拍打完（和配乐的 13 声键音对齐），整句停够 1 拍再回车
  const typed = beat < 8.7 ? 0 : Math.min(Array.from(IDEA).length, Math.floor((beat - 8.7) / (1.3 / 13)) + 1);
  const text = Array.from(IDEA).slice(0, typed).join('');
  const sent = beat >= 11;
  const textA = sent ? 1 - smooth((beat - 11) / 0.12) : 1;
  const press = sent ? 1 - 0.14 * Math.exp(-(f - B(11)) / 3) : 1;
  const caretOn = !sent && Math.floor(f / 15) % 2 === 0;
  const H = 132;
  return (
    <div style={abs({ left: 0, right: 0, top: INPUT.y - H / 2, height: H, opacity: a, transform: `translateY(${(1 - a) * 30}px) scale(${0.97 + 0.03 * a})` })}>
      <Glass style={{ left: 54, right: 54, top: 0, height: H, borderRadius: H / 2 }} tint="rgba(26,24,22,0.48)" border="rgba(255,255,255,0.16)">
        <div style={abs({ left: 40, top: H / 2 - 12, width: 24, height: 24, borderRadius: 12, background: INK.gold, boxShadow: '0 0 18px rgba(232,185,92,0.8)' })} />
        <div
          style={abs({
            right: 20,
            top: H / 2 - 44,
            width: 88,
            height: 88,
            borderRadius: 44,
            background: typed > 0 ? INK.gold : 'rgba(255,255,255,0.12)',
            transform: `scale(${press})`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: typed > 0 ? '0 0 30px rgba(232,185,92,0.5)' : 'none',
          })}
        >
          <svg width="40" height="40" viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7" stroke="#16130E" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
      </Glass>
      <div style={abs({ left: 0, right: 0, top: 0, height: H, display: 'flex', alignItems: 'center', justifyContent: 'center', font: INPUT.font, color: sent ? INK.goldHot : INK.paper, opacity: textA, whiteSpace: 'pre' })}>
        {typed === 0 ? <span style={{ color: INK.faint, fontWeight: 400 }}>记下一闪而过的念头…</span> : text}
        {typed > 0 && <span style={{ display: 'inline-block', width: 3, height: 58, marginLeft: 4, background: INK.gold, opacity: caretOn ? 1 : 0 }} />}
      </div>
    </div>
  );
};

// ---------- 12–16 拍：接住。/ 字标 ----------
const Wordmark = ({ width = 380, color = INK.paper, reveal = 1 }) => (
  <svg width={width} height={(width * 129) / 370} viewBox="120 -13 370 129" style={{ overflow: 'visible' }}>
    {WORD_PATHS.map((p, i) => {
      const t = clamp(reveal * 4 - i);
      return (
        <g key={i} opacity={t} transform={`translate(${(1 - t) * 30} 0)`}>
          <path d={p.d} transform={p.t} fill={color} fillRule={p.evenodd ? 'evenodd' : 'nonzero'} />
        </g>
      );
    })}
    {reveal > 0.3 && <circle cx="245" cy="2" r={7 * clamp((reveal - 0.3) * 3)} fill={INK.gold} />}
  </svg>
);

const Catch = ({ f }) => {
  const beat = f / 30;
  if (beat < 11.95 || beat >= 16.5) return null;
  const lock = env(f, 14, 16.1, 12, 10);
  return (
    <>
      {beat < 14.2 && (
        <Line y={210} size={168} weight={900} spacing="0.06em" style={{ textShadow: '0 0 60px rgba(232,185,92,0.35)' }}>
          <Reveal text={CATCH.word} f={f} at={12} stagger={4} dur={14} out={13.75} outDur={9} rise={0.12} blur={24} />
        </Line>
      )}
      {beat >= 14 && (
        <div style={abs({ top: 200, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: lock })}>
          <Wordmark width={400} reveal={clamp((f - B(14)) / 18)} />
          <div style={{ marginTop: 34, fontFamily: FONT.sans, fontSize: 40, letterSpacing: '0.14em', color: INK.dim }}>
            <Reveal text={CATCH.tagline} f={f} at={14.4} stagger={1.2} dur={14} />
          </div>
        </div>
      )}
    </>
  );
};

// ---------- 16–24 拍：盯全网 / 只留 3 件 / 拍板 ----------
// 5 个信源标签手工排在拱门上方那条信息河的光带里（18.5 拍的机位下河在 y≈500–780），
// 钉在屏幕上不跟粒子跑，观众才读得清；顺序对应 17–19 拍的 5 声信号音
const SOURCE_SPOTS = [
  { x: 250, y: 545 },
  { x: 735, y: 520 },
  { x: 470, y: 655 },
  { x: 905, y: 690 },
  { x: 190, y: 775 },
];
const SourceChips = ({ f }) => {
  const beat = f / 30;
  if (beat < 16.9 || beat >= 20.4) return null;
  return WATCH.sources.map((name, j) => {
    const at = 17 + j * 0.5; // 跟配乐 17–19 拍的 5 声信号音一一对应
    const a = env(f, at, 19.9, 8, 10);
    if (a <= 0) return null;
    const { x, y } = SOURCE_SPOTS[j];
    const drift = (f - B(at)) * -0.35;
    return (
      <div key={j} style={abs({ left: x, top: y + drift, transform: `translate(-50%, -50%) scale(${0.85 + 0.15 * a})`, opacity: a })}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 26px',
            borderRadius: 40,
            background: 'rgba(16,20,30,0.72)',
            border: '1px solid rgba(169,194,255,0.32)',
            backdropFilter: 'blur(10px)',
            fontFamily: FONT.sans,
            fontSize: 36,
            color: '#DCE6FF',
            whiteSpace: 'nowrap',
            boxShadow: '0 0 24px rgba(120,150,255,0.18)',
          }}
        >
          <span style={{ width: 14, height: 14, borderRadius: 7, background: SRC_COLOR[name] || '#A9C2FF' }} />
          {name}
        </div>
      </div>
    );
  });
};

const Watch = ({ f }) => {
  const beat = f / 30;
  if (beat < 16.2 || beat >= 24.8) return null;
  return (
    <>
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0) 30%)' }} />
      {beat < 20.1 && (
        <Line y={200}>
          <Reveal text={WATCH.title} f={f} at={16.4} stagger={1.6} dur={14} out={19.75} outDur={8} accent={WATCH.titleAccent} />
        </Line>
      )}
      {beat < 20.1 && (
        <div style={abs({ top: 320, left: 0, right: 0, textAlign: 'center', opacity: env(f, 17, 19.75, 8, 8) })}>
          <span style={{ fontFamily: FONT.sans, fontSize: 38, color: INK.dim, letterSpacing: '0.08em' }}>{WATCH.scan}</span>
        </div>
      )}
      {beat >= 20 && (
        <Line y={200}>
          <Reveal text={WATCH.keep} f={f} at={20} stagger={1.4} dur={12} out={24.1} outDur={8} accent={WATCH.keepAccent} />
        </Line>
      )}
      {beat >= 22 && (
        <Line y={318} size={40} weight={400} family={FONT.sans} color={INK.dim} spacing="0.12em">
          <Reveal text={WATCH.decide} f={f} at={22} stagger={1.5} dur={10} out={24.1} outDur={8} accent="拍板" />
        </Line>
      )}
      {DAILY.map((d, k) => {
        const at = 20.5 + k * 0.5;
        const keep = k === 1; // 「再等等」那张：后面替你养着的就是它
        const outAt = keep ? 24.3 : 23.8;
        const a = env(f, at, outAt, 10, 10);
        if (a <= 0) return null;
        const pop = expOut(clamp((f - B(at)) / 12));
        const flash = Math.exp(-Math.max(0, f - B(at)) / 8);
        const stampAt = 22 + k * 0.5;
        const kick = f >= B(stampAt) ? Math.exp(-(f - B(stampAt)) / 4) : 0;
        const press = f >= B(stampAt) - 4 && f < B(stampAt) ? 1 - 0.03 * Math.sin(((f - B(stampAt) + 4) / 4) * Math.PI) : 1; // 落印前 4 帧轻轻按下去
        const hold = keep && beat >= 22.6 ? smooth((beat - 22.6) / 0.4) : 0;
        const out = f >= B(outAt) ? smooth((f - B(outAt)) / 10) : 0;
        const CH = 132;
        return (
          <div key={k} style={abs({ left: 0, right: 0, top: CARD_Y[k] - CH / 2, height: CH, opacity: a, transform: `translateY(${out * 40 + kick * 6}px) scale(${(0.94 + 0.06 * pop) * press * (1 + 0.025 * hold)})`, filter: `blur(${(1 - pop) * 8}px)` })}>
            <Glass style={{ left: 50, right: 50, top: 0, height: CH, borderRadius: 28 }} tint="rgba(16,15,14,0.86)" border={`rgba(232,185,92,${0.18 + 0.6 * Math.max(flash, hold * 0.7)})`} glow={30 * Math.max(flash, hold * 0.6)}>
              <div style={abs({ left: 34, top: 0, height: CH, display: 'flex', alignItems: 'center', gap: 22 })}>
                <span style={{ fontFamily: FONT.mono, fontSize: 32, color: INK.gold, opacity: 0.9 }}>{d.no}</span>
                <span style={{ fontFamily: FONT.sans, fontSize: 40, color: INK.paper, whiteSpace: 'nowrap' }}>{d.title}</span>
              </div>
              <div style={abs({ right: 22, top: 0, height: CH, display: 'flex', alignItems: 'center' })}>
                <Seal kind={d.stamp} f={f} at={stampAt} size={40} />
              </div>
              {/* 落印前 6 帧：一个指尖点下去的涟漪，表示是你拍的板 */}
              {f >= B(stampAt) - 6 && f < B(stampAt) + 10 && (
                <div style={abs({ right: 70, top: CH / 2 - 40, width: 80, height: 80, borderRadius: 40, border: `3px solid rgba(255,236,200,${0.85 * (1 - range(f, B(stampAt) - 6, B(stampAt) + 10))})`, background: `rgba(255,236,200,${f < B(stampAt) ? 0.22 : 0})`, transform: `scale(${0.4 + 1.1 * range(f, B(stampAt) - 6, B(stampAt) + 10)})` })} />
              )}
            </Glass>
          </div>
        );
      })}
    </>
  );
};

// ---------- 24–40 拍：你的念头养着 → 叫醒 ----------
const Nurture = ({ f }) => {
  const beat = f / 30;
  if (beat < 24.4 || beat >= 40.3) return null;
  const P = projector(f);
  const q = P(DOT);
  const day = 1 + Math.floor(42 * Math.pow(range(beat, 24.8, 32), 1.8));
  const ringA = env(f, 24.8, 32.6, 14, 14);
  const R = 0.78 * q.scale;
  const tagA = env(f, 24.9, 39.6, 14, 14);
  const missA = env(f, 26, 39.6, 14, 14);
  const filled = beat >= 36;
  const fillP = filled ? clamp((f - B(36)) / 8) : 0;
  const tagTop = q.y + R * 1.06 + 56; // 刻度环下缘再往下留 56 像素
  return (
    <>
      {beat < 32.2 && (
        <Line y={200}>
          <Reveal text={NURTURE.title} f={f} at={24.6} stagger={1.6} dur={14} out={31.8} outDur={10} accent="养着" />
        </Line>
      )}
      {ringA > 0 && (
        <svg style={abs({ left: 0, top: 0, width: 1080, height: 1920, opacity: ringA })} viewBox="0 0 1080 1920">
          {Array.from({ length: 43 }, (_, i) => {
            const th = -Math.PI / 2 + (i / 43) * Math.PI * 2;
            const lit = i < day;
            const r0 = R * 0.93;
            const r1 = R * (lit ? 1.06 : 1.0);
            return (
              <line
                key={i}
                x1={q.x + Math.cos(th) * r0}
                y1={q.y + Math.sin(th) * r0}
                x2={q.x + Math.cos(th) * r1}
                y2={q.y + Math.sin(th) * r1}
                stroke={lit ? INK.gold : 'rgba(246,241,231,0.22)'}
                strokeWidth={lit ? 4 : 2}
                strokeLinecap="round"
                style={lit ? { filter: 'drop-shadow(0 0 6px rgba(232,185,92,0.8))' } : undefined}
              />
            );
          })}
        </svg>
      )}
      {ringA > 0 && (
        <div style={abs({ left: q.x - 150, width: 300, textAlign: 'center', top: q.y - R - 92, opacity: ringA, fontFamily: FONT.mono, fontSize: 30, color: INK.gold, whiteSpace: 'nowrap', textShadow: '0 0 14px rgba(232,185,92,0.6), 0 0 4px rgba(0,0,0,0.8)' })}>
          第 <span style={{ fontSize: 44, fontVariantNumeric: 'tabular-nums' }}>{day}</span> 天
        </div>
      )}
      {tagA > 0 && (
        <div style={abs({ left: 0, right: 0, top: tagTop, display: 'flex', justifyContent: 'center', opacity: tagA, transform: `translateY(${(1 - tagA) * 20}px)` })}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 28px', borderRadius: 40, background: 'rgba(24,21,17,0.6)', border: '1px solid rgba(232,185,92,0.35)', backdropFilter: 'blur(16px)', fontFamily: FONT.sans, fontSize: 34, color: INK.paper, whiteSpace: 'nowrap' }}>
            <span style={{ width: 16, height: 16, borderRadius: 8, background: INK.gold, boxShadow: '0 0 12px rgba(232,185,92,0.9)' }} />
            {IDEA}
          </div>
        </div>
      )}
      {missA > 0 && (
        <div style={abs({ left: 0, right: 0, top: tagTop + 96, display: 'flex', justifyContent: 'center', opacity: missA })}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '14px 26px',
              borderRadius: 22,
              border: filled ? `2px solid rgba(232,185,92,${0.5 + 0.5 * fillP})` : '2px dashed rgba(246,241,231,0.35)',
              background: filled ? `rgba(232,185,92,${0.16 * fillP + 0.04})` : 'rgba(14,14,16,0.45)',
              boxShadow: filled ? `0 0 ${50 * Math.exp(-(f - B(36)) / 20) + 16}px rgba(232,185,92,0.45)` : 'none',
              fontFamily: FONT.sans,
              fontSize: 29,
              color: filled ? INK.paper : INK.dim,
              whiteSpace: 'nowrap',
              transform: `scale(${1 + 0.08 * (filled ? Math.exp(-(f - B(36)) / 6) : 0)})`,
            }}
          >
            <span style={{ fontSize: 24, letterSpacing: '0.1em', color: filled ? INK.goldHot : INK.faint }}>{filled ? '✓ 补齐了' : NURTURE.missingLabel}</span>
            {NURTURE.missing}
          </div>
        </div>
      )}
    </>
  );
};

const Wake = ({ f }) => {
  const beat = f / 30;
  if (beat < 32.2 || beat >= 40.4) return null;
  const P = projector(f);
  const head = P(bezier3(COMET_PATH, cometU(beat)));
  // 新动静：钉在画面上方，不跟着彗星跑；一根细引线连到彗星头
  const newsA = env(f, 32.3, 35.6, 10, 8);
  const flash = beat >= 36 ? 0.55 * Math.exp(-(beat - 36) / 0.09) : 0;
  // 叫醒卡：在「今日」最上面，不是系统推送
  const cIn = beat >= 36.5 ? backOut(clamp((f - B(36.5)) / 16), 1.2) : 0;
  const cOut = beat >= 39.7 ? smooth((f - B(39.7)) / 9) : 0;
  const chatPress = beat >= 39.2 ? Math.exp(-(f - B(39.2)) / 5) : 0;
  const [pre, post] = WAKE.comet.split(WAKE.cometAccent);
  return (
    <>
      {newsA > 0 && (
        <>
          <svg style={abs({ left: 0, top: 0, width: 1080, height: 1920, opacity: newsA * 0.55 })} viewBox="0 0 1080 1920">
            <line x1={540} y1={440} x2={head.x} y2={head.y} stroke="#A9C2FF" strokeWidth={1.5} strokeDasharray="4 8" />
          </svg>
          <div style={abs({ left: 60, right: 60, top: 270, opacity: newsA, transform: `translateY(${(1 - newsA) * -16}px)` })}>
            <Glass style={{ left: 0, right: 0, top: 0, height: 170, borderRadius: 30 }} tint="rgba(12,16,26,0.72)" border="rgba(169,194,255,0.42)" blur={20} glow={0}>
              <div style={abs({ left: 40, top: 30, fontFamily: FONT.sans, fontSize: 28, letterSpacing: '0.14em', color: INK.cool })}>● {WAKE.cometTag}</div>
              <div style={abs({ left: 40, top: 78, fontFamily: FONT.sans, fontWeight: 600, fontSize: 46, color: '#EEF3FF', whiteSpace: 'nowrap' })}>
                {pre}<span style={{ color: INK.goldHot }}>{WAKE.cometAccent}</span>{post}
              </div>
            </Glass>
          </div>
        </>
      )}
      {cIn > 0 && cOut < 1 && (
        <div style={abs({ left: 60, right: 60, top: 300, height: 250, opacity: clamp(cIn) * (1 - cOut), transform: `translateY(${(1 - cIn) * 40 - cOut * 30}px) scale(${0.94 + 0.06 * cIn})` })}>
          <Glass style={{ inset: 0, borderRadius: 34 }} tint="rgba(20,17,13,0.82)" border="rgba(232,185,92,0.55)" blur={26} glow={24 + 40 * Math.exp(-Math.max(0, f - B(36.5)) / 14)}>
            <div style={abs({ left: 40, top: 30, fontFamily: FONT.sans, fontSize: 26, letterSpacing: '0.12em', color: INK.gold })}>● {WAKE.cardTag}</div>
            <div style={abs({ left: 40, top: 74, fontFamily: FONT.serif, fontWeight: 700, fontSize: 48, color: INK.paper, whiteSpace: 'nowrap' })}>{WAKE.card}</div>
            <div style={abs({ left: 40, top: 160, display: 'flex', gap: 14, alignItems: 'center' })}>
              {[WAKE.chat, null, ...WAKE.verdicts].map((t, i) => t === null ? (
                <span key="sep" style={{ width: 1, height: 40, margin: '0 8px', background: 'rgba(255,255,255,0.18)' }} />
              ) : (
                <span
                  key={t}
                  style={{
                    padding: '12px 28px',
                    borderRadius: 30,
                    fontFamily: FONT.sans,
                    fontSize: 30,
                    fontWeight: i === 0 ? 600 : 400,
                    color: i === 0 ? '#17130C' : INK.paper,
                    background: i === 0 ? (chatPress > 0 ? INK.goldHot : INK.gold) : 'rgba(255,255,255,0.08)',
                    border: i === 0 ? 'none' : '1px solid rgba(255,255,255,0.16)',
                    transform: i === 0 ? `scale(${1 - 0.08 * chatPress})` : undefined,
                    boxShadow: i === 0 ? `0 0 ${18 + 40 * chatPress}px rgba(232,185,92,${0.4 + 0.4 * chatPress})` : 'none',
                  }}
                >
                  {t}
                </span>
              ))}
            </div>
          </Glass>
        </div>
      )}
      {beat >= 37.4 && (
        <Line y={180} size={76}>
          <Reveal text={WAKE.title} f={f} at={37.4} stagger={1.6} dur={14} out={39.8} outDur={8} accent="叫醒你" />
        </Line>
      )}
      {flash > 0.01 && <AbsoluteFill style={{ background: '#FFF8EC', opacity: flash }} />}
    </>
  );
};

// ---------- 40–46 拍：蓝图卡 ----------
const Blueprint = ({ f }) => {
  const beat = f / 30;
  if (beat < 39.9 || beat >= 46.7) return null;
  const a = env(f, 40, undefined, 12);
  const draw = expOut(range(beat, 40, 40.9));
  const fold = beat >= 46 ? expOut(clamp((f - B(46)) / 14)) : 0;
  const pressed = beat >= 45;
  // 就这么定（45 拍按下 → 已定稿）→ 45.35 拍换成「一键复制指令」→ 45.75 拍按下 → 已复制开工指令
  const copyStage = beat < 45.35 ? 0 : beat < 45.75 ? 1 : 2;
  const pressAt = copyStage === 2 ? 45.75 : 45;
  const press = pressed ? 1 - 0.08 * Math.exp(-(f - B(pressAt)) / 4) : 1;
  const top = 400;
  const h = 960;
  const per = 2 * (940 + h);
  return (
    <>
      {beat < 46.1 && (
        <Line y={200}>
          <Reveal text={BLUEPRINT.title} f={f} at={40.2} stagger={1.4} dur={14} out={45.8} outDur={8} accent="蓝图" />
        </Line>
      )}
      <div
        style={abs({
          left: 70,
          top,
          width: 940,
          height: h,
          opacity: a * (1 - fold),
          transform: `translate(${fold * 120}px, ${-fold * 260}px) scale(${1 - 0.75 * fold})`,
          transformOrigin: '50% 30%',
        })}
      >
        <Glass style={{ inset: 0, borderRadius: 40 }} tint="rgba(12,11,10,0.8)" border="rgba(232,185,92,0.08)" blur={44} />
        <svg style={abs({ inset: 0, overflow: 'visible' })} width={940} height={h}>
          <rect x={1} y={1} width={938} height={h - 2} rx={40} fill="none" stroke={INK.gold} strokeWidth={2.5} strokeDasharray={per} strokeDashoffset={per * (1 - draw)} style={{ filter: 'drop-shadow(0 0 8px rgba(232,185,92,0.8))' }} />
        </svg>
        <div style={abs({ left: 56, top: 50, fontFamily: FONT.sans, fontSize: 28, letterSpacing: '0.2em', color: INK.gold, opacity: env(f, 40.4, undefined, 10) })}>蓝图</div>
        <div style={abs({ left: 56, top: 100, fontFamily: FONT.serif, fontWeight: 700, fontSize: 54, color: INK.paper })}>
          <Reveal text={BLUEPRINT.card} f={f} at={40.5} stagger={1.2} dur={12} />
        </div>
        {BLUEPRINT.chat.map((m, k) => {
          const at = 40.5 + k * 0.4;
          const ma = env(f, at, undefined, 9);
          const me = m.who === 'me';
          return (
            <div key={`c${k}`} style={abs({ left: 56, right: 56, top: 196 + k * 92, display: 'flex', justifyContent: me ? 'flex-end' : 'flex-start', opacity: ma, transform: `translateY(${(1 - ma) * 16}px)` })}>
              <span style={{ padding: '14px 26px', borderRadius: 28, borderBottomRightRadius: me ? 8 : 28, borderBottomLeftRadius: me ? 28 : 8, fontFamily: FONT.sans, fontSize: 34, color: me ? '#17130C' : INK.paper, background: me ? 'rgba(232,185,92,0.92)' : 'rgba(255,255,255,0.08)', border: me ? 'none' : '1px solid rgba(255,255,255,0.12)', whiteSpace: 'nowrap' }}>{m.text}</span>
            </div>
          );
        })}
        {BLUEPRINT.rows.map((r, k) => {
          const at = 41.3 + k * 0.4;
          const ra = env(f, at, undefined, 10);
          const sweep = range(f, B(at), B(at) + 16);
          return (
            <div key={k} style={abs({ left: 56, right: 56, top: 400 + k * 124, height: 112, opacity: ra, transform: `translateX(${(1 - ra) * 24}px)`, borderTop: '1px solid rgba(232,185,92,0.18)', overflow: 'hidden' })}>
              <div style={abs({ left: 0, top: 22, fontFamily: FONT.sans, fontSize: 26, color: 'rgba(232,185,92,0.85)', letterSpacing: '0.08em' })}>{r.k}</div>
              <div style={abs({ left: 0, top: 58, fontFamily: FONT.sans, fontSize: 36, color: INK.paper, whiteSpace: 'nowrap' })}>{r.v}</div>
              {sweep > 0 && sweep < 1 && <div style={abs({ top: 0, bottom: 0, width: 220, left: -220 + sweep * 1100, background: 'linear-gradient(90deg, rgba(255,213,138,0) 0%, rgba(255,213,138,0.22) 50%, rgba(255,213,138,0) 100%)' })} />}
            </div>
          );
        })}
        <div
          style={abs({
            right: 56,
            bottom: 52,
            height: 96,
            padding: '0 44px',
            borderRadius: 48,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: pressed ? INK.goldHot : INK.gold,
            color: '#17130C',
            fontFamily: FONT.sans,
            fontWeight: 600,
            fontSize: 36,
            opacity: env(f, 43.6, undefined, 10),
            transform: `scale(${press})`,
            boxShadow: pressed ? `0 0 ${60 * Math.exp(-(f - B(pressAt)) / 12) + 20}px rgba(232,185,92,0.7)` : '0 0 20px rgba(232,185,92,0.35)',
          })}
        >
          {copyStage === 0 ? (pressed ? `${BLUEPRINT.fixed} ✓` : BLUEPRINT.cta) : copyStage === 1 ? BLUEPRINT.copy : `✓ ${BLUEPRINT.copied}`}
        </div>
      </div>
    </>
  );
};

// ---------- 46–52 拍：开工指令交给你的 AI → 做出来了 ----------
// 配乐里提醒铃声五个音的实际起音（拍），波形跟着它跳
const TUNE = [48.5, 49.37, 49.93, 50.39, 51.05];
const Build = ({ f }) => {
  const beat = f / 30;
  if (beat < 45.9 || beat >= 52.4) return null;
  const termA = env(f, 46.15, 48, 10, 8);
  const phoneIn = beat >= 48 ? expOut(clamp((f - B(48)) / 18)) : 0;
  const phoneOut = beat >= 51.15 ? smooth((f - B(51.15)) / 10) : 0; // 51.5 拍开头的四个念头要回到画面上，手机先让开
  const notes = TUNE;
  return (
    <>
      {beat < 48.2 && (
        <Line y={200}>
          <Reveal text={BUILD.title} f={f} at={46.0} stagger={1.6} dur={12} out={47.9} outDur={7} accent={BUILD.titleAccent} />
        </Line>
      )}
      {beat >= 48 && (
        <Line y={200}>
          <Reveal text={BUILD.done} f={f} at={48.1} stagger={1.4} dur={12} out={51.4} outDur={8} accent="做出来了" />
        </Line>
      )}
      {termA > 0 && (
        <div style={abs({ left: 0, right: 0, top: 440, height: 330, opacity: termA, transform: `translateY(${(1 - termA) * 30}px)` })}>
          <Glass style={{ left: 50, right: 50, top: 0, height: 330, borderRadius: 30 }} tint="rgba(12,11,10,0.86)" border="rgba(232,185,92,0.22)" blur={24}>
            <div style={abs({ left: 44, top: 26, fontFamily: FONT.sans, fontSize: 28, color: INK.faint, letterSpacing: '0.06em' })}>{BUILD.window}</div>
            {/* 粘贴是一下子贴进去的，带一闪；后两行是 AI 在跑 */}
            {beat >= 46.25 && (
              <div style={abs({ left: 30, right: 30, top: 84, padding: '10px 14px', borderRadius: 14, fontFamily: FONT.sans, fontSize: 36, color: INK.paper, whiteSpace: 'nowrap', background: `rgba(232,185,92,${0.08 + 0.3 * Math.exp(-(f - B(46.25)) / 6)})` })}>
                {BUILD.paste}
              </div>
            )}
            {BUILD.terminal.map((line, i) => {
              const at = 46.55 + i * 0.3;
              const chars = Array.from(line);
              const shown = Math.max(0, Math.min(chars.length, Math.floor((f - B(at)) * 1.6)));
              if (shown <= 0) return null;
              return (
                <div key={i} style={abs({ left: 44, top: 170 + i * 70, fontFamily: FONT.sans, fontSize: 40, color: '#E9D9B5', whiteSpace: 'pre' })}>
                  <span style={{ color: '#7BD88F' }}>✓</span>{chars.slice(1, shown).join('')}
                </div>
              );
            })}
          </Glass>
        </div>
      )}
      {phoneIn > 0 && phoneOut < 1 && (
        <div style={abs({ left: 540 - 250, top: 400 + (1 - phoneIn) * 120, width: 500, height: 1000, opacity: phoneIn * (1 - phoneOut), transform: `scale(${0.92 + 0.08 * phoneIn - phoneOut * 0.1})`, filter: `blur(${(1 - phoneIn) * 10}px)` })}>
          <div style={abs({ inset: 0, borderRadius: 76, background: '#0C0B0A', border: '2px solid rgba(255,255,255,0.16)', boxShadow: '0 40px 120px rgba(0,0,0,0.7), 0 0 80px rgba(232,185,92,0.18), inset 0 0 0 10px #050505' })} />
          <div style={abs({ left: 14, right: 14, top: 14, bottom: 14, borderRadius: 64, overflow: 'hidden', background: 'radial-gradient(ellipse 90% 60% at 50% 42%, #2A2114 0%, #120F0B 60%, #0B0A08 100%)' })}>
            <div style={abs({ left: 40, top: 30, fontFamily: FONT.num, fontWeight: 600, fontSize: 26, color: INK.paper })}>{BUILD.phoneTime}</div>
            <div style={abs({ left: 0, right: 0, top: 120, textAlign: 'center', fontFamily: FONT.sans, fontSize: 30, color: INK.dim, letterSpacing: '0.1em' })}>给妈妈的提醒</div>
            {[0, 1, 2].map((k) => {
              const start = 48.5 + k * 0.66;
              const t = beat >= start ? ((beat - start) % 2) / 2 : -1;
              if (t < 0) return null;
              return <div key={k} style={abs({ left: '50%', top: 420, width: 300, height: 300, marginLeft: -150, marginTop: -150, borderRadius: 150, border: '3px solid rgba(232,185,92,0.7)', transform: `scale(${1 + t * 0.7})`, opacity: (1 - t) * 0.8 })} />;
            })}
            <div style={abs({ left: '50%', top: 420, width: 300, height: 300, marginLeft: -150, marginTop: -150, borderRadius: 150, background: 'radial-gradient(circle at 40% 35%, #FFE3A8 0%, #E8B95C 55%, #B8862D 100%)', boxShadow: '0 0 80px rgba(232,185,92,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT.serif, fontWeight: 900, fontSize: 58, color: '#2A1C08' })}>
              {BUILD.phoneButton}
            </div>
            <div style={abs({ left: 50, right: 50, top: 650, height: 110, display: 'flex', alignItems: 'center', justifyContent: 'space-between' })}>
              {Array.from({ length: 26 }, (_, i) => {
                let e = 0;
                notes.forEach((nb, j) => {
                  const d = beat - nb;
                  const len = (notes[j + 1] ?? nb + 0.8) - nb;
                  if (d >= 0 && d < len) e = Math.max(e, Math.exp(-d * (3 / len)) * (0.55 + 0.45 * Math.sin(i * 0.9 + nb * 3) ** 2));
                });
                const h = 8 + 96 * e * (0.5 + 0.5 * Math.sin(i * 0.55 + f * 0.25) ** 2);
                return <span key={i} style={{ width: 8, height: h, borderRadius: 4, background: INK.gold, opacity: 0.5 + 0.5 * e, boxShadow: e > 0.2 ? '0 0 10px rgba(232,185,92,0.7)' : 'none' }} />;
              })}
            </div>
            <div style={abs({ left: 0, right: 0, top: 790, textAlign: 'center', fontFamily: FONT.sans, fontSize: 34, color: INK.paper, opacity: env(f, 48.6, undefined, 10) })}>{BUILD.phoneLine}</div>
          </div>
        </div>
      )}
    </>
  );
};

// ---------- 52–56 拍：让每个念头，都有下文。 ----------
const Bloom = ({ f }) => {
  const beat = f / 30;
  if (beat < 52.9 || beat >= 55.9) return null;
  // 字底下的暗晕跟着字一起退（55.2–55.6 拍），否则 55.9 拍组件卸载时中间会突然跳亮
  return (
    <>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 80% 30% at 50% 47%, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 70%)', opacity: env(f, 52.95, 55.2, 8, 12) }} />
      {/* 53.1 拍才进：先让四个点飞完、落定，再由标题接管画面 */}
      <Line y={760} size={124} weight={900} spacing="0.04em">
        <Reveal text={BLOOM[0]} f={f} at={53.1} stagger={1.2} dur={9} out={55.2} outDur={6} rise={0.18} blur={18} />
      </Line>
      <Line y={930} size={124} weight={900} spacing="0.04em" color={INK.gold} style={{ textShadow: '0 0 50px rgba(232,185,92,0.5)' }}>
        <Reveal text={BLOOM[1]} f={f} at={53.7} stagger={1.2} dur={9} out={55.2} outDur={6} rise={0.18} blur={18} />
      </Line>
    </>
  );
};

// ---------- 56–60 拍：落版 ----------
const End = ({ f }) => {
  const beat = f / 30;
  if (beat < 55.95) return null;
  // 落版一直停到最后一帧：B 站播完停在末帧，抖音循环时从黑场金点重新开始，两种都要落版完整
  return (
    <div style={abs({ inset: 0 })}>
      <div style={abs({ left: 0, right: 0, top: 900, height: 700, background: 'linear-gradient(180deg, rgba(2,2,3,0) 0%, rgba(2,2,3,0.78) 22%, rgba(2,2,3,0.85) 70%, rgba(2,2,3,0) 100%)', opacity: env(f, 56, undefined, 14) })} />
      <div style={abs({ top: 1000, left: 0, right: 0, display: 'flex', justifyContent: 'center' })}>
        <Wordmark width={330} reveal={clamp((f - B(56.1)) / 16)} />
      </div>
      <Line y={1166} size={52} weight={700}>
        <Reveal text={END.promise} f={f} at={56.5} stagger={1.3} dur={14} />
      </Line>
      <Line y={1248} size={34} weight={400} family={FONT.sans} color={INK.dim} spacing="0.12em">
        <Reveal text={END.sub} f={f} at={56.9} stagger={0.9} dur={12} />
      </Line>
      <div style={abs({ top: 1320, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: env(f, 57.1, undefined, 12) })}>
        <div style={{ padding: '14px 40px', borderRadius: 44, border: '1.5px solid rgba(232,185,92,0.75)', fontFamily: FONT.mono, fontSize: 44, color: INK.goldHot, boxShadow: '0 0 30px rgba(232,185,92,0.25)' }}>{END.url}</div>
      </div>
      <Line y={1436} size={28} weight={400} family={FONT.sans} color={INK.faint} spacing="0.2em" style={{ opacity: env(f, 57.6, undefined, 12) }}>
        {END.foot}
      </Line>
    </div>
  );
};

export const Overlay = ({ f }) => (
  <AbsoluteFill style={{ pointerEvents: 'none' }}>
    <HookVoices f={f} />
    <RelitVoices f={f} />
    <AshCount f={f} />
    <ThisTime f={f} />
    <InputBar f={f} />
    <Catch f={f} />
    <SourceChips f={f} />
    <Watch f={f} />
    <Nurture f={f} />
    <Wake f={f} />
    <Blueprint f={f} />
    <Build f={f} />
    <Bloom f={f} />
    <End f={f} />
  </AbsoluteFill>
);
