// 拍板和跟：用户的三种拍板，以及拍板之后的去向（在试、在等、对账）。
// 流转关系见 docs/页面与数据.md 的“一张卡的流转”。
import { clip, nowIso } from './util.js';

export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'UserError';
    this.status = status;
  }
}

const VERDICTS = new Set(['try', 'wait', 'pass']);

function cardOf(db, cardId) {
  const row = db.get('SELECT * FROM cards WHERE id = ?', cardId);
  if (!row) throw new UserError('没有这张卡', 404);
  return { ...row, body: JSON.parse(row.body) };
}

// 一张卡拍板后产生的记录都用卡的 id 关联，改主意时据此清掉。
function clearOutcome(db, cardId) {
  db.run('DELETE FROM trials WHERE card_id = ? AND result IS NULL', cardId);
  db.run('DELETE FROM waits WHERE card_id = ? AND closed_at IS NULL', cardId);
  db.run(`DELETE FROM ledger WHERE card_id = ? AND tag = '待对账'`, cardId);
}

export function decide(db, cardId, verdict, today) {
  if (!VERDICTS.has(verdict)) throw new UserError('拍板只有三个选项：试一下、再等等、不做');
  const card = cardOf(db, cardId);
  const b = card.body;
  const waitId = b.slot === 'awaken' ? b.waitId : null;
  db.tx(() => {
    clearOutcome(db, cardId);
    db.run(
      `INSERT INTO decisions (card_id, verdict, reason, decided_at) VALUES (?, ?, '', ?)
       ON CONFLICT(card_id) DO UPDATE SET verdict = excluded.verdict, reason = '', decided_at = excluded.decided_at`,
      cardId, verdict, nowIso(),
    );
    if (verdict === 'try') {
      db.run(
        'INSERT OR REPLACE INTO trials (id, card_id, goal, title, steps, pass, stop, total_days, start_day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        `t-${cardId}`, cardId, b.goal, b.title, JSON.stringify(b.test.steps.map((t) => ({ t, done: false }))), b.test.pass, b.test.stop, b.test.days, today,
      );
      if (waitId) db.run("UPDATE waits SET closed_at = ?, status = '接住了，开始试', status_day = ? WHERE id = ?", nowIso(), today, waitId);
    } else if (verdict === 'wait') {
      if (waitId) {
        db.run("UPDATE waits SET closed_at = NULL, hit = 0, status = '又等一阵', status_day = ? WHERE id = ?", today, waitId);
      } else {
        db.run(
          'INSERT OR REPLACE INTO waits (id, card_id, title, wait_for, start_day, status, status_day) VALUES (?, ?, ?, ?, ?, ?, ?)',
          `w-${cardId}`, cardId, b.title, b.waitFor || '出现更强的证据', today, '今天开始盯', today,
        );
      }
    } else {
      db.run(
        `INSERT OR REPLACE INTO ledger (id, card_id, verdict, title, day, outcome, tag) VALUES (?, ?, 'pass', ?, ?, ?, '待对账')`,
        `l-${cardId}`, cardId, b.title, today, '一个月后告诉你，这件事后来怎样了。',
      );
      if (waitId) db.run("UPDATE waits SET closed_at = ?, status = '这次不做了', status_day = ? WHERE id = ?", nowIso(), today, waitId);
    }
  });
}

export function undo(db, cardId) {
  const card = cardOf(db, cardId);
  db.tx(() => {
    clearOutcome(db, cardId);
    const removed = db.run('DELETE FROM decisions WHERE card_id = ?', cardId);
    if (removed.changes && card.body.slot === 'awaken' && card.body.waitId) {
      db.run("UPDATE waits SET closed_at = NULL, hit = 1, status = '等的条件有动静了', status_day = ? WHERE id = ?", card.day, card.body.waitId);
    }
  });
}

export function setReason(db, cardId, reason) {
  const changed = db.run('UPDATE decisions SET reason = ? WHERE card_id = ?', clip(reason, 120), cardId);
  if (!changed.changes) throw new UserError('这张卡还没拍板', 409);
}

export function setStep(db, trialId, index, done) {
  const trial = db.get('SELECT steps FROM trials WHERE id = ?', trialId);
  if (!trial) throw new UserError('没有这件在试的事', 404);
  const steps = JSON.parse(trial.steps);
  if (!steps[index]) throw new UserError('没有这一步');
  steps[index].done = Boolean(done);
  db.run('UPDATE trials SET steps = ? WHERE id = ?', JSON.stringify(steps), trialId);
}

/** 续期只改试做天数。成了或没成会结束试做并记入对账。 */
export function setTrialResult(db, trialId, result, today) {
  if (result !== 'go' && result !== 'stop' && result !== 'extend') throw new UserError('请选择成了、再试几天或没成', 400);
  if (result === 'extend') {
    const updated = db.run('UPDATE trials SET total_days = MIN(60, total_days + 7) WHERE id = ?', trialId);
    if (!updated.changes) throw new UserError('没有这件在试的事', 404);
    return;
  }
  const trial = db.get('SELECT * FROM trials WHERE id = ?', trialId);
  if (!trial) throw new UserError('没有这件在试的事', 404);
  db.tx(() => {
    db.run('UPDATE trials SET result = ?, result_at = ? WHERE id = ?', result, nowIso(), trialId);
    db.run(
      `INSERT OR REPLACE INTO ledger (id, card_id, verdict, title, day, outcome, tag) VALUES (?, ?, 'try', ?, ?, ?, ?)`,
      `l-${trialId}`, trial.card_id, trial.title, today,
      result === 'go' ? `试了 ${trial.total_days} 天的方案，你说成了，继续做。` : `试过之后你说没成，停了。算成立的标准是：${trial.pass}`,
      result === 'go' ? '试过，成了' : '试过，停了',
    );
  });
}

/** 不等了：从“在等”放掉，记进对账。 */
export function dropWait(db, waitId, today) {
  const w = db.get('SELECT * FROM waits WHERE id = ? AND closed_at IS NULL', waitId);
  if (!w) throw new UserError('没有这件在等的事', 404);
  db.tx(() => {
    db.run('UPDATE waits SET closed_at = ? WHERE id = ?', nowIso(), waitId);
    db.run(
      `INSERT OR REPLACE INTO ledger (id, card_id, verdict, title, day, outcome, tag) VALUES (?, ?, 'pass', ?, ?, ?, '待对账')`,
      `l-${waitId}`, w.card_id, w.title, today, `等“${w.wait_for}”没等到，放掉了。一个月后告诉你后来怎样了。`,
    );
    if (w.card_id) db.run(`UPDATE decisions SET verdict = 'pass' WHERE card_id = ?`, w.card_id);
  });
}

/** 放过的事想重新考虑：记下来，下一次写卡时会带上。 */
export function reopen(db, ledgerId, today) {
  const changed = db.run('UPDATE ledger SET reopened_at = ? WHERE id = ?', today, ledgerId);
  if (!changed.changes) throw new UserError('没有这条对账记录', 404);
}
