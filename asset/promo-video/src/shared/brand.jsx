import React from 'react';
import { C } from './theme.js';

// 路径来自 web/brand/nian-horizontal-lockup-*.svg，原样复用。
export const ARCH_PATH = 'M6 36 V24 A18 18 0 0 1 42 24 V36 H34 V24 A10 10 0 0 0 14 24 V36 Z';
// 拱门外轮廓描边用（不闭合内侧，方便做描线动画）
export const ARCH_OUTLINE = 'M6 36 V24 A18 18 0 0 1 42 24 V36 H34 V24 A10 10 0 0 0 14 24 V36 Z';
export const ARCH_LEN = 160; // 估算周长，描线动画用

/** 拱门标志。draw 0→1 描边，fill 0→1 填充，dot 是金色念头 */
export const NianMark = ({ size = 480, draw = 1, fill = 1, dot = 1, color = C.ink, dotColor = C.gold, glow = 0 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ overflow: 'visible' }}>
    <defs>
      <filter id="dotGlow" x="-200%" y="-200%" width="500%" height="500%">
        <feGaussianBlur stdDeviation={1.2 + glow * 2.5} />
      </filter>
    </defs>
    {draw > 0 && fill < 1 && (
      <path
        d={ARCH_OUTLINE}
        fill="none"
        stroke={color}
        strokeWidth={0.7}
        strokeLinejoin="round"
        strokeDasharray={ARCH_LEN}
        strokeDashoffset={ARCH_LEN * (1 - draw)}
      />
    )}
    <path d={ARCH_PATH} fill={color} opacity={fill} />
    {glow > 0 && <circle cx="24" cy="32" r={4 + glow * 2} fill={dotColor} opacity={0.55 * glow * dot} filter="url(#dotGlow)" />}
    <circle cx="24" cy="32" r={4 * dot} fill={dotColor} />
  </svg>
);

export const WORD_PATHS = [
  { d: 'M0 108 V12 Q0 8 4 8 H15 Q18 8 20 11 L68 79 V12 Q68 8 72 8 H84 Q88 8 88 12 V104 Q88 108 84 108 H73 Q70 108 68 105 L20 37 V104 Q20 108 16 108 H4 Q0 108 0 104 Z', t: 'translate(128 0)' },
  { d: 'M0 17 H18 V104 Q18 108 14 108 H4 Q0 108 0 104 Z', t: 'translate(236 0)' },
  { d: 'M0 58 C0 29 19 8 46 8 C65 8 80 18 88 34 V108 H70 V98 C62 104 52 108 39 108 C16 108 0 89 0 64 Z M18 59 C18 40 29 26 46 26 C63 26 70 39 70 56 V68 C70 83 60 92 45 92 C28 92 18 80 18 63 Z', t: 'matrix(1 0 0 0.91 280 9.72)', evenodd: true },
  { d: 'M0 108 V12 Q0 8 4 8 H14 Q18 8 18 12 V23 C28 12 40 8 54 8 C78 8 92 25 92 50 V104 Q92 108 88 108 H78 Q74 108 74 104 V52 C74 35 67 26 53 26 C37 26 18 40 18 58 V108 Z', t: 'matrix(1 0 0 0.91 390 9.72)' },
];

/** 横版组合标：拱门 + Nian 字标。reveal 0→1 让字母依次出现 */
export const NianLockup = ({ width = 820, color = C.ink, dotColor = C.gold, reveal = 1, markOpacity = 1 }) => {
  const h = (width * 129) / 498;
  return (
    <svg width={width} height={h} viewBox="-8 -13 498 129" style={{ overflow: 'visible' }}>
      <g opacity={markOpacity}>
        <path d={ARCH_PATH} transform="matrix(3.3333333333 0 0 3.3333333333 -20 -12)" fill={color} />
        <circle cx="60" cy="94.6666667" r="13.3333333" fill={dotColor} />
      </g>
      {WORD_PATHS.map((p, i) => {
        const t = Math.max(0, Math.min(1, reveal * 4 - i));
        return (
          <g key={i} opacity={t} transform={`translate(${(1 - t) * 40} 0)`}>
            <path d={p.d} transform={p.t} fill={color} fillRule={p.evenodd ? 'evenodd' : 'nonzero'} />
          </g>
        );
      })}
      {reveal > 0.3 && <circle cx="245" cy="2" r={7 * Math.min(1, (reveal - 0.3) * 3)} fill={dotColor} />}
    </svg>
  );
};
