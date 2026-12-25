import { ignoredActions } from './me-learned.js';
// 由现有卡片归属投影最近一次有效进展。不复制记忆，改拍、撤销、忘掉后立即重算。
// 旧卡没有稳定引用时不按标题猜归属。相同日期优先保留试做结论和用户手记。
import { clip, shiftDay } from './util.js';

const priority = { go: 5, stop: 5, blocker: 4, progress: 4, trial: 3, wait: 2, pass: 1 };

export function feedbackInEffect(reason, at, day) {
  if (!/本周精力顾不上/u.test(reason)) return true;
  return at >= shiftDay(day, -((new Date(day).getUTCDay() + 6) % 7));
}

export function goalProgress(db, day) {
  const latest = new Map();
  function add(id, at, kind, text) {
    if (!id || !at || at > day) return;
    const prev = latest.get(id);
    if (!prev || at > prev.day || (at === prev.day && priority[kind] > priority[prev.kind])) {
      latest.set(id, { day: at, kind, text: clip(text, 120) });
    }
  }
  const trials = db.all(`SELECT json_extract(c.refs_json,'$.intentId') AS intent, t.card_id,t.title,t.start_day,t.result,
      t.steps, json_extract(t.notes_json,'$[0]') AS note,l.day,l.impact
    FROM trials t JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN ledger l ON l.id='l-'||t.id AND l.user_id=t.user_id
    WHERE t.user_id=$user AND c.refs_json IS NOT NULL ORDER BY COALESCE(t.result_at,c.created_at) DESC, t.rowid DESC`);
  for (const row of trials) {
    const ignored = ignoredActions(db, row.card_id);
    const latestNote = JSON.parse(row.note);
    const note = ignored.includes(latestNote?.kind) ? null : latestNote;
    if (ignored.includes(row.result || 'try') && !note) continue;
    const title = clip(row.title, 36);
    if (row.result) {
      if (ignored.includes(row.result)) continue;
      const result = row.result === 'go' ? '试成了' : '试过后停了';
      const detail = [row.impact && clip(row.impact, 32), note?.text && '手记：' + note.text].filter(Boolean);
      add(row.intent, row.day, row.result, [result + '「' + title + '」', ...detail].join(' · '));
    } else {
      const steps = JSON.parse(row.steps);
      const done = steps.filter(step => step.done).length;
      const count = steps.length ? `（${done}/${steps.length}）` : '';
      add(row.intent, note?.at || row.start_day, note?.kind || 'trial', `在试「${title}」${count}` +
        (note?.text ? (note.kind === 'blocker' ? '，卡在：' : '，进展：') + note.text : ''));
    }
  }
  for (const w of db.all(`SELECT COALESCE(w.intent_id,json_extract(c.refs_json,'$.intentId')) AS intent,
    w.card_id,w.start_day,w.wait_for,w.hit FROM waits w LEFT JOIN cards c ON c.id=w.card_id AND c.user_id=w.user_id
    WHERE w.user_id=$user AND w.closed_at IS NULL ORDER BY w.rowid DESC`)) {
    if (ignoredActions(db, w.card_id).includes('wait')) continue;
    add(w.intent, w.start_day, 'wait', (w.hit ? '条件有变化，等你判断：' : '在等：') + w.wait_for);
  }
  for (const row of db.all(`SELECT json_extract(c.refs_json,'$.intentId') AS intent,COALESCE(l.day,c.day) AS day,d.card_id,d.reason,
    json_extract(c.body,'$.title') AS title FROM decisions d JOIN cards c ON c.id=d.card_id AND c.user_id=d.user_id
    LEFT JOIN ledger l ON l.id='l-'||c.id AND l.user_id=c.user_id
    WHERE d.user_id=$user AND d.verdict='pass' AND d.reason<>'' AND COALESCE(l.day,c.day)>=? AND c.refs_json IS NOT NULL
    ORDER BY d.decided_at DESC,d.rowid DESC`, shiftDay(day, -13))) {
    // 反馈只限定这张卡，临时忙碌到下周自动失效，不改写长期目标。
    if (ignoredActions(db, row.card_id).includes('reason')) continue;
    const busy = /本周精力顾不上/u.test(row.reason);
    if (!feedbackInEffect(row.reason, row.day, day)) continue;
    const effect = busy ? '本周只考虑更轻的做法' : /门槛还是太高/u.test(row.reason) ? '优先找更小的验证' :
      /方向不对/u.test(row.reason) ? '少看同类做法' : '';
    add(row.intent, row.day, 'pass', [`放下「${clip(row.title, 32)}」`, row.reason, effect].filter(Boolean).join(' · '));
  }
  return latest;
}
