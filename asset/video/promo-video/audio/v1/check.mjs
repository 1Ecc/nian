import { readFileSync } from 'node:fs';
import { CUES, DURATION_S, SECTIONS, bs } from '../../src/v1/timeline.js';
import { rate, db, lufs, peak, readWav } from './pcm.mjs';

const out = new URL('./out/', import.meta.url);
const frame = b => Math.round(bs(b)*rate);
const failures = [];
function check(ok, message) {
  if (!ok) failures.push(message);
}
function rms(pcm, from, to) {
  let sum = 0;
  const begin = frame(from)*2, end = frame(to)*2;
  for (let i = begin; i < end; i++) sum += pcm[i]**2;
  return db(Math.sqrt(sum / (end-begin)));
}

function validate() {
  const files = ['nian-promo', 'stems/drums', 'stems/bass', 'stems/music', 'stems/sfx'];
  let pcm;
  for (const name of files) {
    try {
      const data = readWav(new URL(name+'.wav', out));
      const frames = data.length / 2;
      if (frames !== 1440000 || frames/rate !== 30 || frames/rate !== DURATION_S)
        throw Error(`${frames} 帧，${frames/rate} 秒，要求 1440000 帧且与 30 秒时间线一致`);
      if (name === files[0]) pcm = data;
    } catch (error) {
      failures.push(name+'.wav '+error.message);
    }
  }
  if (!pcm) return;
  if (!failures.length) console.log('5 WAV · 48000 Hz · stereo PCM16 · 1440000 frames · 30.000 s');

  const loud = lufs(pcm), max = db(peak(pcm).value);
  check(loud >= -12.5 && loud <= -9.5, `积分响度 ${loud} LUFS 超出 [-12.5, -9.5]`);
  check(max <= -1, `采样峰值 ${max} dBFS 超过 -1.0`);
  console.log(`成品 ${loud.toFixed(3)} LUFS · 峰值 ${max.toFixed(4)} dBFS`);

  const slams = SECTIONS.find(s => s.id === 'slams');
  const gap = rms(pcm,slams.from,slams.to) - rms(pcm,8.2,9.8);
  const tail = db(peak(pcm,pcm.length/2-.02*rate).value);
  check(gap >= 18, `break 与 slams 的 RMS 差仅 ${gap} dB，要求 ≥18`);
  check(tail < -60, `末 20 ms 峰值 ${tail} dBFS，要求低于 -60`);
  console.log(`break 比 slams 低 ${gap.toFixed(2)} dB RMS · 末 20 ms 峰值 ${tail.toFixed(2)} dBFS`);

  // Search outside the tolerance on both sides, on the actual post-dither master.
  const times = [];
  for (const {beat, type} of CUES) {
    if (!/^(slam(-big|-fall)?|stamp|drop|final-hit|launch)$/.test(type)) continue;
    const grid = frame(beat), radius = Math.round(.06*rate);
    const p = peak(pcm, Math.max(0,grid-radius), grid+radius+1);
    const ms = 1000*(p.frame-grid)/rate;
    check(Math.abs(ms) <= 5 && p.value > 0, `${type} @${beat} 拍峰值偏移 ${ms} ms，要求 ±5 ms`);
    times.push(`${beat}=${ms.toFixed(2)}`);
  }
  console.log('重击偏移 ms（拍=偏移） '+times.join(' '));

  const report = JSON.parse(readFileSync(new URL('report.json',out),'utf8'));
  check(Math.abs(report.integratedLUFS-loud) < 1e-6 && Math.abs(report.peakDbFS-max) < 1e-6,
    'report.json 与成品响度或峰值不符');
  check(report.cues.length === CUES.length, 'report.json 的 CUE 数量不符');
  CUES.forEach(({type,beat},i) => {
    const c = report.cues[i];
    check(c?.type === type && c.beat === beat && c.startFrame === frame(beat) &&
      c.startSeconds === frame(beat)/rate, `${type} @${beat} 拍报告起点错误`);
  });
}

try { validate(); } catch (error) { failures.push(error.message); }
if (failures.length) {
  failures.forEach(reason => console.error('FAIL · '+reason));
  process.exitCode = 1;
} else {
  console.log(`PASS · ${CUES.length} 个 CUE 起点与网格逐帧一致`);
}
