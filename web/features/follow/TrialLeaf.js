import { useRef, useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { normalizeSignals } from '../../core/cards.js';
import { formatAt, safeUrl } from '../../core/format.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import {
  addTrialNote, copyTrialLaunch, downloadTrialLaunch, openDue, setFace, settleTrial, shareTrialLaunch,
  toggleStep, trialLaunchContent,
} from './actions.js';
import { useBump, useSlidingInk } from './hooks.js';
import { RocketIcon } from './icons.js';
import { trialProgress } from './records.js';

/** 小标签：英文等宽小字在前、中文在后。英文只做装饰，读屏只念中文。 */
export const Label = ({ en, children }) => html`<em class="fl-en" aria-hidden="true">${en}</em>${children}`;

const FACES = [
  { id: 'prog', label: '进展' },
  { id: 'why', label: '当初为什么' },
  { id: 'launch', label: '开工指令' },
];
const FACE_IDS = FACES.map((f) => f.id);

function ExternalLink({ url, children }) {
  return safeUrl(url) !== '#'
    ? html`<a class="fl-ext" href=${safeUrl(url)} target="_blank" rel="noopener noreferrer">${children} ↗</a>`
    : html`<span>${children}</span>`;
}

/* ---------- 进展 ---------- */

function Steps({ trial, p }) {
  const countRef = useBump(p.done);
  const tick = (e, idx) => toggleStep(trial.id, idx, e.currentTarget.checked);
  return html`
    <section class="fl-sec" aria-label="步骤">
      <div class="fl-sec-h"><span><${Label} en="STEPS">一步一步来</${Label}></span><span ref=${countRef} class="fl-cnt tabular">${p.done} / ${p.total}</span></div>
      <div class="fl-steps">
        ${p.steps.map((s, idx) => html`
          <label key=${`${idx}-${s.t}`} class=${cx('fl-chk', s.done && 'is-done', idx === p.nextIndex && 'is-next')}>
            <input type="checkbox" checked=${Boolean(s.done)} onChange=${(e) => tick(e, idx)} />
            <span class="fl-box" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
            <span class="fl-chk-t">${s.t}</span>
          </label>
        `)}
      </div>
    </section>
  `;
}

function Rules({ trial }) {
  return html`
    <dl class="fl-rules">
      <div class="is-pass"><dt><${Label} en="PASS">算成立</${Label}></dt><dd>${trial.pass || '—'}</dd></div>
      <div class="is-stop"><dt><${Label} en="STOP">止损线</${Label}></dt><dd>${trial.stop || '—'}</dd></div>
    </dl>
  `;
}

function NoteLog({ trial }) {
  const notes = trial.notes || [];
  const first = useRef(notes.length);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const fresh = Math.max(0, notes.length - first.current);
  const shown = all ? notes : notes.slice(0, Math.max(3, fresh));
  const submit = async (e) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    if (await addTrialNote(trial.id, value)) setText('');
    setBusy(false);
  };
  return html`
    <section class="fl-sec" aria-label="随手记">
      <div class="fl-sec-h"><span><${Label} en="LOG">随手记</${Label}></span><span>${notes.length ? `${notes.length} 笔` : ''}</span></div>
      ${notes.length ? html`
        <ol class="fl-log">
          ${shown.map((n, i) => html`
            <li key=${n.id || `${n.at}-${n.text}`} class=${cx(n.kind === 'blocker' && 'is-blocker', i < fresh && 'is-new')}>
              <time class="tabular">${formatAt(n.at)}</time>
              <span>${n.kind === 'blocker' ? html`<span class="fl-flag">卡点</span>` : null}${n.text}</span>
            </li>
          `)}
        </ol>
        ${notes.length > shown.length ? html`<button type="button" class="fl-more" onClick=${() => setAll(true)}>展开更早 ${notes.length - shown.length} 笔</button>` : null}
      ` : null}
      <form class="fl-note-form" onSubmit=${submit}>
        <input class="fl-note-in" aria-label="随手记一句" placeholder="记一句进展或卡点，回车记下" value=${text}
          onInput=${(e) => setText(e.currentTarget.value)} disabled=${busy} />
      </form>
    </section>
  `;
}

