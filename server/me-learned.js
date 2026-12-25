import { randomUUID } from 'node:crypto';
import { clip, nowIso } from './util.js';
import { safeText } from './memory-text.js';

// 只存引用，避免重复保存标题、理由和随手记。改拍时连同原来的回写一起撤下。
const key = 'me_learned';
const ignoredKey = cardId => 'me_ignored:' + cardId;
export const ignoredActions = (db, cardId) => db.kvGet(ignoredKey(cardId), []);

export function clearLearned(db, cardId) {
  db.kvSet(key, db.kvGet(key, []).filter(r => r.cardId !== cardId));
  db.kvDelete(ignoredKey(cardId));
}

export function recordLearned(db, cardId, action, trialId) {
  if (!cardId) return;
  const rows = db.kvGet(key, []).filter(r => r.cardId !== cardId || r.action !== action);
  db.kvSet(ignoredKey(cardId), ignoredActions(db, cardId).filter(a => a !== action));
  rows.unshift({ id: 'learn-' + randomUUID(), at: nowIso(), cardId, action, trialId });
  db.kvSet(key, rows.slice(0, 5));
}

export function dismissLearned(db, id) {
  const rows = db.kvGet(key, []);
  const row = rows.find(r => r.id === id);
  if (!row) return null;
  db.kvSet(key, rows.filter(r => r.id !== id));
  db.kvSet(ignoredKey(row.cardId), [...ignoredActions(db, row.cardId), row.action]);
  return row;
}

export function recentLearned(db) {
  return db.kvGet(key, []).flatMap(({ id, at, cardId, action, trialId }) => {
    const card = db.get(`SELECT json_extract(c.body,'$.title') AS title,d.reason FROM cards c
      LEFT JOIN decisions d ON d.card_id=c.id AND d.user_id=c.user_id WHERE c.user_id=$user AND c.id=?`, cardId);
    if (!card?.title || !safeText(card.title)) return [];
    const title = '「' + clip(card.title, 40) + '」';
    const note = trialId && db.get('SELECT notes_json FROM trials WHERE user_id=$user AND id=?', trialId);
    const blocker = note && JSON.parse(note.notes_json).find(n => n.kind === 'blocker')?.text;
    const text = {
      try: title + '正在试，挑卡时会考虑已经占用的时间。',
      wait: title + '先等等，等条件有变化再看。',
      pass: title + '这次不做了。',
      reason: title + '的拍板理由是「' + (card.reason || '') + '」。',
      go: title + '试成了，记下了这次进展。',
      stop: title + '试过后停了。',
      blocker: title + '卡在「' + (blocker || '') + '」。',
    }[action];
    if (!text || !safeText(text) || (action === 'reason' && !card.reason) || (action === 'blocker' && !blocker)) return [];
    return [{ id, at, text, source: { cardId, cardTitle: card.title, action }, revisionId: id, undoable: true }];
  });
}
