// 日批：刷 → 筛 → 译。每天跑一次，可以从中断的地方接着跑。
import { LlmPending } from '../llm/index.js';
import { clip, fetchText, isPublicHttpUrl, nowIso, stripHtml } from '../util.js';
import { profileReady, getProfile } from '../profile.js';
import { DEFAULT_SOURCES, SOURCE_KINDS } from './sources.js';
import { fetchDropPage } from './drop-page.js';
import { siftDay } from './sift.js';
import { translateDay } from './translate.js';

export function seedSources(db) {
  for (const s of DEFAULT_SOURCES) {
    db.run(
      'INSERT OR IGNORE INTO sources (id, kind, name, descr, config, enabled, builtin, created_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?)',
      s.id, s.kind, s.name, s.descr, JSON.stringify(s.config), nowIso(),
    );
  }
}

const getRun = (db, day) => {
  const row = db.get('SELECT * FROM runs WHERE day = ?', day);
  return row ? { ...row, stats: JSON.parse(row.stats) } : null;
};

function saveRun(db, run) {
  db.run(
    `INSERT INTO runs (day, stage, started_at, finished_at, stats, note, error) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(day) DO UPDATE SET stage = excluded.stage, finished_at = excluded.finished_at, stats = excluded.stats, note = excluded.note, error = excluded.error`,
    run.day, run.stage, run.started_at, run.finished_at ?? null, JSON.stringify(run.stats), run.note || '', run.error ?? null,
  );
}

