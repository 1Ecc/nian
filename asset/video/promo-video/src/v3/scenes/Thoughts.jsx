// 0–8 秒：深夜里念头一个个亮起 → 信息流从下方涌上来，越刷越快，把念头一颗颗盖灭。
import React, { useCallback } from 'react';
import { AbsoluteFill } from 'remotion';
import FEED from '../../../data/feed.json';
import { SRC_COLOR } from '../../shared/theme.js';
import { VOICES, SCROLL_CAPTION } from '../copy.js';
import {
  W, H, FONT, INK, abs, Canvas, glowSprite, discSprite, blit, Reveal, ramp, win, clamp, smooth, expOut, hash, hashS, flicker,
} from '../lib.jsx';

export const T_FEED = 3.5; // 信息流进场
export const T_CUT = 7.75; // 15.5 拍硬切

// 信息流滚动：速度指数上升，位移是速度的积分（帧的纯函数）
const V0 = 420;
const K = Math.log(9000 / V0) / (T_CUT - T_FEED);
export const feedOffset = (t) => {
  if (t < T_FEED) return 0;
  const u = t - T_FEED;
  return (V0 / K) * (Math.exp(K * u) - 1);
};
const feedSpeed = (t) => (t < T_FEED ? 0 : V0 * Math.exp(K * (t - T_FEED)));
const FEED_TOP0 = H + 40; // 第一张卡最初的上沿
const PITCH = 236;
const CARD_H = 210;

// 信息流的最上沿（屏幕 y）：念头被它扫过就熄灭
const feedFront = (t) => FEED_TOP0 - feedOffset(t);
// 念头 k 熄灭的时刻（前沿扫过它的 y）
const dieTime = (y) => {
  // 解 FEED_TOP0 - offset(t) = y
  const need = FEED_TOP0 - y;
  if (need <= 0) return T_FEED;
  return T_FEED + Math.log(1 + (need * K) / V0) / K;
};
export const VOICE_DIE = VOICES.map((v) => dieTime(v.y - 30));

// ---------- 念头的光（画布） ----------
const drawSparks = (ctx, t) => {
  const gold = glowSprite(255, 186, 92, 0.4);
  const ember = glowSprite(120, 116, 110, 0.2);
  const dust = discSprite(232, 185, 120);
  // 漂浮的微尘，景深里的散景
  for (let i = 0; i < 90; i++) {
    const z = hash(i, 1);
    const x = (hash(i, 2) * W + t * (8 + 20 * z) * (hash(i, 3) > 0.5 ? 1 : -1) + W) % W;
    const y = (hash(i, 4) * H - t * (6 + 14 * z) + H) % H;
    const d = 4 + 26 * (1 - z) * (1 - z);
    const a = (0.05 + 0.12 * z) * ramp(t, 0.1, 1.5) * (t < T_CUT ? 1 : 0);
    blit(ctx, dust, x, y, d, a * flicker(i, t, 2));
  }
  VOICES.forEach((v, k) => {
    if (t < v.at) return;
    const age = t - v.at;
    const die = VOICE_DIE[k];
    const alive = t < die;
    const fade = alive ? 1 : Math.exp(-(t - die) * 3.2);
    const big = k === 0 ? 1.25 : v.size > 50 ? 1 : 0.72;
    // 点亮瞬间的闪光
    const flash = Math.exp(-age * 5.5) * 1.6;
    const I = (1 + flash) * flicker(k, t, 6) * fade;
    blit(ctx, gold, v.x, v.y, 420 * big * (0.8 + 0.2 * I), 0.22 * I);
    blit(ctx, gold, v.x, v.y, 150 * big, 0.7 * I);
    blit(ctx, gold, v.x, v.y, 46 * big, 1.0 * I);
    if (!alive) {
      // 熄灭后的余烬：灰的、往上飘一点
      const e = 1 - fade;
      blit(ctx, ember, v.x, v.y - (t - die) * 24, 40 * big, 0.5 * e * Math.exp(-(t - die) * 0.8));
      // 熄灭时迸出的几粒火星
      for (let j = 0; j < 10; j++) {
        const p = t - die;
        if (p > 1.2) break;
        const ang = hash(k * 31 + j, 5) * 6.283;
        const sp = 60 + 140 * hash(k * 31 + j, 6);
        blit(ctx, gold, v.x + Math.cos(ang) * sp * p, v.y + Math.sin(ang) * sp * p - 40 * p * p, 10, 0.7 * (1 - p / 1.2));
      }
    }
  });
};

