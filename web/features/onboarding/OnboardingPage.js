import { useState } from 'preact/hooks';
import { COPY } from '../../copy.js';
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { Field } from '../../ui/Field.js';
import { Svg } from '../../ui/Svg.js';
import { FirstMeet } from '../memory/FirstMeet.js';
import { memoryOf } from '../memory/model.js';
import {
  finish, goStep, onboardingValues, resumesAtHours, saveBounds, setNote, submitHoursOnly, toggleDim,
} from './actions.js';

const STEP_TITLES = {
  1: '先选 1–3 个你最想推进的方向',
  2: '告诉小念你的现实边界',
  3: '每天几点写好今天的卡',
};

const dimName = (id) => COPY.dimensions.find((d) => d.id === id)?.name || id;

function StepDims({ values }) {
  return html`
    <p class="ob-text">不用一次填全。小念每天最多只交给你 3 个值得拍板的决定，方向越聚焦，第一批卡越准。</p>
    <div class="ob-dim-grid" role="group" aria-label="方向（最多 3 个）">
      ${COPY.dimensions.map((d) => {
        const picked = values.dims.includes(d.id);
        return html`
          <button key=${d.id} type="button" class=${cx('ob-dim-chip', picked && 'active')} aria-pressed=${picked ? 'true' : 'false'} onClick=${() => toggleDim(d.id)}>
            <${Svg} paths=${d.icon} class="ob-dim-icon" stroke=${1.65} />
            <span>${d.name}</span>
          </button>
        `;
      })}
    </div>
    <${Field} label="一句话说说最近最在琢磨的事（可选）">
      <input class="input" value=${values.note} placeholder="例如：想用下班时间做出第一个有人付费的 AI 小工具"
        onInput=${(e) => setNote(e.currentTarget.value)} />
    </${Field}>
    <div class="ob-foot">
      <span class="faint">已选 ${values.dims.length}/3 个方向</span>
      <${Button} variant="primary" disabled=${!values.dims.length} onClick=${() => goStep(2)}>下一步</${Button}>
    </div>
  `;
}

function StepBounds({ values }) {
  const [draft, setDraft] = useState(() => ({
    hours: values.hours, budget: values.budget, haveText: values.haveText, wontText: values.wontText, limitsText: values.limitsText,
  }));
  const bind = (key) => ({ value: draft[key], onInput: (e) => { const v = e.currentTarget.value; setDraft((d) => ({ ...d, [key]: v })); } });
  const onSubmit = (e) => {
    e.preventDefault();
    saveBounds(draft);
  };
  return html`
    <form class="ob-form" onSubmit=${onSubmit}>
      <div class="ob-pair">
        <${Field} label="每周能腾出几小时">
          <input class="input" type="number" min="1" max="80" step="0.5" required ...${bind('hours')} />
        </${Field}>
        <${Field} label="每月尝试预算（¥）">
          <input class="input" type="number" min="0" step="50" required ...${bind('budget')} />
        </${Field}>
      </div>
      <${Field} label="你手头已经有的筹码（分号隔开）">
        <input class="input" placeholder="例如：8 年产品经验；熟悉 Python / Claude Code" ...${bind('haveText')} />
      </${Field}>
      <${Field} label="明确不做的事（分号隔开）">
        <input class="input" placeholder="例如：纯信息差搬运；需要全职重运营" ...${bind('wontText')} />
      </${Field}>
      <${Field} label="现实节奏限制（可选，分号隔开）">
        <input class="input" placeholder="例如：工作日晚上时间碎片化，主要靠周末" ...${bind('limitsText')} />
      </${Field}>
      <div class="ob-foot">
        <${Button} variant="ghost" onClick=${() => goStep(1)}>上一步</${Button}>
        <${Button} type="submit" variant="primary">下一步</${Button}>
      </div>
    </form>
  `;
}

