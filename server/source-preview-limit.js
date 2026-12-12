import { UserError } from './follow.js';
import { parseRsshubRoute, rsshubUrl, xHandle } from './pipeline/sources.js';

const HOUR = 3600000;
const DAY = 24 * HOUR;

export function previewTarget(text) {
  const raw = String(text || '').trim().slice(0, 300);
  const handle = xHandle(raw);
  if (handle) return `x:${handle.toLowerCase()}`;
  const route = parseRsshubRoute(raw);
  const input = route ? rsshubUrl(route) : raw;
  if (URL.canParse(input)) {
    const url = new URL(input);
    return url.host + (url.pathname.replace(/\/+$/, '') || '/');
  }
  return raw.toLowerCase();
}

export function createPreviewLimiter({ config, now }) {
  const accounts = new Map();
  const targets = new Map();
  let active = 0;
  let sweepAt = 0;

  return async (user, identifyTarget, work) => {
    if (!config.allowRemote || user.role === 'owner') return work();
    const at = +now();
    if (at >= sweepAt) {
      sweepAt = at + HOUR;
      for (const [key, times] of accounts) if (times.at(-1) <= at - DAY) accounts.delete(key);
      for (const [key, times] of targets) if (times.at(-1) <= at - HOUR) targets.delete(key);
    }
    const usage = (accounts.get(user.id) || []).filter(time => time > at - DAY);
    if (usage.length >= 60) throw new UserError('过去 24 小时的试抓次数已用完，请稍后再试', 429);
    if (usage.filter(time => time > at - HOUR).length >= 20) throw new UserError('这一小时试抓次数已用完，请稍后再试', 429);
    if (active >= 4) throw new UserError('现在试抓的人有点多，请稍后再试', 429);
    const target = identifyTarget();
    const hits = (targets.get(target) || []).filter(time => time > at - HOUR);
    if (target && hits.length >= 10) throw new UserError('这个地址刚试抓了多次，请稍后再试', 429);
    accounts.set(user.id, [...usage, at]);
    if (target) targets.set(target, [...hits, at]);
    active += 1;
    try {
      return await work();
    } finally {
      active -= 1;
    }
  };
}
