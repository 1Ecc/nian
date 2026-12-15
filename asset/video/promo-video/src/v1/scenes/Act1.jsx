import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, F } from '../../shared/theme.js';
import { HOOK, SLAMS, BREAK, LOGO } from '../copy.js';
import { CUES, b } from '../timeline.js';
import { ease, fmt, hit, hits, lerp, pop, prog, shake, clamp01 } from '../../shared/lib/anim.js';
import { Backdrop, Flash, Split, Vignette } from '../../shared/lib/fx.jsx';
import { FeedWall } from '../../shared/components/Feed.jsx';
import { NianLockup, NianMark } from '../../shared/brand.jsx';

// —— 共用：hook 结束时信息流墙滚到的位置 ——
const hookOffset = (f) => 7 * f + 0.0042 * f ** 3;
const HOOK_END = hookOffset(b(4));

export const WallLayer = ({ offset, blur = 0, bright = 1, sat = 1, scale = 1.18, opacity = 1 }) => (
  <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', perspective: 1800, opacity }}>
    <div style={{ transform: `rotateX(22deg) rotateZ(-9deg) scale(${scale})`, transformOrigin: '50% 50%' }}>
      <div style={{ filter: `${blur > 0.3 ? `url(#vblur${Math.round(blur)}) ` : ''}brightness(${bright}) saturate(${sat})` }}>
        <FeedWall offset={offset} height={2900} />
      </div>
    </div>
  </AbsoluteFill>
);

/** 方向性动态模糊滤镜（纵向），按整数档位预先定义 */
export const BlurDefs = () => (
  <svg width={0} height={0} style={{ position: 'absolute' }}>
    <defs>
      {Array.from({ length: 24 }, (_, i) => (
        <filter key={i} id={`vblur${i + 1}`} x="0" y="-5%" width="100%" height="110%">
          <feGaussianBlur stdDeviation={`${(i + 1) * 0.12} ${i + 1}`} />
        </filter>
      ))}
    </defs>
  </svg>
);

// —— 1. 开场：信息洪流 + 计数器 ——
const TOASTS = [
  { t: '已加入收藏夹', s: '「保姆级教程」第 1,284 条', x: 70, y: 300 },
  { t: '你关注的 6 个博主更新了', s: '刚刚', x: 330, y: 1390 },
  { t: '又一个新模型发布了', s: '榜一又换人了', x: 120, y: 470 },
  { t: '稍后再看 +1', s: '收藏夹 312 条未读', x: 300, y: 1270 },
  { t: '这个必须码住！', s: '10万+ 阅读', x: 60, y: 1500 },
  { t: '普通人最后的机会？', s: '再不学就晚了', x: 260, y: 360 },
];
const NOTIFY_FRAMES = CUES.filter((c) => c.type === 'notify').map((c) => b(c.beat));

const Toast = ({ toast, at, f }) => {
  const p = pop(f, at, { damping: 15, stiffness: 260 });
  if (p <= 0) return null;
  const out = prog(f, at + 26, 10);
  return (
    <div
      style={{
        position: 'absolute',
        left: toast.x,
        top: toast.y,
        width: 680,
        padding: '22px 28px',
        borderRadius: 30,
        background: 'rgba(38,39,44,0.94)',
        border: `1.5px solid ${C.lineStrong}`,
        boxShadow: '0 30px 60px -20px rgba(0,0,0,0.9)',
        display: 'flex',
        alignItems: 'center',
        gap: 22,
        transform: `translateY(${(1 - p) * -60 - out * 80}px) scale(${0.9 + 0.1 * p})`,
        opacity: Math.min(1, p) * (1 - out),
      }}
    >
      <div style={{ width: 64, height: 64, borderRadius: 16, background: `linear-gradient(140deg, #3A3C42, #24262B)`, display: 'grid', placeItems: 'center', fontSize: 34 }}>🔔</div>
      <div style={{ fontFamily: F.sans }}>
        <div style={{ fontSize: 32, fontWeight: 600, color: C.ink }}>{toast.t}</div>
        <div style={{ fontSize: 25, color: C.ink3, marginTop: 4 }}>{toast.s}</div>
      </div>
    </div>
  );
};

export const Hook = () => {
  const f = useCurrentFrame();
  const speed = 7 + 0.0126 * f * f;
  const blur = Math.min(22, speed / 9);
  const t = prog(f, 0, 104);
  const count = f >= 104 ? HOOK.to : HOOK.from + (HOOK.to - HOOK.from) * Math.pow(t, 1.5);
  const punch = hit(f, 0, 14);
  const amp = 1.5 + 9 * prog(f, 50, 70) ** 2 + 14 * punch + 6 * hits(f, NOTIFY_FRAMES, 8);
  const [sx, sy] = shake(f, amp, 'hook');
  const zoom = 1 + 0.07 * punch + 0.05 * prog(f, 0, 120);
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(${zoom})` }}>
        <WallLayer offset={hookOffset(f)} blur={blur} bright={0.92} />
        <AbsoluteFill style={{ background: 'radial-gradient(ellipse 62% 30% at 50% 47%, rgba(11,11,13,0.94) 0%, rgba(11,11,13,0.72) 55%, rgba(11,11,13,0) 100%)' }} />
        {NOTIFY_FRAMES.map((at, i) => (
          <Toast key={i} toast={TOASTS[i % TOASTS.length]} at={at} f={f} />
        ))}
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', paddingBottom: 120 }}>
          <div style={{ fontFamily: F.sans, fontWeight: 600, fontSize: 76, color: C.ink, letterSpacing: 4 }}>{HOOK.lead}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18, marginTop: 6 }}>
            <Split amount={6 * hits(f, NOTIFY_FRAMES, 6) + 10 * punch} style={{ fontFamily: F.num, fontWeight: 800, fontSize: 250, letterSpacing: -6, color: C.gold, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
              {fmt(count)}
            </Split>
            <span style={{ fontFamily: F.serif, fontWeight: 900, fontSize: 110, color: C.ink }}>{HOOK.unit}</span>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
      <Vignette strength={0.7} />
    </AbsoluteFill>
  );
};

// —— 2. 四记重击：刷得越多 / 知道得越多 / 羡慕得越多 / 做得越少 ——
export const Slams = () => {
  const f = useCurrentFrame();
  const beatsAt = [0, 30, 60, 90];
  const k = Math.min(3, Math.floor(f / 30));
  const h = hits(f, beatsAt, 14);
  const [sx, sy] = shake(f, 26 * h, 'slam');
  const collapse = ease.inExpo(prog(f, 105, 15));
  const ys = [600, 830, 1060, 1290];
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${lerp(1, 0.4, collapse)})`, opacity: 1 - collapse }}>
        <WallLayer offset={HOOK_END + f * 3} blur={6} bright={lerp(0.5, 0.12, k / 3) + 0.25 * h} sat={lerp(0.8, 0, k / 3)} scale={1.18 + 0.02 * k} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'rgba(11,11,13,0.55)' }} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        {SLAMS.map((s, i) => {
          const at = beatsAt[i];
          if (f < at) return null;
          const p = ease.outExpo(prog(f, at, 8));
          const current = i === k;
          const dimmed = !current ? 0.26 : 1;
          const down = s.down ? ease.out(prog(f, at + 6, 20)) : 0;
          const ty = lerp(ys[i], 960, collapse);
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: ty,
                transform: `translateY(-50%) scale(${lerp(1.55, 1, p) * (current ? 1 : 0.9) * lerp(1, 0.02, collapse)}, ${lerp(1.55, 1, p) * (current ? 1 : 0.9) * lerp(1, 0.02, collapse)})`,
                textAlign: 'center',
                opacity: Math.min(1, prog(f, at, 2)) * dimmed,
                fontFamily: F.serif,
                fontWeight: 900,
                fontSize: 176,
                lineHeight: 1,
                color: C.ink,
                whiteSpace: 'nowrap',
              }}
            >
              <Split amount={current ? 22 * hit(f, at, 10) : 0}>
                {s.a}
                <span style={{ color: s.down ? lerpColor(C.gold, '#5A5D63', down) : C.gold, fontSize: s.down ? lerp(176, 104, down) : 176 }}>{s.b}</span>
              </Split>
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 30, height: 30, borderRadius: 15, background: C.gold, opacity: collapse, transform: `scale(${1 + 2 * collapse})`, boxShadow: `0 0 ${80 * collapse}px ${30 * collapse}px rgba(229,182,90,0.6)` }} />
      </AbsoluteFill>
      <Flash amount={0.3 * hits(f, beatsAt, 6)} />
      <Vignette strength={0.75} />
    </AbsoluteFill>
  );
};

