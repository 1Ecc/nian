// v0.1 没有维度归属。保留旧目标顺序，未分类的目标放进「其他」。
import { nowIso } from './util.js';
import { seedDimensions } from './db.js';

export const dimNames = { career: '职业', interest: '兴趣', efficiency: '效率提升', finance: '金融', health: '健康', growth: '成长', other: '其他' };
const matchEntries = (texts, prior = []) => texts.map(text => prior.find(row => row.text === text) || { text });

export function hoursFromDays(days) {
  return Math.round(days.reduce((sum, hours) => sum + hours, 0) * 10) / 10;
}

export function importProfile(db, profile, previous = {}) {
  const c = db.kvGet('me_conditions', { limits: [] });
  const invest = { ...c.invest, hoursPerWeek: profile.hours, budgetPerMonth: profile.budget };
  if (invest.days && hoursFromDays(invest.days) !== invest.hoursPerWeek) delete invest.days;
  db.kvSet('me_conditions', { ...c, invest,
    have: matchEntries(profile.have, c.have), wont: matchEntries(profile.wont, c.wont) });
  const remaining = new Set(profile.goals);
  const rows = db.all('SELECT * FROM me_dimensions WHERE user_id = $user');
  // 旧客户端只编辑自己见到的目标，保留其它维度内的长列表。
  for (const row of rows) {
    const goals = JSON.parse(row.goals_json);
    const kept = goals.filter(g => profile.goals.includes(g) || !previous.goals?.includes(g));
    for (const g of kept) remaining.delete(g);
    if (goals.length !== kept.length) {
      const imported = row.id === 'other' && !row.about && !db.get('SELECT 1 FROM me_dimension_events WHERE user_id = $user AND dim_id=? AND revoked=0', row.id);
      const summary = imported ? kept[0] || '' : row.summary;
      db.run('UPDATE me_dimensions SET goals_json=?,summary=?,lit=?,updated_at=? WHERE user_id = $user AND id=?',
        JSON.stringify(kept), summary, imported ? Number(kept.length > 0) : row.lit, nowIso(), row.id);
    }
  }
  if (remaining.size) {
    const other = db.get("SELECT goals_json FROM me_dimensions WHERE user_id = $user AND id='other'");
    const goals = [...JSON.parse(other.goals_json), ...remaining];
    db.run("UPDATE me_dimensions SET goals_json=?, lit=1, summary=CASE WHEN summary='' THEN ? ELSE summary END, updated_at=? WHERE user_id = $user AND id='other'",
      JSON.stringify(goals), goals[0], nowIso());
  }
}

export function initializeMe(db, profile) {
  db.tx(() => {
    seedDimensions(db);
    if (!db.kvGet('me_conditions')) importProfile(db, profile);
  });
}

/** 调用方持有事务，档案和设置的晨间时刻一起更新。 */
export function writeProfile(db, previous, next) {
  db.kvSet('profile', next);
  if (!previous.confirmed && next.confirmed) db.kvSet('needs_backfill', true);
  if (previous.pushTime !== next.pushTime) {
    db.kvSet('settings', { ...db.kvGet('settings'), pushTime: next.pushTime });
  }
}

// 调用方在同一事务内写入维度、条件并同步档案。保留旧档案专有字段。
export function projectProfile(db, profile) {
  const conditions = db.kvGet('me_conditions');
  const dims = db.all('SELECT goals_json,about FROM me_dimensions WHERE user_id = $user AND lit=1 ORDER BY updated_at DESC, rowid');
  const goals = dims.flatMap(row => JSON.parse(row.goals_json));
  const { fromSeed, ...old } = profile;
  writeProfile(db, old, { ...old, confirmed: true, meHasContext: dims.some(row => row.about.trim()),
    goals: [...new Set([...old.goals.filter(g => goals.includes(g)), ...goals])],
    hours: conditions.invest.hoursPerWeek, budget: conditions.invest.budgetPerMonth,
    have: conditions.have.map(x => x.text), wont: conditions.wont.map(x => x.text) });
}
