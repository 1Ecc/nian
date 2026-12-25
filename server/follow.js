import { clearLearned, recordLearned, dismissLearned } from './me-learned.js';
// 拍板和跟：用户的三种拍板，以及拍板之后的去向（在试、在等、对账）。
import { randomUUID } from 'node:crypto';
import { numberWorks } from './db.js';
import { feedback } from './feedback.js';
import { cardSnapshot, followWaitView, ledgerView, trialView } from './follow-views.js';
import { decideMemoryWait, invalidateMemory, lowerLensWeight, memoryKey, memoryRow, projectMemory, saveIntent } from './memory.js';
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
  const row = db.get('SELECT * FROM cards WHERE user_id = $user AND id = ?', cardId);
  if (!row) throw new UserError('没有这张卡', 404);
  return { ...row, body: JSON.parse(row.body) };
}

function trialOf(db, id) {
  const trial = db.get('SELECT * FROM trials WHERE user_id = $user AND id = ?', id);
  if (!trial) throw new UserError('没有这件在试的事', 404);
  return trial;
}

function weeklyHours(card) {
  if (Number.isFinite(card.weeklyHours) && card.weeklyHours > 0) return card.weeklyHours;
  const cost = String(card.cost || '').normalize('NFKC');
  const digits = '〇一二三四五六七八九';
  const value = cost.match(/(\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3}|半)\s*(?:个\s*)?(?:小时|钟头|hours?\b|hrs?\b|h\b)/i)?.[1];
  if (!value) return 3;
  if (value === '半') return 0.5;
  const digit = (s) => s === '两' ? 2 : Math.max(0, digits.indexOf(s));
  if (value.includes('十')) {
    const [tens, ones] = value.split('十');
    return (tens ? digit(tens) : 1) * 10 + (ones ? digit(ones) : 0);
  }
  return Number(value) || digit(value) || 3;
}

// 一张卡拍板后产生的记录都用卡的 id 关联，改主意时据此清掉。
function clearOutcome(db, cardId, keepTrial = false) {
  restoreLensFeedback(db, cardId);
  if (!keepTrial) db.run('DELETE FROM trials WHERE user_id = $user AND id = ? AND result IS NULL', `t-${cardId}`);
  db.run('DELETE FROM waits WHERE user_id = $user AND card_id = ? AND closed_at IS NULL', cardId);
  db.run(`DELETE FROM ledger WHERE user_id = $user AND id = ? AND tag = '待对账' AND reopened_at IS NULL`, `l-${cardId}`);
}

