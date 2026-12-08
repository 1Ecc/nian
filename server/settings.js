import path from 'node:path';
import { secretsRoot, writeSecret } from './secrets.js';
import { visibleItems, visibleShifts, visibleSources } from './visibility.js';
import { z } from 'zod';
import { UserError } from './follow.js';
import { readConnections } from './llm/connections.js';
import { loadSettings as loadModelSettings } from './llm/settings.js';
import { getMe } from './me.js';
import { writeProfile } from './me-profile.js';
import { getProfile } from './profile.js';
import { safePushError, validWecomWebhook } from './push.js';
import { NOTIFY_LIMIT, NotifyUrlError, parseNotifyUrl } from './push-channels.js';
import { nowIso } from './util.js';

const defaults = { theme: 'light', accent: 'amber', language: 'zh-CN', autoDaily: false, dailyTime: '06:30' };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** 站点公共数据每天的处理时刻（ADR-0011），默认 06:00。 */
export const publicAtOf = config => (HHMM.test(config?.publicAt || '') ? config.publicAt : '06:00');
const settingsInput = z.strictObject({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  accent: z.enum(['amber', 'ink', 'teal', 'indigo']).optional(),
  pushTime: z.string().regex(HHMM).optional(),
  autoDaily: z.boolean().optional(),
  dailyTime: z.string().regex(HHMM).optional(),
  language: z.literal('zh-CN').optional(),
  serverchanKey: z.string().trim().regex(/^[A-Za-z0-9_-]{0,256}$/).optional(),
  wecomWebhook: z.string().trim().max(2000).optional(),
  // 通知地址只写不读：addNotifyUrl 追加一条，removeNotifyUrl 按列表里的 id 删除
  addNotifyUrl: z.string().trim().max(2000).optional(),
  removeNotifyUrl: z.string().trim().max(80).optional(),
});
const inputErrors = {
  theme: '请选择有效的外观主题', accent: '请选择有效的强调色', pushTime: '推送时间须为 HH:MM 格式',
  autoDaily: '定时写卡开关无效', dailyTime: '定时写卡时间须为 HH:MM 格式',
  language: '目前仅支持简体中文', serverchanKey: 'Server酱 SendKey 格式无效', wecomWebhook: '企业微信 Webhook 格式无效',
  addNotifyUrl: '通知地址格式无效', removeNotifyUrl: '通知地址编号无效',
};
const secretName = /^(?:key|apikey|sendkey|serverchankey|wecomwebhook|webhook(?:url|key)?|token|accesstoken|refreshtoken|authtoken|clientsecret|secret|auth|authorization|signature|passwd|password(?:hash)?|tokenhash|credentials?)$/i;
const isSecretName = (name) => secretName.test(name.replace(/[-_]/g, ''));

export function preferences(db, profile) {
  const {
    theme = defaults.theme, accent = defaults.accent, language = defaults.language, pushTime = profile.pushTime,
    autoDaily = defaults.autoDaily, dailyTime = defaults.dailyTime,
  } = db.kvGet('settings') ?? {};
  return { theme, accent, pushTime, language, autoDaily, dailyTime };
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
  const { serverchanKey, wecomWebhook, notifyUrls = [] } = push;
  const webhookParams = URL.canParse(wecomWebhook) ? [...new URL(wecomWebhook).searchParams.values()] : [];
  const notify = notifyUrls.flatMap((raw) => { try { return [raw, ...parseNotifyUrl(raw).secrets]; } catch { return []; } });
  return [serverchanKey, wecomWebhook, ...webhookParams, ...notify].filter(Boolean).sort((a, b) => b.length - a.length);
}

function notifyList(config) {
  return (config.push?.notifyUrls ?? []).flatMap((raw) => {
    try { const p = parseNotifyUrl(raw); return [{ id: p.id, kind: p.kind, mask: p.display }]; } catch { return []; }
  });
}

export function getSettings(db, config, profile = getProfile(db, config)) {
  const key = config.push?.serverchanKey || '';
  const secrets = pushSecrets(config);
  const pushLogs = db.all('SELECT day, channel, body, sent_at, ok, error FROM pushes WHERE user_id = $user ORDER BY id DESC LIMIT 10').map(row => {
    const error = safePushError(row.error);
    return {
      day: row.day, channel: row.channel, sentAt: row.sent_at, ok: Boolean(row.ok), error,
      status: !row.ok ? 'failed' : ['skip', 'none'].includes(row.channel) ? 'skipped' : 'pushed',
      detail: error || scrubText(row.body, secrets),
    };
  });
  return {
    ...preferences(db, profile),
    publicAt: publicAtOf(config),
    pushChannels: {
      serverchanConfigured: Boolean(key),
      serverchanMask: key.length > 8 ? `${key.slice(0, 4)}****${key.slice(-2)}` : key ? '****' : '',
      wecomConfigured: Boolean(config.push?.wecomWebhook),
      ...(config.push?.notifyUrls?.length ? { notifyUrls: notifyList(config) } : {}),
      webPushEnabled: false,
    },
    pushLogs,
  };
}