function ProgFace({ trial, p }) {
  if (p.due) {
    const last = trial.notes?.[0];
    return html`
      <dl class="fl-recap">
        <div><dt>做完的步骤</dt><dd class="tabular">${p.done}<small> / ${p.total}</small></dd></div>
        <div><dt>记了</dt><dd class="tabular">${(trial.notes || []).length}<small> 笔</small></dd></div>
        <div><dt>投入</dt><dd class="tabular">${trial.weeklyHours || 0}<small> h/周</small></dd></div>
      </dl>
      <dl class="fl-rules">
        <div class="is-pass"><dt><${Label} en="PASS">当初说好的算成立</${Label}></dt><dd>${trial.pass || '—'}</dd></div>
        <div><dt><${Label} en="LAST">最近一笔</${Label}></dt><dd>${last ? `${formatAt(last.at)} · ${last.text}` : '还没记过'}</dd></div>
      </dl>
      <${Steps} trial=${trial} p=${p} />
    `;
  }
  return html`
    <${Steps} trial=${trial} p=${p} />
    <${Rules} trial=${trial} />
    <${NoteLog} trial=${trial} />
  `;
}

/* ---------- 当初为什么：今日卡上那些信息原样搬过来 ---------- */

export function CardWhy({ card, pass, decided = 'try' }) {
  const sigs = normalizeSignals(card.signals);
  const recipe = card.recipe;
  return html`
    ${card.hook ? html`<div class="fl-hook"><span>因为</span><p>${card.hook}</p></div>` : null}
    <dl class="fl-metrics">
      <div class="fl-metric"><dt><${Label} en="COST">要投入</${Label}></dt><dd class="fl-metric-v">${card.cost || '—'}</dd></div>
      <div class="fl-metric"><dt><${Label} en="PASS">怎么算成</${Label}></dt><dd class="fl-metric-s">${pass || card.test?.pass || '—'}</dd></div>
      ${card.suggest ? html`
        <div class="fl-metric is-advice"><dt><${Label} en="ADVICE">它的建议</${Label}></dt>
          <dd class="fl-metric-v">${COPY.decisionLabel[card.suggest] || card.suggest}</dd>
          ${card.suggestWhy ? html`<dd class="fl-metric-s">${card.suggestWhy}</dd>` : null}
        </div>
      ` : html`
        <div class="fl-metric is-advice"><dt><${Label} en="DECIDED">你拍的板</${Label}></dt>
          <dd class="fl-metric-v">${COPY.decisionLabel[decided]}</dd>
        </div>
      `}
    </dl>
    ${card.yours ? html`<section class="fl-sec"><div class="fl-sec-h"><span><${Label} en="YOURS">你的版本</${Label}></span></div><p class="fl-para">${card.yours}</p></section>` : null}
    ${card.shift || sigs.length ? html`
      <section class="fl-sec">
        <div class="fl-sec-h"><span><${Label} en="SHIFT">发生了什么</${Label}></span>${card.day ? html`<span>${formatAt(card.day)} 那天看到的</span>` : null}</div>
        ${card.shift ? html`<p class="fl-para">${card.shift}</p>` : null}
        ${sigs.length ? html`
          <ul class="fl-sigs">
            ${sigs.map((s) => html`<li key=${s.title}><span class="fl-src">${s.src}</span><${ExternalLink} url=${s.url}>${s.title}</${ExternalLink}>${s.when ? html`<time>${s.when}</time>` : null}</li>`)}
          </ul>
        ` : null}
      </section>
    ` : null}
    ${card.fit?.length || card.against?.length ? html`
      <div class="fl-debate">
        ${card.fit?.length ? html`<section class="is-pro"><h4><${Label} en="FIT">为什么是你</${Label}></h4><ul>${card.fit.map((x) => html`<li key=${x}>${x}</li>`)}</ul></section>` : null}
        ${card.against?.length ? html`<section class="is-con"><h4><${Label} en="AGAINST">反方意见</${Label}></h4><ul>${card.against.map((x) => html`<li key=${x}>${x}</li>`)}</ul></section>` : null}
      </div>
    ` : null}
    ${card.cheaper || recipe ? html`
      <details class="fl-fold">
        <summary>更省的做法 · 原作者是怎么做的</summary>
        ${card.cheaper ? html`<p class="fl-para"><strong>更省的做法：</strong>${card.cheaper}</p>` : null}
        ${recipe?.tools?.length ? html`<ul class="fl-tools">${recipe.tools.map((t) => html`<li key=${t.name}><strong>${t.name}</strong> — ${t.role}</li>`)}</ul>` : null}
        ${recipe?.effort || recipe?.cost ? html`<p class="fl-faint">投入与花费：${recipe.effort || '—'} · ${recipe.cost || '—'}</p>` : null}
        ${recipe?.references?.length ? html`<p class="fl-faint">参考：${recipe.references.map((r, i) => html`<span key=${r.url || r.title}>${i ? ' · ' : ''}<${ExternalLink} url=${r.url}>${r.title || r.url}</${ExternalLink}></span>`)}</p>` : null}
      </details>
    ` : null}
  `;
}

