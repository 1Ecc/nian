import React from 'react';
import { C, F } from '../theme.js';
import { STAMPS } from '../theme.js';

export const CARD_W = 860;
export const CARD_H = 940;

const Label = ({ en, zh, active = 0 }) => (
  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, whiteSpace: 'nowrap' }}>
    <span style={{ fontFamily: F.mono, fontSize: 19, letterSpacing: 1, color: active ? C.goldDeep : C.paperInk3 }}>{en}</span>
    <span style={{ fontFamily: F.sans, fontSize: 22, color: C.paperInk3 }}>{zh}</span>
  </div>
);

/** 「今日」纸墨活页卡。hl: { cost, pass, advice } 0~1 高亮量 */
export const PaperCard = ({ card, hl = {}, style, tabs = true }) => {
  const box = (k) => ({
    flex: 1,
    padding: '18px 18px 20px',
    borderRadius: 14,
    position: 'relative',
    background: hl[k] ? `rgba(229,182,90,${0.2 * hl[k]})` : 'transparent',
    boxShadow: hl[k] ? `inset 0 0 0 ${2.5 * hl[k]}px rgba(184,134,45,${0.85 * hl[k]})` : 'none',
    transform: `scale(${1 + 0.05 * (hl[k] || 0)})`,
  });
  return (
    <div
      style={{
        width: CARD_W,
        height: CARD_H,
        boxSizing: 'border-box',
        padding: '52px 56px 44px',
        borderRadius: 30,
        background: `linear-gradient(170deg, #FBF8F1 0%, ${C.paper} 60%, ${C.paperEdge} 100%)`,
        boxShadow: '0 50px 90px -30px rgba(0,0,0,0.85), 0 2px 0 rgba(255,255,255,0.6) inset',
        color: C.paperInk,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontFamily: F.mono, fontSize: 24, color: C.paperInk3 }}>
        <span>No.{card.no} / 03</span>
        <span style={{ fontFamily: F.sans, fontSize: 22, color: C.paperInk2, border: `1.5px solid ${C.paperLine}`, borderRadius: 8, padding: '2px 10px' }}>{card.lever}</span>
        {tabs && (
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 22, fontFamily: F.sans, fontSize: 23 }}>
            <span style={{ color: C.paperInk, borderBottom: `3px solid ${C.paperInk}`, paddingBottom: 4 }}>概览</span>
            <span>怎么做</span>
            <span>为什么</span>
          </span>
        )}
      </div>
      <div style={{ marginTop: 40, fontFamily: F.sans, fontSize: 25, color: C.goldDeep, fontWeight: 600 }}>{card.lane}</div>
      <div style={{ marginTop: 16, fontFamily: F.serif, fontWeight: 900, fontSize: 66, lineHeight: 1.22, letterSpacing: -0.5 }}>{card.title}</div>
      <div style={{ marginTop: 34, display: 'flex', gap: 18 }}>
        <div style={{ writingMode: 'vertical-rl', fontFamily: F.serif, fontWeight: 700, fontSize: 24, color: C.paperInk3, borderRight: `2px solid ${C.paperLine}`, paddingRight: 10 }}>因为</div>
        <div style={{ fontFamily: F.sans, fontSize: 30, lineHeight: 1.55, color: C.paperInk2 }}>{card.because}</div>
      </div>
      <div style={{ marginTop: 'auto', borderTop: `2px solid ${C.paperLine}`, paddingTop: 22, display: 'flex', gap: 10 }}>
        <div style={box('cost')}>
          <Label en="COST" zh="要投入" active={hl.cost} />
          <div style={{ marginTop: 10, fontFamily: F.serif, fontWeight: 900, fontSize: 36 }}>{card.cost}</div>
        </div>
        <div style={box('pass')}>
          <Label en="PASS" zh="怎么算成" active={hl.pass} />
          <div style={{ marginTop: 10, fontFamily: F.serif, fontWeight: 900, fontSize: 36 }}>{card.pass}</div>
        </div>
        <div style={box('advice')}>
          <Label en="ADVICE" zh="它的建议" active={hl.advice} />
          <div style={{ marginTop: 10, fontFamily: F.serif, fontWeight: 900, fontSize: 36, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 16, height: 16, borderRadius: 8, background: STAMPS[card.stamp].color }} />
            {card.advice}
          </div>
        </div>
      </div>
      <div style={{ marginTop: 26, display: 'flex', alignItems: 'center', gap: 14, fontFamily: F.sans, fontSize: 26 }}>
        <span style={{ color: C.paperInk3, textDecoration: 'underline', textUnderlineOffset: 6 }}>先聊两句</span>
        <span style={{ marginLeft: 'auto', padding: '14px 26px', borderRadius: 14, background: C.paperInk, color: C.paper, fontWeight: 600 }}>试一下</span>
        <span style={{ padding: '14px 22px', borderRadius: 14, border: `2px solid ${C.paperLine}` }}>再等等</span>
        <span style={{ padding: '14px 22px', borderRadius: 14, border: `2px solid ${C.paperLine}`, color: C.paperInk3 }}>不做</span>
      </div>
    </div>
  );
};

/** 朱文印：描边 + 字，套墨迹滤镜（滤镜定义在 Promo 根部的 <InkDefs/>） */
export const Seal = ({ kind, scale = 1, rotate = -9, opacity = 1, style }) => {
  const s = STAMPS[kind];
  return (
    <div
      style={{
        position: 'absolute',
        transform: `translate(-50%, -50%) rotate(${rotate}deg) scale(${scale})`,
        opacity,
        filter: 'url(#ink)',
        mixBlendMode: 'multiply',
        ...style,
      }}
    >
      <div
        style={{
          padding: '20px 40px 24px',
          border: `11px solid ${s.color}`,
          borderRadius: 22,
          color: s.color,
          fontFamily: F.serif,
          fontWeight: 900,
          fontSize: 120,
          letterSpacing: 10,
          lineHeight: 1,
          whiteSpace: 'nowrap',
          boxShadow: `inset 0 0 0 5px rgba(255,255,255,0), inset 0 0 0 9px ${s.color}`,
        }}
      >
        {s.text}
      </div>
    </div>
  );
};

/** 全局 SVG 滤镜定义：墨迹印章、横向动态模糊 */
export const InkDefs = () => (
  <svg width={0} height={0} style={{ position: 'absolute' }}>
    <defs>
      <filter id="ink" x="-15%" y="-15%" width="130%" height="130%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="warp" />
        <feDisplacementMap in="SourceGraphic" in2="warp" scale="9" xChannelSelector="R" yChannelSelector="G" result="d" />
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="11" result="speck" />
        <feColorMatrix in="speck" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -3.2 0 0 0 2.45" result="mask" />
        <feComposite in="d" in2="mask" operator="in" />
      </filter>
    </defs>
  </svg>
);