export function saveSettings(db, config, body) {
  const parsed = settingsInput.safeParse(body);
  if (!parsed.success) throw new UserError(inputErrors[parsed.error.issues[0]?.path[0]] || '设置字段无效');
  const { serverchanKey, wecomWebhook, addNotifyUrl, removeNotifyUrl, ...patch } = parsed.data;
  if (patch.dailyTime && patch.dailyTime < publicAtOf(config)) {
    throw new UserError(`定时写卡要在公共数据处理（每天 ${publicAtOf(config)}）之后`);
  }
  if (wecomWebhook && !validWecomWebhook(wecomWebhook)) {
    throw new UserError('企业微信 Webhook 须使用 https://qyapi.weixin.qq.com');
  }
  let notifyUrls = config.push?.notifyUrls ?? [];
  if (removeNotifyUrl) notifyUrls = notifyUrls.filter((raw) => { try { return parseNotifyUrl(raw).id !== removeNotifyUrl; } catch { return true; } });
  if (addNotifyUrl) {
    let added;
    try { added = parseNotifyUrl(addNotifyUrl); } catch (err) { throw new UserError(err instanceof NotifyUrlError ? err.message : '通知地址格式无效'); }
    if (!notifyUrls.some((raw) => { try { return parseNotifyUrl(raw).id === added.id; } catch { return false; } })) {
      if (notifyUrls.length >= NOTIFY_LIMIT) throw new UserError(`最多添加 ${NOTIFY_LIMIT} 个通知地址`);
      notifyUrls = [...notifyUrls, addNotifyUrl];
    }
  }
  const notifyChanged = Boolean(addNotifyUrl || removeNotifyUrl);
  const push = serverchanKey === undefined && wecomWebhook === undefined && !notifyChanged ? null : {
    serverchanKey: serverchanKey ?? config.push?.serverchanKey ?? '',
    wecomWebhook: wecomWebhook ?? config.push?.wecomWebhook ?? '',
    ...(notifyUrls.length ? { notifyUrls } : {}),
  };
  db.tx(() => {
    const current = getProfile(db, config);
    if (Object.keys(patch).length) db.kvSet('settings', { ...preferences(db, current), ...patch });
    if (patch.pushTime && patch.pushTime !== current.pushTime) {
      const { fromSeed, ...next } = current;
      writeProfile(db, current, { ...next, pushTime: patch.pushTime });
    }
    if (push) writeSecret(path.join(secretsRoot(config), 'push.json'), push);
  });
  if (push) config.push = push;
}

function modelSecrets(config) {
  const values = [loadModelSettings(config)?.apiKey];
  if (!config.user) values.push(config.llm?.apiKey, process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_AUTH_TOKEN);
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
  const decoded = (records, json = []) => records.map(row => {
    delete row.user_id;
    delete row.owner_user_id;
    for (const field of json) if (row[field] !== null) row[field] = JSON.parse(row[field]);
    return row;
  });
  const rows = (table, json) => decoded(db.all(`SELECT * FROM ${table} WHERE user_id=$user ORDER BY rowid`), json);
  const profile = getProfile(db, config);
  const data = scrub({
    profile,
    me: getMe(db, config),
    settings: preferences(db, profile),
    sources: decoded(db.all(`SELECT * FROM ${visibleSources} ORDER BY created_at,id`), ['config']),
    cards: rows('cards', ['body']),
    decisions: rows('decisions'),
    trials: rows('trials', ['steps', 'notes_json']),
    waits: rows('waits', ['ready_items_json', 'missing_items_json']),
    ledger: rows('ledger'),
    drops: rows('drops'),
    cardChats: rows('card_chats', ['messages_json', 'draft_patch_json', 'presets_json']),
    feedback: rows('feedback_events', ['payload_json']),
    dimensionEvents: rows('me_dimension_events'),
    discoveries: rows('learned_proposals'),
    dialogs: rows('me_dialog_sessions', ['messages_json', 'draft_json']),
    runs: rows('user_runs', ['stats']).map(({ stats, ...run }) => {
      // 手动模型文件的绝对路径属于服务端运行环境。
      delete stats.pending;
      return { ...run, stats };
    }),
    shiftStates: rows('user_shift_states'),
    items: db.all(`SELECT id,source_id,url,title,summary,author,published_at,fetched_at,day,score,fate,fate_reason,shift_id,rescued
      FROM ${visibleItems} WHERE owner_user_id=$user ORDER BY day,id`),
    shifts: decoded(db.all(`SELECT * FROM ${visibleShifts} WHERE owner_user_id=$user ORDER BY day,id`), ['recipe_json']),
    shiftHistory: decoded(db.all(`SELECT h.* FROM shift_history h JOIN shifts s ON s.id=h.shift_id
      WHERE s.owner_user_id=$user ORDER BY h.day,h.shift_id`), ['snapshot']),
    itemStates: rows('user_item_states'),
    itemRescues: rows('user_item_rescues'),
    sourcePreferences: rows('user_source_prefs'),
    pushes: rows('pushes').map(row => ({ ...row, error: safePushError(row.error) })),
    preferences: Object.fromEntries(rows('user_kv').filter(({ k }) => !k.startsWith('run_lock:')).map(({ k, v }) => [k, JSON.parse(v)])),
  });
  return { exportedAt: nowIso(), brand: 'nian', ...data };
}
