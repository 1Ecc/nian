// 从渲好的 mp4 里抽帧拼联系表（比逐帧 renderStill 快，且就是成片本身的画面）。
// 用法：node scripts/sheet-from-video.mjs <视频> <输出名> <帧1,帧2,...> [列数=6] [宽=270]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { grid } from './lib/png.mjs';

const [video, name = 'sheet', framesArg = '0', colsArg = '6', widthArg = '270'] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, '..');
const tmp = path.join(root, 'out', `_${name}`);
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const files = framesArg.split(',').map(Number).map((fr, i) => {
  const out = path.join(tmp, `${String(i).padStart(3, '0')}.png`);
  const grab = (seek) => execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', ...seek, '-i', video, '-frames:v', '1', '-vf', `scale=${widthArg}:-2`, '-pix_fmt', 'rgb24', out], { cwd: root });
  // ffmpeg 精确 seek 会丢掉时间戳早于目标的帧：目标取在本帧之前 1/4 帧，留下的第一帧才正好是第 fr 帧
  grab(['-ss', (Math.max(0, fr - 0.25) / 60).toFixed(4)]);
  if (!existsSync(out)) grab(['-sseof', '-0.05']); // 末帧：按时间戳 seek 会越界，改从文件尾往前取
  return out;
});
const out = path.join(root, 'out', `${name}.png`);
grid(files, Number(colsArg), out);
console.log(out);
