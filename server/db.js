// 存储：Node 内置的 SQLite。第一版只服务一个用户，所以表里还没有 user_id；
// 多用户时哪些表要加这一列，见 docs/架构.md。
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);

-- 信号源：它每天去找的地方
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  descr TEXT NOT NULL DEFAULT '',
  config TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1,
  builtin INTEGER NOT NULL DEFAULT 0,
  last_ok_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL
);

-- 刷到的每一条。fate 记录它在筛选里的去向，信号页据此展示“刷了什么、筛了什么”。
--   new      刚抓到，还没筛
--   dup      和另一条是同一件事
--   weak     来源评分低，或超出当天处理上限
--   offtopic 模型判断和“你能做什么”无关
--   shift    归并进了某个变化
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  day TEXT NOT NULL,
  score REAL,
  fate TEXT NOT NULL DEFAULT 'new',
  fate_reason TEXT NOT NULL DEFAULT '',
  shift_id TEXT,
  rescued INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS items_day ON items(day, fate);
CREATE INDEX IF NOT EXISTS items_shift ON items(shift_id);

-- 变化：若干条信号归并成的“什么变得可能了”。fate: pool（待译）、card（写成了卡）、skipped（没进卡）
CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  title TEXT NOT NULL,
  shift TEXT NOT NULL,
  who TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  item_count INTEGER NOT NULL DEFAULT 0,
  fate TEXT NOT NULL DEFAULT 'pool',
  fate_reason TEXT NOT NULL DEFAULT '',
  card_id TEXT
);
CREATE INDEX IF NOT EXISTS shifts_day ON shifts(day);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  rank INTEGER NOT NULL,
  shift_id TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cards_day ON cards(day);

CREATE TABLE IF NOT EXISTS decisions (
  card_id TEXT PRIMARY KEY,
  verdict TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  decided_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trials (
  id TEXT PRIMARY KEY,
  card_id TEXT,
  goal TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  steps TEXT NOT NULL,
  pass TEXT NOT NULL DEFAULT '',
  stop TEXT NOT NULL DEFAULT '',
  total_days INTEGER NOT NULL,
  start_day TEXT NOT NULL,
  result TEXT,
  result_at TEXT
);

CREATE TABLE IF NOT EXISTS waits (
  id TEXT PRIMARY KEY,
  card_id TEXT,
  title TEXT NOT NULL,
  wait_for TEXT NOT NULL,
  start_day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '',
  status_day TEXT,
  hit INTEGER NOT NULL DEFAULT 0,
  closed_at TEXT
);

CREATE TABLE IF NOT EXISTS ledger (
  id TEXT PRIMARY KEY,
  card_id TEXT,
  verdict TEXT NOT NULL,
  title TEXT NOT NULL,
  day TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT '',
  tag TEXT NOT NULL DEFAULT '待对账',
  can_reopen INTEGER NOT NULL DEFAULT 0,
  reopened_at TEXT
);

CREATE TABLE IF NOT EXISTS drops (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  item_id TEXT
);

-- 每天一次的日批。stage: fetching → sifting → translating → done；
-- awaiting-llm 表示停在等模型（未接模型，或手动模式在等结果）；failed 表示出错。
CREATE TABLE IF NOT EXISTS runs (
  day TEXT PRIMARY KEY,
  stage TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  stats TEXT NOT NULL DEFAULT '{}',
  note TEXT NOT NULL DEFAULT '',
  error TEXT
);

CREATE TABLE IF NOT EXISTS pushes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  channel TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  error TEXT
);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return wrap(db);
}

function wrap(db) {
  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = db.prepare(sql)));
    return s;
  };
  const api = {
    raw: db,
    all: (sql, ...args) => stmt(sql).all(...args),
    get: (sql, ...args) => stmt(sql).get(...args),
    run: (sql, ...args) => stmt(sql).run(...args),
    exec: (sql) => db.exec(sql),
    tx(fn) {
      db.exec('BEGIN');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    kvGet(key, fallback = null) {
      const row = api.get('SELECT v FROM kv WHERE k = ?', key);
      return row ? JSON.parse(row.v) : fallback;
    },
    kvSet(key, value) {
      api.run('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', key, JSON.stringify(value));
    },
    close: () => db.close(),
  };
  return api;
}
