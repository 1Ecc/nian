// 跟进页的纯数据整理：战绩记录、等待列表、卡册分页。
import { formatAt } from '../../core/format.js';

export function buildFollowRecords(state) {
  const records = state.follow?.records || [];
  return records.map((r) => {
    // 后端给的 kind 已经是 win / stop / pass；老数据里 kind 是 try，再按标签分
    const isStop = r.kind === 'stop' || (r.kind === 'try' && String(r.tag || '').includes('停'));
    const isWin = r.kind === 'win' || (r.kind === 'try' && !isStop && (String(r.tag || '').includes('成') || Boolean(r.outcome)));
    const kind = isWin ? 'win' : isStop ? 'stop' : 'pass';
    const statusLabel = isWin
      ? '成了'
      : isStop
        ? '停掉了'
        : (r.reopened ? '已捡回' : r.canReopen ? '可捡回' : (r.tag || '放过了'));
    const work = isWin ? (state.follow?.works || []).find((w) => w.ledgerId === r.id || w.cardId === r.cardId) : null;
    return {
      id: r.id,
      cardId: r.cardId || '',
      kind,
      statusLabel,
      title: r.title,
      date: formatAt(r.date) || r.date,
      detail: work?.impact || r.outcome || r.tag || '',
      serial: work?.serial || '',
      evidenceUrl: r.evidenceUrl || '',
      canReopen: Boolean(r.canReopen && !r.reopened),
      reopened: Boolean(r.reopened),
      raw: r,
    };
  });
}

/** 在等列表：小念在盯 / 我种下的 / 随手丢的 三类合成一张表。 */
export function buildWaitRows(state) {
  const f = state.follow || {};
  const drops = f.drops || state.signals?.drops || [];
  // 没接自己的模型时不会有私人筛选，也不会读它：如实说先记下。
  const live = Boolean(state.llm?.live);
  const dropSub = (status) => {
    if (!live && (!status || status === 'new' || String(status).startsWith('收到。'))) return '已记下。接上你自己的模型后，写卡时会先看它';
    return status === 'new' ? '已收下，将在下次自动筛选时优先看' : status;
  };
  return [
    ...(f.waits || []).map((w) => ({
      kind: 'wait',
      cat: w.origin === 'wish' ? 'wish' : 'watch',
      id: w.id,
      title: w.title,
      sub: `还在等：${w.waitFor}`,
      meta: `${w.origin === 'wish' ? '我种下的' : '小念在盯'} · 已等 ${w.sinceDays} 天 · ${w.lastChecked ? `上次扫 ${formatAt(w.lastChecked)}` : '刚种下'}`,
      progress: `已备 ${(w.readyItems || []).length}/${(w.readyItems || []).length + (w.missingItems || []).length}`,
    })),
    ...drops.map((d) => ({
      kind: 'drop',
      cat: 'drop',
      id: d.id,
      title: d.text,
      sub: dropSub(d.status),
      meta: `随手丢的 · ${formatAt(d.createdAt) || '最近'}`,
      progress: live ? '等下次筛选' : '已记下',
    })),
  ];
}

export function filterWaitRows(rows, filter, query) {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => (filter === 'all' || row.cat === filter)
    && (!q || row.title.toLowerCase().includes(q) || row.sub.toLowerCase().includes(q)));
}

export function filterRecords(records, { filter, query, onlyReopen }) {
  const q = query.trim().toLowerCase();
  return records.filter((r) => {
    if (onlyReopen && !r.canReopen) return false;
    if (filter !== 'all' && r.kind !== filter) return false;
    if (q && !r.title.toLowerCase().includes(q) && !r.detail.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** 一张在试卡的进度摘要：完成几步、下一步是什么、还剩几天。 */
export function trialProgress(trial) {
  const steps = trial.steps || [];
  const done = steps.filter((s) => s.done).length;
  const nextIndex = steps.findIndex((s) => !s.done);
  const left = Math.max(0, (Number(trial.total) || 0) - (Number(trial.day) || 0));
  const overdue = Boolean(trial.due) || (Number(trial.total) > 0 && Number(trial.day) >= Number(trial.total));
  return {
    steps,
    done,
    total: steps.length,
    nextIndex,
    next: nextIndex >= 0 ? steps[nextIndex] : null,
    daysLeft: left,
    due: overdue,
    daysText: overdue ? '到期了，该验收' : `还剩 ${left} 天`,
  };
}
