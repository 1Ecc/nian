import React from 'react';
import { AbsoluteFill, random, useCurrentFrame } from 'remotion';
import { C, F } from '../../shared/theme.js';
import { CARDS, CARDS_CAPTION, CARDS_CAPTION2, FUNNEL, FUNNEL_SUB, LEVERS, STAMPS_CAPTION } from '../copy.js';
import { ease, fmt, hit, hits, lerp, pop, prog, shake, clamp01 } from '../../shared/lib/anim.js';
import { Backdrop, Flash, Split, Vignette, hexA } from '../../shared/lib/fx.jsx';
import { FEED, FeedCard } from '../../shared/components/Feed.jsx';
import { CARD_H, CARD_W, PaperCard, Seal } from '../../shared/components/Paper.jsx';
import { NianMark } from '../../shared/brand.jsx';

const BEAT = 30;
const everyBeat = (n) => Array.from({ length: n }, (_, i) => i * BEAT);

// —— 5. 漏斗：替你看完 → 归并 → 对照目标 → 只留 3 张 ——
const GATE = { cx: 540, cy: 960, size: 360 };
const GATE_DOT = { x: GATE.cx, y: GATE.cy - GATE.size / 2 + (32 / 48) * GATE.size };

const spawnEvery = (f) => (f < 60 ? 1 : f < 120 ? 2 : f < 180 ? 3 : 9999);

const streamCards = (f) => {
  const out = [];
  const L = 38;
  // 枚举最近 L 帧内生成的卡
  let s = 0;
  let j = 0;
  while (s <= f) {
    const age = f - s;
    if (age < L) out.push({ j, s, age, step: s < 60 ? 0 : s < 120 ? 1 : s < 180 ? 2 : 3 });
    s += spawnEvery(s);
    j++;
    if (s > 186) break;
  }
  return out;
};

