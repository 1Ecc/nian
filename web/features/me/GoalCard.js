// 右侧面板里的一件事（ADR-0019）：全部直接在卡上改——点标题改字，点「卡在 / 怎么算成 / 给谁 / 在等」改那一栏，
// 「先看看 / 想推进」「到哪一步」点一下就换。只对这件事生效的规则跟着它；小念自己想的找法默认收起。
import { useEffect, useRef, useState } from 'preact/hooks';
import { cx, html } from '../../core/html.js';
import { Button } from '../../ui/Button.js';
import { Menu } from '../../ui/Menu.js';
import { Svg } from '../../ui/Svg.js';
import { MODES, SOURCE, STAGES, dayText, goalStatus, modeOf, waitingUnclear } from '../memory/model.js';
import { completeGoal, forgetItem, pauseGoal, removeLens, reopenGoal, resumeGoal, retireItem } from '../memory/actions.js';
import { Seg } from '../memory/Seg.js';
import { addGoal, chatOnGoal, dropFact, moveGoal, patchGoal } from './actions.js';
import { ICON, InlineInput, StrengthToggle, useFactList } from './MeSections.js';
import { DIRS, dimName, primaryDir, scopedFacts } from './portrait.js';

const PROGRESS_KIND = { trial: '在试', wait: '在等', result: '试过', ledger: '试过', decision: '拍板', pass: '反馈' };
const SCOPED_LABEL = { card: '手里的牌', resource: '资源', background: '背景', stage_limit: '限制' };

/** 一件事上可以就地改的几栏。ask：空着也露出来，因为小念挑卡要用。 */
const FIELDS = [
  { key: 'blocker', label: '卡在', placeholder: '比如：联系不到第一位前台', ask: true },
  { key: 'success', label: '怎么算成', placeholder: '比如：有 3 位前台愿意试用一周', ask: true },
  { key: 'audience', label: '给谁', placeholder: '比如：小诊所前台', max: 60 },
];

function Field({ intent, f, open, onOpen, onClose, editable }) {
  const value = intent[f.key] || '';
  if (open) {
    return html`<dd><${InlineInput} initial=${value} placeholder=${f.placeholder} max=${f.max || 120}
      onSave=${(v) => { onClose(); patchGoal(intent.id, { [f.key]: v || null }); }} onCancel=${onClose} /></dd>`;
  }
  return html`<dd><button type="button" class=${cx('me-gc-v', !value && 'is-empty')} disabled=${!editable} onClick=${onOpen}>${value || '还没说 · 补一句'}</button></dd>`;
}

/** 到哪一步：四个阶段，点已选的那个就清掉（还没定）。 */
function StagePick({ intent, editable }) {
  return html`
    <span class="me-stages" role="group" aria-label="到哪一步了">
      ${STAGES.map((s) => {
        const on = intent.stage === s;
        return html`<button key=${s} type="button" class=${cx(on && 'is-on')} aria-pressed=${on ? 'true' : 'false'} disabled=${!editable}
          onClick=${() => patchGoal(intent.id, { stage: on ? null : s, ...(s === '在等' || on ? {} : { waitingFor: null }) })}>${s}</button>`;
      })}
    </span>
  `;
}

/** 只对这件事生效的规则与资源：跟着这件事走，暂停它就一起停。没有时整块不显示，只在卡底留一个「+ 只对这件事的规矩」。 */
function ScopedFacts({ memory, intent, editable, adding, onAdded }) {
  const list = scopedFacts(memory, intent.id);
  const ed = useFactList(`scope:${intent.id}`, { kind: 'bottom_line', intentId: intent.id });
  if (!list.length && !adding) return null;
  return html`
    <div class="me-gc-scope">
      <span class="me-gc-k">只对这件事</span>
      ${list.map((x) => html`
        <div key=${x.id} class="me-gc-rule">
          ${x.kind === 'bottom_line' || x.kind === 'preference'
            ? html`<${StrengthToggle} fact=${x} editable=${editable} />`
            : html`<span class="me-str is-tag">${SCOPED_LABEL[x.kind] || ''}</span>`}
          ${ed.editing === x.id
            ? html`<${InlineInput} initial=${x.text} placeholder="写什么" onSave=${(v) => ed.save(x, v)} onCancel=${() => ed.setEditing(null)} />`
            : html`<button type="button" class="me-wl-t" disabled=${!editable} onClick=${() => ed.setEditing(x.id)} aria-label=${`改「${x.text}」`}>${x.text}</button>`}
          ${editable && ed.editing !== x.id ? html`<button type="button" class="me-x" aria-label=${`删掉「${x.text}」`} onClick=${() => dropFact(x.id)}><${Svg} paths=${ICON.x} stroke=${2} /></button>` : null}
        </div>`)}
      ${adding ? html`<div class="me-gc-rule"><span class="me-str is-never">绝不</span><${InlineInput} placeholder="比如：这件事不用录音"
        onSave=${(v) => { onAdded(); return ed.save(null, v); }} onCancel=${onAdded} /></div>` : null}
    </div>
  `;
}