function insertTrial(db, { id, cardId, card, today }) {
  const test = card.test ?? {};
  const planSteps = test.steps?.length ? test.steps : card.blueprint?.steps;
  const steps = planSteps?.length ? planSteps : ['用新方案跑通最小验证'];
  db.run(
    `INSERT INTO trials (user_id, id, card_id, goal, title, steps, pass, stop, total_days, start_day, weekly_hours, tier, serial)
     VALUES ($user,?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, cardId, card.goal || '', card.title, JSON.stringify(steps.map((t) => ({ t, done: false }))),
    test.pass || card.blueprint?.passLine || '最小验证能完整跑通',
    test.stop || card.blueprint?.stopLine || '达到预计投入仍未跑通就停', test.days || 7, today,
    weeklyHours(card), card.tier || 'raw', card.serial || card.blueprint?.serial || null,
  );
}

export function decide(db, cardId, verdict, today) {
  if (!VERDICTS.has(verdict)) throw new UserError('拍板只有三个选项：试一下、再等等、不做');
  db.tx(() => {
    const { body: b } = cardOf(db, cardId);
    const memoryWait = b.slot === 'awaken' && b.waitId && db.get("SELECT * FROM waits WHERE user_id=$user AND id=? AND origin='memory'", b.waitId);
    const waitId = b.slot === 'awaken' && !memoryWait ? b.waitId : null;
    const trialId = `t-${cardId}`;
    const trial = db.get('SELECT result FROM trials WHERE user_id = $user AND id = ?', trialId);
    if (trial && trial.result !== null) throw new UserError('该试做已结算，不能重新打开', 409);
    const keepTrial = verdict === 'try' && Boolean(trial);
    if (!keepTrial) clearLearned(db, cardId);
    clearOutcome(db, cardId, keepTrial);
    db.run(
      `INSERT INTO decisions (user_id, card_id, verdict, reason, decided_at) VALUES ($user,?, ?, '', ?)
       ON CONFLICT(card_id) DO UPDATE SET verdict = excluded.verdict, reason = '', decided_at = excluded.decided_at WHERE decisions.user_id=$user
       AND NOT (? AND decisions.verdict = excluded.verdict)`,
      cardId, verdict, nowIso(), Number(keepTrial),
    );
    if (verdict === 'try') {
      if (!keepTrial) insertTrial(db, { id: trialId, cardId, card: b, today });
      if (waitId && !keepTrial) db.run("UPDATE waits SET closed_at = ?, status = '接住了，开始试', status_day = ? WHERE user_id = $user AND (id = ? AND (awakened_card_id = ? OR awakened_card_id IS NULL))", nowIso(), today, waitId, cardId);
    } else if (verdict === 'wait') {
      if (waitId) {
        db.run("UPDATE waits SET closed_at = NULL, hit = 0, status = '又等一阵', status_day = ? WHERE user_id = $user AND (id = ? AND (awakened_card_id = ? OR awakened_card_id IS NULL))", today, waitId, cardId);
      } else if (!memoryWait) {
        const waitFor = b.waitFor || '出现更强的证据';
        db.run(
          `INSERT OR REPLACE INTO waits (user_id, id, card_id, title, wait_for, start_day, status, status_day, missing_items_json)
           VALUES ($user,?, ?, ?, ?, ?, '今天开始盯', ?, ?)`,
          `w-${cardId}`, cardId, b.title, waitFor, today, today, JSON.stringify([waitFor]),
        );
      }
    } else {
      db.run(
        `INSERT INTO ledger (user_id, id, card_id, verdict, title, day, outcome, tag) VALUES ($user,?, ?, 'pass', ?, ?, ?, '待对账') ON CONFLICT(id) DO NOTHING`,
        `l-${cardId}`, cardId, b.title, today, '一个月后告诉你，这件事后来怎样了。',
      );
      if (waitId) db.run("UPDATE waits SET closed_at = ?, status = '这次不做了', status_day = ? WHERE user_id = $user AND (id = ? AND (awakened_card_id = ? OR awakened_card_id IS NULL))", nowIso(), today, waitId, cardId);
    }
    if (memoryWait) decideMemoryWait(db, memoryWait, cardId, verdict, today);
    if (!keepTrial) recordLearned(db, cardId, verdict);
    feedback(db, 'decide', 'card', cardId, { verdict });
  });
}

export function undo(db, cardId, today) {
  const card = cardOf(db, cardId);
  db.tx(() => {
    if (db.get('SELECT 1 FROM trials WHERE user_id=$user AND card_id=? AND result IS NOT NULL', cardId)) {
      throw new UserError('这次试做已经结算，不能撤销拍板。可以在战绩里查看结果。', 409);
    }
    clearLearned(db, cardId);
    clearOutcome(db, cardId);
    const removed = db.run('DELETE FROM decisions WHERE user_id = $user AND card_id = ?', cardId);
    if (removed.changes && card.body.slot === 'awaken' && card.body.waitId) {
      const memoryWait = db.get("SELECT * FROM waits WHERE user_id=$user AND id=? AND origin='memory'", card.body.waitId);
      if (memoryWait) decideMemoryWait(db, memoryWait, cardId, 'undo', today ?? card.day);
      else db.run("UPDATE waits SET closed_at = NULL, hit = 1, status = '等的条件有动静了', status_day = ? WHERE user_id = $user AND (id = ? AND (awakened_card_id = ? OR awakened_card_id IS NULL))", card.day, card.body.waitId, cardId);
    }
  });
}

export const wrongDirection = reason => /^方向不对(?:路)?[。！!]?$/u.test(reason);

// 改拍或换理由时，只抵消原卡带来的那次降权。不能撤销整条修订，
// 因为用户可能已改过目标，或对同一角度给过其他反馈。
function restoreLensFeedback(db, cardId) {
  const prior = db.get(`SELECT d.reason,c.refs_json FROM decisions d JOIN cards c ON c.id=d.card_id AND c.user_id=d.user_id
    WHERE d.user_id=$user AND d.card_id=? AND d.verdict='pass'`, cardId);
  if (!prior?.refs_json || !wrongDirection(prior.reason)) return;
  const { intentId, lens } = JSON.parse(prior.refs_json);
  if (!intentId || !lens) return;
  const evidence = JSON.stringify([{ cardId }]);
  const adjustment = db.get(`SELECT id,before_json,after_json FROM me_revisions
    WHERE user_id=$user AND object_type='intent' AND object_id=? AND source_type='inferred'
      AND undone_by IS NULL AND evidence_json IN (?,?) ORDER BY rowid DESC LIMIT 1`,
    intentId, evidence, JSON.stringify(evidence));
  const current = memoryRow(db, 'intent', intentId);
  if (!adjustment?.before_json || !current) return;
  const lenses = JSON.parse(current.lenses_json);
  const matches = item => memoryKey(item.text) === memoryKey(lens);
  const index = lenses.findIndex(matches);
  const snapshot = raw => JSON.parse(JSON.parse(raw).lenses_json).find(matches);
  const before = snapshot(adjustment.before_json);
  const after = snapshot(adjustment.after_json);
  if (index < 0 || !before || !after || lenses[index].removed) return;
  if (lenses[index].weight === after.weight) lenses[index] = before;
  else lenses[index].weight = Math.min(1, lenses[index].weight * 2);
  saveIntent(db, intentId, { lenses }, { by: 'system', evidence: [{ restored: adjustment.id }] });
  db.run(`UPDATE me_revisions SET undone_by=(SELECT id FROM me_revisions WHERE user_id=$user
    AND object_type='intent' AND object_id=? ORDER BY rowid DESC LIMIT 1) WHERE user_id=$user AND id=?`,
    intentId, adjustment.id);
  invalidateMemory(db);
}

export function undoLearned(db, id) {
  const row = dismissLearned(db, id);
  if (!row) throw new UserError('这条回写已更新，请刷新后再试', 409);
  if (row.action === 'reason') restoreLensFeedback(db, row.cardId);
  invalidateMemory(db);
}

export function setReason(db, cardId, reason, day = nowIso().slice(0, 10)) {
  db.tx(() => {
    const text = clip(reason, 120);
    if (!wrongDirection(text)) restoreLensFeedback(db, cardId);
    const changed = db.run('UPDATE decisions SET reason = ? WHERE user_id = $user AND card_id = ?', text, cardId);
    if (!changed.changes) throw new UserError('这张卡还没拍板', 409);
    recordLearned(db, cardId, 'reason');
    feedback(db, 'reason', 'card', cardId, { reason: text });
    if (wrongDirection(text) && db.get('SELECT verdict FROM decisions WHERE user_id=$user AND card_id=?', cardId)?.verdict === 'pass') {
      const { refs_json } = cardOf(db, cardId);
      if (refs_json) lowerLensWeight(db, cardId, JSON.parse(refs_json), day);
    }
  });
}

export function setStep(db, trialId, index, done) {
  const trial = db.get('SELECT steps FROM trials WHERE user_id = $user AND id = ?', trialId);
  if (!trial) throw new UserError('没有这件在试的事', 404);
  const steps = JSON.parse(trial.steps);
  if (!steps[index]) throw new UserError('没有这一步');
  steps[index].done = Boolean(done);
  db.run('UPDATE trials SET steps = ? WHERE user_id = $user AND id = ?', JSON.stringify(steps), trialId);
}

/** 续期只改试做天数。成了或没成会结束试做并记入对账。 */
export function setTrialResult(db, trialId, result, today, submittedImpact) {
  if (result !== 'go' && result !== 'stop' && result !== 'extend') throw new UserError('请选择成了、再试几天或没成', 400);
  if (result === 'extend') {
    db.tx(() => {
      if (trialOf(db, trialId).result !== null) throw new UserError('该试做已结算，不能再延长', 409);
      db.run('UPDATE trials SET total_days = MIN(60, total_days + 7) WHERE user_id = $user AND id = ? AND result IS NULL', trialId);
    });
    return;
  }
  db.tx(() => {
    const trial = trialOf(db, trialId);
    const ledgerId = `l-${trialId}`;
    const entry = db.get('SELECT serial, evidence_url, svg_icon FROM ledger WHERE user_id = $user AND id = ?', ledgerId);
    if (entry && trial.result === result) return;
    const win = result === 'go';
    const card = win && db.get('SELECT body FROM cards WHERE user_id = $user AND id = ?', trial.card_id);
    const cardImpact = card && JSON.parse(card.body).impact;
    const impact = win
      ? ([submittedImpact, cardImpact].find((value) => typeof value === 'string' && value.trim())?.trim() || trial.pass)
      : '';
    db.run('UPDATE trials SET result = ?, result_at = ? WHERE user_id = $user AND id = ?', result, nowIso(), trialId);
    db.run(
      `INSERT OR REPLACE INTO ledger (user_id, id, card_id, verdict, title, day, outcome, tag, serial, impact, badge, svg_icon, saved_hours, evidence_url)
       VALUES ($user,?, ?, 'try', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ledgerId, trial.card_id, trial.title, today,
      win ? `试了 ${trial.total_days} 天的方案，你说成了，继续做。` : `试过之后你说没成，停了。算成立的标准是：${trial.pass}`,
      win ? '试过，成了' : '试过，停了', entry?.serial ?? null, impact, win ? '做成作品' : '',
      entry?.svg_icon || '', win ? 0 : Math.max(1, Number(trial.weekly_hours) || 3), entry?.evidence_url || '',
    );
    if (win) numberWorks(db, true);
    recordLearned(db, trial.card_id, result, trialId);
    feedback(db, win ? 'ledger_win' : 'ledger_stop', 'trial', trialId, { title: trial.title });
  });
}

