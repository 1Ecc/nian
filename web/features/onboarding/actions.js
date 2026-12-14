// 首次建档：三步表单（方向 → 边界 → 写卡时间）和「只差投入时间」的补全页。读写 slices.onboarding。
import { COPY } from '../../copy.js';
import { client } from '../../core/api.js';
import { canScanManually } from '../../core/permissions.js';
import { applyServerState, patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';

const cur = () => slices.onboarding.peek();
const set = (partial) => patch('onboarding', partial);
const touch = (partial) => set({ ...partial, touched: true });

const joinTexts = (list) => (list || []).map((x) => x.text).join('；');
// 「无」「没有」「暂无」这类占位词不是条目，不记。
const PLACEHOLDER = /^(无|没有|暂无|没|无限制|不知道|none|n\/a|-|—)$/i;
const splitItems = (txt) => String(txt || '').split(/[；;\n]+/)
  .map((s) => s.trim().replace(/[。.!！]+$/, '')).filter((s) => s && !PLACEHOLDER.test(s)).map((text) => ({ text }));

/** 已有方向、只缺投入时间：不再从第 1 步重来，只问这一件事。 */
export function resumesAtHours(server) {
  const missing = server.profileMissing || [];
  return missing.includes('hours') && !missing.includes('direction');
}

/** 表单当前值：用户填过的优先，其余按后端已有的档案给默认值。 */
export function onboardingValues(server, ob = cur()) {
  const cond = server.me?.conditions || {};
  const lit = (server.me?.dimensions || []).filter((d) => d.lit).map((d) => d.id).slice(0, 3);
  const hrs = Number(cond.invest?.hoursPerWeek);
  return {
    dims: ob.dims ?? (lit.length ? lit : ['interest', 'career']),
    note: ob.note || '',
    hours: ob.hours ?? (Number.isFinite(hrs) && hrs >= 1 ? hrs : 8),
    budget: ob.budget ?? cond.invest?.budgetPerMonth ?? 300,
    haveText: ob.haveText ?? joinTexts(cond.have),
    wontText: ob.wontText ?? joinTexts(cond.wont),
    limitsText: ob.limitsText ?? joinTexts(cond.limits),
    dailyTime: ob.dailyTime || server.settings?.dailyTime || '06:30',
  };
}

export function toggleDim(id) {
  const dims = onboardingValues(slices.server.peek()).dims;
  touch({ dims: dims.includes(id) ? dims.filter((x) => x !== id) : [...dims, id].slice(0, 3) });
}

export const setNote = (note) => touch({ note });
export const goStep = (step) => touch({ step });

/** 第 2 步：记下边界，进第 3 步。 */
export function saveBounds({ hours, budget, haveText, wontText, limitsText }) {
  touch({
    hours: Math.max(1, Number(hours) || 8),
    budget: Math.max(0, Number(budget) || 0),
    haveText: String(haveText || '').trim(),
    wontText: String(wontText || '').trim(),
    limitsText: String(limitsText || '').trim(),
    step: 3,
  });
}

/** 建档完成后顺手跑一次今天的扫描（连上模型、且能手动扫描才跑），不阻塞进入今日。 */
function kickFirstRun() {
  if (!slices.server.peek().llm?.live || !canScanManually()) return;
  client.runPipeline().then(applyServerState).catch(() => {});
}

/** 第 3 步：写入方向、条件、档案和写卡时间。 */
export async function finish(dailyTime) {
  if (cur().submitting) return;
  const server = slices.server.peek();
  const v = onboardingValues(server, { ...cur(), dailyTime });
  set({ submitting: true, dailyTime });
  const note = v.note.trim();
  try {
    // 一句话只记一次：写进第一个选中的方向；其余选中的方向只表示关注，不复制同一句话。
    const [firstDim = 'interest'] = v.dims;
    const existing = (server.me?.dimensions || []).find((d) => d.id === firstDim);
    const meta = COPY.dimensions.find((d) => d.id === firstDim);
    if (!(existing?.lit && !note)) {
      await client.putDimension(firstDim, {
        about: existing?.about || note || `想在「${meta?.name || firstDim}」方向找找机会`,
        summary: existing?.summary || (note ? note.slice(0, 36) : (meta?.name || firstDim)),
        goals: existing?.goals?.length ? existing.goals : (note ? [note.slice(0, 48)] : []),
      });
    }
    const have = splitItems(v.haveText);
    const wont = splitItems(v.wontText);
    const limits = splitItems(v.limitsText);
    await client.putConditions({
      invest: { hoursPerWeek: Number(v.hours), budgetPerMonth: Number(v.budget) },
      ...(have.length ? { have } : {}),
      ...(wont.length ? { wont } : {}),
      ...(limits.length ? { limits } : {}),
    });
    let next = await client.putProfile({ hours: Number(v.hours), budget: Number(v.budget), confirmed: true });
    next = await client.putSettings({ autoDaily: true, dailyTime }).catch(() => next);
    applyServerState(next);
    toast('建档完成，欢迎来到小念');
    kickFirstRun();
  } catch (err) {
    toast(err.message);
  } finally {
    set({ submitting: false });
  }
}

/** 补全页：只写投入时间。 */
export async function submitHoursOnly(hoursInput) {
  if (cur().submitting) return;
  const hours = Math.max(1, Number(hoursInput) || 8);
  set({ hours, submitting: true });
  try {
    const server = slices.server.peek();
    const budget = server.me?.conditions?.invest?.budgetPerMonth ?? server.profile?.budget ?? 0;
    await client.putConditions({ invest: { hoursPerWeek: hours, budgetPerMonth: Number(budget) } });
    applyServerState(await client.putProfile({ hours, confirmed: true }));
    toast('好了，欢迎来到小念');
    kickFirstRun();
  } catch (err) {
    toast(err.message);
  } finally {
    set({ submitting: false });
  }
}
