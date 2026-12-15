import { describeEmptyState } from '../../core/empty-state.js';
import { html } from '../../core/html.js';
import { canScanManually } from '../../core/permissions.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { EmptyState } from '../../ui/EmptyState.js';
import { openSettings } from '../settings/actions.js';
import { refreshState, runNow } from './run.js';

/**
 * 按「还没跑 / 正在跑 / 跑失败 / 确实没有」四种原因给出说明和下一步（UX-03）。
 * onSignalTab：「看看被略过的条目」这类要切信号标签的动作由信号页自己处理。
 */
export function RunEmptyState({ scope, onSignalTab }) {
  const server = slices.server.value;
  const { runningNow } = slices.shell.value;
  const { kind, title, body, actions } = describeEmptyState(server, { runningNow, canScan: canScanManually() }, { scope });
  const buttons = actions.map((a) => {
    if (a.action === 'link') return html`<a key=${a.label} class="btn sm" href=${a.href}>${a.label}</a>`;
    const click = {
      'refresh-state': refreshState,
      'run-now': runNow,
      'open-settings-tab': () => openSettings(a.tab),
      'signal-tab': () => onSignalTab?.(a.tab),
    }[a.action];
    return html`
      <${Button} key=${a.label} size="sm" variant=${a.primary ? 'primary' : undefined}
        busy=${a.action === 'run-now' && runningNow} busyLabel="扫描中…" onClick=${click}>${a.label}</${Button}>
    `;
  });
  return html`<${EmptyState} kind=${kind} title=${title} body=${body} actions=${buttons} />`;
}