export function GoalCard({ intent, memory, focused, field, editable, canChat }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(field || null);
  const [moving, setMoving] = useState(false);
  const [ruleAdding, setRuleAdding] = useState(false);
  useEffect(() => { if (focused) ref.current?.scrollIntoView?.({ block: 'center' }); }, [focused]);
  useEffect(() => { if (field) setOpen(field); }, [field]);
  const mode = modeOf(intent);
  const resting = intent.state === 'paused' || intent.completed;
  const isFirst = Number(intent.priority) === 1;
  const lenses = (intent.lenses || []).filter((l) => !l.removed && (l.weight ?? 1) >= 0.25);
  const pr = intent.progress;
  const unclear = waitingUnclear(intent);
  const here = primaryDir(intent);

  if (resting) {
    const status = goalStatus(intent);
    return html`
      <article ref=${ref} class=${cx('me-gc', 'is-resting', focused && 'is-focus')}>
        <div class="me-gc-top">
          <h4 class="me-gc-t">${intent.text}</h4>
          <span class=${cx('mem-stage', `is-${status.id}`)}>${status.label}</span>
        </div>
        ${pr?.text ? html`<p class="me-gc-progress">${pr.text}<small>${dayText(pr.day)}</small></p>` : null}
        <div class="me-gc-acts">
          <span class="mem-hint">${intent.completed ? '小念不再为它找新卡，经历都留着。' : '小念先不为它找卡。'}</span>
          ${editable ? html`<${Button} size="sm" onClick=${() => (intent.completed ? reopenGoal(intent.id) : resumeGoal(intent.id))}>${intent.completed ? '重新开始' : '接着盯'}</${Button}>` : null}
        </div>
      </article>
    `;
  }

  const menu = [
    ...(canChat ? [{ id: 'chat', label: '和小念聊聊这件事', onSelect: () => chatOnGoal(intent.id) }] : []),
    { id: 'move', label: '换个方向', onSelect: () => setMoving(true) },
    { id: 'pause', label: '先放一放', onSelect: () => pauseGoal(intent.id) },
    { id: 'done', label: '做成了', onSelect: () => completeGoal(intent.id) },
    { id: 'retire', label: '收起（可在修改记录里撤销）', onSelect: () => retireItem('intents', intent.id) },
    { id: 'forget', label: '彻底忘掉', danger: true, onSelect: () => forgetItem('intents', intent.id, intent.text) },
  ];

  return html`
    <article ref=${ref} class=${cx('me-gc', isFirst && 'is-first', mode === 'watch' && 'is-watch', focused && 'is-focus')} aria-label=${intent.text}>
      <div class="me-gc-top">
        ${isFirst ? html`<span class="mem-seal" title="你说这件优先">优先</span>` : null}
        ${open === 'text'
          ? html`<${InlineInput} initial=${intent.text} placeholder="想让小念盯的事" max=${120} class="me-gc-tin"
              onSave=${(v) => { setOpen(null); if (v) patchGoal(intent.id, { text: v }); }} onCancel=${() => setOpen(null)} />`
          : html`<h4 class="me-gc-t"><button type="button" class="mem-inline" disabled=${!editable} title="点一下就地改" onClick=${() => setOpen('text')}>${intent.text}</button></h4>`}
        ${editable ? html`<${Menu} label=${`「${intent.text}」的更多操作`} items=${menu} />` : null}
      </div>

      <div class="me-gc-line">
        <${Seg} label="意愿" value=${mode} options=${MODES} size="sm" disabled=${!editable}
          onChange=${(m) => m !== mode && patchGoal(intent.id, { mode: m, ...(m === 'watch' ? { priority: 0 } : {}) }, m === 'watch' ? '改成先看看了：有相关变化就告诉你' : '改成想推进了：小念会找能往前走一步的')} />
        ${mode === 'pursue' ? html`<${StagePick} intent=${intent} editable=${editable} />` : html`<span class="mem-hint">留意相关变化，不挤掉正在推进的事。</span>`}
      </div>

      ${moving ? html`
        <div class="me-gc-move" role="group" aria-label="挪到哪个方向">
          <span class="me-gc-k">挪到</span>
          ${DIRS.filter((d) => d.id !== here).map((d) => html`<button key=${d.id} type="button" class="me-chip" onClick=${() => { setMoving(false); moveGoal(intent.id, d.id); }}>${d.name}</button>`)}
          <button type="button" class="me-link" onClick=${() => setMoving(false)}>算了</button>
        </div>` : null}

      <dl class="me-gc-rows">
        ${pr?.text ? html`<dt>最近进展</dt><dd class="me-gc-progress">${pr.text}<small>${[PROGRESS_KIND[pr.kind], dayText(pr.day)].filter(Boolean).join(' · ')}</small> <a class="me-link" href="#/follow">去跟进看看</a></dd>` : null}
        ${mode === 'pursue' ? FIELDS.filter((f) => f.ask || intent[f.key] || open === f.key).map((f) => html`
          <dt key=${`t-${f.key}`}>${f.label}</dt>
          <${Field} key=${f.key} intent=${intent} f=${f} open=${open === f.key} editable=${editable} onOpen=${() => setOpen(f.key)} onClose=${() => setOpen(null)} />`) : null}
        ${intent.stage === '在等' || (mode === 'watch' && (intent.waitingFor || open === 'waitingFor')) ? html`
          <dt>${mode === 'watch' ? '只在' : '在等'}</dt>
          ${open === 'waitingFor'
            ? html`<dd><${InlineInput} initial=${intent.waitingFor || ''} placeholder="比如：普通笔记本能免费离线转写" max=${120}
                onSave=${(v) => { setOpen(null); patchGoal(intent.id, { waitingFor: v || null, ...(mode === 'watch' ? { stage: v ? '在等' : null } : {}) }); }} onCancel=${() => setOpen(null)} /></dd>`
            : html`<dd><button type="button" class=${cx('me-gc-v', unclear && 'is-warn')} disabled=${!editable} onClick=${() => setOpen('waitingFor')}>${intent.waitingFor || '还没说等什么，这件还没开始盯 · 补上'}</button></dd>`}` : null}
      </dl>

      <div class="me-gc-more">
        ${mode === 'pursue' && !intent.audience && open !== 'audience' && editable ? html`<button type="button" class="me-link" onClick=${() => setOpen('audience')}>+ 给谁</button>` : null}
        ${mode === 'watch' && !intent.waitingFor && open !== 'waitingFor' && editable ? html`<button type="button" class="me-link" onClick=${() => setOpen('waitingFor')}>+ 只在什么条件下提醒</button>` : null}
        ${mode === 'pursue' && editable ? html`<button type="button" class="me-link" aria-pressed=${isFirst ? 'true' : 'false'}
          onClick=${() => patchGoal(intent.id, { priority: isFirst ? 0 : 1 }, isFirst ? '取消优先了' : '这件放到最前面了，小念先替它找')}>${isFirst ? '取消优先' : '这件优先'}</button>` : null}
        ${editable && !ruleAdding ? html`<button type="button" class="me-link" onClick=${() => setRuleAdding(true)}>+ 只对这件事的规矩</button>` : null}
      </div>

      <${ScopedFacts} memory=${memory} intent=${intent} editable=${editable} adding=${ruleAdding} onAdded=${() => setRuleAdding(false)} />

      ${lenses.length ? html`
        <details class="mem-how">
          <summary>小念会怎么找 · ${lenses.length} 个角度</summary>
          <p>这些是小念自己想的找法，不算你说过的话。不准的点 × 删掉。</p>
          <div class="mem-lenses">
            ${lenses.map((l) => html`
              <span key=${l.text} class="mem-lens">${l.text}${editable ? html`<button type="button" aria-label=${`不再按「${l.text}」找`} onClick=${() => removeLens(intent.id, l.text)}>×</button>` : null}</span>`)}
          </div>
        </details>` : null}
      ${intent.sourceType && intent.sourceType !== 'said' && SOURCE[intent.sourceType] ? html`<p class="me-gc-src">来自：${SOURCE[intent.sourceType]}</p>` : null}
    </article>
  `;
}

