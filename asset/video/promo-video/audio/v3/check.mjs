import { readFileSync } from 'node:fs';
import { CUES, DURATION_S, bs } from '../../src/v3/timeline.js';
import { rate, db, lufs, peak, readWav } from '../v1/pcm.mjs';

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
  const files = ['nian-v3', 'stems/drums', 'stems/bass', 'stems/music', 'stems/sfx'];
  let pcm;
  for (const name of files) {
    try {
      const data = readWav(new URL(name+'.wav', out));
      const frames = data.length / 2;
      if (frames !== 2880000 || frames/rate !== 60 || frames/rate !== DURATION_S)
        throw Error(`${frames} 帧，${frames/rate} 秒，要求 2880000 帧且与 60 秒时间线一致`);
      if (name === files[0]) pcm = data;
    } catch (error) {
      failures.push(name+'.wav '+error.message);
    }
  }
  if (!pcm) return;
  if (!failures.length) console.log('5 WAV · 48000 Hz · stereo PCM16 · 2880000 frames · 60.000 s');

  const loud = lufs(pcm), max = db(peak(pcm).value);
  check(loud >= -13 && loud <= -9.5, `积分响度 ${loud} LUFS 超出 [-13, -9.5]`);
  check(max <= -1, `采样峰值 ${max} dBFS 超过 -1.0`);
  console.log(`成品 ${loud.toFixed(3)} LUFS · 峰值 ${max.toFixed(4)} dBFS`);

  const attack = db(peak(pcm,0,.01*rate).value);
  const first = db(peak(pcm,0,1).value);
  const cut = rms(pcm,12,15)-rms(pcm,15.6,15.95);
  const full = rms(pcm,81,86);
  const wait = full-rms(pcm,62,72), count = full-rms(pcm,17,20.8);
  const before = db(peak(pcm,frame(42),frame(80)).value);
  const drop = db(peak(pcm,frame(80),frame(80.5)).value);
  const tail = db(peak(pcm,pcm.length/2-.02*rate).value);
  check(attack >= -24, '前 10 ms 峰值低于 -24 dBFS');
  check(first > -60, '第 0 帧缺少瞬态');
  check(cut >= 30, 'cut 的 RMS 降幅不足 30 dB');
  check(count >= 14, 'count 与相撞后的 RMS 差不足 14 dB');
  check(wait >= 8, 'nurture 与相撞后的 RMS 差不足 8 dB');
  check(drop > before, '80–80.5 拍峰值未超过 42–80 拍');
  check(tail < -60, '末 20 ms 峰值未低于 -60 dBFS');
  console.log(`首帧 ${first.toFixed(2)} · 前 10 ms ${attack.toFixed(2)} · 末 20 ms ${tail.toFixed(2)} dBFS`);
  console.log(`RMS 降幅 · cut ${cut.toFixed(2)} dB · count ${count.toFixed(2)} dB · nurture ${wait.toFixed(2)} dB`);
  console.log(`峰值 · 80–80.5 拍 ${drop.toFixed(4)} · 42–80 拍 ${before.toFixed(4)} dBFS`);
  for (const b of [79.75,114.75])
    check(db(peak(pcm,frame(b),frame(b+.25)).value) < -60,`${b} 拍留白有残响`);

  // Search outside the tolerance on both sides, on the actual post-dither master.
  const times = [];
  for (const {beat, type} of CUES) {
    if (!["slam-zero","stamp","catch-impact","collision","slam-big","final-hit"].includes(type)) continue;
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
  check(report.frames === pcm.length/2 && report.sampleRate === rate && report.durationSeconds === DURATION_S,
    'report.json 与成品帧数、采样率或时长不符');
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
