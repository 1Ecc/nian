import { cx, html } from '../../../core/html.js';
import { formatAt } from '../../../core/format.js';
import { Button } from '../../../ui/Button.js';
import { EmptyState } from '../../../ui/EmptyState.js';
import { Menu } from '../../../ui/Menu.js';
import { activateConnection, deleteConnection, openWizard, testSavedConnection } from '../actions.js';
import { connectionSummary } from '../model-draft.js';
import { UndoRow } from '../UndoRow.js';
import { TestResult } from './TestResult.js';

function lastTestLine(test) {
  if (!test) return '';
  const when = test.at ? `${formatAt(test.at)} ` : '';
  return `${when}测试${test.ok ? '通过' : `没通过：${test.error || '原因未知'}`}`;
}

function ConnectionRow({ conn, active, cfg, devices, testing, testResult }) {
  const items = [
    { id: 'test', label: testing ? '测试中…' : '测试', disabled: testing, onSelect: () => testSavedConnection(conn.id) },
    { id: 'edit', label: '编辑', onSelect: () => openWizard(conn.id) },
    active
      ? { id: 'pause', label: '暂停', onSelect: () => activateConnection(null) }
      : { id: 'use', label: '使用这条', onSelect: () => activateConnection(conn.id) },
    { id: 'delete', label: active ? '删除（先暂停才能删）' : '删除', danger: !active, disabled: active, onSelect: () => deleteConnection(conn.id) },
  ];
  const testLine = lastTestLine(conn.test);
  return html`
    <li class=${cx('conn-row', active && 'is-active')}>
      <span class="conn-dot" aria-hidden="true"></span>
      <div class="conn-main">
        <div class="conn-name-line">
          <strong class="conn-name">${conn.name || conn.providerId}</strong>
          ${active ? html`<span class="conn-state">使用中</span>` : null}
        </div>
        <div class="conn-meta">${connectionSummary(conn, cfg, devices)}</div>
        ${testLine && !testResult ? html`<div class=${cx('conn-meta', 'conn-test', conn.test?.ok === false && 'is-bad')}>${testLine}</div>` : null}
        <${TestResult} result=${testResult} />
      </div>
      <${Menu} label=${`「${conn.name}」的操作`} items=${items} />
    </li>
  `;
}

/** 已连接列表：使用中的那条带强调色竖条和实心圆点，操作收在行尾菜单。 */
export function ConnectionList({ settings }) {
  const { modelConfig: cfg, modelConfigLoading, modelDevices = [], testingConnId, connTestResults, pendingRemovals } = settings;
  const conns = cfg?.connections || [];
  const activeId = cfg?.activeConnectionId || null;
  let body;
  if (modelConfigLoading && !cfg) body = html`<p class="settings-empty">正在读取模型连接…</p>`;
  else if (!conns.length) {
    body = html`
      <${EmptyState} kind="no-model" title="还没有连接模型"
        body="小念靠模型读信号、写卡片。可以填你自己的 API Key，也可以用电脑上已登录的 Claude / ChatGPT 订阅。"
        actions=${html`<${Button} variant="primary" size="sm" onClick=${() => openWizard()}>添加第一条连接</${Button}>`} />
    `;
  } else {
    body = html`
      <ul class="conn-list" aria-label="已连接的模型">
        ${conns.map((c) => {
          const key = `conn:${c.id}`;
          if (pendingRemovals?.[key]) return html`<${UndoRow} key=${key} pendingKey=${key} label=${pendingRemovals[key]} />`;
          return html`
            <${ConnectionRow} key=${c.id} conn=${c} cfg=${cfg} devices=${modelDevices} active=${c.id === activeId}
              testing=${testingConnId === c.id} testResult=${connTestResults?.[c.id]} />
          `;
        })}
      </ul>
    `;
  }
  return html`
    <section class="settings-section" aria-labelledby="conn-list-title">
      <div class="settings-section-head">
        <h3 class="settings-h" id="conn-list-title">已连接</h3>
        ${conns.length ? html`<${Button} size="sm" variant="primary" onClick=${() => openWizard()}>+ 添加连接</${Button}>` : null}
      </div>
      ${conns.length && !activeId ? html`
        <p class="state-banner warn" role="status">现在没有在用的连接，小念暂停调用模型。在某条连接的「⋯」菜单里点「使用这条」即可恢复。</p>
      ` : null}
      ${body}
    </section>
  `;
}