const StreamCard = ({ c }) => {
  const t = c.age / 38;
  const side = random(`side${c.j}`) < 0.5 ? -1 : 1;
  const x0 = side < 0 ? -120 : 1200;
  const y0 = 560 + random(`y${c.j}`) * 1000;
  const cx = 540 + side * (120 + random(`cx${c.j}`) * 260);
  const cy = y0 - 260 - random(`cy${c.j}`) * 200;
  const keepRatio = [1, 0.45, 0.22][Math.min(2, c.step)];
  const kept = random(`keep${c.j}`) < keepRatio;
  const te = ease.inOut(t);
  // 二次贝塞尔：起点 → 控制点 → 金点
  let x = (1 - te) ** 2 * x0 + 2 * (1 - te) * te * cx + te * te * GATE_DOT.x;
  let y = (1 - te) ** 2 * y0 + 2 * (1 - te) * te * cy + te * te * GATE_DOT.y;
  let op = clamp01(t * 6) * (1 - prog(t, 0.82, 0.18));
  let gray = 0;
  if (!kept) {
    const r = prog(t, 0.45, 0.3);
    gray = r;
    y += r * r * 420;
    x += side * r * 120;
    op *= 1 - r;
  }
  const sc = lerp(1.05, 0.06, te);
  const it = FEED[c.j % FEED.length];
  return (
    <div style={{ position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) scale(${sc}) rotate(${side * (1 - te) * 18}deg)`, opacity: op, filter: gray > 0 ? `grayscale(${gray}) brightness(${1 - 0.5 * gray})` : 'none' }}>
      <FeedCard it={it} w={300} gold={kept ? te : 0} style={{ position: 'relative', transform: 'translate(-50%,-50%)' }} />
    </div>
  );
};

export const Funnel = () => {
  const f = useCurrentFrame();
  const step = Math.min(3, Math.floor(f / 60));
  const stepAt = step * 60;
  const prev = step === 0 ? FUNNEL[0].n : FUNNEL[step - 1].n;
  const roll = ease.outExpo(prog(f, stepAt, 12));
  const n = step === 0 ? FUNNEL[0].n : lerp(prev, FUNNEL[step].n, roll);
  const drop = hit(f, 0, 22);
  const kick = hits(f, everyBeat(8), 10);
  const stepHit = hits(f, [0, 60, 120, 180], 12);
  const [sx, sy] = shake(f, 22 * drop + 10 * hit(f, 180, 14), 'funnel');
  const final = step === 3;
  const bigScale = final ? lerp(1.5, 1, ease.outExpo(prog(f, 180, 12))) : 1;
  const out = ease.inExpo(prog(f, 222, 18));
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={0.55 + 0.35 * kick} glowY={56} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        {/* 卡流 */}
        {streamCards(f).map((c) => (
          <StreamCard key={c.j} c={c} />
        ))}
        {/* 五类杠杆 */}
        {LEVERS.map((lv, i) => {
          const at = 60 + i * 7;
          const p = pop(f, at);
          const gone = prog(f, 176, 10);
          if (p <= 0) return null;
          const ang = (-150 + i * 30) * (Math.PI / 180);
          const R = 330;
          return (
            <div
              key={lv}
              style={{
                position: 'absolute',
                left: GATE.cx + Math.cos(ang) * R,
                top: GATE.cy + 40 + Math.sin(ang) * R * 0.9,
                transform: `translate(-50%,-50%) scale(${p})`,
                opacity: (step === 2 ? 0.45 : 1) * (1 - gone),
                padding: '10px 26px',
                borderRadius: 999,
                border: `2px solid ${hexA(C.gold, 0.6)}`,
                background: 'rgba(229,182,90,0.1)',
                fontFamily: F.serif,
                fontWeight: 900,
                fontSize: 40,
                color: C.goldBright,
                letterSpacing: 4,
              }}
            >
              {lv}
            </div>
          );
        })}
        {/* 拱门 */}
        <div style={{ position: 'absolute', left: GATE.cx - GATE.size / 2, top: GATE.cy - GATE.size / 2, transform: `scale(${1 + 0.04 * kick})`, opacity: 1 - out }}>
          <NianMark size={GATE.size} glow={0.7 + 0.6 * kick + stepHit} color={C.ink} />
        </div>
        {/* 3 张金卡出炉 */}
        {[0, 1, 2].map((i) => {
          const at = 186 + i * 7;
          const p = pop(f, at, { damping: 12 });
          if (p <= 0) return null;
          const tx = lerp(GATE_DOT.x, 230 + i * 310, p);
          const ty = lerp(GATE_DOT.y, 1290, p) - out * 900;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: tx,
                top: ty,
                width: 270,
                height: 170,
                transform: `translate(-50%,-50%) scale(${lerp(0.2, 1, Math.min(1, p)) * (1 + out * 1.6)})`,
                borderRadius: 20,
                background: 'linear-gradient(150deg, #FFF8E6 0%, #F1DDAE 100%)',
                boxShadow: `0 0 50px rgba(229,182,90,0.55), 0 20px 40px -10px rgba(0,0,0,0.8)`,
                padding: '20px 24px',
                boxSizing: 'border-box',
                fontFamily: F.mono,
                fontSize: 22,
                color: C.goldDeep,
              }}
            >
              No.0{i + 1}
              <div style={{ marginTop: 14, height: 14, width: '86%', borderRadius: 7, background: 'rgba(22,22,24,0.75)' }} />
              <div style={{ marginTop: 12, height: 14, width: '60%', borderRadius: 7, background: 'rgba(22,22,24,0.35)' }} />
            </div>
          );
        })}
        {/* 计数 */}
        <div style={{ position: 'absolute', top: 230, left: 0, right: 0, textAlign: 'center', opacity: 1 - out }}>
          <div style={{ fontFamily: F.sans, fontWeight: 600, fontSize: 68, color: C.ink, letterSpacing: 4, transform: `translateY(${(1 - ease.out(prog(f, stepAt, 10))) * 20}px)` }}>
            {FUNNEL[step].label}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 16, marginTop: 4, transform: `scale(${bigScale * (1 + 0.12 * hit(f, stepAt, 8))})` }}>
            <Split amount={16 * stepHit} style={{ fontFamily: F.num, fontWeight: 800, fontSize: final ? 330 : 230, lineHeight: 1, letterSpacing: -6, color: C.gold, fontVariantNumeric: 'tabular-nums' }}>
              {fmt(n)}
            </Split>
            <span style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 84, color: C.ink }}>{FUNNEL[step].unit}</span>
          </div>
        </div>
        <div style={{ position: 'absolute', top: 1420, left: 0, right: 0, textAlign: 'center', fontFamily: F.serif, fontWeight: 900, fontSize: 64, color: C.ink, letterSpacing: 4, opacity: ease.out(prog(f, 200, 12)) * (1 - out) }}>
          {FUNNEL_SUB}
        </div>
      </AbsoluteFill>
      <Flash amount={0.55 * hit(f, 0, 8)} color={C.goldBright} />
      <Flash amount={0.18 * hits(f, [60, 120, 180], 6)} />
      <Vignette strength={0.7} />
    </AbsoluteFill>
  );
};

// —— 6. 三张纸卡：你的版本 ——
const CardBox = ({ x, y, s, r = 0, z = 0, children, opacity = 1, blur = 0 }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: CARD_W,
      height: CARD_H,
      transform: `translate(-50%,-50%) rotate(${r}deg) scale(${s})`,
      zIndex: z,
      opacity,
      filter: blur > 0.2 ? `blur(${blur}px)` : 'none',
    }}
  >
    {children}
  </div>
);

const SLOT = {
  front: { x: 540, y: 1110, s: 0.9, r: 0 },
  left: { x: 230, y: 1160, s: 0.7, r: -11 },
  right: { x: 850, y: 1160, s: 0.7, r: 11 },
};
const slotOf = (card, front) => {
  if (card === front) return 'front';
  const others = [0, 1, 2].filter((x) => x !== front);
  return card === others[0] ? 'left' : 'right';
};

export const Cards = () => {
  const f = useCurrentFrame();
  // 第 28/29/30 拍轮流到前排，第 31 拍回到 01
  const fronts = [
    { at: 0, front: 0 },
    { at: 120, front: 1 },
    { at: 150, front: 2 },
    { at: 210, front: 0 },
  ];
  let cur = fronts[0];
  let prevFront = 0;
  for (const fr of fronts) if (f >= fr.at) { prevFront = cur.front; cur = fr; }
  const mv = ease.outExpo(prog(f, cur.at, 12));
  const cap1 = ease.out(prog(f, 36, 12));
  const cap2 = ease.out(prog(f, 120, 12));
  const [sx, sy] = shake(f, 10 * hits(f, [0, 30, 60], 10), 'cards');
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={0.5} glowY={62} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        {CARDS.map((card, i) => {
          const landAt = i * 30;
          const land = ease.outExpo(prog(f, landAt, 14));
          if (f < landAt) return null;
          const a = SLOT[slotOf(i, prevFront)];
          const bb = SLOT[slotOf(i, cur.front)];
          const sl = cur.at === 0 ? SLOT[slotOf(i, 0)] : { x: lerp(a.x, bb.x, mv), y: lerp(a.y, bb.y, mv), s: lerp(a.s, bb.s, mv), r: lerp(a.r, bb.r, mv) };
          // 入场：从镜头前方砸下来
          const x = lerp(540 + (i - 1) * 200, sl.x, land);
          const y = lerp(sl.y - 500, sl.y, land);
          const s = lerp(2.4, sl.s, land);
          const r = lerp((i - 1) * -25, sl.r, land);
          const isFront = slotOf(i, cur.front) === 'front';
          const hl = isFront && f >= 120 && f < 210 ? { advice: ease.out(prog(f, cur.at + 4, 8)) } : {};
          return (
            <CardBox key={i} x={x} y={y} s={s} r={r} z={isFront ? 10 : 5 - i} opacity={Math.min(1, land * 3)} blur={(1 - land) * 14}>
              <PaperCard card={card} hl={hl} />
              {!isFront && <div style={{ position: 'absolute', inset: 0, borderRadius: 30, background: 'rgba(11,11,13,0.45)' }} />}
            </CardBox>
          );
        })}
        <div style={{ position: 'absolute', top: 250, left: 0, right: 0, textAlign: 'center', fontFamily: F.serif, fontWeight: 900, fontSize: 96, lineHeight: 1.25, color: C.ink, letterSpacing: 2 }}>
          {f < 120 ? (
            <>
              <div style={{ opacity: cap1, transform: `translateY(${(1 - cap1) * 30}px)` }}>{CARDS_CAPTION.a}</div>
              <div style={{ opacity: cap1, color: C.gold, transform: `translateY(${(1 - cap1) * 40}px)` }}>{CARDS_CAPTION.b}</div>
            </>
          ) : (
            <div style={{ opacity: cap2, fontSize: 76, marginTop: 50, transform: `translateY(${(1 - cap2) * 30}px)` }}>{CARDS_CAPTION2}</div>
          )}
        </div>
      </AbsoluteFill>
      <Flash amount={0.4 * hit(f, 0, 7)} />
      <Vignette strength={0.65} />
    </AbsoluteFill>
  );
};

// —— 7. 盖章：试一下 / 再等等 / 不做 ——
export const Stamps = () => {
  const f = useCurrentFrame();
  const k = Math.min(2, Math.floor(f / 30));
  const gather = ease.inOut(prog(f, 90, 14));
  const thump = hits(f, [0, 30, 60], 12);
  const [sx, sy] = shake(f, 30 * thump, 'stamp');
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={0.45} glowY={55} color={C.sealBright} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        {CARDS.map((card, i) => {
          const at = i * 30;
          if (f < at - 6 && i > 0) return null;
          // 进场：从右滑入；被下一张顶走：往左缩小
          const enter = i === 0 ? 1 : ease.outExpo(prog(f, at - 6, 8));
          const leave = i < k ? ease.outExpo(prog(f, (i + 1) * 30 - 6, 10)) : 0;
          const base = { x: lerp(1500, 540, enter), y: 1040, s: 0.9 };
          const shifted = { x: lerp(base.x, -300, leave), s: lerp(0.9, 0.6, leave) };
          const fin = { x: 200 + i * 340, y: 1010, s: 0.37 };
          const x = lerp(shifted.x, fin.x, gather);
          const y = lerp(base.y, fin.y, gather);
          const s = lerp(shifted.s, fin.s, gather) * (1 - 0.03 * hit(f, at, 10));
          const stampP = f >= at ? ease.inExpo(prog(f, at - 3, 3)) : 0;
          const sealScale = lerp(2.3, 1, stampP);
          return (
            <CardBox key={i} x={x} y={y} s={s} r={lerp(0, (i - 1) * 4, gather)} z={10 + i}>
              <PaperCard card={card} />
              {f >= at - 3 && <Seal kind={card.stamp} scale={sealScale} opacity={Math.min(1, stampP * 2)} rotate={[-9, 6, -4][i]} style={{ left: 560, top: 560 }} />}
              {/* 墨点飞溅 */}
              {f >= at && f < at + 14 &&
                Array.from({ length: 10 }, (_, d) => {
                  const ang = random(`sp${i}${d}`) * Math.PI * 2;
                  const dist = 160 + random(`sd${i}${d}`) * 220;
                  const p = ease.out(prog(f, at, 12));
                  return (
                    <div
                      key={d}
                      style={{
                        position: 'absolute',
                        left: 560 + Math.cos(ang) * dist * p,
                        top: 560 + Math.sin(ang) * dist * p,
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        background: card.stamp === 'try' ? '#C8432F' : card.stamp === 'wait' ? '#4A6491' : '#8A8378',
                        opacity: 1 - p,
                        transform: `scale(${1 - p * 0.6})`,
                      }}
                    />
                  );
                })}
            </CardBox>
          );
        })}
        <div style={{ position: 'absolute', top: 300, left: 0, right: 0, textAlign: 'center' }}>
          {['试一下', '再等等', '不做'].map((t, i) => (
            <span key={t} style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 92, margin: '0 22px', color: ['#E0563F', '#7C95C2', '#A39C90'][i], opacity: f >= i * 30 ? (i === k || gather > 0 ? 1 : 0.35) : 0, display: 'inline-block', transform: `scale(${1 + 0.25 * hit(f, i * 30, 10)})` }}>
              {t}
            </span>
          ))}
        </div>
        <div style={{ position: 'absolute', top: 1340, left: 0, right: 0, textAlign: 'center', fontFamily: F.serif, fontWeight: 900, fontSize: 84, color: C.ink, letterSpacing: 4, opacity: gather, transform: `translateY(${(1 - gather) * 40}px)` }}>
          {STAMPS_CAPTION}
        </div>
      </AbsoluteFill>
      <Flash amount={0.22 * thump} color={'#FFE9E2'} />
      <Vignette strength={0.65} />
    </AbsoluteFill>
  );
};
