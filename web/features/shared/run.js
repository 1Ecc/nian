// 「刷新状态」「现在扫描」：今日、跟进、信号三处的空状态按钮共用；后台扫描进行中时轮询进度。
import { effect } from '@preact/signals';
import { client, getSessionEpoch } from '../../core/api.js';
import { route } from '../../core/router.js';
import { applyServerState, patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { invalidateSignals } from '../signals/actions.js';

// 公共扫描是 fetching / sifting / translating；成员私人写卡（含首轮代付）是 reading / ranking / writing。
export const RUNNING_STAGES = ['fetching', 'sifting', 'translating', 'reading', 'ranking', 'writing'];
const POLL_MS = 2500;

export async function refreshState() {
  const epoch = getSessionEpoch();
  const before = slices.server.peek();
  try {
    const state = await client.getState();
    if (epoch === getSessionEpoch() && before === slices.server.peek()) applyServerState(state);
  } catch (err) {
    if (epoch === getSessionEpoch()) toast(err.message);
  }
}

export async function runNow() {
  if (slices.shell.peek().runningNow) return;
  const epoch = getSessionEpoch();
  patch('shell', { runningNow: true });
  try {
    const out = await client.runPipeline();
    if (epoch !== getSessionEpoch()) return;
    applyServerState(out);
    invalidateSignals();
    // 站长手动跑而公共快照没好时，后端只跑私人部分并给出说明（ADR-0016）。
    toast(out?.notice || '今日扫描完成');
  } catch (err) {
    if (epoch === getSessionEpoch()) toast(err.message);
  } finally {
    if (epoch === getSessionEpoch()) patch('shell', { runningNow: false });
  }
}

/**
 * 后端说正在扫描或写卡时，每 2.5 秒取一次最新 state，直到结束（或退出登录、state 被清空）。
 * 本页刚发起写卡（runningNow）时也轮询：写卡请求要几十秒才返回，进度靠轮询推进；
 * 刷新或另开的标签页没有 runningNow，靠 run.stage 接上同一份进度，写完自动换成卡。
 */
export function startRunPolling() {
  return effect(() => {
    const { authenticated } = slices.session.value;
    const stage = slices.server.value.run?.stage;
    const runningHere = slices.shell.value.runningNow;
    if (!authenticated || (!runningHere && !RUNNING_STAGES.includes(stage))) return;
    // 会话或服务端快照变化后，连已经发出的轮询也必须作废。
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const state = await client.getState();
        if (stale) return;
        if (applyServerState(state) && route.peek() === 'signals') invalidateSignals();
      } catch { /* 下次 state 变化再说 */ }
    }, POLL_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  });
}
