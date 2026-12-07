import { useState } from 'preact/hooks';
import { formatAt, safeUrl } from '../../core/format.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Dialog } from '../../ui/Dialog.js';
import {
  addTrialNote, addWaitCondition, closeDetail, dropWait, openLaunch, openShare,
  removeWaitCondition, reopenLedger, settleTrial, toggleStep,
} from './actions.js';
import { CardSnapshot } from './CardSnapshot.js';
import { RocketIcon } from './icons.js';
import { buildFollowRecords, trialProgress } from './records.js';

/* ---------- 在试 ---------- */

function NoteTimeline({ notes }) {
  if (!notes.length) return html`<p class="dialog-empty">还没有记录，随手记一句进展或卡点。</p>`;
  const [latest, ...older] = notes;
  const row = (n) => html`
    <li key=${`${n.at}-${n.text}`} class=${`timeline-row${n.kind === 'blocker' ? ' is-blocker' : ''}`}>
      <span class="timeline-at tabular">${formatAt(n.at)}</span>
      <span class="timeline-text">${n.kind === 'blocker' ? html`<span class="timeline-flag">卡点</span>` : null}${n.text}</span>
    </li>
  `;
  return html`
    <ol class="timeline" aria-label="进展记录">${row(latest)}</ol>
    ${older.length ? html`
      <details class="timeline-more">
        <summary>展开更早 ${older.length} 条</summary>
        <ol class="timeline">${older.map(row)}</ol>
      </details>
    ` : null}
  `;
}

function NoteForm({ trialId }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    if (await addTrialNote(trialId, value)) setText('');
    setBusy(false);
  };
  return html`
    <form class="inline-form" onSubmit=${submit}>
      <input class="input" aria-label="随手记一句" placeholder="随手记一句进展或卡点（回车记入）" required
        value=${text} onInput=${(e) => setText(e.currentTarget.value)} />
      <${Button} type="submit" size="sm" busy=${busy}>记一笔</${Button}>
    </form>
  `;
}

function TrialBody({ trial }) {
  const p = trialProgress(trial);
  const tick = async (e, idx) => {
    const box = e.currentTarget;
    if (!(await toggleStep(trial.id, idx, box.checked))) box.checked = !box.checked;
  };
  return html`
    <p class="dialog-sub">${trial.goal || '在试'} · 第 ${trial.day}/${trial.total} 天 · ${trial.weeklyHours}h/周${trial.tier === 'blueprint' ? ' · 已定稿' : ''}</p>
    <section class="dialog-sec" aria-label="阶段节点">
      <div class="detail-k"><strong>阶段节点</strong><span class="faint tabular">已完成 ${p.done}/${p.total} 步</span></div>
      <progress class="trial-bar" max=${p.total || 1} value=${p.done} aria-label="完成进度"></progress>
      <div class="chk-list">
        ${p.steps.map((s, idx) => html`
          <label key=${`${idx}-${s.t}`} class=${`chk-item${s.done ? ' done' : ''}`}>
            <input type="checkbox" checked=${Boolean(s.done)} onChange=${(e) => tick(e, idx)} />
            <span>${s.t}</span>
          </label>
        `)}
      </div>
      <div class="trial-lines">
        <div><strong>算成立：</strong>${trial.pass}</div>
        <div class="muted"><strong>止损线：</strong>${trial.stop}</div>
      </div>
    </section>
    <section class="dialog-sec" aria-label="进展记录">
      <div class="detail-k"><strong>进展记录</strong><span class="faint tabular">${(trial.notes || []).length} 条</span></div>
      <${NoteTimeline} notes=${trial.notes || []} />
      <${NoteForm} trialId=${trial.id} />
    </section>
    <div class="dialog-actions">
      <${Button} size="sm" class="launch-btn" onClick=${() => openLaunch('trial', trial.id)}><${RocketIcon} /><span>开工指令</span></${Button}>
      <${Button} size="sm" variant="primary" onClick=${() => settleTrial(trial.id, 'go')}>成了</${Button}>
      <${Button} size="sm" onClick=${() => settleTrial(trial.id, 'extend')}>再试几天</${Button}>
      <${Button} size="sm" variant="ghost" onClick=${() => settleTrial(trial.id, 'stop')}>停掉</${Button}>
    </div>
  `;
}

/* ---------- 在等 ---------- */

function ConditionColumn({ waitId, group, label, items, empty, mark }) {
  return html`
    <div class="cond-col">
      <div class="faint dialog-sub">${label}（${items.length}）</div>
      ${items.length ? items.map((text, i) => html`
        <div key=${`${i}-${text}`} class=${`cond-chip ${group === 'ready' ? 'ready' : 'missing'}`}>
          <span>${mark} ${text}</span>
          <button type="button" class="cond-rm" aria-label=${`删除：${text}`} onClick=${() => removeWaitCondition(waitId, group, i)}>×</button>
        </div>
      `) : html`<div class="dialog-empty">${empty}</div>`}
    </div>
  `;
}

