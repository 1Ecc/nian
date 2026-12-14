import { installSignalVersions } from './signal-versions.js';
import fs from 'node:fs';
import path from 'node:path';
import { legacyDirectionIds } from './memory-directions.js';
import { MEMORY_SCHEMA, migrateMemory, syncMemoryWaits } from './memory.js';
import { dayOf } from './util.js';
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

-- 刷到的每一条。旧 fate 等字段用于一次性认领，新的去向存入 user_item_states。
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

-- 变化：若干条信号归并成的“什么变得可能了”。新去向写入 user_shift_states。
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

-- 单机版日批留作迁移来源。新运行记录写入 user_runs。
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

const V22_SCHEMA = `
CREATE TABLE IF NOT EXISTS card_chats (
  card_id TEXT PRIMARY KEY, round INTEGER NOT NULL DEFAULT 0, messages_json TEXT NOT NULL DEFAULT '[]',
  draft_patch_json TEXT, presets_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shift_history (
  shift_id TEXT NOT NULL, day TEXT NOT NULL, stage TEXT NOT NULL, snapshot TEXT NOT NULL,
  PRIMARY KEY (shift_id, day)
);
CREATE INDEX IF NOT EXISTS shift_history_day ON shift_history(day);
CREATE TABLE IF NOT EXISTS me_dimensions (
  user_id TEXT NOT NULL DEFAULT '__legacy_owner__', id TEXT NOT NULL,
  lit INTEGER NOT NULL DEFAULT 0, summary TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT '', goals_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT,
  PRIMARY KEY(user_id,id)
);
CREATE TABLE IF NOT EXISTS me_dimension_events (
  id TEXT PRIMARY KEY, dim_id TEXT NOT NULL, date_label TEXT NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', revocable INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0, added_about TEXT NOT NULL DEFAULT '', added_goal TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS me_dialog_sessions (
  id TEXT PRIMARY KEY, mode TEXT NOT NULL, dim_id TEXT, round INTEGER NOT NULL DEFAULT 0,
  saved_round INTEGER NOT NULL DEFAULT -1, messages_json TEXT NOT NULL DEFAULT '[]', draft_json TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS learned_proposals (
  id TEXT PRIMARY KEY, target_type TEXT NOT NULL, dim_id TEXT, cond_key TEXT, add_text TEXT NOT NULL DEFAULT '',
  append_about TEXT NOT NULL DEFAULT '', timeline_title TEXT NOT NULL DEFAULT '', timeline_desc TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL, evidence TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS source_requests (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, raw_text TEXT NOT NULL, why TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL, name TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}', feed_key TEXT NOT NULL DEFAULT '',
  preview TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'pending', reason TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT, reviewed_at TEXT, source_id TEXT, ai_verdict TEXT, ai_reason TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS source_requests_status ON source_requests(status, created_at);
CREATE INDEX IF NOT EXISTS source_requests_user ON source_requests(user_id, created_at);
CREATE TABLE IF NOT EXISTS wechat_catalog (
  name TEXT PRIMARY KEY, category TEXT NOT NULL DEFAULT '', feed_url TEXT NOT NULL, related INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback_events (
  id TEXT PRIMARY KEY, event_type TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
`;

