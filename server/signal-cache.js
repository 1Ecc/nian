import { createHash } from 'node:crypto';
import { dayOf } from './util.js';
import { readPublicSignals } from './public-signals.js';

const caches = new WeakMap();
function cached(db, config, audience, parts, compute) {
  const capacity = config.signalCacheSize ?? 500;
  const ttl = config.signalCacheTtlMs ?? 600000;
  if (!capacity || !ttl || db.raw.isTransaction) return compute();
  let groups = caches.get(db.raw);
  if (!groups) {
    groups = { shared: new Map(), member: new Map() };
    caches.set(db.raw, groups);
  }
  const entries = groups[audience];
  const key = JSON.stringify(parts);
  const hit = entries.get(key);
  entries.delete(key);
  if (hit && hit.until > Date.now()) {
    entries.set(key, hit);
    return hit.value;
  }
  const value = compute();
  entries.set(key, { value, until: Date.now() + ttl });
  while (entries.size > capacity) entries.delete(entries.keys().next().value);
  return value;
}

export function memberSignals(db, config, day, route, query, compute) {
  const { member } = db.get('SELECT member FROM signal_versions WHERE id=1');
  const key = [db.userId, db.user?.role, member, day, route, query];
  return structuredClone(cached(db, config, 'member', key, compute));
}

function publicSignalsEntry({ db, config, now = () => new Date() }, match, query) {
  const date = now();
  const { shared } = db.get('SELECT shared FROM signal_versions WHERE id=1');
  const key = [shared, dayOf(date, config.tz), match[0], query, config.xBridge, config.wechatRssBase];
  return cached(db, config, 'shared', key, () => {
    const body = JSON.stringify(readPublicSignals({ db, config, now: () => date }, match, query));
    const tag = '"' + createHash('sha256').update(JSON.stringify(key)).update(body).digest('base64url') + '"';
    return { body, tag };
  });
}

export function publicSignalsSummary(context) {
  return JSON.parse(publicSignalsEntry(context, ['/api/public/signals/summary', 'summary'], {}).body);
}

export function publicSignalsResponse(context, match, query, req, res) {
  const { body, tag } = publicSignalsEntry(context, match, query);
  const fresh = req.headers['if-none-match']?.split(',').some(v => v.trim() === '*' || v.trim().replace(/^W\//, '') === tag);
  res.writeHead(fresh ? 304 : 200, { 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, no-cache', ETag: tag });
  res.end(fresh || req.method === 'HEAD' ? undefined : body);
}
