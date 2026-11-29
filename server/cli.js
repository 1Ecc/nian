// 命令行：手动跑日批、看状态、发测试推送。
//   node server/cli.js daily [--day 2026-11-12] [--force]
//   node server/cli.js status [--day 2026-11-12]
//   node server/cli.js push [--day 2026-11-12]
import path from 'node:path';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createSwitchableLlm } from './llm/index.js';
import { userContext } from './user-context.js';
import { getRun, runDailyForUser } from './pipeline/run.js';
import { morningPush } from './push.js';
import { funnel } from './state.js';
import { dayOf } from './util.js';

const args = process.argv.slice(2);
const cmd = args[0] || 'status';
const flag = (name) => args.includes(`--${name}`);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

const baseConfig = loadConfig();
const systemDb = openDb(path.join(baseConfig.dataDir, 'paiban.db'));
const selected = opt('user');
const user = selected ? systemDb.get('SELECT id,username,role FROM users WHERE disabled=0 AND (id=? OR username=?)',
  selected, selected.trim().toLowerCase()) : systemDb.get("SELECT id,username,role FROM users WHERE role='owner' AND disabled=0 ORDER BY created_at,id LIMIT 1");
if (!user) {
  console.error(selected ? '找不到指定的启用账号' : '请先在本机回环地址初始化管理员账号');
  systemDb.close();
  process.exit(1);
}
const { db, config, llm } = userContext({ db: systemDb, config: baseConfig, llm: createSwitchableLlm(baseConfig) }, user);
const day = opt('day') || dayOf(new Date(), config.tz);

function report(run) {
  if (!run) return console.log(`${day}：还没跑过`);
  const f = funnel(db, day, day);
  console.log(`${day}：${run.stage}${run.note ? `（${run.note}）` : ''}${run.error ? `，出错：${run.error}` : ''}`);
  for (const [id, s] of Object.entries(run.stats.bySource || {})) {
    console.log(`  ${id.padEnd(10)} 抓到 ${String(s.fetched).padStart(4)}，新增 ${String(s.fresh).padStart(4)}${s.error ? `，失败：${s.error}` : ''}`);
  }
  console.log(`  看了 ${f.scanned} 条 → 重复 ${f.dup}、低分 ${f.weak}、无关 ${f.offtopic}、待筛 ${f.pending} → 和“能做什么”有关 ${f.relevant} 条 → 归并成 ${f.shifts} 个变化 → 写成 ${f.cards} 张卡`);
  if (run.stats.pending?.request) console.log(`  等模型结果：\n    请求 ${run.stats.pending.request}\n    结果 ${run.stats.pending.response}`);
  for (const step of ['sift', 'siftPrivate', 'translate']) {
    const u = run.stats[step]?.usage;
    if (u) console.log(`  ${step}：输入 ${u.input} token，输出 ${u.output} token（${run.stats[step].model}）`);
  }
}

if (cmd === 'daily') {
  console.log(`模型接入：${llm.name}`);
  report(await runDailyForUser({ db, config, llm, user, day, force: flag('force') }));
} else if (cmd === 'status') {
  report(getRun(db, day));
} else if (cmd === 'push') {
  const out = await morningPush({ db, config, day });
  console.log(out.skipped ? `没有推送：${out.skipped}` : out.results ? out.results.map((r) => `${r.name}：${r.ok ? '已发' : `失败（${r.error}）`}`).join('\n') : (out.why || '今天已经处理过推送'));
} else {
  console.log('用法：node server/cli.js daily|status|push [--day YYYY-MM-DD] [--user 账号或 ID] [--force]');
  process.exitCode = 1;
}
db.close();