function StepPush({ values, busy }) {
  const publicAt = slices.server.value.settings?.publicAt || '06:00';
  const [dailyTime, setDailyTime] = useState(values.dailyTime < publicAt ? publicAt : values.dailyTime);
  const onSubmit = (e) => {
    e.preventDefault();
    finish(dailyTime);
  };
  return html`
    <form class="ob-form" onSubmit=${onSubmit}>
      <p class="ob-text">公共信号每天 ${publicAt} 统一整理好，小念再在你定的时间按你的情况写好今天的卡，打开就能看。以后可以在「设置 → 写卡时间」里改。</p>
      <${Field} label="写卡时间">
        <input class="input ob-narrow-input" type="time" required min=${publicAt} value=${dailyTime} onInput=${(e) => setDailyTime(e.currentTarget.value)} />
      </${Field}>
      <div class="ob-summary-box">
        <div><strong>已选方向：</strong>${values.dims.map(dimName).join('、')}</div>
        <div><strong>投入边界：</strong>每周约 ${Number(values.hours)} 小时 · 每月 ¥${Number(values.budget)} 以内</div>
        ${values.note ? html`<div><strong>补充说明：</strong>${values.note}</div>` : null}
      </div>
      <div class="ob-foot">
        <${Button} variant="ghost" disabled=${busy} onClick=${() => goStep(2)}>上一步</${Button}>
        <${Button} type="submit" variant="primary" busy=${busy} busyLabel="正在保存…">完成建档，进入今日</${Button}>
      </div>
    </form>
  `;
}

/** 已有方向、只缺投入时间时的补全页。 */
function HoursOnly({ server, values, busy }) {
  const [hours, setHours] = useState(values.hours);
  const goals = (server.profile?.goals || []).filter(Boolean);
  const onSubmit = (e) => {
    e.preventDefault();
    submitHoursOnly(hours);
  };
  return html`
    <div class="today-page">
      <header class="today-head">
        <p class="today-eyebrow">首次认识</p>
        <h1 class="today-lead">还差一步：每周大概能投入多少时间？</h1>
        <p class="today-sub">方向你已经定好了${goals.length ? `（${goals.slice(0, 2).join('、')}）` : ''}，知道你的时间，小念才能挑出做得动的事。</p>
      </header>
      <section class="ob-page" aria-label="补全建档">
        <form class="ob-form" onSubmit=${onSubmit}>
          <${Field} label="每周能腾出几小时">
            <input class="input ob-narrow-input" type="number" min="1" max="80" step="0.5" required value=${hours} onInput=${(e) => setHours(e.currentTarget.value)} />
          </${Field}>
          <div class="ob-foot">
            <span class="faint">之后随时可以在「我」里改</span>
            <${Button} type="submit" variant="primary" busy=${busy} busyLabel="正在保存…">好了，进入今日</${Button}>
          </div>
        </form>
      </section>
    </div>
  `;
}

/** 首次建档：没建档时代替今日页显示。 */
export function OnboardingPage() {
  const server = slices.server.value;
  // 记忆已就绪（ADR-0018）：走新的首次认识；旧数据退回三步表单。
  if (memoryOf(server)) return html`<${FirstMeet} />`;
  const ob = slices.onboarding.value;
  const values = onboardingValues(server, ob);
  if (!ob.touched && resumesAtHours(server)) return html`<${HoursOnly} server=${server} values=${values} busy=${ob.submitting} />`;
  const step = ob.step || 1;
  return html`
    <div class="today-page">
      <header class="today-head">
        <p class="today-eyebrow">首次认识 · 第 ${step} / 3 步</p>
        <h1 class="today-lead">${STEP_TITLES[step]}</h1>
        <p class="today-sub">${COPY.brand.slogan}</p>
      </header>
      <section class="ob-page" aria-label="首次建档">
        ${step === 1 ? html`<${StepDims} values=${values} />` : null}
        ${step === 2 ? html`<${StepBounds} values=${values} />` : null}
        ${step === 3 ? html`<${StepPush} values=${values} busy=${ob.submitting} />` : null}
      </section>
    </div>
  `;
}
