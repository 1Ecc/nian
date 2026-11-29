import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { UserError } from './follow.js';
import { readConnections } from './llm/connections.js';
import { loadSettings as loadModelSettings } from './llm/settings.js';
import { getMe } from './me.js';
import { writeProfile } from './me-profile.js';
import { getProfile } from './profile.js';
import { safePushError, validWecomWebhook } from './push.js';
import { nowIso } from './util.js';

const defaults = { theme: 'light', accent: 'amber', language: 'zh-CN' };
const settingsInput = z.strictObject({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  accent: z.enum(['amber', 'ink', 'teal', 'indigo']).optional(),
  pushTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  language: z.literal('zh-CN').optional(),
  serverchanKey: z.string().trim().regex(/^[A-Za-z0-9_-]{0,256}$/).optional(),
  wecomWebhook: z.string().trim().max(2000).optional(),
});
const inputErrors = {
  theme: '请选择有效的外观主题', accent: '请选择有效的强调色', pushTime: '推送时间须为 HH:MM 格式',
  language: '目前仅支持简体中文', serverchanKey: 'Server酱 SendKey 格式无效', wecomWebhook: '企业微信 Webhook 格式无效',
};
const secretName = /^(?:key|apikey|sendkey|serverchankey|wecomwebhook|webhook(?:url|key)?|token|accesstoken|refreshtoken|authtoken|clientsecret|secret|auth|authorization|signature|passwd|password|credentials?)$/i;
const isSecretName = (name) => secretName.test(name.replace(/[-_]/g, ''));

function preferences(db, profile) {
  const { theme = defaults.theme, accent = defaults.accent, language = defaults.language } = db.kvGet('settings') ?? {};
  return { theme, accent, pushTime: profile.pushTime, language };
}

function scrubText(text, secrets) {
  const withoutUrls = text
    .replace(/https?:\/\/[^\s<>"']+/gi, (value) => {
      if (!URL.canParse(value)) return value;
      const url = new URL(value);
      if (/^(?:qyapi\.weixin\.qq\.com|sctapi\.ftqq\.com|\d+\.push\.ft07\.com)$/i.test(url.hostname)
        || url.username || url.password || [...url.searchParams.keys()].some(isSecretName)) return '[链接已脱敏]';
      return value;
    })
    .replace(/\b(?:SCT[A-Za-z0-9_-]{8,}|sctp\d+t[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]{8,})\b/gi, '***')
    .replace(/\b(?:api[-_ ]?key|sendkey|serverchan[-_ ]?key|access[-_ ]?token|auth[-_ ]?token|key|token|authorization|password)\s*[:=]\s*(?:Bearer\s+)?[^\s&<>"'，。；]+/gi, '***');
  return secrets.reduce((value, secret) => value.replaceAll(secret, '***'), withoutUrls);
}

function pushSecrets({ push = {} }) {
  const { serverchanKey, wecomWebhook } = push;
  const webhookParams = URL.canParse(wecomWebhook) ? [...new URL(wecomWebhook).searchParams.values()] : [];
  return [serverchanKey, wecomWebhook, ...webhookParams].filter(Boolean).sort((a, b) => b.length - a.length);
}

export function getSettings(db, config, profile = getProfile(db, config)) {
  const key = config.push?.serverchanKey || '';
  const secrets = pushSecrets(config);
  const pushLogs = db.all('SELECT day, channel, body, sent_at, ok, error FROM pushes ORDER BY id DESC LIMIT 10').map(row => {
    const error = safePushError(row.error);
    return {
      day: row.day, channel: row.channel, sentAt: row.sent_at, ok: Boolean(row.ok), error,
      status: !row.ok ? 'failed' : ['skip', 'none'].includes(row.channel) ? 'skipped' : 'pushed',
      detail: error || scrubText(row.body, secrets),
    };
  });
  return {
    ...preferences(db, profile),
    pushChannels: {
      serverchanConfigured: Boolean(key),
      serverchanMask: key.length > 8 ? `${key.slice(0, 4)}****${key.slice(-2)}` : key ? '****' : '',
      wecomConfigured: Boolean(config.push?.wecomWebhook),
      webPushEnabled: false,
    },
    pushLogs,
  };
}

function writePushFile(config, push) {
  const file = path.join(config.root, '.secrets', 'push.json');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(push, null, 2), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function saveSettings(db, config, body) {
  const parsed = settingsInput.safeParse(body);
  if (!parsed.success) throw new UserError(inputErrors[parsed.error.issues[0]?.path[0]] || '设置字段无效');
  const { serverchanKey, wecomWebhook, ...patch } = parsed.data;
  if (wecomWebhook && !validWecomWebhook(wecomWebhook)) {
    throw new UserError('企业微信 Webhook 须使用 https://qyapi.weixin.qq.com');
  }
  const push = serverchanKey === undefined && wecomWebhook === undefined ? null : {
    serverchanKey: serverchanKey ?? config.push?.serverchanKey ?? '',
    wecomWebhook: wecomWebhook ?? config.push?.wecomWebhook ?? '',
  };
  db.tx(() => {
    const current = getProfile(db, config);
    if (Object.keys(patch).length) db.kvSet('settings', { ...preferences(db, current), ...patch });
    if (patch.pushTime && patch.pushTime !== current.pushTime) {
      const { fromSeed, ...next } = current;
      writeProfile(db, current, { ...next, pushTime: patch.pushTime });
    }
    if (push) writePushFile(config, push);
  });
  if (push) config.push = push;
}

function modelSecrets(config) {
  const values = [config.llm?.apiKey, loadModelSettings(config)?.apiKey, process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_AUTH_TOKEN];
  try { values.push(...Object.values(readConnections(config).credentials).map(c => c.apiKey)); } catch { /* 导出业务数据独立于模型配置 */ }
  return values.filter(value => typeof value === 'string' && value);
}

export function exportData(db, config) {
  const secrets = [...new Set([...pushSecrets(config), ...modelSecrets(config)])].sort((a, b) => b.length - a.length);
  const scrub = (value) => {
    if (typeof value === 'string') return scrubText(value, secrets);
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([key]) => !isSecretName(key)).map(([key, val]) => [key, scrub(val)]));
    }
    return value;
  };
  const rows = (table, json = []) => db.all(`SELECT * FROM ${table} ORDER BY rowid`).map(row => {
    for (const field of json) if (row[field] !== null) row[field] = JSON.parse(row[field]);
    return row;
  });
  const profile = getProfile(db, config);
  const data = scrub({
    profile,
    me: getMe(db, config),
    settings: preferences(db, profile),
    sources: rows('sources', ['config']),
    cards: rows('cards', ['body']),
    decisions: rows('decisions'),
    trials: rows('trials', ['steps', 'notes_json']),
    waits: rows('waits', ['ready_items_json', 'missing_items_json']),
    ledger: rows('ledger'),
    drops: rows('drops'),
  });
  return { exportedAt: nowIso(), brand: 'nian', ...data };
}
