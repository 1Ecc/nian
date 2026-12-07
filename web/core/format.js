// 与框架无关的展示格式化。

export function safeUrl(url) {
  const raw = String(url || '').trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  return '#';
}

export function formatAt(val) {
  if (!val) return '';
  const raw = String(val).trim();
  if (!raw) return '';
  if (/^(今天|昨天|前天|刚刚)/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw.slice(5);
  if (/^\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `今天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

export function summarizeUserAgent(ua) {
  const raw = String(ua || '').trim();
  if (!raw) return '客户端 / 本机请求';
  let browser = '浏览器';
  if (/Edg\//i.test(raw)) browser = 'Edge';
  else if (/Chrome\//i.test(raw) && !/Edg\//i.test(raw)) browser = 'Chrome';
  else if (/Firefox\//i.test(raw)) browser = 'Firefox';
  else if (/Safari\//i.test(raw) && !/Chrome\//i.test(raw)) browser = 'Safari';
  else if (/curl\//i.test(raw)) browser = 'curl';

  let os = '';
  if (/iPhone|iPad/i.test(raw)) os = 'iPhone / iPad';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/Macintosh|Mac OS X/i.test(raw)) os = 'macOS';
  else if (/Windows/i.test(raw)) os = 'Windows';
  else if (/Linux/i.test(raw)) os = 'Linux';

  return os ? `${browser} · ${os}` : browser;
}
