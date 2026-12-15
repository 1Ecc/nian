// 渲染某支片子三个平台的封面：node scripts/covers.mjs v1 → release/v1/cover-9x16.png 等
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const video = process.argv[2] || 'v1';
const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'release', video);
mkdirSync(dir, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.jsx'), publicDir: path.join(root, 'public') });
for (const ratio of ['9x16', '3x4', '16x9']) {
  const id = `${video.toUpperCase()}-Cover-${ratio}`;
  const composition = await selectComposition({ serveUrl, id });
  const output = path.join(dir, `cover-${ratio}.png`);
  await renderStill({ serveUrl, composition, output, frame: 0, chromiumOptions: { gl: 'angle' } });
  console.log(output);
}
