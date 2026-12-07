// 通知地址：借鉴 Apprise，一个 URL 描述一个推送通道，按协议头分发到适配器。
//   schan://<SendKey>            Server酱（微信）
//   ntfy://topic                 ntfy.sh 上的主题
//   ntfy[s]://host/topic         自建 ntfy
//   bark[s]://host/device_key    Bark（iOS）；bark://device_key 用官方 api.day.app
//   https://qyapi.weixin.qq.com/…  企业微信群机器人（沿用旧的 webhook 地址）
// ntfy 与 bark 一律走 HTTPS；自定义主机必须是公网地址。加新通道只需往 ADAPTERS 里加一项。
import crypto from 'node:crypto';
import { isPublicHttpUrl } from './util.js';
import { createPublicModelFetch } from './llm/public-fetch.js';

export class PushResponseError extends Error {}
export class NotifyUrlError extends Error {}

const DEFAULT_HOSTS = { ntfy: 'ntfy.sh', bark: 'api.day.app' };
const TRUSTED_HOSTS = new Set(Object.values(DEFAULT_HOSTS));
const mask = (v) => (v.length > 8 ? `${v.slice(0, 4)}****${v.slice(-2)}` : '****');
const shortId = (raw) => crypto.createHash('sha256').update(raw).digest('hex').slice(0, 6);

export function validWecomWebhook(value) {
  if (!/^https:\/\//i.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && url.hostname === 'qyapi.weixin.qq.com'
    && !url.username && !url.password && !url.port && !url.hash;
}

/** host/path 形式的地址拆成 { host, segment }；只有一段时用默认主机。 */
function hostAndKey(rest, scheme, label) {
  const parts = rest.split('/').filter(Boolean);
  if (parts.length < 1 || parts.length > 2 || /[?#@\s]/.test(rest)) throw new NotifyUrlError(`${label} 地址格式不对`);
  const [host, key] = parts.length === 1 ? [DEFAULT_HOSTS[scheme], parts[0]] : parts;
  if (!/^[A-Za-z0-9_.-]{1,128}$/.test(key)) throw new NotifyUrlError(`${label} 的主题或设备码格式不对`);
  if (!isPublicHttpUrl(`https://${host}`)) throw new NotifyUrlError(`${label} 的主机必须是公网地址`);
  return { host, key };
}

async function postJson(fetchImpl, url, body, label) {
  const res = await fetchImpl(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000), redirect: 'error',
  });
  const data = await res.json().catch(() => ({}));
  return { res, data, fail: () => new PushResponseError(`${label}返回 ${res.status}`) };
}

const ADAPTERS = {
  schan: {
    name: '微信（Server酱）',
    parse(raw) {
      const key = raw.replace(/^schan:\/\//i, '');
      if (!/^[A-Za-z0-9_-]{1,256}$/.test(key)) throw new NotifyUrlError('Server酱 SendKey 格式无效');
      return { kind: 'schan', key, label: 'Server酱', display: `schan://${mask(key)}`, secrets: [key] };
    },
    async send({ key }, msg, fetchImpl) {
      const sc3 = key.match(/^sctp(\d+)t/);
      const url = sc3 ? `https://${sc3[1]}.push.ft07.com/send/${key}.send` : `https://sctapi.ftqq.com/${key}.send`;
      const { res, data, fail } = await postJson(fetchImpl, url, { title: msg.title, desp: `${msg.body}\n\n[打开今天的卡](${msg.url})` }, 'Server酱');
      if (!res.ok || (data.code !== undefined && data.code !== 0)) throw fail();
    },
  },
  ntfy: {
    name: 'ntfy',
    parse(raw, scheme) {
      const { host, key } = hostAndKey(raw.replace(/^ntfys?:\/\//i, ''), 'ntfy', 'ntfy');
      return { kind: 'ntfy', host, key, label: 'ntfy', display: `${scheme}://${host === DEFAULT_HOSTS.ntfy ? '' : `${host}/`}${mask(key)}`, secrets: [key] };
    },
    async send({ host, key }, msg, fetchImpl) {
      const { res, fail } = await postJson(fetchImpl, `https://${host}/`, { topic: key, title: msg.title, message: msg.body, click: msg.url }, 'ntfy');
      if (!res.ok) throw fail();
    },
  },
  bark: {
    name: 'Bark',
    parse(raw, scheme) {
      const { host, key } = hostAndKey(raw.replace(/^barks?:\/\//i, ''), 'bark', 'Bark');
      return { kind: 'bark', host, key, label: 'Bark', display: `${scheme}://${host === DEFAULT_HOSTS.bark ? '' : `${host}/`}${mask(key)}`, secrets: [key] };
    },
    async send({ host, key }, msg, fetchImpl) {
      const { res, data, fail } = await postJson(fetchImpl, `https://${host}/push`, { device_key: key, title: msg.title, body: msg.body, url: msg.url }, 'Bark');
      if (!res.ok || (data.code !== undefined && data.code !== 200)) throw fail();
    },
  },
  wecom: {
    name: '企业微信群机器人',
    parse(raw) {
      if (!validWecomWebhook(raw)) throw new NotifyUrlError('企业微信 Webhook 须使用 https://qyapi.weixin.qq.com');
      const u = new URL(raw);
      return { kind: 'wecom', url: raw, label: '企业微信', display: `${u.origin}${u.pathname}?****`, secrets: [raw, ...u.searchParams.values()] };
    },
    async send({ url }, msg, fetchImpl) {
      const { res, data, fail } = await postJson(fetchImpl, url, { msgtype: 'markdown', markdown: { content: `**${msg.title}**\n${msg.body}\n[打开今天的卡](${msg.url})` } }, '企业微信');
      if (!res.ok || data.errcode) throw fail();
    },
  },
};
// 协议头 → 适配器
const BY_SCHEME = { schan: 'schan', ntfy: 'ntfy', ntfys: 'ntfy', bark: 'bark', barks: 'bark', https: 'wecom' };

/** 校验并解析一个通知地址；不合法抛 NotifyUrlError。返回 { id, adapter, name, display, secrets, send }。 */
export function parseNotifyUrl(value) {
  const raw = String(value ?? '').trim();
  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i)?.[1].toLowerCase();
  const adapter = ADAPTERS[BY_SCHEME[scheme]];
  if (!adapter || raw.length > 2000) throw new NotifyUrlError('不支持的通知地址，可用 schan:// ntfy:// bark:// 或企业微信地址');
  const parsed = adapter.parse(raw, scheme);
  return {
    id: `${parsed.kind}-${shortId(raw)}`, kind: parsed.kind, adapterName: adapter.name, name: `${adapter.name}（${parsed.display}）`,
    display: parsed.display, secrets: parsed.secrets, host: parsed.host,
    send: (msg, fetchImpl) => adapter.send(parsed, msg, fetchImpl),
  };
}

/** 自定义主机走带 DNS 校验的公网请求，防止被指到内网；官方主机与测试注入的请求直接放行。 */
export function guardedFetch(fetchImpl, parsed, { allowFakeIp = false } = {}) {
  if (!parsed.host || TRUSTED_HOSTS.has(parsed.host) || fetchImpl !== globalThis.fetch) return fetchImpl;
  return createPublicModelFetch({ allowFakeIp });
}

export const NOTIFY_LIMIT = 10;
