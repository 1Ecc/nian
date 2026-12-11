// 信号源健康的人话文案（纯函数，组件和测试共用）。

/** 距现在多久，粗到小时/天即可。 */
export function agoText(iso, now = Date.now()) {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 2) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} 小时前`;
  return `${Math.round(h / 24)} 天前`;
}

/** 把抓取报错翻成用户看得懂的一句话；认不出就原样截短。 */
export function plainReason(message) {
  const m = String(message || '');
  if (/timeout|timed out|超时|aborted/i.test(m)) return '超时';
  if (/\b403\b/.test(m)) return '对方拒绝访问（403）';
  if (/\b404\b/.test(m)) return '地址不存在（404）';
  if (/\b429\b/.test(m)) return '请求太频繁（429）';
  if (/\b5\d\d\b/.test(m)) return '对方服务出错';
  if (/ENOTFOUND|EAI_AGAIN|找不到/.test(m)) return '找不到这个网站';
  if (/ECONNREFUSED|ECONNRESET|fetch failed|连接失败/i.test(m)) return '连不上对方';
  return m.length > 40 ? `${m.slice(0, 39)}…` : m || '原因不明';
}

/** 一行状态：{ tone: 'off' | 'ok' | 'warn', text, failing }。 */
export function sourceHealth(src, now = Date.now()) {
  if (!src.on) return { tone: 'off', text: '已停用', failing: false };
  const failures = src.consecutiveFailures || (src.error ? 1 : 0);
  if (failures > 0) {
    const head = failures > 1 ? `连续 ${failures} 次没取到` : '上次没取到';
    return { tone: 'warn', text: `${head} · 最近一次：${plainReason(src.error)}`, failing: true };
  }
  const ago = agoText(src.lastSuccessAt, now);
  return { tone: 'ok', text: ago ? `正常 · ${ago}更新` : '正常 · 还没抓过', failing: false };
}

/** 导入结果的一句话汇总。 */
export function importSummary(r) {
  const parts = [r.requested ? `提交了 ${r.added} 个申请` : `新增 ${r.added} 个`];
  if (r.skipped) parts.push(`${r.skipped} 个已有，跳过`);
  if (r.invalid?.length) parts.push(`${r.invalid.length} 个没能导入`);
  if (r.overLimit) parts.push(`超出单次上限的 ${r.overLimit} 个没处理`);
  return `导入完成：${parts.join('，')}`;
}
