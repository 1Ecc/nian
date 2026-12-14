const placeholders = new Set(['无', '没有', '暂无', '没', '无限制', 'none', 'n/a', '-', '—']);

export function hasProfileText(value) {
  const text = String(value ?? '').trim();
  const key = text.replace(/[\p{Terminal_Punctuation}…\s]+$/u, '').toLowerCase();
  return Boolean(key) && !placeholders.has(key);
}

export function readConditions(db) {
  const saved = db.kvGet('me_conditions');
  if (!saved) return saved;
  return { ...saved,
    have: (saved.have ?? []).filter(row => hasProfileText(row.text)),
    wont: (saved.wont ?? []).filter(row => hasProfileText(row.text)),
    limits: (saved.limits ?? []).filter(row => hasProfileText(row.text)),
  };
}
