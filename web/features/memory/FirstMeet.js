// 首次认识（ADR-0018）：新账号走一次，代替旧的三步表单。
// ① 和小念说一句最近在忙什么，小念最多追问两句，整理成草稿逐条确认（新账号由平台付费，之后用自己的模型）；
// ② 用今天几条真实变化凭直觉点「有类似的告诉我 / 不想看」（不花 token）；③ 每周时间、预算和写卡时间，同时看到第一张「小念眼里的你」。
// 没有死路：没模型、没想法、没整理出草稿、聊天失败或取消时，都能自己写一句（选「先看看」或「想推进」）、跳过这步或先逛信号。
// 投入不预选：每周时间大于 0 才能写卡，预算不填就是「还不确定」。
import { useEffect, useState } from 'preact/hooks';
import { client } from '../../core/api.js';
import { cx, html } from '../../core/html.js';
import { applyServerState, patch, slices } from '../../core/store.js';
import { toast } from '../../core/toast.js';
import { Button } from '../../ui/Button.js';
import { openSettings } from '../settings/actions.js';
import { addIntent, mergeMe, cancelChat, closeChat, commitChat, leaveChat, openChat, resumeOpenDialog } from './actions.js';
import { ChatLog, ConnectGuide, DraftReview, SayBox } from './MemoryChat.js';
import { Seg } from './Seg.js';
import { MODES, activeIntents, chatState, memoryOf, modeOf, parseInvestInput } from './model.js';

const cur = () => slices.memory.peek().first;
const setFirst = (partial) => patch('memory', { first: { ...cur(), ...partial } });

const HOURS = [3, 5, 8, 12, 20];
const BUDGETS = [
  { v: 0, label: '只用免费的' },
  { v: 100, label: '100 元' },
  { v: 300, label: '300 元' },
  { v: 1000, label: '1000 元' },
  { v: null, label: '还没想好' },
];

/** 还没想好时的出路：跳过这步看真实例子，或者先逛信号。 */
function Later({ children }) {
  return html`
    <div class="fm-later">
      <span>还没想好也没关系：</span>
      ${children}
      <button type="button" class="me-link" onClick=${async () => {
        if (slices.memory.peek().chat?.id) await cancelChat();
        setFirst({ step: 'calib' });
      }}>先跳过，看几条真实变化</button>
      <a class="me-link" href="#/signals">先逛逛信号</a>
    </div>
  `;
}

/** 自己写一句：不接模型、没整理出东西、聊天失败或取消时都走这里。 */
function ManualOne({ canChat, note }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('pursue');
  const [saving, setSaving] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSaving(true);
    const ok = await addIntent({ text: text.trim(), mode });
    setSaving(false);
    if (ok) setFirst({ step: 'calib', manual: false });
  };
  const backToChat = () => {
    setFirst({ manual: false });
    openChat({ scene: 'first' });
  };
  return html`
    <form class="ob-form fm-manual" onSubmit=${save}>
      ${note ? html`<p class="fm-note" role="status">${note}</p>` : null}
      <p class="ob-text">一句话说说最近最在琢磨的事。小念只记这一句，不会替你补别的。${canChat ? '' : '接上自己的模型后，可以随时和小念聊、让它帮你整理。'}</p>
      <input class="input" value=${text} required maxlength="120" aria-label="最近在琢磨的事" placeholder="比如：我是产品经理，最近想做个医疗产品" onInput=${(e) => setText(e.currentTarget.value)} />
      <div class="fm-manual-row">
        <${Seg} label="意愿" value=${mode} options=${MODES} onChange=${setMode} />
        <span class="mem-hint">${MODES.find((m) => m.id === mode)?.hint}</span>
      </div>
      <div class="ob-foot">
        ${canChat
          ? html`<button type="button" class="me-link" onClick=${backToChat}>还是和小念聊</button>`
          : html`<button type="button" class="me-link" onClick=${() => openSettings('models')}>先接模型</button>`}
        <${Button} type="submit" variant="primary" busy=${saving}>记下，下一步</${Button}>
      </div>
      <${Later} />
    </form>
  `;
}

