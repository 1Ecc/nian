// 「刷新状态」「现在扫描」：今日、跟进、信号三处的空状态按钮共用；后台扫描进行中时轮询进度。
import { effect } from '@preact/signals';
import { client } from '../../core/api.js';
import { route } from '../../core/router.js';
import { applyServerState, patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { invalidateSignals } from '../signals/actions.js';

const RUNNING_STAGES = ['fetching', 'sifting', 'translating'];
const POLL_MS = 2500;

export async function refreshState() {
  try {
    applyServerState(await client.getState());
  } catch (err) { toast(err.message); }
}

export async function runNow() {
  if (slices.shell.peek().runningNow) return;
  patch('shell', { runningNow: true });
  try {
    const out = await client.runPipeline();
    applyServerState(out);
    invalidateSignals();
    // 站长手动跑而公共快照没好时，后端只跑私人部分并给出说明（ADR-0016）。
    toast(out?.notice || '今日扫描完成');
  } catch (err) {
    toast(err.message);
  } finally {
    patch('shell', { runningNow: false });
  }
}

/** 后端说正在扫描时，每 2.5 秒取一次最新 state，直到扫描结束（或退出登录、state 被清空）。 */
export function startRunPolling() {
  let timer = null;
  const stop = effect(() => {
    const { authenticated } = slices.session.value;
    const stage = slices.server.value.run?.stage;
    clearTimeout(timer);
    if (!authenticated || !RUNNING_STAGES.includes(stage)) return;
    timer = setTimeout(async () => {
      try {
        applyServerState(await client.getState());
        if (route.peek() === 'signals') invalidateSignals();
      } catch { /* 下次 state 变化再说 */ }
    }, POLL_MS);
  });
  return () => { clearTimeout(timer); stop(); };
}
