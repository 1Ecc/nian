// 按需刷新模型目录：用户接入或检查 Key 拿到实时模型列表后，若目录里缺这些模型，或目录已超过 24 小时，
// 就从 models.dev 拉一次，写进数据目录并立即生效。没有定时任务；失败时静默保留旧目录。
import fs from 'node:fs';
import { applyCatalog, catalogSyncedAt, runtimeCatalogFile } from './providers.js';
import { fetchSnapshot, serializeSnapshot } from './catalog-snapshot.js';

export const STALE_MS = 24 * 3600 * 1000;
export const COOLDOWN_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 10000;

let inflight = null;
let lastAttempt = -Infinity;

/** 测试用：清空单飞与冷却状态。 */
export function resetCatalogRefresh() { inflight = null; lastAttempt = -Infinity; }

export function needsRefresh(provider, ids, nowMs) {
  if (provider.id === 'custom') return false;
  const synced = Date.parse(catalogSyncedAt) || 0;
  return nowMs - synced > STALE_MS || ids.some(id => !Object.hasOwn(provider.modelInfo, id));
}

/** 返回是否换上了新目录。从不抛错。 */
export async function refreshCatalogIfNeeded(config, provider, ids, deps = {}) {
  const fetchImpl = deps.catalogFetchImpl || (config.catalogRefresh ? fetch : null);
  if (!fetchImpl) return false;
  const nowMs = (deps.now?.() ?? new Date()).getTime();
  if (inflight) return inflight;
  if (nowMs - lastAttempt < COOLDOWN_MS || !needsRefresh(provider, ids, nowMs)) return false;
  lastAttempt = nowMs;
  inflight = (async () => {
    try {
      const snapshot = await fetchSnapshot(fetchImpl, { timeoutMs: TIMEOUT_MS, now: new Date(nowMs) });
      const file = runtimeCatalogFile(config);
      fs.mkdirSync(config.dataDir, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, serializeSnapshot(snapshot));
      fs.renameSync(tmp, file);
      applyCatalog(snapshot);
      return true;
    } catch { return false; } finally { inflight = null; }
  })();
  return inflight;
}