function lerpColor(a, c, t) {
  const pa = a.match(/\w\w/g).map((x) => parseInt(x, 16));
  const pc = c.match(/\w\w/g).map((x) => parseInt(x, 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pc[i], t))).join(',')})`;
}

// —— 3. 停顿：别刷了。刷，是机器的活。——
export const DOT = { x: 540, y: 993, r: 46.7 };

export const Break = () => {
  const f = useCurrentFrame();
  const settle = ease.outExpo(prog(f, 0, 24));
  const [sx, sy] = shake(f, 8 * hit(f, 0, 18), 'boom');
  const fadeOut = prog(f, 104, 14);
  const typed = Math.floor(clamp01((f - 60) / 22) * BREAK.sub.length);
  const dotP = pop(f, 60, { damping: 11 });
  const breathe = 1 + 0.06 * Math.sin((f - 60) / 6);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Backdrop glow={0.4 * dotP} glowY={52} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)`, opacity: 1 - fadeOut }}>
        <div style={{ position: 'absolute', top: 560, left: 0, right: 0, textAlign: 'center', fontFamily: F.serif, fontWeight: 900, fontSize: 200, color: C.ink, transform: `scale(${lerp(1.08, 1, settle)})`, letterSpacing: 6 }}>
          {BREAK.main}
        </div>
        <div style={{ position: 'absolute', top: 812, left: 0, right: 0, textAlign: 'center', fontFamily: F.sans, fontSize: 62, color: C.ink2, letterSpacing: 6 }}>
          {BREAK.sub.slice(0, typed)}
          <span style={{ opacity: typed < BREAK.sub.length && f > 58 && Math.floor(f / 8) % 2 === 0 ? 1 : 0, color: C.gold }}>▍</span>
        </div>
      </AbsoluteFill>
      {dotP > 0 && (
        <div
          style={{
            position: 'absolute',
            left: DOT.x - DOT.r,
            top: DOT.y - DOT.r,
            width: DOT.r * 2,
            height: DOT.r * 2,
            borderRadius: '50%',
            background: C.gold,
            transform: `scale(${dotP * breathe * lerp(0.5, 1, prog(f, 90, 30))})`,
            boxShadow: `0 0 ${60 + 40 * prog(f, 90, 30)}px ${10 + 20 * prog(f, 90, 30)}px rgba(229,182,90,0.45)`,
          }}
        />
      )}
      <Vignette strength={0.7} />
    </AbsoluteFill>
  );
};