function StepChat({ server }) {
  const { chat, busy, chatOpen, first } = slices.memory.value;
  const fm = server.firstMeet || {};
  const hasModel = Boolean(server.llm?.live);
  const canChat = hasModel || Boolean(fm.eligible);
  const memory = memoryOf(server);
  const intents = activeIntents(memory).filter(i => i.state !== 'paused' && !i.completed);
  const [started, setStarted] = useState(chatOpen || Boolean(chat));

  useEffect(() => {
    if (!canChat || first.manual || chatOpen || intents.length) return;
    setStarted(true);
    if (server.me?.openDialog?.sessionId) resumeOpenDialog();
    else openChat({ scene: 'first' });
  }, [canChat]);

  const st = chatState(chat);
  if (intents.length && !st.hasDraft && chat?.status !== 'committed') {
    return html`
      <div class="ob-form">
        <p class="ob-text">小念记下了：${intents.map((i) => `「${i.text}」${modeOf(i) === 'watch' ? '（先看看）' : ''}`).join('、')}。之后在「我」里随时可以改。</p>
        <div class="ob-foot"><span></span><${Button} variant="primary" onClick=${() => setFirst({ step: 'calib' })}>下一步</${Button}></div>
      </div>
    `;
  }

  if (!canChat && !st.hasDraft && chat?.status !== 'committed') return html`<${ManualOne} canChat=${false} />`;
  if (first.manual) return html`<${ManualOne} canChat=${true} />`;

  // 聊不下去了：没接上、被拦、收尾没出草稿、取消了。都换成自己写一句。
  const blocked = chat?.status === 'blocked';
  const ended = st.done && !st.hasDraft && chat?.status !== 'committed';
  const stalled = !busy && (blocked || ended || (started && !chatOpen && !chat));
  if (stalled) {
    const note = blocked ? '小念这会儿聊不了。' : ended ? '这次没整理出要记的。' : '这次没记下什么。';
    return html`<${ManualOne} canChat=${true} note=${`${note}自己写一句也行，或者先跳过。`} />`;
  }

  const onCommit = async (accept, edits) => {
    const ok = await commitChat(accept, edits);
    if (ok && !chat?.guide) {
      closeChat();
      setFirst({ step: 'calib' });
    }
  };
  const toManual = () => {
    if (chat?.id && st.open) cancelChat();
    setFirst({ manual: true });
  };
  return html`
    <div class="ob-form fm-chat">
      ${fm.platform && !hasModel ? html`<p class="fm-pay">这次认识由小念付费，约 3 分钟。别发密码、病历等私密资料。</p>` : null}
      <${ChatLog} chat=${chat} busy=${busy && !st.hasDraft} />
      ${st.hasDraft ? html`<${DraftReview} chat=${chat} busy=${busy} onCommit=${onCommit} commitLabel="就这样，下一步" />` : null}
      ${st.collected ? html`<p class="fm-note" role="status">已经整理了 ${st.collected} 条，聊完一起给你确认。</p>` : null}
      ${chat?.guide === 'connect_model' ? html`<${ConnectGuide} />` : null}
      ${chat?.status === 'committed' ? html`<div class="ob-foot"><span></span><${Button} variant="primary" onClick=${() => { closeChat(); setFirst({ step: 'calib' }); }}>下一步</${Button}></div>` : null}
      ${st.open && !st.hasDraft ? html`
        <${SayBox} disabled=${busy || !chat?.id} placeholder="想到什么说什么，比如：我是产品经理，最近想做个医疗产品" />
        ${st.userSaid ? html`<div class="ob-foot"><span class="faint">小念最多再问两句</span><${Button} size="sm" busy=${busy} onClick=${leaveChat}>先这样，整理一下</${Button}></div>` : null}
      ` : null}
      ${!st.hasDraft && chat?.status !== 'committed' ? html`<${Later}><button type="button" class="me-link" onClick=${toManual}>自己写一句</button></${Later}>` : null}
    </div>
  `;
}