function ConditionForm({ waitId }) {
  const [group, setGroup] = useState('missing');
  const [text, setText] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const value = text.trim();
    if (value && (await addWaitCondition(waitId, group, value))) setText('');
  };
  return html`
    <form class="inline-form" onSubmit=${submit}>
      <select class="input inline-select" aria-label="条件类型" value=${group} onChange=${(e) => setGroup(e.currentTarget.value)}>
        <option value="missing">还在等</option>
        <option value="ready">已就绪</option>
      </select>
      <input class="input" aria-label="补一条条件或进度" placeholder="补一条条件或进度…" required value=${text} onInput=${(e) => setText(e.currentTarget.value)} />
      <${Button} type="submit" size="sm">加上</${Button}>
    </form>
  `;
}

function WaitBody({ wait }) {
  return html`
    <p class="dialog-sub">${wait.origin === 'wish' ? '我种下的' : '来自今日'} · 已等 ${wait.sinceDays} 天 · ${wait.lastChecked ? `上次扫 ${formatAt(wait.lastChecked)}` : '待扫描'}</p>
    <section class="dialog-sec" aria-label="还在等的条件">
      <div class="detail-k"><strong>还在等的条件</strong></div>
      <p class="muted">触发时机：${wait.waitFor}</p>
      <div class="cond-edit-grid">
        <${ConditionColumn} waitId=${wait.id} group="ready" label="已就绪" items=${wait.readyItems || []} empty="暂无已就绪条件" mark="✓" />
        <${ConditionColumn} waitId=${wait.id} group="missing" label="还在等" items=${wait.missingItems || []} empty="暂无待补条件" mark="◌" />
      </div>
      <${ConditionForm} waitId=${wait.id} />
      <div class="detail-foot">
        <span class="dialog-sub">每天筛选时若发现条件齐备，会自动叫醒回「今日」。</span>
        <${Button} size="sm" variant="ghost" onClick=${() => dropWait(wait.id)}>放掉不养了</${Button}>
      </div>
    </section>
  `;
}

/* ---------- 战绩 ---------- */

function LedgerBody({ rec, work, raw }) {
  return html`
    <p class="dialog-sub">${rec.statusLabel} · ${rec.date}</p>
    <section class="dialog-sec" aria-label="结果与复盘">
      <div class="detail-k"><strong>结果与复盘</strong></div>
      <p class="muted">${rec.detail}</p>
      <div class="dialog-actions">
        ${rec.kind === 'win' && work ? html`<${Button} size="sm" variant="primary" onClick=${() => openShare('work', work.ledgerId)}>生成作品长图</${Button}>` : null}
        ${rec.canReopen ? html`<${Button} size="sm" variant="primary" onClick=${() => reopenLedger(rec.id)}>捡回来，放入在试</${Button}>` : null}
        ${raw.evidenceUrl ? html`<a class="btn sm" href=${safeUrl(raw.evidenceUrl)} target="_blank" rel="noopener noreferrer">查看依据 ↗</a>` : null}
      </div>
    </section>
  `;
}

/** 按详情种类从实时数据里取条目；服务端读到的详情只用来补原卡上下文。 */
function resolve(server, detail) {
  const f = server.follow || {};
  const loaded = detail.data?.item;
  if (detail.kind === 'trial') {
    const trial = (f.trials || []).find((t) => t.id === detail.id) || loaded;
    return trial ? { title: trial.title, body: html`<${TrialBody} trial=${trial} />` } : null;
  }
  if (detail.kind === 'wait') {
    const wait = (f.waits || []).find((w) => w.id === detail.id) || loaded;
    return wait ? { title: wait.title, body: html`<${WaitBody} wait=${wait} />` } : null;
  }
  const rec = buildFollowRecords(server).find((r) => r.id === detail.id);
  const raw = rec?.raw || loaded;
  if (!raw) return null;
  const work = (f.works || []).find((w) => w.ledgerId === detail.id || w.cardId === raw.cardId);
  const view = rec || {
    id: raw.id, kind: work ? 'win' : 'pass', statusLabel: raw.tag || (work ? '成了' : '已记录'),
    date: formatAt(raw.date || raw.day) || raw.date || '', detail: work?.impact || raw.impact || raw.outcome || raw.tag || '',
    canReopen: Boolean(raw.canReopen && !raw.reopened),
  };
  return { title: raw.title, body: html`<${LedgerBody} rec=${view} work=${work} raw=${raw} />` };
}

export function DetailDialog() {
  const server = slices.server.value;
  const { detail } = slices.follow.value;
  const model = detail ? resolve(server, detail) : null;
  const snapshot = detail?.data?.cardSnapshot || null;
  return html`
    <${Dialog} open=${Boolean(model)} onClose=${closeDetail} title=${model?.title || ''} titleId="follow-detail-title" class="follow-detail-dialog">
      <div class="ui-dialog-body">
        ${model?.body}
        ${detail?.loading
          ? html`<p class="dialog-sub">正在读取原卡上下文…</p>`
          : snapshot
            ? html`<${CardSnapshot} snapshot=${snapshot} />`
            : html`<p class="dialog-sub">这条由你主动记下，没有关联原始推荐卡。</p>`}
      </div>
    </${Dialog}>
  `;
}