/** 不等了：从“在等”放掉，记进对账。 */
export function dropWait(db, waitId, today) {
  db.tx(() => {
    const w = db.get('SELECT * FROM waits WHERE user_id = $user AND id = ? AND closed_at IS NULL', waitId);
    if (!w) throw new UserError('没有这件在等的事', 404);
    db.run('UPDATE waits SET closed_at = ? WHERE user_id = $user AND id = ?', nowIso(), waitId);
    if (w.origin === 'memory') {
      saveIntent(db, w.intent_id, { stage: null });
      projectMemory(db, today);
      invalidateMemory(db);
    }
    db.run(
      `INSERT OR REPLACE INTO ledger (user_id, id, card_id, verdict, title, day, outcome, tag) VALUES ($user,?, ?, 'pass', ?, ?, ?, '待对账')`,
      `l-${waitId}`, w.card_id, w.title, today, `等“${w.wait_for}”没等到，放掉了。一个月后告诉你后来怎样了。`,
    );
    if (w.card_id) db.run(`UPDATE decisions SET verdict = 'pass' WHERE user_id = $user AND card_id = ?`, w.card_id);
    feedback(db, 'drop_wait', 'wait', waitId, {});
  });
}

export function reopen(db, ledgerId, today) {
  db.tx(() => {
    const entry = db.get('SELECT * FROM ledger WHERE user_id = $user AND id = ?', ledgerId);
    if (!entry) throw new UserError('没有这条对账记录', 404);
    const baseId = `t-reopen-${ledgerId}`;
    const attempts = db.all("SELECT id, result FROM trials WHERE user_id = $user AND (id = ? OR card_id = ? OR (substr(id, 1, ?) = ? AND substr(id, ?) NOT GLOB '*[^0-9]*'))",
      baseId, entry.card_id, baseId.length + 2, `${baseId}-r`, baseId.length + 3);
    const open = attempts.some(t => t.result === null);
    if (entry.reopened_at && open) return;
    if (!open) {
      const taken = new Set(attempts.map(t => t.id));
      let id = baseId;
      for (let n = 2; taken.has(id); n += 1) id = `${baseId}-r${n}`;
      const original = entry.card_id && db.get('SELECT body FROM cards WHERE user_id = $user AND id = ?', entry.card_id);
      const card = { title: entry.title, ...cardSnapshot(original?.body) };
      insertTrial(db, { id, cardId: entry.card_id, card, today });
    }
    db.run('UPDATE ledger SET reopened_at = ? WHERE user_id = $user AND id = ?', today, ledgerId);
    feedback(db, 'reopen', 'ledger', ledgerId, {});
  });
}

