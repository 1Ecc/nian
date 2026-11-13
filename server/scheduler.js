// 定时：每天在推送时间前把日批跑完，到点推送。进程内的简单定时器，够单用户用。
import { getProfile } from './profile.js';
import { getRun, runDaily } from './pipeline/run.js';
import { morningPush } from './push.js';
import { dayOf, timeOf } from './util.js';

const LEAD_MIN = 40;          // 提前多久开始刷，留给抓取和模型
const RETRY_GAP_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const LATEST = '23:00';       // 过了这个点不再补跑，避免半夜推送

/** 'HH:MM' 往前挪若干分钟，不跨到前一天。 */
export function minusMinutes(hhmm, minutes) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = Math.max(0, h * 60 + m - minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function startScheduler({ db, config, llm, log = () => {}, now = () => new Date(), intervalMs = 30000 }) {
  let busy = false;
  const attempts = new Map(); // day → { n, at }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const t = now();
      const day = dayOf(t, config.tz);
      const hhmm = timeOf(t, config.tz);
      const profile = getProfile(db, config);
      if (!profile.confirmed || hhmm >= LATEST) return;

      let run = getRun(db, day);
      const a = attempts.get(day) || { n: 0, at: 0 };
      // 停在“等模型”的，接上模型之后也要接着跑；手动模式除外，它等的是人。
      const waitingOver = run?.stage === 'awaiting-llm' && llm.live && llm.name !== 'manual';
      const needsRun = !run || waitingOver || run.stage === 'failed' || run.stage === 'fetching' || run.stage === 'sifting' || run.stage === 'translating';
      if (hhmm >= minusMinutes(profile.pushTime, LEAD_MIN) && needsRun && a.n < MAX_ATTEMPTS && Date.now() - a.at > RETRY_GAP_MS) {
        attempts.set(day, { n: a.n + 1, at: Date.now() });
        log(`开始刷 ${day}（第 ${a.n + 1} 次）`);
        run = await runDaily({ db, config, llm, day });
        log(`${day}：${run.stage}${run.error ? `，${run.error}` : ''}${run.note ? `，${run.note}` : ''}`);
      }
      if (hhmm >= profile.pushTime && run?.stage === 'done') {
        const out = await morningPush({ db, config, day });
        if (out.message || out.skipped) log(`${day} 推送：${out.skipped || out.results?.map((r) => `${r.name}${r.ok ? '已发' : `失败（${r.error}）`}`).join('，')}`);
      }
    } catch (err) {
      log(`定时任务出错：${err.message}`);
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  tick();
  return { tick, stop: () => clearInterval(timer) };
}
