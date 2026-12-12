// 把 models.dev 的公开目录压缩成本地快照 server/llm/catalog.json。
// 只在开发机手动运行（npm run catalog:sync）；服务运行时绝不访问 models.dev。
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SOURCE = 'https://models.dev/api.json';
export const OUT = fileURLToPath(new URL('../server/llm/catalog.json', import.meta.url));
export const MAX_PER_PROVIDER = 40;
// 小念服务商 id → models.dev 服务商 id
export const PROVIDER_MAP = {
  openai: 'openai', anthropic: 'anthropic', deepseek: 'deepseek', qwen: 'alibaba-cn',
  moonshot: 'moonshotai-cn', zhipu: 'zhipuai', openrouter: 'openrouter',
};

const num = (v) => (Number.isFinite(v) ? v : null);

/** 纯函数：models.dev 原始 JSON → 压缩快照。 */
export function buildSnapshot(raw, now = new Date()) {
  const providers = {};
  for (const [ours, theirs] of Object.entries(PROVIDER_MAP)) {
    const models = Object.values(raw?.[theirs]?.models ?? {})
      .filter((m) => m?.id && m.modalities?.output?.includes('text') && m.modalities?.input?.includes('text')
        && !/embed|tts|whisper|moderation|transcribe|realtime|image|audio/i.test(m.id))
      .map((m) => ({
        id: m.id, name: m.name || m.id, contextWindow: num(m.limit?.context),
        inputCostPerM: num(m.cost?.input), outputCostPerM: num(m.cost?.output),
        ...(Number.isFinite(m.cost?.cache_read) && { cacheReadCostPerM: m.cost.cache_read }),
        ...(Number.isFinite(m.cost?.cache_write) && { cacheWriteCostPerM: m.cost.cache_write }),
        structuredOutput: m.structured_output === true, toolCall: m.tool_call === true,
        releaseDate: m.release_date || '',
      }))
      .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || a.id.localeCompare(b.id))
      .slice(0, MAX_PER_PROVIDER);
    if (models.length) providers[ours] = { models };
  }
  return { syncedAt: now.toISOString(), source: SOURCE, providers };
}

export async function sync() {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`models.dev 返回 ${res.status}`);
  const snapshot = buildSnapshot(await res.json());
  if (!Object.keys(snapshot.providers).length) throw new Error('没有解析到任何服务商，已放弃写入');
  const lines = Object.entries(snapshot.providers).map(([id, p]) =>
    `    ${JSON.stringify(id)}: { "models": [\n${p.models.map((m) => `      ${JSON.stringify(m)}`).join(',\n')}\n    ] }`);
  fs.writeFileSync(OUT, `{\n  "syncedAt": ${JSON.stringify(snapshot.syncedAt)},\n  "source": ${JSON.stringify(SOURCE)},\n  "providers": {\n${lines.join(',\n')}\n  }\n}\n`);
  return snapshot;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await sync();
  console.log(`已写入 ${OUT}：${Object.entries(s.providers).map(([k, v]) => `${k}=${v.models.length}`).join(' ')}`);
}
