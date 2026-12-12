import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { clientIp } from './auth.js';
import { UserError } from './follow.js';

const KINDS = new Set(['bug', 'idea', 'other']);
const WINDOW = 60 * 60 * 1000;
const SEEN_KEY = 'feedback_seen_at';
const length = value => [...value].length;

function checkKind(kind) {
  if (!KINDS.has(kind)) throw new UserError('请选择有效的反馈类型');
}

function optionalText(value = '', label, max) {
  if (typeof value !== 'string') throw new UserError(`${label}须为文字`);
  if (length(value) > max) throw new UserError(`${label}最多 ${max} 字`);
  return value;
}

export function createFeedbackSubmitter({ db, config, now }) {
  const submissions = new Map();
  let sweepAt = 0;

  return function submit({ kind, text: rawText, contact: rawContact, page: rawPage }, { user, req }) {
    checkKind(kind);
    if (rawText !== undefined && typeof rawText !== 'string') throw new UserError('反馈内容须为文字');
    const text = rawText?.trim() ?? '';
    if (!text) throw new UserError('写点什么再提交吧');
    if (length(text) > 1000) throw new UserError('最多 1000 字');
    const contact = user ? '' : optionalText(rawContact, '联系方式', 100);
    const page = optionalText(rawPage, '页面', 60);
    const ua = [...(req?.headers['user-agent'] ?? '')].slice(0, 200).join('');

    const at = now();
    const cutoff = +at - WINDOW;
    if (+at >= sweepAt) {
      for (const [key, times] of submissions) {
        if (times.at(-1) <= cutoff) submissions.delete(key);
      }
      sweepAt = +at + WINDOW;
    }
    const key = user ? `user:${user.id}` : `ip:${clientIp(req, config)}`;
    const times = (submissions.get(key) ?? []).filter(time => time > cutoff);
    if (times.length >= (user ? 10 : 3)) throw new UserError('提交太频繁了，过一会儿再试', 429);

    const id = randomUUID();
    db.run('INSERT INTO user_feedback (id,user_id,kind,text,contact,page,ua,created_at) VALUES (?,?,?,?,?,?,?,?)',
      id, user?.id ?? null, kind, text, contact, page, ua, at.toISOString());
    submissions.set(key, [...times, +at]);
    return { ok: true, id };
  };
}

export function listUserFeedback(db, query) {
  if (query.kind !== undefined) checkKind(query.kind);
  const limit = Number(query.limit ?? 200);
  if (!Number.isInteger(limit) || limit < 1) throw new UserError('limit 须为正整数');
  const where = query.kind === undefined ? '' : 'WHERE f.kind=?';
  const filter = query.kind === undefined ? [] : [query.kind];
  const items = db.all(`SELECT f.id,f.kind,f.text,f.contact,f.page,f.ua,f.created_at AS createdAt,
      u.username,u.display_name AS displayName
    FROM user_feedback f LEFT JOIN users u ON u.id=f.user_id ${where}
    ORDER BY f.created_at DESC, f.rowid DESC LIMIT ?`, ...filter, Math.min(limit, 500))
    .map(({ username, displayName, ...item }) => ({ ...item, user: username === null ? null : { username, displayName } }));
  const { total } = db.get(`SELECT COUNT(*) AS total FROM user_feedback f ${where}`, ...filter);
  const seen = db.kvGet(SEEN_KEY) ?? { at: '', rowId: 0 };
  const { unseen } = db.get('SELECT COUNT(*) AS unseen FROM user_feedback WHERE (created_at, rowid) > (?, ?)', seen.at, seen.rowId);
  return { items, total, unseen };
}

export function markUserFeedbackSeen(db, now) {
  db.tx(() => {
    // 同一毫秒内提交的新反馈按入库顺序区分。
    const { rowId } = db.get('SELECT COALESCE(MAX(rowid), 0) AS rowId FROM user_feedback');
    db.kvSet(SEEN_KEY, { at: now().toISOString(), rowId });
  });
  return { unseen: 0 };
}

const QR_MAX_BYTES = 2 * 1024 * 1024;

/** 交流群二维码：只认 PNG / JPEG，文件不在就 404，前端只显示文字。 */
export function readGroupQr(config) {
  let buf;
  try {
    const stat = fs.statSync(config.groupQr);
    if (!stat.isFile() || stat.size > QR_MAX_BYTES) return null;
    buf = fs.readFileSync(config.groupQr);
  } catch { return null; }
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: 'image/png', body: buf };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { type: 'image/jpeg', body: buf };
  return null;
}