/** 在一个方向里写一件新的：一句话 + 先看看 / 想推进。dirId 为 null 时可以顺手选个方向。 */
export function GoalAdd({ dirId, sample, onCancel }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('watch');
  const [dir, setDir] = useState(dirId || null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) { input.current?.focus(); return; }
    setBusy(true);
    const ok = await addGoal({ text: text.trim(), mode, dirId: dir });
    setBusy(false);
    if (ok) setText('');
  };
  return html`
    <form class="me-gc is-add" onSubmit=${submit} aria-label=${dirId ? `在「${dimName(dirId)}」里写一件` : '写一件想让小念盯的事'}>
      <label class="me-gc-k" for="me-goal-add">${dirId ? `在「${dimName(dirId)}」里，想让小念盯什么？` : '想让小念盯什么？'}</label>
      <input id="me-goal-add" ref=${input} class="me-edit-in" value=${text} maxlength="120" autocomplete="off"
        placeholder=${sample || '比如：帮我留意一人做动画的流程'} onInput=${(e) => setText(e.currentTarget.value)} />
      ${!dirId ? html`
        <div class="me-gc-move" role="group" aria-label="放进哪个方向（可不选）">
          <span class="me-gc-k">放进</span>
          ${DIRS.map((d) => html`<button key=${d.id} type="button" class=${cx('me-chip', dir === d.id && 'is-on')} aria-pressed=${dir === d.id ? 'true' : 'false'} onClick=${() => setDir(dir === d.id ? null : d.id)}>${d.name}</button>`)}
        </div>` : null}
      <div class="me-gc-line">
        <${Seg} label="意愿" value=${mode} options=${MODES} onChange=${setMode} size="sm" />
        <span class="mem-hint">${MODES.find((m) => m.id === mode)?.hint}</span>
      </div>
      <div class="me-edit-acts">
        ${onCancel ? html`<${Button} size="sm" variant="ghost" onClick=${onCancel}>算了</${Button}>` : null}
        <${Button} type="submit" size="sm" variant="primary" busy=${busy}>记下</${Button}>
      </div>
    </form>
  `;
}
