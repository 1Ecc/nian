// 信号源健康：每次抓取（定时任务或手动重试）后记一笔。
// 成功清零连续失败；失败累加，并保留最近一次原因，界面据此显示“连续 N 次没取到”。
import { nowIso } from '../util.js';

export function recordSourceSuccess(db, source) {
  db.run('UPDATE sources SET last_ok_at=?, last_error=NULL, consecutive_failures=0 WHERE id=? AND owner_user_id IS ?',
    nowIso(), source.id, source.owner_user_id);
}

export function recordSourceFailure(db, source, message) {
  db.run('UPDATE sources SET last_error=?, last_error_at=?, consecutive_failures=consecutive_failures+1 WHERE id=? AND owner_user_id IS ?',
    message, nowIso(), source.id, source.owner_user_id);
}
