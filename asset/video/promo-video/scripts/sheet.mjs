// 渲染某支片子的若干帧拼成联系表，便于快速复核画面。
// 用法：node scripts/sheet.mjs <片子 v1|v2> <输出名> <帧1,帧2,...> [列数=4] [缩放=0.36]
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import path from 'node:path';

const [video = 'v1', name = 'sheet', framesArg = '0', colsArg = '4', scaleArg = '0.36'] = process.argv.slice(2);
const inputProps = { video, frames: framesArg.split(',').map(Number), cols: Number(colsArg), scale: Number(scaleArg) };
const root = path.resolve(import.meta.dirname, '..');
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.jsx'), publicDir: path.join(root, 'public') });
const composition = await selectComposition({ serveUrl, id: 'Sheet', inputProps });
const output = path.join(root, 'out', `${name}.png`);
await renderStill({ serveUrl, composition, inputProps, output, frame: 0, timeoutInMilliseconds: 180000, chromiumOptions: { gl: 'angle' } });
console.log(output);