function StepCalib() {
  const needsDirection = slices.server.value.profileMissing?.includes('direction');
  const goBack = () => setFirst({ step: 'chat', manual: true });
  const { calib, answers } = slices.memory.value.first;
  const [loading, setLoading] = useState(!calib);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (calib) return;
    client.getCalibration().then((res) => setFirst({ calib: res.items || res.shifts || [] })).catch(() => setFirst({ calib: [] })).finally(() => setLoading(false));
  }, []);
  const list = calib || [];
  const pick = (id, want) => setFirst({ answers: { ...answers, [id]: answers[id] === want ? undefined : want } });
  const watch = needsDirection && list.some(item => answers[item.shiftId] === true);
  const next = async () => {
    const out = Object.entries(answers).filter(([, want]) => typeof want === 'boolean').map(([shiftId, want]) => ({ shiftId, want }));
    setBusy(true);
    try {
      if (out.length) mergeMe(await client.sendCalibration(out, Boolean(watch)));
      if (needsDirection && !watch) goBack();
      else setFirst({ step: 'invest' });
    } catch (err) {
      if (watch) toast(err.message);
      else if (needsDirection) goBack();
      else setFirst({ step: 'invest' });
    } finally { setBusy(false); }
  };
  if (loading) return html`<p class="ob-text" role="status">正在拿今天的几条变化…</p>`;
  if (needsDirection && !list.length) return html`
    <div class="ob-form">
      <p class="ob-text">今天还没有可看的例子。留一句想关注的事，或者先逛逛信号。</p>
      <div class="ob-foot"><a class="me-link" href="#/signals">先逛逛信号</a>
        <${Button} variant="primary" onClick=${goBack}>自己写一句</${Button}></div>
    </div>`;
  if (!list.length) {
    return html`<div class="ob-form"><p class="ob-text">今天的公共信号还没整理好，这一步先跳过。</p>
      <div class="ob-foot"><button type="button" class="me-link" onClick=${() => setFirst({ step: 'chat' })}>上一步</button><${Button} variant="primary" onClick=${() => setFirst({ step: 'invest' })}>下一步</${Button}></div></div>`;
  }
  return html`
    <div class="ob-form">
      <p class="ob-text">今天真实的几条变化，凭直觉点。不花 token，小念会据此调整替你留意的方向。没想法的话，这就是最快的开头。</p>
      <div class="fm-sigs">
        ${list.map((s) => html`
          <div key=${s.shiftId} class="fm-sig">
            <span class="fm-sig-src">${s.source || ''}</span>
            <b>${s.title}</b>
            <div class="fm-sig-acts" role="group" aria-label=${s.title}>
              <button type="button" class=${cx(answers[s.shiftId] === true && 'is-yes')} aria-pressed=${answers[s.shiftId] === true ? 'true' : 'false'} onClick=${() => pick(s.shiftId, true)}>有类似的告诉我</button>
              <button type="button" class=${cx(answers[s.shiftId] === false && 'is-no')} aria-pressed=${answers[s.shiftId] === false ? 'true' : 'false'} onClick=${() => pick(s.shiftId, false)}>不想看</button>
            </div>
          </div>
        `)}
      </div>
      <div class="ob-foot">
        ${needsDirection ? html`<a class="me-link" href="#/signals">先逛逛信号</a>`
          : html`<button type="button" class="me-link" onClick=${() => setFirst({ step: 'invest' })}>跳过</button>`}
        <${Button} variant="primary" busy=${busy} onClick=${next}>${watch ? '记为关注，下一步' : needsDirection ? '自己写一句' : '下一步'}</${Button}>
      </div>
    </div>
  `;
}

/** 首次进来不预选：已经填过（每周时间大于 0）才带上原值。 */
export function investDefaults(first, invest) {
  const had = Number(invest?.hoursPerWeek) > 0;
  const hours = first.hours ?? (had ? Number(invest.hoursPerWeek) : null);
  const budget = first.budget !== undefined ? first.budget : invest?.budgetPerMonth != null ? Number(invest.budgetPerMonth) : undefined;
  return { hours, budget };
}