export function recordLaunch(db, kind, id) {
  if (kind !== 'card' && kind !== 'trial') throw new UserError('开工指令只能从原卡或试做导出');
  db.tx(() => {
    const { title } = kind === 'card' ? cardOf(db, id).body : trialOf(db, id);
    if (!db.get("SELECT 1 FROM feedback_events WHERE user_id = $user AND event_type = 'prompt_launch' AND entity_type = ? AND entity_id = ?", kind, id)) {
      feedback(db, 'prompt_launch', kind, id, { title });
    }
  });
}

export function getItem(db, kind, id, today) {
  let row, item;
  switch (kind) {
    case 'trial':
      row = trialOf(db, id);
      item = { ...trialView(row, today), result: row.result };
      break;
    case 'wait':
      row = db.get('SELECT * FROM waits WHERE user_id = $user AND id = ?', id);
      if (!row) throw new UserError('没有这件在等的事', 404);
      item = followWaitView(row, today);
      break;
    case 'ledger':
      row = db.get('SELECT * FROM ledger WHERE user_id = $user AND id = ?', id);
      if (!row) throw new UserError('没有这条对账记录', 404);
      item = ledgerView(row);
      break;
    default:
      throw new UserError('未知的跟进条目类型');
  }
  const card = row.card_id && db.get('SELECT body FROM cards WHERE user_id = $user AND id = ?', row.card_id);
  return { kind, item, cardSnapshot: cardSnapshot(card?.body) };
}