function WhyFace({ trial }) {
  const snap = slices.follow.value.snaps[`trial:${trial.id}`];
  if (!snap || snap.loading) return html`<p class="fl-faint">正在翻出当初那张卡…</p>`;
  if (!snap.data) return html`<p class="fl-faint">这件事是你自己记下的，没有关联当初的推荐卡。</p>`;
  return html`<${CardWhy} card=${snap.data} pass=${trial.pass} />`;
}

/* ---------- 开工指令 ---------- */

function LaunchFace({ trial }) {
  const exp = slices.follow.value.exports[trial.id];
  slices.server.value; // 步骤勾选后重算
  const { filename, markdown } = trialLaunchContent(trial.id);
  return html`
    <p class="fl-faint">${exp?.loading ? '正在生成最新的开工指令…' : '交给 Claude Code、Codex 或任何 AI 工具，照着这份清单开工；已勾掉的步骤会标成已完成。'}</p>
    <pre class="fl-md">${markdown}</pre>
    <div class="fl-md-acts">
      <${Button} size="sm" variant="primary" onClick=${() => copyTrialLaunch(trial.id)}>一键复制指令</${Button}>
      <${Button} size="sm" onClick=${() => downloadTrialLaunch(trial.id)}>下载 ${filename}</${Button}>
      <${Button} size="sm" variant="ghost" onClick=${() => shareTrialLaunch(trial.id)}>分享长图</${Button}>
    </div>
  `;
}

/* ---------- 一页 ---------- */

function FaceTabs({ trial, face, onPick }) {
  const ref = useSlidingInk(face);
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = FACE_IDS[(FACE_IDS.indexOf(face) + step + FACE_IDS.length) % FACE_IDS.length];
    onPick(next);
    e.currentTarget.querySelector(`[data-face="${next}"]`)?.focus();
  };
  return html`
    <div ref=${ref} class="fl-faces" role="tablist" aria-label=${`《${trial.title}》的三面`} onKeyDown=${onKeyDown}>
      ${FACES.map((f) => html`
        <button key=${f.id} type="button" role="tab" class=${cx('fl-face', f.id === face && 'is-on')} data-face=${f.id}
          id=${`leaf-${trial.id}-tab-${f.id}`} aria-controls=${`leaf-${trial.id}-body`}
          aria-selected=${f.id === face ? 'true' : 'false'} tabindex=${f.id === face ? 0 : -1}
          onClick=${() => onPick(f.id)}>${f.label}</button>
      `)}
      <i class="fl-ink" aria-hidden="true"></i>
    </div>
  `;
}

