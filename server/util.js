// 小工具：日期、链接归一、文本清理、带超时的抓取。

/** 某个时刻在指定时区的日期，形如 2026-11-12。 */
export function dayOf(date = new Date(), tz = 'Asia/Shanghai') {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** 某个时刻在指定时区的时间，形如 08:00。 */
export function timeOf(date = new Date(), tz = 'Asia/Shanghai') {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

/** 把 'YYYY-MM-DD' 往前或往后挪几天。 */
export function shiftDay(day, delta) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** 两个 'YYYY-MM-DD' 相差的天数（b - a）。 */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
}

const TRACKING = /^(utm_|spm$|from$|ref$|ref_src$|fbclid$|gclid$|s$|t$)/i;

/** 归一化链接，用来判断两条信号是不是同一个出处。 */
export function canonicalUrl(raw) {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    u.hash = '';
    u.hostname = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
    if (u.hostname === 'twitter.com') u.hostname = 'x.com';
    for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
    u.searchParams.sort();
    const path = u.pathname.replace(/\/+$/, '');
    const query = u.searchParams.toString();
    return `${u.hostname}${path}${query ? `?${query}` : ''}`;
  } catch {
    return '';
  }
}

/** 归一化标题：去掉标点、空白和大小写差异。 */
export function normTitle(title) {
  return String(title || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s) {
  return String(s).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** 去掉 HTML 标签，压缩空白。 */
export function stripHtml(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim();
}

export function clip(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** 只放行公网的 http(s) 地址。服务端代用户抓取链接时用，避免打到内网。 */
export function isPublicHttpUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(h)) return false;
    if (/^(192\.0\.(0|2)\.|198\.(1[89]\.|51\.100\.)|203\.0\.113\.|192\.88\.99\.)/.test(h)) return false;
    if (/^\d+\./.test(h) && Number(h.split('.')[0]) >= 224 && /^[\d.]+$/.test(h)) return false;
    if (h.includes(':') || h.startsWith('[')) return false; // IPv6 字面量一律不放行
    return h.includes('.');
  } catch {
    return false;
  }
}

export const MAX_TEXT_BYTES = 5 * 1024 * 1024;

export async function readLimitedText(body, { ignoreBOM = false } = {}) {
  const decoder = new TextDecoder('utf-8', { ignoreBOM });
  const text = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_TEXT_BYTES) throw new Error('页面过大，超过 5 MB');
    text.push(decoder.decode(chunk, { stream: true }));
  }
  text.push(decoder.decode());
  return text.join('');
}

/** 带超时的抓取。非 2xx 抛错，错误信息里不带请求头。 */
export async function fetchText(url, { headers = {}, timeoutMs = 20000, fetchImpl = fetch, method = 'GET', body, redirect = 'follow' } = {}) {
  const res = await fetchImpl(url, { method, headers, body, signal: AbortSignal.timeout(timeoutMs), redirect });
  if (!res.ok) throw new Error(`${new URL(url).hostname} 返回 ${res.status}`);
  return readLimitedText(res.body);
}

export async function fetchJson(url, opts = {}) {
  return JSON.parse(await fetchText(url, opts));
}

/** 有界并发，按输入顺序返回。遇到异常时停止派发并等已开始的任务收尾。 */
export async function mapConcurrent(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  let failure;
  async function worker() {
    while (!failure && next < items.length) {
      const index = next++;
      try {
        results[index] = await fn(items[index], index);
      } catch (error) {
        if (!failure || index < failure.index) failure = { index, error };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failure) throw failure.error;
  return results;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const nowIso = () => new Date().toISOString();

export function evidenceUrl(value) {
  return /^https?:\/\//i.test(value) && isPublicHttpUrl(value) ? value : '';
}