const additions = {
  // origin：system 内置（不可移除）/ admin 站长添加 / request 申请通过 / catalog 公众号目录上架 / private 私有源
  sources: { last_error_at: 'TEXT', consecutive_failures: 'INTEGER NOT NULL DEFAULT 0',
    origin: "TEXT NOT NULL DEFAULT 'system'", added_by: 'TEXT', fetch_stats: 'TEXT' },
  items: { source_id: "TEXT NOT NULL DEFAULT ''", url: "TEXT NOT NULL DEFAULT ''",
    title: "TEXT NOT NULL DEFAULT ''", summary: "TEXT NOT NULL DEFAULT ''", author: "TEXT NOT NULL DEFAULT ''",
    published_at: 'TEXT', fetched_at: "TEXT NOT NULL DEFAULT ''", score: 'REAL',
    fate_reason: "TEXT NOT NULL DEFAULT ''", rescued: 'INTEGER NOT NULL DEFAULT 0',
    public_fate: 'TEXT', public_fate_reason: 'TEXT', public_shift_id: 'TEXT', public_shift_day: 'TEXT' },
  shifts: { stage: "TEXT NOT NULL DEFAULT 'formed'", recipe_json: "TEXT NOT NULL DEFAULT '{}'",
    missing_evidence: "TEXT NOT NULL DEFAULT ''", days_seen: 'INTEGER NOT NULL DEFAULT 1',
    prioritized: 'INTEGER NOT NULL DEFAULT 0', sent_to_wait_id: 'TEXT', created_at: 'TEXT',
    sift_scope: "TEXT CHECK(sift_scope IN ('public','private'))" },
  drops: { rescue_item_id: 'TEXT', dest: "TEXT NOT NULL DEFAULT 'daily'", article: 'TEXT' },
  llm_calls: { provider: 'TEXT', reasoning: 'INTEGER', attempts: 'INTEGER', budget_tokens: 'INTEGER' },
  cards: { refs_json: 'TEXT' },
  me_dimension_events: { added_goal: "TEXT NOT NULL DEFAULT ''", added_summary: "TEXT NOT NULL DEFAULT ''" },
  me_dialog_sessions: {
    scene: 'TEXT', focus_json: 'TEXT', left: 'INTEGER NOT NULL DEFAULT 0', platform: 'INTEGER NOT NULL DEFAULT 0',
    status: "TEXT NOT NULL DEFAULT 'open'", memory_version: 'INTEGER NOT NULL DEFAULT 0', last_active_at: 'TEXT',
    result_json: "TEXT NOT NULL DEFAULT '{}'", turn_token: 'TEXT',
  },
  me_facts: { confirm_at: 'TEXT', confirmed_at: 'TEXT', review_status: 'TEXT' },
  me_intents: {
    wait_id: 'TEXT', success: 'TEXT',
    mode: "TEXT NOT NULL DEFAULT 'pursue' CHECK(mode IN ('pursue','watch'))",
    priority: 'INTEGER NOT NULL DEFAULT 0 CHECK(priority IN (0,1))',
    completed: 'INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1))',
  },
  learned_proposals: { change_json: 'TEXT' },
  waits: { origin: "TEXT NOT NULL DEFAULT 'card'", ready_items_json: "TEXT NOT NULL DEFAULT '[]'",
    missing_items_json: "TEXT NOT NULL DEFAULT '[]'", last_checked_at: 'TEXT', awakened_card_id: 'TEXT', intent_id: 'TEXT' },
  trials: { weekly_hours: 'REAL NOT NULL DEFAULT 3', notes_json: "TEXT NOT NULL DEFAULT '[]'",
    tier: "TEXT NOT NULL DEFAULT 'raw'", serial: 'TEXT' },
  ledger: { evidence_url: "TEXT NOT NULL DEFAULT ''", impact: "TEXT NOT NULL DEFAULT ''",
    saved_hours: 'REAL NOT NULL DEFAULT 0', serial: 'TEXT', svg_icon: "TEXT NOT NULL DEFAULT ''",
    badge: "TEXT NOT NULL DEFAULT ''" },
};

export const LEGACY_USER = '__legacy_owner__';

const privateTables = {
  cards: 'day, rank', decisions: 'card_id', trials: 'id', waits: 'id', ledger: 'day',
  drops: 'created_at', pushes: 'day', card_chats: 'card_id', feedback_events: 'created_at',
  me_dimension_events: 'dim_id', learned_proposals: 'status', me_dialog_sessions: 'id',
};

const USER_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK(role IN ('owner','member')), password_hash TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0, failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT,
  created_at TEXT NOT NULL, last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, user_agent TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT,
  remember INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS sessions_user_active ON sessions(user_id, revoked_at, expires_at);
