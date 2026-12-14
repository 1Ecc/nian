// 逐帧渲染若干静帧（WebGL 片子用这个，不走 Sheet 的多画布联系表），再拼成一张网格图。
// 用法：node scripts/frames.mjs <合成 id> <输出名> <帧1,帧2,...> [列数=4] [缩放=0.3]
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { grid } from './lib/png.mjs';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const [id = 'V2', name = 'frames', framesArg = '0', colsArg = '4', scaleArg = '0.3'] = process.argv.slice(2);
const frames = framesArg.split(',').map(Number);
const cols = Number(colsArg);
const scale = Number(scaleArg);
const root = path.resolve(import.meta.dirname, '..');
const tmp = path.join(root, 'out', `_${name}`);
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.jsx'), publicDir: path.join(root, 'public') });
const composition = await selectComposition({ serveUrl, id });
const files = [];
for (const [i, frame] of frames.entries()) {
  const output = path.join(tmp, `${String(i).padStart(3, '0')}.png`);
  await renderStill({ serveUrl, composition, output, frame, scale, timeoutInMilliseconds: 120000, chromiumOptions: { gl: 'angle' } });
  files.push(output);
  process.stdout.write(`${frame} `);
}
const out = path.join(root, 'out', `${name}.png`);
grid(files, cols, out);
console.log(`\n${out}`);
