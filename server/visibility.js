// 公共去向与个人筛选、捞回和成卡状态独立保存。
export const publicItem = `i.owner_user_id IS NULL AND i.source_id <> 'drop' AND EXISTS (
  SELECT 1 FROM sources s WHERE s.id=i.source_id AND s.owner_user_id IS NULL AND s.builtin=1
)`;

const sourceAllowed = `NOT EXISTS (SELECT 1 FROM user_source_prefs p
  WHERE p.user_id=$user AND p.source_id=i.source_id AND p.enabled=0)`;

export const visibleSources = `(SELECT s.id,s.kind,s.name,s.descr,s.config,s.builtin,s.last_ok_at,s.last_error,s.last_error_at,s.consecutive_failures,s.created_at,
    s.owner_user_id,s.origin,s.added_by,s.fetch_stats, COALESCE(p.enabled,s.enabled) AS enabled
  FROM sources s LEFT JOIN user_source_prefs p ON p.source_id=s.id AND p.user_id=$user
  WHERE s.owner_user_id IS NULL OR s.owner_user_id=$user)`;

export const visibleItems = `(SELECT i.rowid,i.id,i.source_id,i.url,i.title,i.summary,i.author,i.published_at,i.fetched_at,i.day,i.score,
    i.owner_user_id, COALESCE(CASE WHEN COALESCE(r.rescued,0)=0 THEN i.public_fate END,t.fate,'new') AS fate,
    COALESCE(CASE WHEN COALESCE(r.rescued,0)=0 THEN i.public_fate_reason END,t.fate_reason,'') AS fate_reason,
    CASE WHEN COALESCE(r.rescued,0)=0 AND i.public_fate IS NOT NULL THEN i.public_shift_id ELSE t.shift_id END AS shift_id,
    t.shift_id AS personal_shift_id,
    i.public_shift_id,i.public_shift_day,i.shift_id AS legacy_shift_id,
    CASE WHEN i.owner_user_id IS NULL AND shared.owner_user_id IS NULL THEN shared.id END AS shared_shift_id,
    COALESCE(r.rescued,0) AS rescued
  FROM items i LEFT JOIN user_item_states t ON t.item_id=i.id AND t.user_id=$user
  LEFT JOIN user_item_rescues r ON r.item_id=i.id AND r.user_id=$user
  LEFT JOIN shifts shared ON shared.id=COALESCE(i.public_shift_id,i.shift_id)
  WHERE i.owner_user_id IS NULL OR i.owner_user_id=$user)`;

export const visibleShifts = `(SELECT s.id,s.day,s.title,s.shift,s.who,s.kind,s.item_count,s.stage,s.recipe_json,
    s.missing_evidence,s.days_seen,s.created_at,s.owner_user_id,s.sift_scope,
    COALESCE(t.fate,'pool') AS fate,COALESCE(t.fate_reason,'') AS fate_reason,t.card_id,
    COALESCE(t.prioritized,0) AS prioritized,t.sent_to_wait_id
  FROM shifts s LEFT JOIN user_shift_states t ON t.shift_id=s.id AND t.user_id=$user
  WHERE s.owner_user_id IS NULL OR s.owner_user_id=$user)`;

export const signalItems = `(SELECT i.* FROM ${visibleItems} i
  WHERE i.owner_user_id IS NOT NULL OR i.rescued=1 OR ${sourceAllowed})`;

// 新公共变化只用新关联；旧公共变化保留原有的证据关联。
export const publicEvidence = `(${publicItem} AND
  (i.public_shift_id=s.id OR (s.sift_scope IS NULL AND i.legacy_shift_id=s.id)))`;
export const allowedPublicEvidence = `(${publicEvidence} AND ${sourceAllowed})`;
export const shiftEvidence = `((s.owner_user_id IS NULL AND ${allowedPublicEvidence})
  OR (s.owner_user_id=$user AND i.personal_shift_id=s.id))`;

export const signalShifts = `(SELECT * FROM (
  SELECT s.*, CASE WHEN s.owner_user_id IS NULL THEN
    (SELECT COUNT(*) FROM ${visibleItems} i WHERE ${allowedPublicEvidence})
    ELSE s.item_count END AS visible_item_count
  FROM ${visibleShifts} s
) WHERE owner_user_id IS NOT NULL OR visible_item_count>0)`;

export function saveItemState(db, id, fate, reason, shiftId = null) {
  db.run(`INSERT INTO user_item_states (user_id,item_id,fate,fate_reason,shift_id) VALUES ($user,?,?,?,?)
    ON CONFLICT(user_id,item_id) DO UPDATE SET fate=excluded.fate,fate_reason=excluded.fate_reason,shift_id=excluded.shift_id`,
  id, fate, reason, shiftId);
}

export function saveRescue(db, id, rescued, now) {
  db.run(`INSERT INTO user_item_rescues VALUES ($user,?,?,?)
    ON CONFLICT(user_id,item_id) DO UPDATE SET rescued=excluded.rescued,updated_at=excluded.updated_at`, id, Number(rescued), now);
}

export function saveShiftState(db, id, patch, now) {
  const prior = db.get(`SELECT fate,fate_reason,card_id,prioritized,sent_to_wait_id FROM ${visibleShifts} WHERE id=?`, id);
  if (!prior) return;
  const { fate, fate_reason, card_id, prioritized, sent_to_wait_id } = { ...prior, ...patch };
  db.run(`INSERT INTO user_shift_states VALUES ($user,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,shift_id) DO UPDATE SET fate=excluded.fate,fate_reason=excluded.fate_reason,
    card_id=excluded.card_id,prioritized=excluded.prioritized,sent_to_wait_id=excluded.sent_to_wait_id,
    updated_at=excluded.updated_at`, id, fate, fate_reason, card_id, prioritized, sent_to_wait_id, now);
}