CREATE TABLE IF NOT EXISTS auth_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, username TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_kv (
  user_id TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY(user_id,k)
);
-- 站点反馈由管理员汇总，user_id 只记录提交人，不参与旧数据认领。
CREATE TABLE IF NOT EXISTS user_feedback (
  id TEXT PRIMARY KEY, user_id TEXT, kind TEXT NOT NULL CHECK(kind IN ('bug','idea','other')),
  text TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', page TEXT NOT NULL DEFAULT '',
  ua TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS user_feedback_created_at ON user_feedback(created_at);
CREATE TABLE IF NOT EXISTS user_runs (
  user_id TEXT NOT NULL, day TEXT NOT NULL, stage TEXT NOT NULL, started_at TEXT NOT NULL,
  finished_at TEXT, stats TEXT NOT NULL DEFAULT '{}', note TEXT NOT NULL DEFAULT '', error TEXT,
  PRIMARY KEY(user_id,day)
);
CREATE TABLE IF NOT EXISTS llm_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, day TEXT, step TEXT, scope TEXT, model TEXT,
  input INTEGER, output INTEGER, cache_read INTEGER, cache_write INTEGER, ms INTEGER, outcome TEXT,
  error_code TEXT, created_at TEXT
);
CREATE INDEX IF NOT EXISTS llm_calls_user_day ON llm_calls(user_id,day);
CREATE INDEX IF NOT EXISTS llm_calls_user_time ON llm_calls(user_id,created_at);
CREATE TABLE IF NOT EXISTS llm_cache (
  user_id TEXT NOT NULL, k TEXT NOT NULL, step TEXT NOT NULL, model TEXT NOT NULL,
  data TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(user_id,k)
);
CREATE INDEX IF NOT EXISTS llm_cache_created_at ON llm_cache(created_at);
CREATE TABLE IF NOT EXISTS user_shift_states (
  user_id TEXT NOT NULL, shift_id TEXT NOT NULL, fate TEXT NOT NULL DEFAULT 'pool',
  fate_reason TEXT NOT NULL DEFAULT '', card_id TEXT, prioritized INTEGER NOT NULL DEFAULT 0,
  sent_to_wait_id TEXT, updated_at TEXT NOT NULL, PRIMARY KEY(user_id,shift_id)
);
CREATE TABLE IF NOT EXISTS user_item_rescues (
  user_id TEXT NOT NULL, item_id TEXT NOT NULL, rescued INTEGER NOT NULL,
  updated_at TEXT NOT NULL, PRIMARY KEY(user_id,item_id)
);
CREATE TABLE IF NOT EXISTS user_source_prefs (
  user_id TEXT NOT NULL, source_id TEXT NOT NULL, enabled INTEGER NOT NULL,
  updated_at TEXT NOT NULL, PRIMARY KEY(user_id,source_id)
);
CREATE TABLE IF NOT EXISTS user_item_states (
  user_id TEXT NOT NULL, item_id TEXT NOT NULL, fate TEXT NOT NULL, fate_reason TEXT NOT NULL DEFAULT '',
  shift_id TEXT, PRIMARY KEY(user_id,item_id)
);
CREATE INDEX IF NOT EXISTS user_items_shift ON user_item_states(user_id,shift_id);
`;

const scopedTables = [...Object.keys(privateTables), 'me_dimensions', 'user_kv', 'user_runs',
  'user_shift_states', 'user_item_states', 'user_item_rescues', 'user_source_prefs', 'me_intents', 'me_facts', 'me_revisions'];
const ownedTables = ['sources', 'items', 'shifts'];

function addColumn(db, table, name, type) {
  if (!db.all(`PRAGMA table_info(${table})`).some(col => col.name === name)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
}

function migrateUsers(db) {
  for (const [table, index] of Object.entries(privateTables)) {
    addColumn(db, table, 'user_id', "TEXT NOT NULL DEFAULT '__legacy_owner__'");
    db.exec(`CREATE INDEX IF NOT EXISTS ${table}_user ON ${table}(user_id, ${index})`);
  }
  for (const table of ownedTables) {
    addColumn(db, table, 'owner_user_id', 'TEXT');
    db.exec(`CREATE INDEX IF NOT EXISTS ${table}_owner ON ${table}(owner_user_id)`);
  }
  if (!db.all('PRAGMA table_info(me_dimensions)').some(col => col.name === 'user_id' && col.pk)) {
    const owner = db.all('PRAGMA table_info(me_dimensions)').some(col => col.name === 'user_id')
      ? "COALESCE(NULLIF(user_id,''), '__legacy_owner__')" : "'__legacy_owner__'";
    db.exec(`
      ALTER TABLE me_dimensions RENAME TO old_me_dimensions;
      CREATE TABLE me_dimensions (
        user_id TEXT NOT NULL DEFAULT '__legacy_owner__', id TEXT NOT NULL,
        lit INTEGER NOT NULL DEFAULT 0, summary TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '',
        goals_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT, PRIMARY KEY(user_id,id)
      );
      INSERT INTO me_dimensions SELECT ${owner}, id, lit, summary, about, goals_json, updated_at FROM old_me_dimensions;
      DROP TABLE old_me_dimensions;
    `);
  }

  if (db.get('SELECT 1 FROM users LIMIT 1') || db.kvGet('legacy_staged')) return;
  const businessKey = "k NOT IN ('schema_version','legacy_migrated','legacy_staged','legacy_secret_cleanup') AND k NOT LIKE 'run_lock:%' AND k NOT LIKE 'shared:%'";
  db.run(`INSERT OR IGNORE INTO user_kv SELECT ?, k, v FROM kv WHERE ${businessKey}`, LEGACY_USER);
  db.run(`DELETE FROM kv WHERE ${businessKey}`);
  db.run('INSERT OR IGNORE INTO user_runs SELECT ?, * FROM runs', LEGACY_USER);
  db.run(`UPDATE sources SET owner_user_id=? WHERE builtin=0 AND owner_user_id IS NULL`, LEGACY_USER);
  // 单机版关闭内建源是一项个人偏好。新成员仍从内建默认配置开始。
  db.run(`INSERT OR IGNORE INTO user_source_prefs
    SELECT ?,id,enabled,created_at FROM sources WHERE builtin=1 AND owner_user_id IS NULL AND enabled=0`, LEGACY_USER);
  db.run('UPDATE sources SET enabled=1 WHERE builtin=1 AND owner_user_id IS NULL AND enabled=0');
  db.run(`UPDATE items SET owner_user_id=? WHERE owner_user_id IS NULL
    AND (source_id='drop' OR source_id IN (SELECT id FROM sources WHERE owner_user_id=?)
      OR id IN (SELECT item_id FROM drops))`, LEGACY_USER, LEGACY_USER);
  // 由旧投喂或自建源生成的变化也属于主人，配方与历史快照可能包含私有内容。
  db.run(`UPDATE shifts SET owner_user_id=? WHERE owner_user_id IS NULL
    AND id IN (SELECT shift_id FROM items WHERE owner_user_id=?)`, LEGACY_USER, LEGACY_USER);
  db.run(`INSERT OR IGNORE INTO user_shift_states
    SELECT ?,id,COALESCE(fate,'pool'),COALESCE(fate_reason,''),card_id,prioritized,sent_to_wait_id,COALESCE(created_at,day) FROM shifts`, LEGACY_USER);
  db.run(`INSERT OR IGNORE INTO user_item_states
    SELECT ?,id,COALESCE(fate,'new'),COALESCE(fate_reason,''),shift_id FROM items WHERE fate!='new' OR shift_id IS NOT NULL`, LEGACY_USER);
  db.run(`INSERT OR IGNORE INTO user_item_rescues
    SELECT ?,id,rescued,fetched_at FROM items WHERE rescued=1`, LEGACY_USER);
  db.kvSet('legacy_staged', true);
}

function migrateLegacySignalOwnership(db) {
  if (db.kvGet('signal_scope_migrated')) return;
  const owner = db.get("SELECT id FROM users WHERE role='owner' ORDER BY created_at,id LIMIT 1")?.id ?? LEGACY_USER;
  // 旧库里缺少公共来源凭据的条目及其变化，和投递一样归原主人。
  db.run(`UPDATE items AS i SET owner_user_id=? WHERE i.owner_user_id IS NULL
    AND (i.source_id='drop' OR NOT EXISTS (
      SELECT 1 FROM sources s WHERE s.id=i.source_id AND s.builtin=1 AND s.owner_user_id IS NULL))`, owner);
  db.run(`UPDATE shifts AS s SET owner_user_id=? WHERE s.owner_user_id IS NULL
    AND (NOT EXISTS (SELECT 1 FROM items i WHERE i.shift_id=s.id)
      OR EXISTS (SELECT 1 FROM items i WHERE i.shift_id=s.id AND (i.owner_user_id IS NOT NULL OR i.rescued=1)))`, owner);
  db.kvSet('signal_scope_migrated', true);
}

export function hasPendingLegacy(db) {
  return scopedTables.some(table => db.get(`SELECT 1 FROM ${table} WHERE user_id IN (?, '') LIMIT 1`, LEGACY_USER))
    || ownedTables.some(table => db.get(`SELECT 1 FROM ${table} WHERE owner_user_id IN (?, '') LIMIT 1`, LEGACY_USER));
}

export function claimLegacy(db, userId) {
  for (const table of scopedTables) db.run(`UPDATE ${table} SET user_id=? WHERE user_id IN (?, '')`, userId, LEGACY_USER);
  for (const table of ownedTables) db.run(`UPDATE ${table} SET owner_user_id=? WHERE owner_user_id IN (?, '')`, userId, LEGACY_USER);
  db.kvSet('legacy_migrated', true);
}

export function seedDimensions(db) {
  for (const id of legacyDirectionIds) {
    db.run('INSERT OR IGNORE INTO me_dimensions (user_id,id) VALUES ($user,?)', id);
  }
}

export function numberWorks(db, userOnly = false) {
  const scope = userOnly ? ' AND user_id=$user' : '';
  // 旧作品按完成顺序补编号。已发过的编号保留，包括后来改判为停掉的试做。
  db.run(`WITH unnumbered AS (
      SELECT id, user_id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY day, rowid) AS n
      FROM ledger WHERE verdict = 'try' AND tag = '试过，成了' AND COALESCE(serial, '') = ''${scope}
    ), numbered AS (
      SELECT user_id, MAX(CAST(substr(serial, 2) AS INTEGER)) AS n
      FROM ledger WHERE serial GLOB '#[0-9]*' AND substr(serial, 2) NOT GLOB '*[^0-9]*'${scope} GROUP BY user_id
    )
    UPDATE ledger SET serial = printf('#%02d', unnumbered.n + COALESCE(numbered.n,0))
    FROM unnumbered LEFT JOIN numbered USING(user_id) WHERE ledger.id = unnumbered.id`);
}

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  const handle = wrap(db);
  try {
    db.exec(`PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON;
      PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16000;`);
    handle.tx(() => {
      db.exec(SCHEMA);
      db.exec(V22_SCHEMA);
      db.exec(USER_SCHEMA);
      db.exec(MEMORY_SCHEMA);
      for (const [table, columns] of Object.entries(additions)) {
        const existing = new Set(handle.all(`PRAGMA table_info(${table})`).map((c) => c.name));
        for (const [name, type] of Object.entries(columns)) {
          if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
        }
      }
      db.exec('CREATE INDEX IF NOT EXISTS items_public_shift ON items(public_shift_id);');
      db.exec('CREATE UNIQUE INDEX IF NOT EXISTS me_one_priority ON me_intents(user_id) WHERE priority=1');
      migrateUsers(handle);
      const day = dayOf(new Date(), process.env.NIAN_TZ || 'Asia/Shanghai');
      for (const { user_id: id } of handle.all(`SELECT user_id FROM user_kv WHERE k IN ('profile','me_conditions')
        UNION SELECT user_id FROM me_dimensions WHERE lit=1`)) {
        const scoped = handle.forUser(id || LEGACY_USER);
        migrateMemory(scoped, scoped.kvGet('profile') ?? {}, day);
      }
      for (const { user_id: id } of handle.all("SELECT DISTINCT user_id FROM me_intents WHERE state='active' AND completed=0 AND stage='在等' AND waiting_for<>'' AND wait_id IS NULL")) {
        syncMemoryWaits(handle.forUser(id), day);
      }
      migrateLegacySignalOwnership(handle);
      // 信源 v3：个人订阅标成 private（origin 列默认 system，只该给内置源）。
      db.exec("UPDATE sources SET origin='private' WHERE owner_user_id IS NOT NULL AND origin='system'");
      numberWorks(handle);
      installSignalVersions(db);
    });
    db.exec('PRAGMA optimize = 0x10002;');
    return handle;
  } catch (err) {
    db.close();
    throw err;
  }
}

export function maintainDb(db) {
  db.exec('PRAGMA optimize; PRAGMA wal_checkpoint(PASSIVE);');
}

function wrap(db) {
  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = db.prepare(sql)));
    return s;
  };
  const root = {
    raw: db,
    exec: (sql) => db.exec(sql),
    tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    close: () => db.close(),
  };
  const forUser = (user, system = false) => {
    const userId = typeof user === 'string' ? user : user.id;
    if (!userId) throw new TypeError('缺少用户上下文');
    const execute = (method, sql, args) => {
      // SQL 显式声明 $user 时，绑定当前上下文而不是请求参数。
      const bindings = sql.includes('$user') ? [{ $user: userId }, ...args] : args;
      return stmt(sql)[method](...bindings);
    };
    const api = {
      ...root, userId, user, forUser,
      systemDb: () => forUser(LEGACY_USER, true),
      all: (sql, ...args) => execute('all', sql, args),
      get: (sql, ...args) => execute('get', sql, args),
      run: (sql, ...args) => execute('run', sql, args),
      kvGet(key, fallback = null) {
        const row = system ? api.get('SELECT v FROM kv WHERE k=?', key)
          : api.get('SELECT v FROM user_kv WHERE user_id=$user AND k=?', key);
        return row ? JSON.parse(row.v) : fallback;
      },
      kvSet(key, value) {
        if (system) api.run('INSERT INTO kv VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', key, JSON.stringify(value));
        else api.run(`INSERT INTO user_kv VALUES ($user,?,?) ON CONFLICT(user_id,k) DO UPDATE SET v=excluded.v`, key, JSON.stringify(value));
      },
      kvDelete(key) {
        if (system) api.run('DELETE FROM kv WHERE k=?', key);
        else api.run('DELETE FROM user_kv WHERE user_id=$user AND k=?', key);
      },
    };
    return api;
  };
  return forUser(LEGACY_USER, true);
}
