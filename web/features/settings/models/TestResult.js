import { cx, html } from '../../../core/html.js';

/** 连通性测试结果：总结论 + 每项工作一行。 */
export function TestResult({ result }) {
  if (!result) return null;
  return html`
    <div class=${cx('state-banner', 'model-test-result', !result.ok && 'warn')} role="status">
      <div>
        <div><strong>${result.ok ? `测试通过（${result.ms || 0} 毫秒）` : '测试没通过'}</strong></div>
        ${(result.checks || []).map((ck, i) => html`
          <div key=${i} class="model-test-line">${ck.purpose}（${ck.model}）：${ck.ok ? '通过' : (ck.error || '失败')}</div>
        `)}
        ${result.error ? html`<div class="model-test-line">${result.error}</div>` : null}
      </div>
    </div>
  `;
}