function requiredText(value, max, message) {
  if (typeof value !== 'string' || !value.trim()) throw new UserError(message);
  return clip(value, max);
}

export function addTrialNote(db, trialId, { text, kind = 'progress' }, today) {
  text = requiredText(text, 300, '随手记不能为空');
  if (kind !== 'progress' && kind !== 'blocker') throw new UserError('随手记类型需要是进展或卡点');
  return db.tx(() => {
    const trial = trialOf(db, trialId);
    const notes = [{ id: randomUUID().slice(0, 8), at: today, kind, text }, ...JSON.parse(trial.notes_json)];
    trial.notes_json = JSON.stringify(notes);
    db.run('UPDATE trials SET notes_json = ? WHERE user_id = $user AND id = ?', trial.notes_json, trialId);
    if (kind === 'blocker') recordLearned(db, trial.card_id, kind, trialId);
    return { ...trialView(trial, today), result: trial.result };
  });
}

function waitConditions({ waitFor, readyItems, missingItems }) {
  const list = (items) => {
    if (!Array.isArray(items) || items.some((item) => typeof item !== 'string')) throw new UserError('等候条件需要是文字列表');
    return items.map((item) => clip(item, 160)).filter(Boolean).slice(0, 20);
  };
  return {
    waitFor: waitFor === undefined ? undefined : requiredText(waitFor, 160, '请填写还在等的条件'),
    readyItems: readyItems === undefined ? undefined : list(readyItems),
    missingItems: missingItems === undefined ? undefined : list(missingItems),
  };
}

export function addWish(db, body, today) {
  return db.tx(() => saveWish(db, body, today));
}

/** 在调用方的事务内保存一条念头。 */
export function saveWish(db, body, today) {
  const title = requiredText(body.title, 120, '请填写念头标题');
  const { waitFor, readyItems = [], missingItems = [waitFor] } = waitConditions(body);
  if (!waitFor) throw new UserError('请填写还在等的条件');
  const id = randomUUID();
  db.run(`INSERT INTO waits (user_id, id, title, wait_for, start_day, status, status_day, origin, ready_items_json, missing_items_json)
    VALUES ($user,?, ?, ?, ?, '今天种下', ?, 'wish', ?, ?)`, id, title, waitFor, today, today,
  JSON.stringify(readyItems), JSON.stringify(missingItems));
  feedback(db, 'add_wish', 'wait', id, { title });
  return followWaitView(db.get('SELECT * FROM waits WHERE user_id = $user AND id = ?', id), today);
}

