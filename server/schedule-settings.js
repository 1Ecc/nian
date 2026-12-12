import { UserError } from './follow.js';

const defaults = { theme: 'light', accent: 'amber', language: 'zh-CN', autoDaily: false, dailyTime: '06:30' };
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** 站点公共数据每天的处理时刻（ADR-0011），默认 06:00。 */
export const publicAtOf = config => (HHMM.test(config?.publicAt || '') ? config.publicAt : '06:00');

export function preferences(db, profile, config) {
  const {
    theme = defaults.theme, accent = defaults.accent, language = defaults.language, pushTime = profile.pushTime,
    autoDaily = defaults.autoDaily, dailyTime = defaults.dailyTime,
  } = db.kvGet('settings') ?? {};
  const effective = dailyTime < publicAtOf(config) ? publicAtOf(config) : dailyTime;
  // 旧设置或站点调晚公共时刻后，也不能先推送再写卡。
  const next = effective < '23:30' ? later(effective) : effective < '23:59' ? '23:59' : null;
  return { theme, accent, pushTime: pushTime > effective ? pushTime : next, language,
    autoDaily: Boolean(config?.allowRemote && db.user?.role === 'member') || autoDaily,
    dailyTime: effective };
}

export function validatePushTime(time, dailyTime) {
  if (typeof time !== 'string' || !HHMM.test(time) || time <= dailyTime) {
    throw new UserError('推送时间须为 HH:MM 格式，并且晚于写卡时间');
  }
}

export function later(time) {
  const [hour, minute] = time.split(':').map(Number);
  const total = hour * 60 + minute + 30;
  if (total >= 1440) throw new UserError('写卡后不足 30 分钟，请同时指定当天更晚的推送时间');
  return [Math.floor(total / 60), total % 60].map(n => String(n).padStart(2, '0')).join(':');
}