// ---------- 信息流卡片（DOM，灰冷色） ----------
const FeedCard = ({ item, y, blur }) => {
  const dot = SRC_COLOR[item.src] || '#999';
  return (
    <div
      style={abs({
        left: 70,
        top: y,
        width: W - 140,
        height: CARD_H,
        borderRadius: 28,
        background: 'linear-gradient(180deg, rgba(34,36,42,0.96), rgba(24,26,31,0.96))',
        border: '1px solid rgba(255,255,255,0.08)',
        boxShadow: '0 30px 60px rgba(0,0,0,0.55)',
        padding: '30px 40px',
        boxSizing: 'border-box',
        filter: blur > 0.3 ? `blur(${blur}px)` : undefined,
      })}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: FONT.sans, fontSize: 26, color: 'rgba(220,224,232,0.6)' }}>
        <span style={{ width: 14, height: 14, borderRadius: 7, background: dot, opacity: 0.75 }} />
        {item.src}
        <span style={{ marginLeft: 'auto', fontSize: 24 }}>{item.meta}</span>
      </div>
      <div style={{ marginTop: 18, fontFamily: FONT.sans, fontWeight: 600, fontSize: 40, lineHeight: 1.3, color: 'rgba(226,230,238,0.86)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {item.title}
      </div>
      <div style={{ marginTop: 16, display: 'flex', gap: 30, fontFamily: FONT.sans, fontSize: 24, color: 'rgba(220,224,232,0.38)' }}>
        <span>♡ 赞</span>
        <span>☆ 收藏</span>
        <span>↗ 转发</span>
      </div>
    </div>
  );
};

const Feed = ({ t }) => {
  if (t < T_FEED || t >= T_CUT) return null;
  const off = feedOffset(t);
  const v = feedSpeed(t);
  const blur = Math.max(clamp((v - 1500) / 900, 0, 9), 5 * ramp(t, 5.3, 5.8));
  const first = Math.max(0, Math.floor((off - FEED_TOP0 - CARD_H) / PITCH));
  const cards = [];
  for (let i = first; i < first + 12; i++) {
    const y = FEED_TOP0 + i * PITCH - off;
    if (y > H) break;
    if (y < -CARD_H) continue;
    cards.push(<FeedCard key={i} item={FEED[(i * 37) % FEED.length]} y={y} blur={blur} />);
  }
  // 微微倾斜的透视，像一面在眼前滑过的屏
  return (
    <AbsoluteFill style={{ perspective: 1600, perspectiveOrigin: '50% 40%' }}>
      <AbsoluteFill style={{ transform: `rotateX(${10 - 4 * ramp(t, T_FEED, T_CUT)}deg) rotateZ(-2.5deg) scale(1.08)`, transformOrigin: '50% 60%' }}>{cards}</AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- 心里话 ----------
const Voices = ({ t }) =>
  VOICES.map((v, k) => {
    if (t < v.at) return null;
    const die = VOICE_DIE[k];
    const style = abs({
      top: v.y - v.size * 0.64,
      ...(v.side === 'right' ? { left: v.x + 46 } : { right: W - v.x + 46 }),
      fontFamily: FONT.serif,
      fontWeight: k === 0 ? 700 : 500,
      fontSize: v.size,
      color: INK.paper,
      textShadow: '0 0 30px rgba(232,185,92,0.38), 0 2px 14px rgba(0,0,0,0.7)',
      whiteSpace: 'nowrap',
    });
    // 被信息流扫过：字往上被卷走、变灰、模糊
    const p = smooth((t - die) / 0.45);
    return (
      <div key={k} style={{ ...style, opacity: 1 - p, transform: `translateY(${-p * 120}px)`, filter: `blur(${p * 10}px) grayscale(${p})` }}>
        <Reveal text={v.text} t={t} at={k === 0 ? -1 : v.at} stagger={0.03} dur={0.4} />
      </div>
    );
  });

// ---------- 字幕：刷着刷着，就没了。 ----------
const T_CAP = 5.5;
const Caption = ({ t }) => {
  if (t < T_CAP - 0.1 || t >= T_CUT) return null;
  return (
    <>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 95% 26% at 50% 47%, rgba(2,3,5,0.94) 0%, rgba(2,3,5,0.78) 50%, rgba(2,3,5,0) 100%)', opacity: win(t, T_CAP - 0.1, undefined, 0.3) }} />
      <div style={abs({ left: 0, right: 0, top: 760, textAlign: 'center', fontFamily: FONT.serif, fontWeight: 900, fontSize: 112, lineHeight: 1.3, color: INK.paper, letterSpacing: '0.04em', textShadow: '0 4px 40px rgba(0,0,0,0.9)' })}>
        <Reveal text={SCROLL_CAPTION[0]} t={t} at={T_CAP} stagger={0.06} dur={0.4} />
        <br />
        <Reveal text={SCROLL_CAPTION[1]} t={t} at={T_CAP + 0.5} stagger={0.08} dur={0.4} accent="没了" accentColor="#9AA0AA" />
      </div>
    </>
  );
};

export const Thoughts = ({ f }) => {
  const t = f / 60;
  const draw = useCallback((ctx, tt) => drawSparks(ctx, tt), []);
  if (t >= T_CUT + 0.02) return null;
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 90% 70% at 30% 32%, #15100a 0%, #08070a 55%, #040405 100%)' }}>
      <Canvas f={f} draw={draw} />
      <Voices t={t} />
      <Feed t={t} />
      {/* 信息流盖上来之后，屏幕变冷变灰 */}
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(4,6,10,0.85) 0%, rgba(4,6,10,0) 22%, rgba(4,6,10,0) 78%, rgba(4,6,10,0.9) 100%)', opacity: ramp(t, T_FEED + 0.3, T_FEED + 1.5) }} />
      <Caption t={t} />
    </AbsoluteFill>
  );
};
