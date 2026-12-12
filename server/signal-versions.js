// 与业务写入一起提交、回滚，其他进程或直接 SQL 写入也能失效。
export function installSignalVersions(raw) {
  raw.exec(`CREATE TABLE IF NOT EXISTS signal_versions (
    id INTEGER PRIMARY KEY CHECK(id=1), shared INTEGER NOT NULL, member INTEGER NOT NULL
  );
  INSERT OR IGNORE INTO signal_versions VALUES (1,0,0);`);
  const sharedTables = ['items', 'shifts', 'sources'];
  for (const table of [...sharedTables, 'shift_history', 'cards', 'decisions', 'user_item_states',
    'user_item_rescues', 'user_source_prefs', 'user_shift_states']) {
    for (const event of ['INSERT', 'UPDATE', 'DELETE']) {
      const rows = event === 'UPDATE' ? ['OLD', 'NEW'] : [event === 'DELETE' ? 'OLD' : 'NEW'];
      const shared = rows.map(row => {
        if (sharedTables.includes(table)) return row + '.owner_user_id IS NULL';
        if (table === 'shift_history') return `EXISTS (SELECT 1 FROM shifts WHERE id=${row}.shift_id AND owner_user_id IS NULL)`;
        return '0';
      }).join(' OR ');
      raw.exec(`CREATE TRIGGER IF NOT EXISTS version_${table}_${event} AFTER ${event} ON ${table}
        BEGIN UPDATE signal_versions SET member=member+1, shared=shared+(${shared}) WHERE id=1; END;`);
    }
  }
}