const insertItem = (db, day, sourceId, it, rescued = 0) => db.run(
  `INSERT OR IGNORE INTO items (id, source_id, url, title, summary, author, published_at, fetched_at, day, score, rescued)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  `${sourceId}:${it.extId}`, sourceId, it.url || '', clip(it.title, 300), clip(it.summary, 1200), it.author || '', it.publishedAt, nowIso(), day, it.score ?? null, rescued,
).changes;

/** 刷：并行抓所有开着的信号源。单个源失败不影响其他源，失败原因记在源上。 */
async function fetchAll({ db, day, sinceIso, ctx }) {
  const sources = db.all('SELECT * FROM sources WHERE enabled = 1').filter((s) => SOURCE_KINDS[s.kind]);
  const bySource = {};
  const results = await Promise.allSettled(sources.map((s) => SOURCE_KINDS[s.kind]({ ...s, config: JSON.parse(s.config) }, { ...ctx, sinceIso })));
  results.forEach((r, i) => {
    const s = sources[i];
    if (r.status === 'rejected') {
      const msg = clip(r.reason?.message || String(r.reason), 160);
      bySource[s.id] = { fetched: 0, fresh: 0, error: msg };
      db.run('UPDATE sources SET last_error = ? WHERE id = ?', msg, s.id);
      return;
    }
    let fresh = 0;
    db.tx(() => {
      for (const it of r.value) if (it.title && it.extId) fresh += insertItem(db, day, s.id, it);
    });
    bySource[s.id] = { fetched: r.value.length, fresh };
    db.run('UPDATE sources SET last_ok_at = ?, last_error = NULL WHERE id = ?', nowIso(), s.id);
  });
  return bySource;
}

/** 用户丢进来的东西：有链接就去读一下正文，然后作为优先条目进当天的筛选。 */
async function ingestDrops({ db, day, ctx }) {
  const drops = db.all(`SELECT * FROM drops WHERE status = 'new'`);
  for (const d of drops) {
    const url = d.text.match(/https?:\/\/[^\s"'<>）)]+/)?.[0] || '';
    let title = clip(d.text.replace(url, '').trim() || url, 100);
    let summary = d.text;
    if (url && isPublicHttpUrl(url)) {
      try {
        const html = ctx.fetchImpl
          ? await fetchText(url, { timeoutMs: 15000, redirect: 'error', fetchImpl: ctx.fetchImpl })
          : await fetchDropPage(url);
        const pageTitle = stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
        if (pageTitle) title = clip(pageTitle, 100);
        summary = `${d.text}\n${clip(stripHtml(html), 1000)}`;
      } catch { /* 读不到正文就只用用户贴的文字 */ }
    }
    db.tx(() => {
      if (!db.get("SELECT id FROM drops WHERE id=? AND status='new'", d.id)) return;
      insertItem(db, day, 'drop', { extId: d.id, url, title, summary, author: '你丢的', publishedAt: d.created_at, score: null }, 1);
      db.run("UPDATE drops SET status='queued',item_id=? WHERE id=?", `drop:${d.id}`, d.id);
    });
  }
  return drops.length;
}

/** 日批结束后，把结论写回用户丢的每一条。 */
function settleDrops(db) {
  for (const d of db.all(`SELECT d.id, i.fate, i.fate_reason, i.shift_id FROM drops d JOIN items i ON i.id = d.item_id WHERE d.status = 'queued'`)) {
    let status;
    if (d.fate === 'shift') {
      const s = db.get('SELECT stage, fate, fate_reason, card_id FROM shifts WHERE id = ?', d.shift_id);
      if (s?.fate === 'card') status = `读完了，写成了一张卡：《${JSON.parse(db.get('SELECT body FROM cards WHERE id = ?', s.card_id).body).title}》`;
      else if (s?.stage === 'emerging') status = '读完了，已记为预告，等更多依据。';
      else if (s?.fate === 'skipped') status = `读完了，没有写成卡：${s.fate_reason}`;
      else continue;
    } else if (d.fate === 'new') {
      continue;
    } else {
      status = `读完了，没有写成卡：${d.fate_reason || '和你能做的事关系不大'}`;
    }
    db.run('UPDATE drops SET status = ? WHERE id = ?', status, d.id);
  }
}

/**
 * 跑某一天的日批。返回这次运行的记录。
 * 模型那两步如果暂时做不了（没接模型、手动模式在等结果），停在 awaiting-llm，不算失败；
 * 之后再调用一次会从停下的地方继续。
 */
export function runDaily(options) {
  const { db } = options;
  // The scheduler and "run now" share the same database in this process.
  const current = running.get(db);
  if (current) {
    if (current.day === options.day && !options.force) return current.promise;
    return current.promise.then(() => runDaily(options));
  }
  const promise = executeDaily(options).finally(() => running.delete(db));
  running.set(db, { day: options.day, promise });
  return promise;
}

const running = new WeakMap();

async function executeDaily({ db, config, llm, day, ctx = {}, force = false }) {
  seedSources(db);
  let run = getRun(db, day);
  if (run?.stage === 'done' && !force) return run;
  if (run && force) {
    // 重跑：把当天的筛选结果清掉，从头来。已经拍过板的日子不允许重跑，避免卡被换掉。
    const decided = db.get('SELECT COUNT(*) AS n FROM decisions d JOIN cards c ON c.id = d.card_id WHERE c.day = ?', day).n;
    const referenced = db.get(`SELECT 1 FROM shifts s WHERE
      (s.day=? AND (s.sent_to_wait_id IS NOT NULL OR s.prioritized=1 OR EXISTS (SELECT 1 FROM shift_history h WHERE h.shift_id=s.id)))
      OR EXISTS (SELECT 1 FROM shift_history h WHERE h.shift_id=s.id AND h.day=?)
      OR EXISTS (SELECT 1 FROM cards c WHERE c.shift_id=s.id AND c.day<>s.day AND (s.day=? OR c.day=?)) LIMIT 1`,
      day, day, day, day);
    if (referenced) throw new Error(`${day} 的变化已有跨日记录或用户标记，不能清空重跑`);
    if (decided) throw new Error(`${day} 已经拍过板，不能重跑`);
    db.tx(() => {
      db.run('UPDATE waits SET awakened_card_id = NULL WHERE awakened_card_id IN (SELECT id FROM cards WHERE day = ?)', day);
      db.run('DELETE FROM cards WHERE day = ?', day);
      db.run('DELETE FROM shifts WHERE day = ?', day);
      db.run(`UPDATE items SET fate = 'new', fate_reason = '', shift_id = NULL WHERE day = ?`, day);
      db.run('DELETE FROM kv WHERE k = ?', `empty:${day}`);
    });
  }
  if (!run || force) {
    const last = db.get(`SELECT started_at FROM runs WHERE day < ? AND stage != 'failed' ORDER BY day DESC LIMIT 1`, day);
    const floor = Date.now() - 48 * 3600 * 1000;
    const since = last ? Math.max(Date.parse(last.started_at), floor) : Date.now() - 24 * 3600 * 1000;
    run = { day, stage: 'fetching', started_at: nowIso(), stats: { since: new Date(since).toISOString() }, note: '', error: null };
    saveRun(db, run);
  }
  run.error = null;

  try {
    if (!run.stats.fetched) {
      run.stats.bySource = await fetchAll({ db, day, sinceIso: run.stats.since, ctx });
      run.stats.drops = await ingestDrops({ db, day, ctx });
      run.stats.scanned = db.get('SELECT COUNT(*) AS n FROM items WHERE day = ?', day).n;
      run.stats.fetched = true;
      run.stage = 'sifting';
      saveRun(db, run);
    }
    if (!run.stats.sift || !run.stats.siftPrivate) {
      run.stage = 'sifting';
      for (const [scope, key] of [['public', 'sift'], ['private', 'siftPrivate']]) {
        if (run.stats[key]) continue;
        await siftDay({ db, llm, config, day, scope, onComplete: stats => {
          const next = { ...run.stats, [key]: stats };
          saveRun(db, { ...run, stats: next });
          run.stats = next;
        } });
      }
    }
    if (!run.stats.translate) {
      run.stage = 'translating';
      if (!profileReady(getProfile(db, config))) {
        throw new LlmPending('档案还没建好，先不写卡', { missing: 'profile' });
      }
      run.stats.translate = await translateDay({ db, llm, config, day });
    }
    settleDrops(db);
    delete run.stats.pending;
    run.stage = 'done';
    run.note = '';
    run.finished_at = nowIso();
  } catch (err) {
    if (err instanceof LlmPending) {
      run.stage = 'awaiting-llm';
      run.note = err.message;
      run.stats.pending = err.detail;
    } else {
      run.stage = 'failed';
      run.error = clip(err.message || String(err), 300);
    }
  }
  saveRun(db, run);
  return run;
}

export { getRun };