export function editWait(db, id, body, today) {
  const { waitFor, readyItems, missingItems } = waitConditions(body);
  if (waitFor === undefined && readyItems === undefined && missingItems === undefined) throw new UserError('请提供要更新的条件');
  return db.tx(() => {
    let wait = db.get('SELECT * FROM waits WHERE user_id = $user AND id = ?', id);
    if (!wait) throw new UserError('没有这件在等的事', 404);
    if (wait.closed_at !== null) throw new UserError('这件事已经结束守候', 409);
    if (wait.origin === 'memory' && waitFor !== undefined && waitFor !== wait.wait_for) {
      saveIntent(db, wait.intent_id, { waitingFor: waitFor });
      projectMemory(db, today);
      invalidateMemory(db);
      wait = db.get(`SELECT w.* FROM waits w JOIN me_intents i ON i.wait_id=w.id AND i.user_id=w.user_id
        WHERE i.user_id=$user AND i.id=?`, wait.intent_id);
      id = wait.id;
    }
    wait.wait_for = waitFor ?? wait.wait_for;
    if (readyItems !== undefined) wait.ready_items_json = JSON.stringify(readyItems);
    if (missingItems !== undefined) wait.missing_items_json = JSON.stringify(missingItems);
    db.run('UPDATE waits SET wait_for = ?, ready_items_json = ?, missing_items_json = ? WHERE user_id = $user AND id = ?',
      wait.wait_for, wait.ready_items_json, wait.missing_items_json, id);
    return followWaitView(wait, today);
  });
}

export function exportPlan(db, kind, id) {
  if (kind !== 'card' && kind !== 'trial') throw new UserError('开工指令只能从原卡或试做导出');
  const trial = kind === 'trial' ? trialOf(db, id) : null;
  const card = trial
    ? cardSnapshot(db.get('SELECT body FROM cards WHERE user_id = $user AND id = ?', trial.card_id)?.body) ?? {}
    : cardSnapshot(db.get('SELECT body FROM cards WHERE user_id = $user AND id = ?', id)?.body);
  if (!card) throw new UserError('没有这张卡', 404);

  const title = clip(trial ? trial.title : card.title, 120) || '小念开工计划';
  const slug = Array.from(title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')).slice(0, 60).join('').replace(/-+$/, '');
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(slug);
  const filename = slug ? `${reserved ? 'nian-' : ''}${slug}.md` : 'nian-plan.md';
  const blueprint = card.blueprint;
  const recipe = card.recipe;
  const goal = trial?.goal || card.goal;
  const steps = trial ? JSON.parse(trial.steps).map((s) => s.t) : blueprint?.steps ?? card.test?.steps ?? [];
  const tools = (blueprint?.recipe ?? recipe?.tools ?? []).map(({ name, role }) => role ? `${name}：${role}` : name);
  const references = (recipe?.references ?? []).filter((ref) => ref.url)
    .map(({ title: label, url }) => `${label ? `${label}：` : ''}<${new URL(url).href}>`);
  const pass = trial?.pass || blueprint?.passLine || card.test?.pass;
  const stop = trial?.stop || blueprint?.stopLine || card.test?.stop;
  const inlineText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const bullets = (items, fallback) => {
    const lines = items.map(inlineText).filter(Boolean).map((item) => `- ${item}`);
    return lines.length ? lines.join('\n') : fallback;
  };
  const nonGoals = blueprint?.nonGoals?.length ? blueprint.nonGoals : ['验证结束前不扩大范围。'];
  const markdown = [
    `# ${title}`,
    '## 目标与你的版本',
    bullets([goal && `方向：${goal}`, blueprint?.coreBet, card.yours, ...(blueprint?.mvpScope ?? [])], '沿着标题做一次最小验证。'),
    '## 分步动作',
    steps.map(inlineText).filter(Boolean).map((step, index) => `${index + 1}. ${step}`).join('\n') || '先确认本次验证需要走完的步骤。',
    '## 用到的东西',
    bullets([...tools, recipe?.effort, recipe?.cost, card.cost, ...references], '暂无指定工具或参考资料。'),
    '## 成立标准与止损线',
    `- 成立标准：${inlineText(pass) || '待确认'}\n- 止损线：${inlineText(stop) || '待确认'}`,
    '## 明确不做',
    bullets([...nonGoals, ...(card.against ?? []).map((risk) => `留意反方意见：${risk}`)], '验证结束前不扩大范围。'),
  ].join('\n\n') + '\n';
  return { filename, title, markdown };
}
