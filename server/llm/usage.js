import { dayOf, shiftDay } from '../util.js';
import { PROVIDERS } from './providers.js';

function priceFor(call) {
  const matches = PROVIDERS.filter(p => (!call.provider || p.id === call.provider) && Object.hasOwn(p.modelInfo, call.model));
  // 老调用没有记服务商。同名模型在不同平台费率不同时无法可靠估价。
  const amounts = matches.map(p => {
    const price = p.modelInfo[call.model];
    const read = call.cache_read || 0;
    const write = call.cache_write || 0;
    if (price.inputCostPerM == null || price.outputCostPerM == null ||
        (read && price.cacheReadCostPerM == null) || (write && price.cacheWriteCostPerM == null)) return null;
    // OpenAI 的 prompt_tokens 包含缓存，Anthropic 的 input_tokens 只含普通输入。
    const input = Math.max(0, (call.input || 0) - (p.protocol === 'anthropic' ? 0 : read + write));
    return (input * price.inputCostPerM + (call.output || 0) * price.outputCostPerM
      + read * (price.cacheReadCostPerM || 0) + write * (price.cacheWriteCostPerM || 0)) / 1e6;
  });
  return amounts.length && amounts.every(cost => cost === amounts[0]) ? amounts[0] : null;
}

export function modelUsage(db, today, tz) {
  const days = Array.from({ length: 7 }, (_, i) => ({ day: shiftDay(today, i - 6), calls: 0, cost: 0 }));
  const lookup = new Map(days.map(d => [d.day, d]));
  // day 是管线的业务日期；跨午夜和补跑的调用按实际发生时间归属。
  const calls = db.all(`SELECT day, created_at, provider, model, input, output, cache_read, cache_write
    FROM llm_calls WHERE user_id=$user AND scope IS NOT 'public' AND scope IS NOT 'first-round' AND scope IS NOT 'budget' AND
    ((created_at>=? AND created_at<?) OR (created_at IS NULL AND day BETWEEN ? AND ?))`,
  shiftDay(days[0].day, -1), shiftDay(today, 2), days[0].day, today);
  let partial = false;
  for (const call of calls) {
    const bucket = lookup.get(call.created_at ? dayOf(new Date(call.created_at), tz) : call.day);
    if (!bucket) continue;
    bucket.calls++;
    const cost = priceFor(call);
    if (cost == null) partial = true;
    else bucket.cost += cost;
  }
  return { days, calls: days.reduce((n, d) => n + d.calls, 0), cost: days.reduce((n, d) => n + d.cost, 0), partial };
}