function StepInvest({ server }) {
  const f = slices.memory.value.first;
  const { hours, budget } = investDefaults(f, server.me?.conditions?.invest);
  const dailyTime = f.dailyTime || server.settings?.dailyTime || '06:30';
  const p = server.me?.portrait;
  const ready = hours > 0;
  const submit = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setFirst({ submitting: true });
    try {
      await client.putConditions({ invest: { hoursPerWeek: hours, budgetPerMonth: budget ?? null } });
      let next = await client.putProfile({ confirmed: true });
      let timeNote = '';
      next = await client.putSettings({ autoDaily: true, dailyTime }).catch((err) => {
        // 写卡时间没存上（例如早于公共整理时刻）不挡住进今日，但要说清楚，去设置里还能改。
        timeNote = `写卡时间没存上：${err.message}。可以在设置里再改。`;
        return next;
      });
      // 进今日前收起「认识一下」抽屉，不然遮罩会挡住今日页的所有点击。
      closeChat();
      applyServerState(next);
      toast(timeNote || '认识好了，欢迎来到小念');
    } catch (err) {
      toast(err.message);
    } finally {
      setFirst({ submitting: false });
    }
  };
  return html`
    <form class="ob-form" onSubmit=${submit}>
      ${p?.headline || p?.lines?.length ? html`
        <div class="mem-persona">
          <span class="mem-persona-tag">小念眼里的你 · 第一张</span>
          ${p.headline ? html`<h2>${p.headline}</h2>` : null}
          <p class="mem-persona-body">${(p.lines || []).map((l) => l.text).join('')}</p>
        </div>` : null}
      <div class="fm-pick" role="group" aria-labelledby="fm-hours-k">
        <span class="fm-pick-k" id="fm-hours-k">每周大概能腾出几小时<small>说个大概就行，写卡要用</small></span>
        <div class="mem-form-tags">${HOURS.map((h) => html`<button key=${h} type="button" class=${cx('mem-chip', hours === h && 'is-on')} aria-pressed=${hours === h ? 'true' : 'false'} onClick=${() => setFirst({ hours: hours === h ? null : h })}>${h} 小时</button>`)}
          <input class="input fm-num" type="number" min="0.5" max="80" step="0.5" value=${hours ?? ''} placeholder="其他" aria-label="自己填小时数"
            onInput=${(e) => setFirst({ hours: parseInvestInput(e.currentTarget.value, 80) })} /></div>
      </div>
      <div class="fm-pick" role="group" aria-labelledby="fm-budget-k">
        <span class="fm-pick-k" id="fm-budget-k">每月愿意为尝试花多少钱<small>可以不选</small></span>
        <div class="mem-form-tags">${BUDGETS.map((b) => {
          const on = budget === b.v;
          return html`<button key=${String(b.v)} type="button" class=${cx('mem-chip', on && 'is-on')} aria-pressed=${on ? 'true' : 'false'} onClick=${() => setFirst({ budget: on ? null : b.v })}>${b.label}</button>`;
        })}</div>
      </div>
      <div class="fm-pick">
        <label class="fm-pick-k" for="fm-daily">每天几点写好今天的卡</label>
        <input id="fm-daily" class="input ob-narrow-input" type="time" value=${dailyTime} onInput=${(e) => setFirst({ dailyTime: e.currentTarget.value })} />
        ${server.llm?.live ? null : html`<p class="mem-hint">到点自动写卡要用你自己的模型。${server.firstRound?.eligible && !server.firstRound?.used ? '新账号那一次免费写卡，进今日就能用。' : ''}</p>`}
      </div>
      <div class="ob-foot">
        <button type="button" class="me-link" onClick=${() => setFirst({ step: 'calib' })}>上一步</button>
        <${Button} type="submit" variant="primary" disabled=${!ready} busy=${f.submitting} busyLabel="正在保存…">好了，进入今日</${Button}>
      </div>
      ${!ready ? html`
        <div class="fm-later">
          <span>选好每周时间，小念才能开始写卡。还没想好？</span>
          <a class="me-link" href="#/signals">先逛逛信号，回来再填</a>
        </div>` : null}
    </form>
  `;
}

const STEPS = [
  { id: 'chat', label: '说说你', title: '最近在琢磨什么？' },
  { id: 'calib', label: '凭直觉点', title: '这几条，你想看吗？' },
  { id: 'invest', label: '时间与写卡', title: '最后，你的时间' },
];

export function FirstMeet() {
  const server = slices.server.value;
  const memory = memoryOf(server);
  const hasIntent = activeIntents(memory).some(i => i.state !== 'paused' && !i.completed);
  const mem = slices.memory.value;
  let step = mem.first.step || 'chat';
  // 已经有念头、只差投入时间的老账号：直接到最后一步。
  if (step === 'chat' && hasIntent && (server.profileMissing || []).includes('hours') && !mem.chatOpen) step = 'invest';
  const idx = STEPS.findIndex((s) => s.id === step);
  return html`
    <div class="today-page">
      <header class="today-head">
        <p class="today-eyebrow">首次认识 · 第 ${idx + 1} / ${STEPS.length} 步</p>
        <h1 class="today-lead">${STEPS[idx].title}</h1>
        <p class="today-sub">小念每天从 AI 圈的变化里，挑出最多 3 件跟你有关、值得拍板的事。先让它认识你。</p>
      </header>
      <ol class="fm-steps" aria-label="步骤">
        ${STEPS.map((s, i) => html`<li key=${s.id} class=${cx(i === idx && 'is-on', i < idx && 'is-done')} aria-current=${i === idx ? 'step' : undefined}>${s.label}</li>`)}
      </ol>
      <section class="ob-page" aria-label="首次认识">
        ${step === 'chat' ? html`<${StepChat} server=${server} />` : null}
        ${step === 'calib' ? html`<${StepCalib} />` : null}
        ${step === 'invest' ? html`<${StepInvest} server=${server} />` : null}
      </section>
    </div>
  `;
}