function Foot({ trial, p, onLaunch }) {
  if (p.due) {
    return html`
      <span class="fl-foot-k">对照「算成立」，这件事——</span><span class="fl-sp"></span>
      <div class="fl-verdict">
        <${Button} size="sm" variant="primary" onClick=${() => openDue(trial.id)}>成了</${Button}>
        <${Button} size="sm" onClick=${() => settleTrial(trial.id, 'extend')}>再试几天</${Button}>
        <${Button} size="sm" onClick=${() => settleTrial(trial.id, 'stop')}>停掉</${Button}>
      </div>
    `;
  }
  const ready = p.total > 0 && p.done === p.total;
  return html`
    <${Button} size="sm" variant="ghost" class="fl-launch-btn" onClick=${onLaunch}><${RocketIcon} /><span>开工指令</span></${Button}>
    <span class="fl-sp"></span>
    ${ready ? html`<span class="fl-ready-tip">步骤都做完了 →</span>` : html`<span class="fl-foot-k">${p.daysText}</span>`}
    <${Button} size="sm" onClick=${() => settleTrial(trial.id, 'stop')}>停掉</${Button}>
    <${Button} size="sm" variant=${ready ? 'primary' : undefined} class="fl-win-btn" onClick=${() => openDue(trial.id)}>成了</${Button}>
  `;
}

/**
 * 在试的一件事：一张带活页孔的纸。三面（进展 / 当初为什么 / 开工指令）在页内切换，
 * 勾步骤、记一笔只改这一页上变了的地方。
 */
export function TrialLeaf({ trial, no, flash }) {
  const p = trialProgress(trial);
  const face = slices.follow.value.faces[trial.id] || 'prog';
  const [dir, setDir] = useState('');
  const leafRef = useRef(null);
  const pick = (next) => {
    if (next === face) return;
    setDir(FACE_IDS.indexOf(next) > FACE_IDS.indexOf(face) ? 'in-next' : 'in-prev');
    setFace(trial.id, next);
  };
  const toLaunch = () => {
    pick('launch');
    leafRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const ready = !p.due && p.total > 0 && p.done === p.total;
  return html`
    <article ref=${leafRef} id=${`leaf-${trial.id}`} class=${cx('fl-leaf', p.due && 'is-due', ready && 'is-ready', flash && 'is-flash')} aria-label=${trial.title}>
      ${p.due ? html`<span class="fl-ribbon" aria-hidden="true"></span>` : null}
      <span class="fl-seal" aria-hidden="true">试</span>
      <div class="fl-leaf-top">
        ${p.due
          ? html`<span class="fl-due-k">试满 ${trial.total} 天 · 该验收了</span>`
          : html`<span class="fl-no">No.<b>${String(no).padStart(2, '0')}</b></span>`}
        ${trial.goal ? html`<span class="fl-goal">${trial.goal}${trial.tier === 'blueprint' ? ' · 已定稿' : ''}</span>` : null}
        ${p.due ? null : html`<span class="fl-days tabular">第 ${trial.day} / ${trial.total} 天</span>`}
      </div>
      <h2 class="fl-leaf-title">${trial.title}</h2>
      <${FaceTabs} trial=${trial} face=${face} onPick=${pick} />
      <div key=${face} id=${`leaf-${trial.id}-body`} role="tabpanel" aria-labelledby=${`leaf-${trial.id}-tab-${face}`} class=${cx('fl-leaf-body', dir)}>
        ${face === 'why' ? html`<${WhyFace} trial=${trial} />` : face === 'launch' ? html`<${LaunchFace} trial=${trial} />` : html`<${ProgFace} trial=${trial} p=${p} />`}
      </div>
      <div class="fl-leaf-foot"><${Foot} trial=${trial} p=${p} onLaunch=${toLaunch} /></div>
    </article>
  `;
}
