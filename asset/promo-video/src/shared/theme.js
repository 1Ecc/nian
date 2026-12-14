// 视觉 token：沿用产品 web/tokens.css 的暗色主题、琥珀金与「今日」板块的三种印色。
export const C = {
  bg: '#0B0B0D',
  bg2: '#121316',
  surface: '#17181B',
  surface2: '#202226',
  ink: '#F2F2F0',
  ink2: '#B0B4BC',
  ink3: '#8E939E',
  line: 'rgba(255,255,255,0.09)',
  lineStrong: 'rgba(255,255,255,0.16)',

  gold: '#E5B65A',
  goldBright: '#F5D07A',
  goldDeep: '#B8862D',
  goldSoft: 'rgba(229,182,90,0.16)',

  paper: '#F6F1E7',
  paperEdge: '#EDE6D6',
  paperInk: '#161618',
  paperInk2: '#4A4C52',
  paperInk3: '#6E7179',
  paperLine: 'rgba(22,22,24,0.12)',

  seal: '#B23B2A', // 试一下 朱红
  sealBright: '#D4503A',
  indigo: '#3F5577', // 再等等 靛蓝
  indigoBright: '#6F86AD',
  ash: '#807A6E', // 不做 灰
};

export const F = {
  serif: '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", serif',
  sans: '-apple-system, system-ui, "PingFang SC", "Hiragino Sans GB", sans-serif',
  mono: '"SF Mono", ui-monospace, Menlo, monospace',
  num: '-apple-system, system-ui, "Helvetica Neue", sans-serif',
};

// 平台来源的小圆点颜色（只用颜色暗示来源，不用任何平台标志）
export const SRC_COLOR = {
  X: '#E7E9EA',
  GitHub: '#A371F7',
  公众号: '#2BAE66',
  小红书: '#FF2442',
  即刻: '#FFE411',
  B站: '#00AEEC',
  'Hacker News': '#FF6600',
  'Product Hunt': '#DA552F',
};

// 「今日」三种拍板印色
export const STAMPS = {
  try: { text: '试一下', color: '#C8432F' },
  wait: { text: '再等等', color: '#4A6491' },
  skip: { text: '不做', color: '#8A8378' },
};
