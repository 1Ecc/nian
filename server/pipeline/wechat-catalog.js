// 公众号目录：Wechat2RSS 公开列表（https://github.com/ttttmr/Wechat2RSS）。
// 仓库内置一份快照，日批前每天最多同步一次；同步失败沿用旧数据。站长从目录里挑号上架成公共源。
import fs from 'node:fs';
import { fetchPublicText } from './drop-page.js';
import { nowIso } from '../util.js';

const LIST_URL = 'https://raw.githubusercontent.com/ttttmr/Wechat2RSS/master/list/all.md';
const FEED = /^https:\/\/wechat2rss\.xlab\.app\/feed\/[0-9a-f]{20,64}\.xml$/;
const SNAPSHOT = JSON.parse(fs.readFileSync(new URL('./wechat-catalog.json', import.meta.url), 'utf8'));

// 和 AI / 做东西相关的号：目录里八成是网络安全类，默认只把这些摆在前面。
export const RELATED = new Set(['机器之心', '新智元', '量子位', '极客公园', 'PaperWeekly', '夕小瑶科技说', '集智俱乐部',
  'Datawhale', '机器学习初学者', '我爱计算机视觉', '差评', '42章经', '浅黑科技', '傅盛', '腾讯技术工程', '阿里技术',
  '小众软件', '思想钢印', '未闻Code', '哔哩哔哩技术']);

/** 解析 all.md：「## 分类」下面是「[名称](feed 地址)」。 */
export function parseCatalog(md) {
  const out = new Map();
  let category = '';
  for (const line of String(md).split('\n')) {
    const head = line.match(/^#{2,3}\s+(.+?)\s*$/);
    if (head) { category = head[1]; continue; }
    for (const [, name, url] of line.matchAll(/\[([^\]]{1,60})\]\((https:\/\/[^)\s]+)\)/g)) {
      if (FEED.test(url) && !out.has(name.trim())) out.set(name.trim(), { name: name.trim(), category, feedUrl: url });
    }
  }
  return [...out.values()];
}

function save(db, items, at) {
  db.tx(() => {
    for (const it of items) {
      db.run(`INSERT INTO wechat_catalog (name,category,feed_url,related,synced_at) VALUES (?,?,?,?,?)
        ON CONFLICT(name) DO UPDATE SET category=excluded.category,feed_url=excluded.feed_url,related=excluded.related,synced_at=excluded.synced_at`,
      it.name, it.category, it.feedUrl, Number(RELATED.has(it.name)), at);
    }
  });
}

/** 目录为空时写入内置快照。 */
export function seedCatalog(db) {
  if (db.get('SELECT 1 FROM wechat_catalog LIMIT 1')) return;
  save(db, SNAPSHOT.items.map(([name, category, feedUrl]) => ({ name, category, feedUrl })), `${SNAPSHOT.snapshot}T00:00:00.000Z`);
}

/** 每天最多同步一次。只增改不删：作者下线的号保留旧地址，抓取失败会在信源健康里显示。 */
export async function syncCatalog(db, { day, fetchImpl, allowFakeIp, force = false } = {}) {
  seedCatalog(db);
  // 跑测试时不联网；部署时可用 NIAN_WECHAT_CATALOG_SYNC=off 关掉，只用随代码发布的快照。
  if (!fetchImpl && (process.env.NIAN_WECHAT_CATALOG_SYNC === 'off' || process.env.NODE_TEST_CONTEXT)) return { synced: false, skipped: true };
  if (!force && db.kvGet('wechat_catalog_day') === day) return { synced: false };
  db.kvSet('wechat_catalog_day', day);
  try {
    const items = parseCatalog(await fetchPublicText(LIST_URL, { fetchImpl, allowFakeIp, timeoutMs: 15000 }));
    if (items.length < 50) throw new Error('目录内容异常');
    save(db, items, nowIso());
    return { synced: true, count: items.length };
  } catch (err) {
    return { synced: false, error: err.message };
  }
}

export function catalogEntry(db, name) {
  seedCatalog(db);
  return db.get('SELECT name, category, feed_url AS feedUrl, related FROM wechat_catalog WHERE name=?', String(name || '').trim()) || null;
}

/** 目录 + 哪些已上架（公共 wechat-mp 源，按名称对应）。 */
export function listCatalog(db) {
  seedCatalog(db);
  const enabled = new Map(db.all(`SELECT id, json_extract(config,'$.name') AS name FROM sources
    WHERE owner_user_id IS NULL AND builtin=1 AND kind='wechat-mp'`).map((r) => [r.name, r.id]));
  const rows = db.all('SELECT name, category, related, synced_at FROM wechat_catalog ORDER BY related DESC, category, name');
  return {
    syncedAt: rows.reduce((m, r) => (r.synced_at > m ? r.synced_at : m), ''),
    total: rows.length,
    enabled: rows.filter((r) => enabled.has(r.name)).length,
    items: rows.map((r) => ({ name: r.name, category: r.category, related: Boolean(r.related), enabled: enabled.has(r.name), sourceId: enabled.get(r.name) || null })),
  };
}
