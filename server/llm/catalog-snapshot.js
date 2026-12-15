// models.dev 公开目录 → 小念模型目录快照。开发机的 npm run catalog:sync 和运行时按需刷新共用这里。
export const SOURCE = 'https://models.dev/api.json';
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

/** 快照写成每个模型一行的 JSON，便于看 diff。 */
export function serializeSnapshot(snapshot) {
  const lines = Object.entries(snapshot.providers).map(([id, p]) =>
    `    ${JSON.stringify(id)}: { "models": [\n${p.models.map((m) => `      ${JSON.stringify(m)}`).join(',\n')}\n    ] }`);
  return `{\n  "syncedAt": ${JSON.stringify(snapshot.syncedAt)},\n  "source": ${JSON.stringify(snapshot.source)},\n  "providers": {\n${lines.join(',\n')}\n  }\n}\n`;
}

/** 拉取 models.dev 并生成快照；没有解析到任何服务商时报错。 */
export async function fetchSnapshot(fetchImpl = fetch, { timeoutMs = 60000, now = new Date() } = {}) {
  const res = await fetchImpl(SOURCE, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
  if (!res.ok) throw new Error(`models.dev 返回 ${res.status}`);
  const snapshot = buildSnapshot(await res.json(), now);
  if (!Object.keys(snapshot.providers).length) throw new Error('没有解析到任何服务商');
  return snapshot;
}
