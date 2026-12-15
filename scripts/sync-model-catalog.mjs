// 把 models.dev 的公开目录压缩成随代码发布的快照 server/llm/catalog.json（npm run catalog:sync）。
// 运行中的服务另有按需刷新：用户接入或检查 Key 时发现目录不一致或已过期，会自己拉取并写到数据目录，见 server/llm/catalog-refresh.js。
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fetchSnapshot, serializeSnapshot } from '../server/llm/catalog-snapshot.js';

export { SOURCE, MAX_PER_PROVIDER, PROVIDER_MAP, buildSnapshot } from '../server/llm/catalog-snapshot.js';
export const OUT = fileURLToPath(new URL('../server/llm/catalog.json', import.meta.url));

export async function sync() {
  const snapshot = await fetchSnapshot();
  fs.writeFileSync(OUT, serializeSnapshot(snapshot));
  return snapshot;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await sync();
  console.log(`已写入 ${OUT}：${Object.entries(s.providers).map(([k, v]) => `${k}=${v.models.length}`).join(' ')}`);
}