// —— 4. 标志成形 ——
const BIG = { cx: 540, cy: 900, size: 560 };
const SMALL = { cx: 227, cy: 928, size: 276 };

export const Logo = () => {
  const f = useCurrentFrame();
  const draw = ease.inOut(prog(f, 0, 36));
  const fill = ease.out(prog(f, 26, 18));
  const move = ease.inOut(prog(f, 58, 18));
  const cx = lerp(BIG.cx, SMALL.cx, move);
  const cy = lerp(BIG.cy, SMALL.cy, move);
  const size = lerp(BIG.size, SMALL.size, move);
  const word = ease.out(prog(f, 62, 24));
  const tag = ease.out(prog(f, 24, 16));
  // 冲进念头：缩放围绕金点
  const dive = ease.inExpo(prog(f, 100, 12));
  const dotX = SMALL.cx;
  const dotY = SMALL.cy + ((32 - 24) / 48) * SMALL.size;
  const diveScale = Math.exp(Math.log(80) * dive);
  const rings = [0, 8, 15, 22];
  const black = f >= 112;
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
      <Backdrop glow={0.5} glowY={50} />
      <AbsoluteFill style={{ transform: `scale(${diveScale})`, transformOrigin: `${dotX}px ${dotY}px` }}>
        {rings.map((at, i) => {
          const p = prog(f, at, 34);
          if (p <= 0 || p >= 1) return null;
          const R = lerp(50, 560, ease.out(p));
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: DOT.x - R,
                top: DOT.y - R,
                width: R * 2,
                height: R * 2,
                borderRadius: '50%',
                border: `${4 * (1 - p) + 1}px solid rgba(229,182,90,${0.75 * (1 - p)})`,
              }}
            />
          );
        })}
        <div style={{ position: 'absolute', left: cx - size / 2, top: cy - size / 2 }}>
          <NianMark size={size} draw={draw} fill={fill} glow={1 - move * 0.6} />
        </div>
        <div style={{ position: 'absolute', left: 110, top: 900 - 222.8 / 2 }}>
          <NianLockup width={860} reveal={word} markOpacity={0} />
        </div>
        <div style={{ position: 'absolute', top: 1130, left: 0, right: 0, textAlign: 'center', fontFamily: F.sans, fontSize: 52, letterSpacing: 6, color: C.ink2, opacity: tag * (1 - dive), transform: `translateY(${(1 - tag) * 24}px)` }}>
          <span style={{ color: C.gold, fontFamily: F.serif, fontWeight: 900 }}>{LOGO.nick}</span>
          <span style={{ margin: '0 22px', color: C.ink3 }}>·</span>
          {LOGO.tagline}
        </div>
      </AbsoluteFill>
      {black && <AbsoluteFill style={{ background: '#000' }} />}
      <Vignette strength={0.6} />
    </AbsoluteFill>
  );
};
