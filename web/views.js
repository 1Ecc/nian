import { BADGE_ICONS, COPY } from './copy.js';

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function safeUrl(url) {
  const raw = String(url || '').trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  return '#';
}

export function toEpochMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    if (/^\d+$/.test(val.trim())) return Number(val.trim());
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function formatAt(val) {
  if (!val) return '';
  const raw = String(val).trim();
  if (!raw) return '';
  if (/^(今天|昨天|前天|刚刚)/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw.slice(5);
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `今天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

export function cardDecision(card) {
  if (!card?.decision) return null;
  if (typeof card.decision === 'string') return card.decision;
  return card.decision.v || null;
}

export function cardReason(card) {
  if (card?.reason) return card.reason;
  if (card?.decision && typeof card.decision === 'object') return card.decision.reason || '';
  return '';
}

export function normalizeSignals(signals) {
  return (signals || []).map((s) => ({
    src: s?.src || s?.from || '来源',
    title: s?.title || s?.text || '',
    when: s?.when || formatAt(s?.at),
    url: s?.url || '',
  })).filter((s) => s.title);
}

export function computeEnergySummary(state) {
  const active = (state.follow?.trials || []).filter((t) => !t.result);
  const usedHours = +(active.reduce((sum, t) => sum + (Number(t.weeklyHours) || 0), 0)).toFixed(1);
  const maxSlots = state.follow?.slots?.maxSlots || 1;
  const budget = state.me?.conditions?.invest?.hoursPerWeek ?? state.follow?.slots?.weeklyBudgetHours ?? 6;
  return {
    maxSlots,
    usedSlots: active.length,
    isFull: active.length >= maxSlots,
    budget,
    usedHours,
    remainingHours: Math.max(0, +(budget - usedHours).toFixed(1)),
  };
}

export function getDueTrials(state) {
  const fromToday = (state.today?.dueTrials || []).map((d) => ({
    id: d.id,
    title: d.title,
    goal: d.goal || '',
    day: d.day,
    total: d.total,
    pass: d.pass || '',
    stop: d.stop || '',
  }));
  const seen = new Set(fromToday.map((d) => d.id));
  const fromTrials = (state.follow?.trials || [])
    .filter((t) => !t.result && (t.due || t.day >= t.total) && !seen.has(t.id))
    .map((t) => ({
      id: t.id,
      title: t.title,
      goal: t.goal || '',
      day: t.day,
      total: t.total,
      pass: t.pass || '',
      stop: t.stop || '',
    }));
  return [...fromToday, ...fromTrials];
}

export function getRefineCapsules(card) {
  const hours = Number(card?.weeklyHours) || 0;
  const firstLabel = hours > 0 && hours <= 4 ? '压到 1 小时最小验证' : '砍到周末 4 小时';
  return [
    { key: 'cut_4h', label: firstLabel },
    { key: 'shift_angle', label: '换个切口' },
    { key: 'critique', label: '泼泼冷水' },
    { key: 'retool', label: '按我手头的工具重配' },
  ];
}

export function formatDuration(ms) {
  const sec = Math.max(12, Math.round((Number.isFinite(ms) ? ms : 30000) / 1000));
  if (sec < 60) return `${sec} 秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m} 分 ${s} 秒`;
}

function formatTodayDate(dayStr) {
  if (!dayStr) return '';
  const d = new Date(`${dayStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dayStr;
  const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${weekDays[d.getDay()]}`;
}

export function getTodayDeck(state) {
  const rawCards = Array.isArray(state.today?.cards) ? state.today.cards : [];
  const order = { awaken: 0, main: 1, wild: 2 };
  const ordered = rawCards
    .map((card, idx) => ({ card, idx }))
    .sort((a, b) => (order[a.card.slot || 'main'] ?? 1) - (order[b.card.slot || 'main'] ?? 1) || a.idx - b.idx)
    .map((x) => x.card);

  const awakenCards = ordered.filter((c) => c.slot === 'awaken');
  const mainCards = ordered.filter((c) => (c.slot || 'main') === 'main');
  const wildCards = ordered.filter((c) => c.slot === 'wild');
  const coreCards = [...awakenCards, ...mainCards];
  const coreAllDecided = coreCards.length > 0 && coreCards.every((c) => Boolean(cardDecision(c)));
  const wildUnlocked = wildCards.length > 0 && (coreAllDecided || Boolean(state.ui?.wildForceOpen));

  const slides = coreCards.map((c) => ({ type: 'card', card: c }));
  if (wildUnlocked) {
    wildCards.forEach((c) => slides.push({ type: 'card', card: c }));
  }
  if (coreAllDecided) {
    slides.push({ type: 'closing' });
  }

  return { ordered, awakenCards, mainCards, wildCards, coreCards, coreAllDecided, wildUnlocked, slides };
}

function cardMetaLabel(card) {
  if (card.slot === 'awaken') {
    const days = card.waitedDays || card.fromWait?.sinceDays || 1;
    return `你等了 ${days} 天的事有动静了`;
  }
  if (card.slot === 'wild') return '多给你一张，不算数';
  return card.goal || '';
}

function afterDecisionText(card) {
  const dec = cardDecision(card);
  if (dec === 'try') return `已放进跟进，${card.test?.days || 7} 天后来问你结果。`;
  if (dec === 'wait') {
    if (card.slot === 'awaken') return '好，继续替你盯着，有新动静再叫你。';
    return `等到“${card.waitFor || '条件更成熟'}”再叫你。`;
  }
  return '一个月后告诉你后来怎样了。';
}

function renderHowHeDidIt(recipe) {
  if (!recipe) return '';
  return `
    <div class="today-recipe">
      ${(recipe.tools || []).length ? `
        <ul class="today-recipe-tools">
          ${recipe.tools.map((t) => `
            <li><strong>${esc(t.name)}</strong><span class="faint"> — </span><span>${esc(t.role)}</span></li>
          `).join('')}
        </ul>
      ` : ''}
      ${(recipe.effort || recipe.cost) ? `
        <div class="today-recipe-meta">
          <span>投入与花费：${esc(recipe.effort || '—')} · ${esc(recipe.cost || '—')}</span>
        </div>
      ` : ''}
      ${recipe.references?.length ? `
        <div class="today-recipe-refs">
          参考：${recipe.references.map((r) => `<a class="today-sig-link" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.title || r.url)} ↗</a>`).join(' · ')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderDeckCard(card, state, deck, ui) {
  const dec = cardDecision(card);
  const reason = cardReason(card);
  const isFixed = card.tier === 'blueprint';
  const session = ui.refineSessions?.[card.id];
  const patch = session?.draftPatch || card.draftPatch;
  const effectiveYours = card.blueprint?.coreBet || patch?.yours || card.yours;
  const effectiveCost = patch?.cost || card.cost;
  const effectiveSteps = card.blueprint?.steps || patch?.test?.steps || card.test?.steps || [];
  const effectivePass = card.blueprint?.passLine || patch?.test?.pass || card.test?.pass || '';
  const effectiveStop = card.blueprint?.stopLine || patch?.test?.stop || card.test?.stop || '';
  const openSection = ui.openSections?.[card.id] || null;
  const energy = computeEnergySummary(state);
  const isRefining = ui.todayRefineId === card.id;
  const sigs = normalizeSignals(card.signals);

  const wildBanner = card.slot === 'wild' ? `
    <div class="wild-intro">
      <span>${deck.coreAllDecided ? '三张拍完了。还有一张野的，不算数，看看就好。' : '多给你一张野的，不算在每天 3 张里，看看就好。'}</span>
      <button type="button" class="wild-skip-btn" data-action="skip-wild">${deck.coreAllDecided ? '不看了' : '回到前面'}</button>
    </div>
  ` : '';

  if (dec) {
    const reasons = COPY.decisionReasons[dec] || COPY.passReasons;
    return `
      ${wildBanner}
      <article class="today-card is-decided" data-card-id="${esc(card.id)}">
        <div class="stamp ${ui.freshStampId === card.id ? 'stamp-in' : ''}" role="img" aria-label="已拍板：${esc(COPY.decisionLabel[dec] || dec)}">
          ${esc(COPY.decisionMark[dec] || '')}
        </div>
        <div class="today-card-meta">
          <span>${esc(cardMetaLabel(card))}</span>
          <span class="meta-sep">·</span>
          <span>已拍板：${esc(COPY.decisionLabel[dec] || dec)}</span>
        </div>
        <h2 class="today-card-title">${esc(card.title)}</h2>
        <p class="today-after">${esc(afterDecisionText(card))}</p>
        ${reason ? `
          <p class="today-reason-saved">你的理由：${esc(reason)}</p>
        ` : `
          <div class="today-reasons">
            <span class="today-reasons-label">留一句理由（可以跳过）</span>
            <div class="today-reason-chips">
              ${reasons.map((r) => `
                <button type="button" class="reason-chip" data-action="set-reason" data-id="${esc(card.id)}" data-reason="${esc(r)}">${esc(r)}</button>
              `).join('')}
            </div>
          </div>
        `}
        <div class="today-decided-foot">
          <button type="button" class="today-link-btn" data-action="undo-decide" data-id="${esc(card.id)}">改主意</button>
          ${isFixed ? `<button type="button" class="today-link-btn is-accent today-launch-btn" data-action="open-launch" data-id="${esc(card.id)}">${COPY.rocketIcon}<span>开工指令</span></button>` : ''}
        </div>
      </article>
    `;
  }

  return `
    ${wildBanner}
    <article class="today-card ${isFixed ? 'is-fixed' : ''} ${isRefining ? 'is-refining' : ''}" data-card-id="${esc(card.id)}">
      <div class="today-card-meta">
        <span>${esc(cardMetaLabel(card))}</span>
        ${isFixed ? `<span class="meta-sep">·</span><span class="meta-fixed">已定稿${card.serial ? ` ${esc(card.serial)}` : ''}</span>` : ''}
      </div>

      <h2 class="today-card-title">${esc(card.title)}</h2>
      <p class="today-card-hook"><span class="today-hook-pre">因为</span> ${esc(card.hook)}</p>

      <dl class="today-facts">
        <div class="today-fact-row">
          <dt>要投入</dt>
          <dd class="${patch?.cost ? 'diff-mark' : ''}">${esc(effectiveCost)}</dd>
        </div>
        <div class="today-fact-row">
          <dt>怎么算成</dt>
          <dd class="${patch?.test?.pass ? 'diff-mark' : ''}">${esc(effectivePass)}</dd>
        </div>
        <div class="today-fact-row">
          <dt>它的建议</dt>
          <dd>
            <strong>${esc(COPY.decisionLabel[card.suggest] || card.suggest)}</strong>
            <span class="faint"> — </span>${esc(card.suggestWhy)}${energy.isFull && card.suggest === 'try' ? '（这周在试的已经满了）' : ''}
          </dd>
        </div>
      </dl>

      <div class="today-layer-toggles">
        <button type="button" class="layer-toggle ${openSection === 'how' ? 'active' : ''}"
          data-action="toggle-how" data-id="${esc(card.id)}" aria-expanded="${openSection === 'how'}">
          怎么做 ${openSection === 'how' ? '▴' : '▾'}
        </button>
        <button type="button" class="layer-toggle ${openSection === 'why' ? 'active' : ''}"
          data-action="toggle-why" data-id="${esc(card.id)}" aria-expanded="${openSection === 'why'}">
          为什么这么说 ${openSection === 'why' ? '▴' : '▾'}
        </button>
      </div>

      ${openSection === 'how' ? `
        <div class="today-detail">
          <section class="today-detail-sec">
            <h4>你可以这样做</h4>
            <p class="${patch?.yours ? 'diff-mark' : ''}">${esc(effectiveYours)}</p>
          </section>
          <section class="today-detail-sec">
            <h4>步骤</h4>
            <ol class="today-steps">${effectiveSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
            <div class="today-lines">
              <div><strong>算成立：</strong>${esc(effectivePass)}</div>
              <div class="muted"><strong>止损线：</strong>${esc(effectiveStop)}</div>
            </div>
          </section>
          ${card.cheaper ? `
            <section class="today-detail-sec">
              <h4>更省的做法</h4>
              <p>${esc(card.cheaper)}</p>
            </section>
          ` : ''}
          ${card.recipe ? `
            <section class="today-detail-sec">
              <h4>原作者是怎么做的</h4>
              ${renderHowHeDidIt(card.recipe)}
            </section>
          ` : ''}
        </div>
      ` : ''}

      ${openSection === 'why' ? `
        <div class="today-detail">
          ${sigs.length ? `
            <section class="today-detail-sec">
              <h4>发生了什么</h4>
              <ul class="today-signals">
                ${sigs.map((s) => `
                  <li>
                    <span class="today-sig-src">${esc(s.src)}</span>
                    ${safeUrl(s.url) !== '#'
                      ? `<a class="today-sig-link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ↗</a>`
                      : `<span>${esc(s.title)}</span>`}
                    ${s.when ? `<span class="faint">${esc(s.when)}</span>` : ''}
                  </li>
                `).join('')}
              </ul>
            </section>
          ` : ''}
          <section class="today-detail-sec">
            <h4>什么变得可能了</h4>
            <p>${esc(card.shift)}</p>
          </section>
          ${card.fit?.length ? `
            <section class="today-detail-sec">
              <h4>为什么是你</h4>
              <ul class="today-bullets">${card.fit.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
            </section>
          ` : ''}
          ${card.against?.length ? `
            <section class="today-detail-sec">
              <h4>反方意见</h4>
              <ul class="today-bullets">${card.against.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
            </section>
          ` : ''}
        </div>
      ` : ''}

      <div class="today-card-foot">
        <div class="today-verdicts" role="group" aria-label="拍板">
          ${['try', 'wait', 'pass'].map((v) => `
            <button type="button" class="btn ${card.suggest === v ? 'primary' : ''}" data-action="decide" data-id="${esc(card.id)}" data-v="${v}">
              ${esc(COPY.decisionLabel[v])}
            </button>
          `).join('')}
        </div>
        ${!isFixed ? `
          <button type="button" class="today-link-btn" data-action="open-today-refine" data-id="${esc(card.id)}">改一改</button>
        ` : `
          <button type="button" class="today-link-btn is-accent today-launch-btn" data-action="open-launch" data-id="${esc(card.id)}">${COPY.rocketIcon}<span>开工指令</span></button>
        `}
      </div>
    </article>
  `;
}

function renderClosingSlide(state, deck) {
  const t = state.today || {};
  const seenMs = toEpochMs(t.seenAt || state.seenAt);
  const finMs = toEpochMs(t.finishedAt || state.finishedAt) || Date.now();
  const elapsedText = seenMs ? formatDuration(finMs - seenMs) : '片刻';
  const backlog = t.backlogCards || state.backlog || [];
  const pendingBacklog = backlog.filter((b) => !cardDecision(b)).length;

  return `
    <article class="today-card today-closing-card">
      <div class="today-card-meta">今日拍板完成</div>
      <h2 class="today-card-title">${esc(COPY.closingBanner(deck.coreCards.length, elapsedText))}</h2>
      <p class="today-card-hook">所有决定已同步进「跟进」，点上方圆点可以随时回去改主意。</p>
      <div class="today-closing-actions">
        <a class="btn primary" href="#/follow">去看跟进 →</a>
      </div>

      ${backlog.length ? `
        <div class="today-backlog">
          <div class="today-backlog-head">
            <strong>前几天没拍的（${pendingBacklog} 件）</strong>
            <span class="faint">过了三天就不再拿出来</span>
          </div>
          <div class="today-backlog-list">
            ${backlog.map((b) => {
              const bDec = cardDecision(b);
              return `
                <div class="today-backlog-row">
                  <div class="today-backlog-info">
                    <div class="today-backlog-meta">${esc(b.day)} · ${esc(b.goal)}</div>
                    <div class="today-backlog-title">${esc(b.title)}</div>
                    <div class="today-backlog-hook">${esc(b.hook)}</div>
                  </div>
                  <div class="today-backlog-actions">
                    ${bDec ? `<span class="today-backlog-done">已选：${esc(COPY.decisionLabel[bDec] || bDec)}</span>` : `
                      <button class="btn sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="try">试一下</button>
                      <button class="btn sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="wait">再等等</button>
                      <button class="btn ghost sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="pass">不做</button>
                    `}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    </article>
  `;
}

export function renderDueModal(due) {
  if (!due) return '';
  return `
    <div class="backdrop light" data-action="close-modal-backdrop">
      <div class="modal me-cond-modal" role="dialog" aria-modal="true" aria-label="试做到期确认">
        <div class="me-detail-head">
          <strong class="me-detail-title">试了 ${due.day} 天，结果怎样？</strong>
          <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
        </div>
        <div class="me-detail-body">
          <div class="due-modal-title">《${esc(due.title)}》</div>
          <dl class="today-facts">
            <div class="today-fact-row"><dt>成立标准</dt><dd>${esc(due.pass)}</dd></div>
            <div class="today-fact-row"><dt>止损线</dt><dd>${esc(due.stop)}</dd></div>
          </dl>
          <div>
            <label class="me-detail-k" for="due-impact-input">顺手记一句产出或收获（成了时可选）</label>
            <input id="due-impact-input" class="input" placeholder="例如：已交付 1 个可用演示 / 省了半天手动整理">
          </div>
          <div class="due-modal-actions">
            <button class="btn primary sm" type="button" data-action="resolve-due" data-id="${esc(due.id)}" data-r="go">成了，继续做</button>
            <button class="btn sm" type="button" data-action="resolve-due" data-id="${esc(due.id)}" data-r="extend">再试几天</button>
            <button class="btn ghost sm" type="button" data-action="resolve-due" data-id="${esc(due.id)}" data-r="stop">没成，停掉</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderTodayRefinePane(state, ui) {
  if (ui.route !== 'today' || !ui.todayRefineId) return '';
  const card = (state.today?.cards || []).find((c) => c.id === ui.todayRefineId);
  if (!card) return '';
  const session = ui.refineSessions?.[card.id];
  const patch = session?.draftPatch || card.draftPatch;
  const messages = session?.messages || [];
  const previewYours = patch?.yours || card.yours;
  const previewCost = patch?.cost || card.cost;
  const previewSteps = patch?.test?.steps || card.test?.steps || [];
  const isBusy = ui.busyRefineId === card.id;
  const hasModel = Boolean(state.llm?.live);

  return `
    <div class="chat-inner">
      <div class="chat-head">
        <button type="button" class="chat-back-btn" data-action="close-today-refine" aria-label="返回">← 返回</button>
        <div class="chat-title-group">
          <span class="chat-avatar" aria-hidden="true">念</span>
          <div style="min-width:0;">
            <strong class="chat-title">改一改</strong>
            <div class="chat-subtitle today-refine-sub">${esc(card.title)}</div>
          </div>
        </div>
        <button type="button" class="chat-close-btn" data-action="close-today-refine" aria-label="关闭分栏">×</button>
      </div>

      <div class="chat-body" id="chat-scroll">
        <div class="chat-preview-card">
          <div class="chat-preview-head">
            <strong>改完的样子</strong>
            ${card.tier === 'blueprint' ? '<span class="chat-saved-tag">已定稿 ✓</span>' : ''}
          </div>
          <div class="chat-preview-block">
            <div class="chat-preview-k">版本</div>
            <div class="chat-preview-v ${patch?.yours ? 'diff-mark' : ''}">${esc(previewYours)}</div>
          </div>
          <div class="chat-preview-block">
            <div class="chat-preview-k">投入</div>
            <div class="chat-preview-v ${patch?.cost ? 'diff-mark' : ''}">${esc(previewCost)}</div>
          </div>
          <div class="chat-preview-block">
            <div class="chat-preview-k">步骤</div>
            <div class="chat-preview-v ${patch?.test?.steps ? 'diff-mark' : ''}">${previewSteps.length} 步（${esc(previewSteps[0] || '')} …）</div>
          </div>
        </div>

        ${!hasModel ? `
          <div class="state-banner warn">
            <span>还没启用大模型，「改一改」需要连接模型才能实时改写。</span>
            <button type="button" class="btn sm primary" data-action="open-settings-tab" data-tab="models">去配置</button>
          </div>
        ` : ''}

        ${messages.length ? messages.map((m) => `
          <div class="chat-row ${m.role === 'user' ? 'user' : 'assistant'}">
            <div class="chat-bubble ${m.role === 'user' ? 'user' : 'assistant'}">${esc(m.content)}</div>
          </div>
        `).join('') : `
          <div class="chat-row assistant">
            <div class="chat-bubble assistant">点一个快捷切口，或者直接告诉我想怎么调，我帮你压实成能动手的样子。</div>
          </div>
        `}

        ${isBusy ? '<div class="chat-row assistant"><div class="chat-bubble assistant faint">小念正在帮你调整方案…</div></div>' : ''}

        <div class="today-refine-capsules ${isBusy || !hasModel ? 'is-busy' : ''}">
          ${getRefineCapsules(card).map((c) => `
            <button type="button" class="chat-opt-btn" data-action="refine-capsule" data-id="${esc(card.id)}" data-key="${esc(c.key)}">${esc(c.label)}</button>
          `).join('')}
        </div>
      </div>

      <div class="chat-foot today-refine-foot">
        <form class="chat-input-wrap" data-action="refine-submit" data-id="${esc(card.id)}">
          <input class="chat-input" name="msg" placeholder="例如：去掉后端，只留纯前端和 1 个样本" autocomplete="off" ${isBusy || !hasModel ? 'disabled' : ''} required>
          <button class="chat-send-btn" type="submit" aria-label="发送" ${isBusy || !hasModel ? 'disabled' : ''}>↑</button>
        </form>
        <div class="today-refine-actions">
          <button type="button" class="btn primary sm" data-action="forge-blueprint" data-id="${esc(card.id)}" ${isBusy ? 'disabled' : ''}>就这么定</button>
        </div>
      </div>
    </div>
  `;
}

export function renderOnboardingPage(state, ob = {}) {
  const step = ob.step || 1;
  const dims = ob.dims || ['interest', 'career'];
  const hours = ob.hours ?? state.me?.conditions?.invest?.hoursPerWeek ?? 8;
  const budget = ob.budget ?? state.me?.conditions?.invest?.budgetPerMonth ?? 300;
  const haveText = ob.haveText ?? (state.me?.conditions?.have || []).map((x) => x.text).join('；');
  const wontText = ob.wontText ?? (state.me?.conditions?.wont || []).map((x) => x.text).join('；');
  const limitsText = ob.limitsText ?? (state.me?.conditions?.limits || []).map((x) => x.text).join('；');
  const pushTime = ob.pushTime || state.settings?.pushTime || '08:00';
  const note = ob.note || '';
  const isBusy = Boolean(ob.submitting);

  return `
    <div class="today-page">
      <header class="today-head">
        <p class="today-eyebrow">首次认识 · 第 ${step} / 3 步</p>
        <h1 class="today-lead">${
          step === 1 ? '先选 1–3 个你最想推进的方向' : step === 2 ? '告诉小念你的现实边界' : '每天什么时候叫醒你'
        }</h1>
        <p class="today-sub">${esc(COPY.brand.slogan)}</p>
      </header>

      <section class="ob-page" aria-label="首次建档">
        ${step === 1 ? `
          <p class="me-detail-text">不用一次填全。小念每天最多只交给你 3 个值得拍板的决定，方向越聚焦，第一批卡越准。</p>
          <div class="ob-dim-grid">
            ${COPY.dimensions.map((d) => {
              const picked = dims.includes(d.id);
              return `
                <button type="button" class="ob-dim-chip ${picked ? 'active' : ''}" data-action="ob-toggle-dim" data-dim="${esc(d.id)}">
                  <svg class="me-dim-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d.icon}</svg>
                  <span>${esc(d.name)}</span>
                </button>
              `;
            }).join('')}
          </div>
          <div>
            <label class="me-detail-k" for="ob-note">一句话说说最近最在琢磨的事（可选）</label>
            <input id="ob-note" class="input" name="note" data-action="ob-note-input" value="${esc(note)}" placeholder="例如：想用下班时间做出第一个有人付费的 AI 小工具">
          </div>
          <div class="ob-foot">
            <span class="faint">已选 ${dims.length}/3 个方向</span>
            <button type="button" class="btn primary" data-action="ob-next" data-step="2" ${dims.length ? '' : 'disabled'}>下一步</button>
          </div>
        ` : ''}

        ${step === 2 ? `
          <form class="me-manual-form" data-action="ob-step2">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <div>
                <label class="me-detail-k" for="ob-hours">每周能腾出几小时</label>
                <input id="ob-hours" class="input" type="number" min="1" max="80" step="0.5" name="hours" value="${Number(hours)}" required>
              </div>
              <div>
                <label class="me-detail-k" for="ob-budget">每月尝试预算（¥）</label>
                <input id="ob-budget" class="input" type="number" min="0" step="50" name="budget" value="${Number(budget)}" required>
              </div>
            </div>
            <div>
              <label class="me-detail-k" for="ob-have">你手头已经有的筹码（分号隔开）</label>
              <input id="ob-have" class="input" name="haveText" value="${esc(haveText)}" placeholder="例如：8 年产品经验；熟悉 Python / Claude Code">
            </div>
            <div>
              <label class="me-detail-k" for="ob-wont">明确不做的事（分号隔开）</label>
              <input id="ob-wont" class="input" name="wontText" value="${esc(wontText)}" placeholder="例如：纯信息差搬运；需要全职重运营">
            </div>
            <div>
              <label class="me-detail-k" for="ob-limits">现实节奏限制（可选，分号隔开）</label>
              <input id="ob-limits" class="input" name="limitsText" value="${esc(limitsText)}" placeholder="例如：工作日晚上时间碎片化，主要靠周末">
            </div>
            <div class="ob-foot">
              <button type="button" class="btn ghost" data-action="ob-next" data-step="1">上一步</button>
              <button type="submit" class="btn primary">下一步</button>
            </div>
          </form>
        ` : ''}

        ${step === 3 ? `
          <form class="me-manual-form" data-action="ob-finish">
            <p class="me-detail-text">每天早上，小念会在你设定的时间前 40 分钟安静完成抓取与筛选，只在真有值得你拍板的事时才叫醒你。</p>
            <div>
              <label class="me-detail-k" for="ob-push-time">晨间开口时间</label>
              <input id="ob-push-time" class="input" type="time" name="pushTime" style="width:160px;" value="${esc(pushTime)}" required>
            </div>
            <div class="ob-summary-box">
              <div><strong>已选方向：</strong>${esc(dims.map((id) => COPY.dimensions.find((x) => x.id === id)?.name || id).join('、'))}</div>
              <div><strong>投入边界：</strong>每周约 ${Number(hours)} 小时 · 每月 ¥${Number(budget)} 以内</div>
              ${note ? `<div><strong>补充说明：</strong>${esc(note)}</div>` : ''}
            </div>
            <div class="ob-foot">
              <button type="button" class="btn ghost" data-action="ob-next" data-step="2" ${isBusy ? 'disabled' : ''}>上一步</button>
              <button type="submit" class="btn primary" ${isBusy ? 'disabled' : ''}>${isBusy ? '正在保存…' : '完成建档，进入今日'}</button>
            </div>
          </form>
        ` : ''}
      </section>
    </div>
  `;
}

export function renderTodayView(state, ui) {
  if (!state.profileReady) {
    return renderOnboardingPage(state, ui.onboarding);
  }

  const t = state.today || {};
  const deck = getTodayDeck(state);
  const dueList = getDueTrials(state);
  const mainCount = deck.mainCards.length;
  const awakenCount = deck.awakenCards.length;
  const run = state.run;
  const isRunning = run && ['fetching', 'sifting', 'translating'].includes(run.stage) && !ui.runningNow;
  const isBusyRun = Boolean(ui.runningNow || isRunning);
  const hasModel = Boolean(state.llm?.live);

  let lead = '';
  let sub = '';
  const runError = run?.stage === 'failed' ? run.error : '';
  if (isBusyRun && !deck.ordered.length) {
    lead = '正在替你翻今天的信源…';
    sub = '抓完、归并后再挑最值得你拍板的几件，稍候几十秒。';
  } else if (!deck.ordered.length) {
    if (runError) {
      lead = t.scannedCount ? `今天看了 ${t.scannedCount} 条，整理时卡住了。` : '今天的扫描还没跑完。';
      sub = '抓下来的原始条目还在，可以再试一次或先去信号页看看。';
    } else if (!hasModel) {
      lead = '先连上大模型，才能替你写卡。';
      sub = '小念会把信源归并成最多 3 件值得拍板的事交给你。';
    } else {
      lead = `今天替你看了 ${t.scannedCount || 0} 条，没有够格打扰你的事。`;
      sub = '宁缺毋滥，没有真能动起来的变化就不硬凑卡。';
    }
  } else if (deck.coreAllDecided) {
    const seenMs = toEpochMs(t.seenAt || state.seenAt);
    const finMs = toEpochMs(t.finishedAt || state.finishedAt) || Date.now();
    lead = `今天的 ${deck.coreCards.length} 件事拍完了。`;
    sub = `${seenMs ? `用时 ${formatDuration(finMs - seenMs)}。` : ''}${deck.wildCards.length ? '还有一张额外的奇想，看看就好。' : '<a class="today-inline-link" href="#/follow">去看跟进</a>'}`;
  } else {
    lead = mainCount > 0
      ? `今天替你看了 ${t.scannedCount || 0} 条，<br>值得你拍板的有 <span class="today-accent">${mainCount}</span> 件。`
      : `今天替你看了 ${t.scannedCount || 0} 条，没有新的主卡。`;
    const awakenNote = awakenCount > 0
      ? `<span class="today-sub-awaken">另外，你等的 ${awakenCount} 件事有动静了，排在${awakenCount === 1 ? '第 1 张' : `前 ${awakenCount} 张`}。</span>`
      : '';
    sub = `其余的都替你略过了。<a class="today-inline-link" href="#/signals">看它是怎么筛的</a>${awakenNote}`;
  }

  const slides = deck.slides;
  const idx = Math.max(0, Math.min(ui.todayIndex || 0, Math.max(0, slides.length - 1)));
  const currentSlide = slides[idx];
  const dir = ui.todayDir;
  const slideAnimClass = dir === 'next' ? 'slide-in-right' : dir === 'prev' ? 'slide-in-left' : '';

  let locatorText = '';
  if (currentSlide?.type === 'closing') {
    locatorText = '今日拍板收尾';
  } else if (currentSlide?.card) {
    const slot = currentSlide.card.slot || 'main';
    if (slot === 'awaken') locatorText = `第 ${idx + 1}/${slides.length} 张 · 等的事有动静了`;
    else if (slot === 'wild') locatorText = `第 ${idx + 1}/${slides.length} 张 · 额外的奇想`;
    else {
      const mainPos = deck.mainCards.findIndex((m) => m.id === currentSlide.card.id) + 1;
      locatorText = `第 ${idx + 1}/${slides.length} 张 · 今日主卡 ${mainPos}/${mainCount}`;
    }
  }

  return `
    <div class="today-page">
      <header class="today-head">
        <p class="today-eyebrow">${esc(formatTodayDate(t.day || state.day))}</p>
        <h1 class="today-lead">${lead}</h1>
        <p class="today-sub">${sub}</p>
      </header>

      ${isBusyRun ? `
        <div class="state-banner">
          <span>小念正在扫描并整理今天的信号…</span>
          <button type="button" class="btn sm" data-action="refresh-state">刷新状态</button>
        </div>
      ` : ''}

      ${runError ? `
        <div class="state-banner warn">
          <span>上次运行未完成：${esc(runError)}</span>
          <button type="button" class="btn sm primary" data-action="run-now">重试一次</button>
        </div>
      ` : ''}

      ${!hasModel ? `
        <div class="state-banner warn">
          <span>还没有启用的模型连接，连接好模型后就能自动整理并写卡。</span>
          <button type="button" class="btn sm primary" data-action="open-settings-tab" data-tab="models">配置模型</button>
        </div>
      ` : ''}

      ${dueList.length ? `
        <div class="due-lines" aria-label="到期的在试">
          ${dueList.map((d) => `
            <button type="button" class="due-line" data-action="open-due" data-id="${esc(d.id)}">
              <span class="due-line-dot" aria-hidden="true"></span>
              <span class="due-line-text">《${esc(d.title)}》试了 ${d.day} 天，结果怎样？</span>
              <span class="due-line-arrow" aria-hidden="true">→</span>
            </button>
          `).join('')}
        </div>
      ` : ''}

      ${slides.length ? `
        <section class="today-deck" aria-label="今日卡片">
          <div class="deck-progress-bar">
            <div class="deck-dots" role="tablist" aria-label="卡片进度">
              ${slides.map((s, i) => {
                if (s.type === 'closing') {
                  return `<button type="button" class="deck-dot is-closing ${i === idx ? 'is-current' : ''}" data-action="today-goto" data-index="${i}" aria-label="收尾页" aria-selected="${i === idx}"></button>`;
                }
                const slotClass = s.card.slot === 'awaken' ? 'is-awaken' : s.card.slot === 'wild' ? 'is-wild' : 'is-main';
                const decidedClass = cardDecision(s.card) ? 'is-decided' : '';
                return `<button type="button" class="deck-dot ${slotClass} ${decidedClass} ${i === idx ? 'is-current' : ''}" data-action="today-goto" data-index="${i}" aria-label="第 ${i + 1} 张：${esc(s.card.title)}" aria-selected="${i === idx}"></button>`;
              }).join('')}
            </div>
            ${locatorText ? `<div class="deck-locator">${esc(locatorText)}</div>` : ''}
          </div>

          <div class="deck-stage">
            <button type="button" class="deck-nav prev" data-action="today-prev" ${idx <= 0 ? 'disabled' : ''} aria-label="上一张">‹</button>
            <div class="deck-viewport ${slideAnimClass}">
              ${currentSlide.type === 'closing' ? renderClosingSlide(state, deck) : renderDeckCard(currentSlide.card, state, deck, ui)}
            </div>
            <button type="button" class="deck-nav next" data-action="today-next" ${idx >= slides.length - 1 ? 'disabled' : ''} aria-label="下一张">›</button>
          </div>

          ${slides.length > 1 ? '<p class="mobile-swipe-hint">左右滑动翻页 · 点击上方按钮拍板</p>' : ''}
        </section>
      ` : `
        <div class="today-card">
          <p>${esc(t.emptyNote || run?.note || '每一条看过的原始信号去了哪里、为什么被略过，都可以在信号页里查到。')}</p>
          <div class="empty-card-actions">
            ${!hasModel ? '<button type="button" class="btn primary sm" data-action="open-settings-tab" data-tab="models">去配置模型</button>' : ''}
            ${!runError ? `<button type="button" class="btn ${hasModel ? 'primary' : ''} sm" data-action="run-now" ${isBusyRun ? 'disabled' : ''}>${isBusyRun ? '正在扫描…' : '立即扫描今天'}</button>` : ''}
            <a class="btn sm" href="#/signals">去信号页看看</a>
          </div>
        </div>
      `}
    </div>
  `;
}

export function buildFollowRecords(state) {
  const records = state.follow?.records || [];
  return records.map((r) => {
    const isWin = r.kind === 'try' && !String(r.tag || '').includes('停') && (String(r.tag || '').includes('成') || r.outcome);
    const isStop = String(r.tag || '').includes('停');
    const kind = isWin ? 'win' : isStop ? 'stop' : 'pass';
    const statusLabel = isWin
      ? '成了'
      : isStop
        ? '停掉了'
        : (r.reopened ? '已捡回' : r.canReopen ? '可捡回' : (r.tag || '放过了'));
    const work = isWin ? (state.follow?.works || []).find((w) => w.ledgerId === r.id || w.cardId === r.cardId) : null;
    return {
      id: r.id,
      cardId: r.cardId || '',
      kind,
      statusLabel,
      title: r.title,
      date: formatAt(r.date) || r.date,
      detail: work?.impact || r.outcome || r.tag || '',
      serial: work?.serial || '',
      evidenceUrl: r.evidenceUrl || '',
      canReopen: Boolean(r.canReopen && !r.reopened),
      reopened: Boolean(r.reopened),
      raw: r,
    };
  });
}

function renderCardSnapshotSection(snap) {
  if (!snap) return '';
  const sigs = normalizeSignals(snap.signals);
  return `
    <div class="follow-snap">
      <div class="follow-snap-head">
        <strong>当初为什么做这个</strong>
        ${snap.goal ? `<span class="faint">${esc(snap.goal)}</span>` : ''}
      </div>
      ${snap.yours ? `
        <div class="follow-snap-sec">
          <h4>你的版本</h4>
          <p>${esc(snap.yours)}</p>
        </div>
      ` : ''}
      ${snap.cheaper ? `
        <div class="follow-snap-sec">
          <h4>更省的做法</h4>
          <p>${esc(snap.cheaper)}</p>
        </div>
      ` : ''}
      ${snap.recipe ? `
        <div class="follow-snap-sec">
          <h4>原作者是怎么做的</h4>
          ${renderHowHeDidIt(snap.recipe)}
        </div>
      ` : ''}
      ${sigs.length ? `
        <div class="follow-snap-sec">
          <h4>发生了什么</h4>
          <ul class="today-signals">
            ${sigs.map((s) => `
              <li>
                <span class="today-sig-src">${esc(s.src)}</span>
                ${safeUrl(s.url) !== '#'
                  ? `<a class="today-sig-link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ↗</a>`
                  : `<span>${esc(s.title)}</span>`}
                ${s.when ? `<span class="faint">${esc(s.when)}</span>` : ''}
              </li>
            `).join('')}
          </ul>
        </div>
      ` : ''}
      ${snap.shift ? `
        <div class="follow-snap-sec">
          <h4>什么变得可能了</h4>
          <p>${esc(snap.shift)}</p>
        </div>
      ` : ''}
      ${snap.fit?.length ? `
        <div class="follow-snap-sec">
          <h4>为什么是你</h4>
          <ul class="today-bullets">${snap.fit.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        </div>
      ` : ''}
      ${snap.against?.length ? `
        <div class="follow-snap-sec">
          <h4>反方意见</h4>
          <ul class="today-bullets">${snap.against.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
        </div>
      ` : ''}
    </div>
  `;
}

export function renderFollowDetailModal(state, modal, ui) {
  const { kind, id } = modal || {};
  const loaded = ui.followDetail && ui.followDetail.kind === kind && ui.followDetail.id === id ? ui.followDetail : null;
  let title = '';
  let subtitle = '';
  let bodyHtml = '';
  const snapshot = loaded?.cardSnapshot || null;

  if (kind === 'trial') {
    const tr = loaded?.item || (state.follow?.trials || []).find((x) => x.id === id);
    if (!tr) return '';
    const steps = tr.steps || [];
    const doneCount = steps.filter((s) => s.done).length;
    const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;
    const nextSteps = steps.filter((s) => !s.done);
    title = tr.title;
    subtitle = `${tr.goal || '在试'} · 第 ${tr.day}/${tr.total} 天 · ${tr.weeklyHours}h/周${tr.tier === 'blueprint' ? ' · 已定稿' : ''}`;
    bodyHtml = `
      <div class="follow-detail-sec">
        <div class="follow-detail-k">
          <strong>当前进度</strong>
          <span class="mono faint">已完成 ${doneCount}/${steps.length} 步</span>
        </div>
        <div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:${pct}%"></div></div>
        ${nextSteps.length ? `
          <div class="follow-next-box">
            <span class="faint">接下来：</span>
            <span>${esc(nextSteps[0].t)}</span>
          </div>
        ` : '<div class="follow-next-box">阶段节点已全部完成，可以准备收口了。</div>'}
        <div class="trial-lines">
          <div><strong>算成立：</strong>${esc(tr.pass)}</div>
          <div class="muted"><strong>止损线：</strong>${esc(tr.stop)}</div>
        </div>
        ${tr.notes?.length ? `
          <div class="notes-list">
            ${tr.notes.map((n) => `<div class="note-row"><span class="mono faint">[${esc(formatAt(n.at))}]</span> ${n.kind === 'blocker' ? '⚠ ' : ''}${esc(n.text)}</div>`).join('')}
          </div>
        ` : ''}
        <div class="follow-detail-actions">
          <button class="btn sm today-launch-btn" type="button" data-action="open-trial-launch" data-id="${esc(tr.id)}">${COPY.rocketIcon}<span>开工指令</span></button>
          <button class="btn primary sm" type="button" data-action="settle-trial" data-id="${esc(tr.id)}" data-r="go">成了</button>
          <button class="btn sm" type="button" data-action="settle-trial" data-id="${esc(tr.id)}" data-r="extend">再试几天</button>
          <button class="btn ghost sm" type="button" data-action="settle-trial" data-id="${esc(tr.id)}" data-r="stop">停掉</button>
        </div>
      </div>
    `;
  } else if (kind === 'wait') {
    const w = loaded?.item || (state.follow?.waits || []).find((x) => x.id === id);
    if (!w) return '';
    title = w.title;
    subtitle = `${w.origin === 'wish' ? '我种下的' : '来自今日'} · 已等 ${w.sinceDays} 天 · ${w.lastChecked ? `上次扫 ${formatAt(w.lastChecked)}` : '待扫描'}`;
    bodyHtml = `
      <div class="follow-detail-sec">
        <div class="follow-detail-k"><strong>还在等的条件</strong></div>
        <p class="muted" style="font-size:13.5px;">触发时机：${esc(w.waitFor)}</p>
        <div class="cond-edit-grid">
          <div class="cond-col">
            <div class="faint" style="font-size:12px;">已就绪（${(w.readyItems || []).length}）</div>
            ${(w.readyItems || []).map((r, i) => `
              <div class="cond-chip ready">
                <span>✓ ${esc(r)}</span>
                <button type="button" class="cond-rm" data-action="rm-wait-cond" data-id="${esc(w.id)}" data-group="ready" data-idx="${i}" aria-label="删除">×</button>
              </div>
            `).join('') || '<div class="faint" style="font-size:12.5px;">暂无已就绪条件</div>'}
          </div>
          <div class="cond-col">
            <div class="faint" style="font-size:12px;">还在等（${(w.missingItems || []).length}）</div>
            ${(w.missingItems || []).map((m, i) => `
              <div class="cond-chip missing">
                <span>◌ ${esc(m)}</span>
                <button type="button" class="cond-rm" data-action="rm-wait-cond" data-id="${esc(w.id)}" data-group="missing" data-idx="${i}" aria-label="删除">×</button>
              </div>
            `).join('') || '<div class="faint" style="font-size:12.5px;">暂无待补条件</div>'}
          </div>
        </div>
        <form class="refine-form" data-action="add-wait-cond" data-id="${esc(w.id)}">
          <select class="input" name="group" style="width:105px;flex:none;">
            <option value="missing">还在等</option>
            <option value="ready">已就绪</option>
          </select>
          <input class="input" name="text" placeholder="补一条条件或进度…" required>
          <button class="btn sm" type="submit">加上</button>
        </form>
        <div class="follow-detail-actions" style="justify-content:space-between;align-items:center;">
          <span class="faint" style="font-size:12px;">每天筛选时若发现条件齐备，会自动叫醒回「今日」。</span>
          <button class="btn ghost sm" type="button" data-action="drop-wait" data-id="${esc(w.id)}">放掉不养了</button>
        </div>
      </div>
    `;
  } else if (kind === 'ledger') {
    const rec = loaded?.item || buildFollowRecords(state).find((r) => r.id === id);
    if (!rec) return '';
    const recordObj = buildFollowRecords(state).find((r) => r.id === id);
    const work = (state.follow?.works || []).find((w) => w.ledgerId === id || w.cardId === rec.cardId);
    const displayKind = recordObj?.kind || (work ? 'win' : 'pass');
    const displayStatus = recordObj?.statusLabel || rec.tag || (work ? '成了' : '已记录');
    const displayDate = formatAt(rec.date || rec.day) || rec.date || '';
    const displayDetail = work?.impact || rec.impact || rec.outcome || rec.tag || '';
    title = rec.title;
    subtitle = `${displayStatus} · ${displayDate}${work?.serial ? ` · ${work.serial}` : ''}`;
    bodyHtml = `
      <div class="follow-detail-sec">
        <div class="follow-detail-k"><strong>结果与复盘</strong></div>
        <p class="muted" style="font-size:13.5px;">${esc(displayDetail)}</p>
        <div class="follow-detail-actions">
          ${displayKind === 'win' && work ? `<button class="btn primary sm" type="button" data-action="open-share-modal" data-kind="work" data-id="${esc(work.ledgerId)}">生成作品长图</button>` : ''}
          ${(recordObj?.canReopen || (rec.canReopen && !rec.reopened)) ? `<button class="btn primary sm" type="button" data-action="reopen-ledger" data-id="${esc(id)}">捡回来，放入在试</button>` : ''}
          ${rec.evidenceUrl ? `<a class="btn sm" href="${esc(safeUrl(rec.evidenceUrl))}" target="_blank" rel="noopener noreferrer">查看依据 ↗</a>` : ''}
        </div>
      </div>
    `;
  } else {
    return '';
  }

  return `
    <div class="backdrop light" data-action="close-modal-backdrop">
      <div class="modal follow-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="me-detail-head">
          <div style="min-width:0;">
            <div class="faint" style="font-size:12px;">${esc(subtitle)}</div>
            <strong class="me-detail-title" style="display:block;margin-top:3px;">${esc(title)}</strong>
          </div>
          <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
        </div>
        <div class="me-detail-body">
          ${bodyHtml}
          ${ui.followDetailLoading
            ? '<p class="faint" style="font-size:12.5px;">正在读取原卡上下文…</p>'
            : snapshot
              ? renderCardSnapshotSection(snapshot)
              : '<p class="faint" style="font-size:12.5px;">这条由你主动记下，没有关联原始推荐卡。</p>'}
        </div>
      </div>
    </div>
  `;
}

export function renderBadgeModal(state, badgeId) {
  const b = (state.follow?.achievements || []).find((x) => x.id === badgeId);
  if (!b) return '';
  const iconSvg = BADGE_ICONS[b.id] || '<circle cx="12" cy="12" r="8"/>';
  return `
    <div class="backdrop light" data-action="close-modal-backdrop">
      <div class="modal me-cond-modal" role="dialog" aria-modal="true" aria-label="${esc(b.name)}">
        <div class="me-detail-head">
          <div class="faint" style="font-size:12.5px;">${esc(b.family)}线 · ${esc(b.rarity)}</div>
          <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
        </div>
        <div class="me-detail-body" style="justify-items:center;text-align:center;">
          <div class="badge-modal-emblem ${b.unlocked ? 'is-unlocked' : 'is-locked'}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconSvg}</svg>
          </div>
          <strong style="font-size:20px;">${esc(b.name)}</strong>
          <p class="muted" style="font-size:13.5px;">${esc(b.desc)}</p>
          ${b.unlocked ? `
            <div class="badge-modal-meta">
              <div>已于 ${esc(formatAt(b.unlockedAt) || '近期')} 点亮</div>
              ${b.sourceTitle ? `<div>点亮项目：<strong>${esc(b.sourceTitle)}</strong></div>` : ''}
            </div>
            <div class="due-modal-actions" style="justify-content:center;">
              <button type="button" class="btn primary sm" data-action="open-share-modal" data-kind="badge" data-id="${esc(b.id)}">生成勋章长图</button>
            </div>
          ` : `
            <div class="badge-modal-meta">当前进度：<span class="mono">${Math.min(b.progress || 0, b.target || 1)} / ${b.target || 1}</span> · 尚未点亮</div>
          `}
        </div>
      </div>
    </div>
  `;
}

export function renderFollowView(state, ui) {
  const f = state.follow || {};
  const tab = ui.followTab || 'trials';
  const energy = computeEnergySummary(state);
  const activeTrials = (f.trials || []).filter((t) => !t.result);
  const waits = f.waits || [];
  const drops = f.drops || state.signals?.drops || [];
  const stats = f.stats || { worksCount: 0, decidedCount: 0, filteredNoise: 0, savedHours: 0 };
  const badges = f.achievements || [];
  const works = f.works || [];

  const waitFilter = ui.waitFilter || 'all';
  const waitQuery = (ui.waitQuery || '').trim().toLowerCase();
  const waitRows = [
    ...waits.map((w) => ({
      kind: 'wait',
      cat: w.origin === 'wish' ? 'wish' : 'watch',
      id: w.id,
      title: w.title,
      sub: `还在等：${w.waitFor}`,
      meta: `${w.origin === 'wish' ? '我种下的' : '小念在盯'} · 已等 ${w.sinceDays} 天 · ${w.lastChecked ? `上次扫 ${formatAt(w.lastChecked)}` : '刚种下'}`,
      progress: `已备 ${(w.readyItems || []).length}/${(w.readyItems || []).length + (w.missingItems || []).length}`,
    })),
    ...drops.map((d) => ({
      kind: 'drop',
      cat: 'drop',
      id: d.id,
      title: d.text,
      sub: d.status === 'new' ? '已收下，将在下次自动筛选时优先看' : d.status,
      meta: `随手丢的 · ${formatAt(d.createdAt) || '最近'}`,
      progress: '等下次筛选',
    })),
  ].filter((row) => (waitFilter === 'all' || row.cat === waitFilter)
    && (!waitQuery || row.title.toLowerCase().includes(waitQuery) || row.sub.toLowerCase().includes(waitQuery)));

  const recordFilter = ui.recordFilter || 'all';
  const recordQuery = (ui.recordQuery || '').trim().toLowerCase();
  const onlyReopen = Boolean(ui.recordOnlyReopen);
  const allRecords = buildFollowRecords(state);
  const visibleRecords = allRecords.filter((r) => {
    if (onlyReopen && !r.canReopen) return false;
    if (recordFilter !== 'all' && r.kind !== recordFilter) return false;
    if (recordQuery && !r.title.toLowerCase().includes(recordQuery) && !r.detail.toLowerCase().includes(recordQuery)) return false;
    return true;
  });

  const albumTab = ui.albumTab || 'badges';
  const pageSize = typeof window !== 'undefined' && window.innerWidth <= 820 ? 6 : 12;
  const albumItems = albumTab === 'works' ? works : badges;
  const totalPages = Math.max(1, Math.ceil(albumItems.length / pageSize));
  const albumPage = Math.max(0, Math.min(ui.albumPage || 0, totalPages - 1));
  const pageItems = albumItems.slice(albumPage * pageSize, (albumPage + 1) * pageSize);
  const unlockedBadges = badges.filter((b) => b.unlocked).length;

  return `
    <div class="follow-page">
      <div class="page-head">
        <div>
          <h1 class="page-title">跟进</h1>
          <p class="page-sub">在试的、在等的，和一路走来的战绩</p>
        </div>
        <div class="tabs" role="tablist">
          <button class="tab ${tab === 'trials' ? 'active' : ''}" type="button" data-action="follow-tab" data-tab="trials">在试 (${activeTrials.length})</button>
          <button class="tab ${tab === 'waits' ? 'active' : ''}" type="button" data-action="follow-tab" data-tab="waits">在等 (${waits.length + drops.length})</button>
          <button class="tab ${tab === 'ledger' ? 'active' : ''}" type="button" data-action="follow-tab" data-tab="ledger">战绩</button>
        </div>
      </div>

      ${tab === 'trials' ? `
        <div class="follow-hint-line">
          <span>这周在试 <strong class="mono">${activeTrials.length}</strong> 件 · 已排 <strong class="mono">${energy.usedHours}h</strong>，还余 <strong class="mono">${energy.remainingHours}h</strong></span>
          ${energy.isFull ? '<span class="follow-hint-warn">这周排满了，先收口手头这几件</span>' : ''}
        </div>

        ${activeTrials.length ? activeTrials.map((tr) => {
          const doneCount = (tr.steps || []).filter((s) => s.done).length;
          return `
            <article class="trial-card">
              <div class="card-top">
                <div class="follow-trial-meta">
                  <span>${esc(tr.goal || '试做中')}</span>
                  ${tr.tier === 'blueprint' ? `<span class="meta-sep">·</span><span class="meta-fixed">已定稿${tr.serial ? ` ${esc(tr.serial)}` : ''}</span>` : ''}
                </div>
                <span class="mono faint" style="font-size:12px;">第 ${tr.day}/${tr.total} 天 · ${tr.weeklyHours}h/周</span>
              </div>

              <h3 class="follow-trial-title" role="button" tabindex="0" data-action="open-follow-detail" data-kind="trial" data-id="${esc(tr.id)}">${esc(tr.title)}</h3>

              <div class="chk-list">
                <div class="card-top" style="font-size:12px;color:var(--ink-3);margin-bottom:2px;">
                  <span>阶段节点</span>
                  <span class="mono">${doneCount}/${(tr.steps || []).length}</span>
                </div>
                ${(tr.steps || []).map((s, idx) => `
                  <label class="chk-item ${s.done ? 'done' : ''}">
                    <input type="checkbox" ${s.done ? 'checked' : ''} data-action="toggle-step" data-id="${esc(tr.id)}" data-idx="${idx}">
                    <span>${esc(s.t)}</span>
                  </label>
                `).join('')}
              </div>

              <div class="trial-lines">
                <div><strong>算成立：</strong>${esc(tr.pass)}</div>
                <div class="muted"><strong>止损线：</strong>${esc(tr.stop)}</div>
              </div>

              ${tr.notes?.length ? `
                <div class="notes-list">
                  ${tr.notes.slice(0, 2).map((n) => `<div class="note-row"><span class="mono faint">[${esc(formatAt(n.at))}]</span> ${n.kind === 'blocker' ? '⚠ ' : ''}${esc(n.text)}</div>`).join('')}
                  ${tr.notes.length > 2 ? `<button type="button" class="today-link-btn" style="justify-self:start;" data-action="open-follow-detail" data-kind="trial" data-id="${esc(tr.id)}">查看全部 ${tr.notes.length} 条记录 ›</button>` : ''}
                </div>
              ` : ''}

              <form class="refine-form" data-action="add-trial-note" data-id="${esc(tr.id)}">
                <input class="input" name="note" placeholder="随手记一句进展或卡点（回车记入）" required>
                <button class="btn sm" type="submit">记一笔</button>
              </form>

              <div class="card-actions" style="margin-top:2px;">
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <button class="btn primary sm" type="button" data-action="settle-trial" data-id="${esc(tr.id)}" data-r="go">成了</button>
                  <button class="btn ghost sm" type="button" data-action="settle-trial" data-id="${esc(tr.id)}" data-r="stop">停掉</button>
                  <button class="btn sm today-launch-btn" type="button" data-action="open-trial-launch" data-id="${esc(tr.id)}">${COPY.rocketIcon}<span>开工指令</span></button>
                </div>
                <button class="today-link-btn" type="button" data-action="open-follow-detail" data-kind="trial" data-id="${esc(tr.id)}">详情 ›</button>
              </div>
            </article>
          `;
        }).join('') : '<div class="panel"><p class="muted">手头还没有在试的事，去「今日」挑一件动手吧。</p></div>'}
      ` : ''}

      ${tab === 'waits' ? `
        <div class="follow-toolbar">
          <div class="sig-filter-links" role="group" aria-label="按来源筛选">
            ${[
              ['all', '全部', waits.length + drops.length],
              ['watch', '小念在盯', waits.filter((w) => w.origin !== 'wish').length],
              ['wish', '我种下的', waits.filter((w) => w.origin === 'wish').length],
              ['drop', '随手丢的', drops.length],
            ].map(([k, lbl, cnt]) => `
              <button type="button" class="sig-filter-btn ${waitFilter === k ? 'active' : ''}" data-action="wait-filter" data-filter="${k}">
                <span>${lbl}</span><span class="sig-filter-count mono">${cnt}</span>
              </button>
            `).join('')}
          </div>
          <div class="follow-toolbar-right">
            <input id="wait-search-input" class="sig-search-input" type="search" placeholder="搜念头或条件…" value="${esc(ui.waitQuery || '')}" data-action="wait-search">
            <button class="btn primary sm" type="button" data-action="open-wish">+ 种一个念头</button>
          </div>
        </div>

        <div class="compact-list">
          ${waitRows.length ? waitRows.map((r) => r.kind === 'wait' ? `
            <div class="compact-row is-clickable" role="button" tabindex="0" data-action="open-follow-detail" data-kind="wait" data-id="${esc(r.id)}">
              <div class="compact-row-main">
                <div class="compact-row-title">${esc(r.title)}</div>
                <div class="compact-row-sub">${esc(r.sub)}</div>
                <div class="compact-row-meta">${esc(r.meta)}</div>
              </div>
              <div class="compact-row-right">
                <span class="mono faint">${esc(r.progress)}</span>
                <span class="compact-arrow">查看 ›</span>
              </div>
            </div>
          ` : `
            <div class="compact-row">
              <div class="compact-row-main">
                <div class="compact-row-title">${esc(r.title)}</div>
                <div class="compact-row-sub">${esc(r.sub)}</div>
                <div class="compact-row-meta">${esc(r.meta)}</div>
              </div>
              <div class="compact-row-right">
                <span class="faint" style="font-size:12px;">${esc(r.progress)}</span>
              </div>
            </div>
          `).join('') : '<div class="sig-empty">这一类下暂时没有在等的事。</div>'}
        </div>
      ` : ''}

      ${tab === 'ledger' ? `
        <div class="ledger-hero">
          <div class="ledger-summary-card">
            <div class="faint" style="font-size:12.5px;">做成作品</div>
            <div class="ledger-big-num">${stats.worksCount ?? works.length} <span class="ledger-unit">件</span></div>
            <div class="ledger-mini-stats">
              <div class="ledger-mini-row"><span class="faint">认真拍板</span><span class="mono">${stats.decidedCount || 0} 次</span></div>
              <div class="ledger-mini-row"><span class="faint">过滤噪音</span><span class="mono">${Number(stats.filteredNoise || 0).toLocaleString('en-US')} 条</span></div>
              <div class="ledger-mini-row"><span class="faint">避坑省时</span><span class="mono">约 ${stats.savedHours || 0}h</span></div>
            </div>
            <button type="button" class="btn sm" style="width:100%;margin-top:auto;" data-action="open-share-modal" data-kind="summary">生成战绩长图</button>
          </div>

          <div class="album-card">
            <div class="album-head">
              <div class="album-head-left">
                <strong>我的卡册</strong>
                <div class="album-subtabs" role="tablist">
                  <button type="button" class="album-subtab ${albumTab === 'badges' ? 'active' : ''}" data-action="album-tab" data-tab="badges">成就勋章</button>
                  <button type="button" class="album-subtab ${albumTab === 'works' ? 'active' : ''}" data-action="album-tab" data-tab="works">作品卡册</button>
                </div>
              </div>
              <span class="faint mono" style="font-size:12px;">
                ${albumTab === 'badges' ? `已点亮 ${unlockedBadges} / ${badges.length}` : `已收藏 ${works.length} 件`}
              </span>
            </div>

            ${albumTab === 'badges' ? `
              <div class="album-grid">
                ${pageItems.map((b) => `
                  <button type="button" class="album-tile ${b.unlocked ? 'is-unlocked' : 'is-locked'}" data-action="open-badge-detail" data-id="${esc(b.id)}">
                    <span class="album-tile-top">
                      <span class="album-tile-fam">${esc(b.family)}</span>
                      <span class="album-tile-rarity">${esc(b.rarity)}</span>
                    </span>
                    <span class="album-emblem" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${BADGE_ICONS[b.id] || '<circle cx="12" cy="12" r="8"/>'}</svg>
                    </span>
                    <span class="album-tile-name">${esc(b.name)}</span>
                  </button>
                `).join('')}
              </div>
            ` : `
              <div class="album-grid is-works">
                ${pageItems.length ? pageItems.map((w) => `
                  <button type="button" class="album-tile is-work is-unlocked" data-action="open-follow-detail" data-kind="ledger" data-id="${esc(w.ledgerId)}">
                    <span class="album-tile-top">
                      <span class="mono">${esc(w.serial || '#01')}</span>
                      <span>${esc(formatAt(w.date))}</span>
                    </span>
                    <span class="album-emblem is-work-svg" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${w.svgIcon || '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 12l2 2 4-4"/>'}</svg>
                    </span>
                    <span class="album-tile-name">${esc(w.title)}</span>
                  </button>
                `).join('') : '<div class="sig-empty" style="grid-column:1/-1;">做成第 1 件作品后，这里会收藏你的专属作品卡。</div>'}
              </div>
            `}

            <div class="album-pager">
              <button type="button" class="pager-btn" data-action="album-page" data-page="${albumPage - 1}" ${albumPage <= 0 ? 'disabled' : ''} aria-label="上一页">‹</button>
              <div class="pager-dots">
                ${Array.from({ length: totalPages }).map((_, pi) => `
                  <button type="button" class="pager-dot ${pi === albumPage ? 'active' : ''}" data-action="album-page" data-page="${pi}" aria-label="第 ${pi + 1} 页"></button>
                `).join('')}
              </div>
              <button type="button" class="pager-btn" data-action="album-page" data-page="${albumPage + 1}" ${albumPage >= totalPages - 1 ? 'disabled' : ''} aria-label="下一页">›</button>
            </div>
          </div>
        </div>

        <section class="records-section" aria-label="过往记录">
          <div class="follow-toolbar">
            <div class="sig-filter-links" role="group" aria-label="记录筛选">
              ${[
                ['all', '全部', allRecords.length],
                ['win', '做成了', allRecords.filter((r) => r.kind === 'win').length],
                ['stop', '停掉了', allRecords.filter((r) => r.kind === 'stop').length],
                ['pass', '放过了', allRecords.filter((r) => r.kind === 'pass').length],
              ].map(([k, lbl, cnt]) => `
                <button type="button" class="sig-filter-btn ${recordFilter === k ? 'active' : ''}" data-action="record-filter" data-filter="${k}">
                  <span>${lbl}</span><span class="sig-filter-count mono">${cnt}</span>
                </button>
              `).join('')}
            </div>
            <div class="follow-toolbar-right">
              <label class="reopen-toggle">
                <input type="checkbox" ${onlyReopen ? 'checked' : ''} data-action="toggle-reopen-only">
                <span>只看可捡回</span>
              </label>
              <input id="record-search-input" class="sig-search-input" type="search" placeholder="搜做过或放过的事…" value="${esc(ui.recordQuery || '')}" data-action="record-search">
            </div>
          </div>

          <div class="compact-list">
            ${visibleRecords.length ? visibleRecords.map((r) => `
              <div class="compact-row is-clickable" role="button" tabindex="0" data-action="open-follow-detail" data-kind="ledger" data-id="${esc(r.id)}">
                <div class="compact-row-main">
                  <div class="compact-row-title-row">
                    <span class="rec-tag ${r.kind === 'win' ? 'is-win' : r.canReopen ? 'is-reopen' : ''}">${esc(r.statusLabel)}</span>
                    <span class="compact-row-title">${esc(r.title)}</span>
                  </div>
                  <div class="compact-row-sub">${esc(r.detail)}</div>
                  <div class="compact-row-meta">${esc(r.date)}</div>
                </div>
                <div class="compact-row-right">
                  ${r.canReopen ? `<button type="button" class="btn primary sm" data-action="reopen-ledger" data-id="${esc(r.id)}">捡回来</button>` : ''}
                  ${r.evidenceUrl ? `<a class="today-sig-link" href="${esc(safeUrl(r.evidenceUrl))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">依据 ↗</a>` : ''}
                  <span class="compact-arrow">详情 ›</span>
                </div>
              </div>
            `).join('') : '<div class="sig-empty">没有符合筛选条件的记录。</div>'}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

export function renderSignalsView(state, ui) {
  const sig = state.signals || {};
  const funnel = sig.funnel || { today: {}, week: {} };
  const range = ui.funnelRange || 'today';
  const f = funnel[range] || funnel.today || {};
  const tab = ui.signalTab || 'shifts';
  const kindFilter = ui.shiftFilter || 'all';
  const fateFilter = ui.fateFilter || 'all';
  const openExcerpts = ui.openExcerpts || {};

  const sources = sig.sources || state.sources || [];
  const enabledSources = sources.filter((s) => s.on);
  const errorSources = enabledSources.filter((s) => Boolean(s.error));

  const sd = ui.signalsData || {};
  const visibleItems = sd.items || [];
  const itemsTotal = Number(sd.itemsTotal || 0);
  const visibleShifts = sd.shifts || [];
  const visibleEmerging = sd.emerging || [];
  const cardRows = sd.cards || [];
  const activeKindMeta = kindFilter !== 'all' ? COPY.signalKinds.find((k) => k.id === kindFilter) : null;
  const todayDay = state.today?.day || state.day || '';

  const decisionStateText = (card) => {
    const dec = cardDecision(card);
    if (!dec) return '待拍板 →';
    return `已拍：${COPY.decisionLabel[dec] || dec} →`;
  };

  return `
    <div class="sig-page">
      <header class="sig-head">
        <div class="sig-head-main">
          <div>
            <h1 class="sig-lead">信号</h1>
            <p class="sig-sub">它替你刷的地方，和它筛的过程。每一条去了哪，都能查。</p>
          </div>
          <div class="sig-head-tools">
            <div class="sig-seg" role="group" aria-label="时间范围">
              <button type="button" class="${range === 'today' ? 'active' : ''}" data-action="funnel-range" data-range="today">今天</button>
              <button type="button" class="${range === 'week' ? 'active' : ''}" data-action="funnel-range" data-range="week">近 7 天</button>
            </div>
            <button type="button" class="sig-source-entry ${errorSources.length ? 'has-warn' : ''}" data-action="open-settings-sources" title="在设置中管理信号源">
              <span class="sig-health-dot ${errorSources.length ? 'warn' : 'ok'}" aria-hidden="true"></span>
              <span>信号源 ${enabledSources.length}/${sources.length}${errorSources.length ? ' · 含异常' : ''}</span>
              <span class="sig-chevron" aria-hidden="true">›</span>
            </button>
          </div>
        </div>
      </header>

      <div class="sig-funnel-tabs" role="tablist" aria-label="信号筛选阶段">
        <button type="button" role="tab" aria-selected="${tab === 'items'}"
          class="sig-funnel-tab ${tab === 'items' ? 'active' : ''}" data-action="signal-tab" data-tab="items">
          <span class="sig-funnel-num mono">${Number(f.scanned || 0).toLocaleString('en-US')}</span>
          <span class="sig-funnel-lbl">${range === 'today' ? '今天它刷了' : '近 7 天它刷了'}</span>
        </button>
        <button type="button" role="tab" aria-selected="${tab === 'shifts'}"
          class="sig-funnel-tab ${tab === 'shifts' ? 'active' : ''}" data-action="signal-tab" data-tab="shifts">
          <span class="sig-funnel-num mono">${f.formed ?? f.shifts ?? 0}</span>
          <span class="sig-funnel-lbl">筛出的变化</span>
        </button>
        <button type="button" role="tab" aria-selected="${tab === 'cards'}"
          class="sig-funnel-tab ${tab === 'cards' ? 'active' : ''}" data-action="signal-tab" data-tab="cards">
          <span class="sig-funnel-num mono">${f.cards || 0}</span>
          <span class="sig-funnel-lbl">写成卡交给你</span>
        </button>
        <button type="button" role="tab" aria-selected="${tab === 'emerging'}"
          class="sig-funnel-tab ${tab === 'emerging' ? 'active' : ''}" data-action="signal-tab" data-tab="emerging">
          <span class="sig-funnel-num mono">${f.emerging || 0}</span>
          <span class="sig-funnel-lbl">预告</span>
        </button>
      </div>

      ${tab === 'items' ? `
        <section class="sig-tab-body" aria-label="刷到的原始条目">
          <div class="sig-filter-bar">
            <div class="sig-filter-links" role="group" aria-label="按去向筛选">
              ${[
                ['all', '全部', f.scanned],
                ['shift', '入了变化', f.byFate?.shift],
                ['offtopic', '无关', f.byFate?.offtopic],
                ['weak', '低分', f.byFate?.weak],
                ['dup', '重复', f.byFate?.dup],
              ].map(([key, label, count]) => `
                <button type="button" class="sig-filter-btn ${fateFilter === key ? 'active' : ''}" data-action="sig-fate-filter" data-fate="${key}">
                  <span>${label}</span>
                  ${count != null ? `<span class="sig-filter-count mono">${count}</span>` : ''}
                </button>
              `).join('')}
            </div>
            <input id="sig-item-search" class="sig-search-input" type="search" placeholder="搜标题或来源…" value="${esc(ui.itemQuery || '')}" data-action="item-search">
          </div>

          <div class="sig-list ${sd.loading ? 'is-busy' : ''}">
            ${sd.loading && !visibleItems.length ? '<div class="sig-empty">正在读取信号明细…</div>' : visibleItems.length ? visibleItems.map((it) => {
              const fateInfo = COPY.fateMeta[it.fate] || { label: it.fate || '待处理' };
              const canRescue = it.fate && it.fate !== 'shift';
              const isOpen = Boolean(openExcerpts[it.id]);
              const shiftId = it.shiftId || it.shift?.id || '';
              const shiftTitle = it.shiftTitle || it.shift?.title || '';
              return `
                <article class="sig-item-card" data-item-card="${esc(it.id)}">
                  <div class="sig-item-top">
                    <div class="sig-item-meta">
                      <span class="sig-src-dot" aria-hidden="true"></span>
                      <span class="sig-src-name">${esc(it.sourceName || it.source)}</span>
                      ${it.from ? `<span class="sig-sep">·</span><span>${esc(it.from)}</span>` : ''}
                      ${it.at ? `<span class="sig-sep">·</span><span>${esc(formatAt(it.at))}</span>` : ''}
                    </div>
                    <div class="sig-item-right">
                      <span class="sig-fate-label ${it.fate === 'shift' ? 'is-in' : ''}">${esc(fateInfo.label)}</span>
                      ${canRescue ? `
                        <button type="button" class="sig-rescue-btn ${it.rescued ? 'is-rescued' : ''}" data-action="rescue-item" data-id="${esc(it.id)}" title="${it.rescued ? '已记为下次优先' : '捞回来，下次优先看'}">
                          <svg viewBox="0 0 24 24" fill="${it.rescued ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/></svg>
                          <span>${it.rescued ? '已捞回' : '捞'}</span>
                        </button>
                      ` : ''}
                    </div>
                  </div>

                  <div class="sig-item-title-row">
                    <a class="sig-item-title" href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer">
                      <span>${esc(it.title)}</span>
                      <span class="sig-ext-arrow" aria-hidden="true">↗</span>
                    </a>
                  </div>

                  <div class="sig-item-foot">
                    ${it.fate === 'shift' && shiftId ? `
                      <button type="button" class="sig-why-link" data-action="open-shift-detail" data-id="${esc(shiftId)}">
                        <span>↳ 归入变化：${esc(shiftTitle || '查看变化')}</span>
                        <span aria-hidden="true">›</span>
                      </button>
                    ` : `
                      <span class="sig-why-text">↳ 略过：${esc(it.reason || '未入选')}</span>
                    `}
                    ${it.summary ? `
                      <button type="button" class="sig-excerpt-toggle" data-action="toggle-item-excerpt" data-id="${esc(it.id)}" aria-expanded="${isOpen}">
                        ${isOpen ? '收起摘要 ▴' : '摘要 ▾'}
                      </button>
                    ` : ''}
                  </div>

                  ${isOpen && it.summary ? `
                    <div class="sig-item-excerpt">
                      <p>${esc(it.summary)}</p>
                    </div>
                  ` : ''}
                </article>
              `;
            }).join('') : '<div class="sig-empty">没有符合当前条件的条目。</div>'}
          </div>

          ${visibleItems.length < itemsTotal ? `
            <div class="load-more-wrap">
              <button type="button" class="btn sm" data-action="load-more-items" ${sd.loadingMore ? 'disabled' : ''}>
                ${sd.loadingMore ? '正在加载…' : `加载更多（已显示 ${visibleItems.length} / ${itemsTotal}）`}
              </button>
            </div>
          ` : ''}
        </section>
      ` : ''}

      ${tab === 'shifts' ? `
        <section class="sig-tab-body" aria-label="筛出的变化与造物配方">
          <div class="sig-filter-bar">
            <div class="sig-filter-links" role="group" aria-label="按行动杠杆分类">
              <button type="button" class="sig-filter-btn ${kindFilter === 'all' ? 'active' : ''}" data-action="shift-filter" data-kind="all">全部</button>
              ${COPY.signalKinds.map((k) => `
                <span class="sig-tip-wrap">
                  <button type="button" class="sig-filter-btn ${kindFilter === k.id ? 'active' : ''}" data-action="shift-filter" data-kind="${esc(k.id)}">${esc(k.label)}</button>
                  <span class="sig-tooltip" role="tooltip">${esc(k.tooltip)}</span>
                </span>
              `).join('')}
            </div>
            ${activeKindMeta ? `<span class="sig-kind-note">${esc(activeKindMeta.tooltip)}</span>` : ''}
          </div>

          <div class="sig-list ${sd.loading ? 'is-busy' : ''}">
            ${sd.loading && !visibleShifts.length ? '<div class="sig-empty">正在读取变化列表…</div>' : visibleShifts.length ? visibleShifts.map((s) => {
              const toolsLine = (s.recipe?.tools || []).map((t) => t.name).join(' + ');
              const isCard = s.fate === 'card';
              const statusLabel = isCard ? '已写进今日卡 ›' : (s.prioritized ? '已标明日优先 ›' : '未成卡 ›');
              const desc = isCard ? (s.contrast || s.shift) : (s.reason || s.contrast || s.shift || '暂未排进本次推卡');
              return `
                <article class="sig-card sig-shift-card" role="button" tabindex="0" data-action="open-shift-detail" data-id="${esc(s.id)}">
                  <div class="sig-card-top">
                    <div class="sig-card-k">
                      ${isCard ? '<span class="sig-live-dot" aria-hidden="true"></span>' : ''}
                      <span>${esc(s.kind || '变化')}</span>
                      <span class="sig-sep">·</span>
                      <span>${s.count ?? s.evidence?.length ?? 0} 条依据</span>
                    </div>
                    <span class="sig-card-status ${isCard ? 'is-card' : (s.prioritized ? 'is-prio' : '')}">${esc(statusLabel)}</span>
                  </div>
                  <h2 class="sig-card-title">${esc(s.title)}</h2>
                  <p class="sig-card-desc">${esc(desc)}</p>
                  ${toolsLine ? `
                    <div class="sig-card-recipe mono">用到的：${esc(toolsLine)}${s.recipe?.effort ? ` · ${esc(s.recipe.effort)}` : ''}${s.recipe?.cost ? ` · ${esc(s.recipe.cost)}` : ''}</div>
                  ` : ''}
                </article>
              `;
            }).join('') : '<div class="sig-empty">该分类下暂时没有归并出的变化。</div>'}
          </div>
        </section>
      ` : ''}

      ${tab === 'cards' ? `
        <section class="sig-tab-body" aria-label="写成卡交给你的结果">
          <div class="sig-list ${sd.loading ? 'is-busy' : ''}">
            ${sd.loading && !cardRows.length ? '<div class="sig-empty">正在读取卡片记录…</div>' : cardRows.length ? cardRows.map((c) => {
              const isToday = c.day === todayDay;
              return `
                <article class="sig-card sig-card-row" role="button" tabindex="0" data-action="open-card-from-signal" data-id="${esc(c.id)}" data-today="${isToday ? '1' : '0'}">
                  <div class="sig-card-top">
                    <div class="sig-card-k">
                      <span>${esc(c.goal || '个人方向')}</span>
                      ${!isToday && c.day ? `<span class="sig-sep">·</span><span>${esc(String(c.day).slice(5))}</span>` : ''}
                    </div>
                    <span class="sig-card-status ${!cardDecision(c) ? 'is-card' : ''}">${esc(decisionStateText(c))}</span>
                  </div>
                  <h2 class="sig-card-title">${esc(c.title)}</h2>
                  ${c.shiftId ? `
                    <div>
                      <button type="button" class="sig-why-link" data-action="open-shift-detail" data-id="${esc(c.shiftId)}">
                        <span>↳ 译自变化：${esc(c.shiftTitle || '查看变化')}</span>
                      </button>
                    </div>
                  ` : ''}
                  <div class="sig-card-desc">小念建议：${esc(COPY.decisionLabel[c.suggest] || c.suggest)} · ${esc(c.cost)} — ${esc(c.suggestWhy)}</div>
                </article>
              `;
            }).join('') : '<div class="sig-empty">这段时间没有写出新卡。</div>'}
          </div>
        </section>
      ` : ''}

      ${tab === 'emerging' ? `
        <section class="sig-tab-body" aria-label="正在成形的早期预告">
          <div class="sig-list ${sd.loading ? 'is-busy' : ''}">
            ${sd.loading && !visibleEmerging.length ? '<div class="sig-empty">正在读取早期预告…</div>' : visibleEmerging.length ? visibleEmerging.map((e) => {
              const sentToWait = Boolean(e.sentToWaitId);
              const evCount = e.count ?? e.evidence?.length ?? 0;
              return `
                <article class="sig-card sig-em-card" role="button" tabindex="0" data-action="open-emerging-detail" data-id="${esc(e.id)}">
                  <div class="sig-card-top">
                    <div class="sig-card-k">
                      <span>观察第 ${e.daysSeen || 1} 天</span>
                      <span class="sig-sep">·</span>
                      <span>已攒 ${evCount} 条线索</span>
                    </div>
                    <span class="sig-card-status ${sentToWait ? 'is-prio' : 'is-warn'}">${sentToWait ? '已转入在等 ›' : '还缺证据 ›'}</span>
                  </div>
                  <h2 class="sig-card-title">${esc(e.title)}</h2>
                  <p class="sig-em-missing">还差：${esc(e.missingEvidence || '更多实测案例')}</p>
                </article>
              `;
            }).join('') : '<div class="sig-empty">暂时没有需要提前留意的弱苗头。</div>'}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

export function renderMeView(state, ui) {
  const me = state.me || {};
  const cond = me.conditions || { invest: { hoursPerWeek: 6, budgetPerMonth: 300 }, have: [], wont: [], limits: [] };
  const chat = ui.meChat;
  const pendingList = (me.pendingDiscoveries || []).filter((p) => p.status === 'pending');
  const activeDisc = pendingList[0];

  const dimRows = COPY.dimensions.map((meta, idx) => {
    const data = (me.dimensions || []).find((d) => d.id === meta.id) || {
      id: meta.id, lit: false, updatedAt: null, summary: '', about: '', goals: [], timeline: [],
    };
    return { meta, data, idx };
  });

  const litDims = dimRows
    .filter((x) => x.data.lit)
    .sort((a, b) => toEpochMs(b.data.updatedAt) - toEpochMs(a.data.updatedAt) || a.idx - b.idx);
  const unlitDims = dimRows
    .filter((x) => !x.data.lit)
    .sort((a, b) => a.idx - b.idx);

  const renderDimRow = ({ meta, data }) => {
    const isChatting = chat?.mode === 'dimension' && chat.dimId === meta.id;
    const isJustLit = ui.justLitDimId === meta.id;
    return `
      <button type="button"
        class="me-dim-row ${data.lit ? 'is-lit' : 'is-unlit'} ${isChatting ? 'is-chatting' : ''} ${isJustLit ? 'just-lit' : ''}"
        data-action="open-me-dim" data-dim="${esc(meta.id)}">
        <div class="me-dim-top">
          <span class="me-dim-left">
            ${data.lit ? '<span class="me-lit-dot" aria-hidden="true"></span>' : ''}
            <svg class="me-dim-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${meta.icon}</svg>
            <span class="me-dim-name">${esc(meta.name)}</span>
            ${isChatting ? '<span class="me-chatting-tag">正在聊</span>' : ''}
          </span>
          <span class="me-chevron" aria-hidden="true">›</span>
        </div>
        ${data.lit && data.summary ? `<div class="me-dim-summary">${esc(data.summary)}</div>` : ''}
      </button>
    `;
  };

  const condRows = [
    {
      key: 'invest',
      label: '能投入的',
      text: `每周约 ${cond.invest?.hoursPerWeek ?? 6} 小时 · 每月 ¥${cond.invest?.budgetPerMonth ?? 300} 以内`,
      empty: false,
    },
    {
      key: 'have',
      label: '你有的',
      text: cond.have?.length ? cond.have.map((x) => x.text).join('、') : '未填写 · 点此补充你手里的牌',
      empty: !cond.have?.length,
    },
    {
      key: 'wont',
      label: '不做的',
      text: cond.wont?.length ? cond.wont.map((x) => x.text).join('、') : '未填写 · 点此写下不想碰的底线',
      empty: !cond.wont?.length,
    },
    {
      key: 'limits',
      label: '限制的',
      text: cond.limits?.length ? cond.limits.map((x) => x.text).join('、') : '未填写 · 点此写下现实节奏约束',
      empty: !cond.limits?.length,
    },
  ];

  return `
    <div class="me-page">
      <header class="me-head">
        <p class="me-eyebrow">我</p>
        <h1 class="me-lead">让它更懂你。</h1>
        <p class="me-sub">你聊过的话和定下的边界，都会直接改变明天给你的卡。</p>
      </header>

      ${activeDisc ? `
        <div class="me-confirm-bar" role="region" aria-label="小念的新发现">
          <div class="me-confirm-body">
            <span class="me-confirm-dot" aria-hidden="true"></span>
            <div>
              <div class="me-confirm-text">
                ${esc(activeDisc.text)}
                ${pendingList.length > 1 ? `<span class="me-confirm-count">1/${pendingList.length}</span>` : ''}
              </div>
              <div class="me-confirm-ev">${esc(activeDisc.evidence)}</div>
            </div>
          </div>
          <div class="me-confirm-actions">
            <button type="button" class="btn primary sm" data-action="confirm-discovery" data-id="${esc(activeDisc.id)}">记下</button>
            <button type="button" class="btn ghost sm" data-action="dismiss-discovery" data-id="${esc(activeDisc.id)}">不用</button>
          </div>
        </div>
      ` : ''}

      <section class="me-section" aria-label="认识你与方向维度">
        <div class="me-sec-head">
          <h2 class="me-sec-title">方向维度</h2>
          <button type="button" class="me-text-btn" data-action="summarize-discoveries" ${ui.busySummarize ? 'disabled' : ''}>
            ${ui.busySummarize ? '归纳中…' : '从反馈找新认识'}
          </button>
        </div>
        <div class="me-dim-list">
          ${litDims.map(renderDimRow).join('')}
          ${litDims.length && unlitDims.length ? '<div class="me-group-divider" aria-hidden="true"></div>' : ''}
          ${unlitDims.map(renderDimRow).join('')}
        </div>
      </section>

      <section class="me-section" aria-label="我的条件">
        <div class="me-sec-head">
          <h2 class="me-sec-title">我的条件</h2>
          <button type="button" class="me-text-btn ${chat?.mode === 'conditions' ? 'active' : ''}" data-action="open-cond-chat">聊聊更新</button>
        </div>
        <div class="me-cond-list">
          ${condRows.map((row) => `
            <button type="button" class="me-cond-row" data-action="open-cond-edit" data-key="${esc(row.key)}">
              <span class="me-cond-label">${esc(row.label)}</span>
              <span class="me-cond-val ${row.empty ? 'is-empty' : ''}">${esc(row.text)}</span>
              <span class="me-chevron" aria-hidden="true">›</span>
            </button>
          `).join('')}
        </div>
      </section>
    </div>
  `;
}

export function renderMeChatPane(state, ui) {
  if (ui.route !== 'me' || !ui.meChat) return '';
  const chat = ui.meChat;
  const isCond = chat.mode === 'conditions';
  const dimMeta = !isCond ? COPY.dimensions.find((d) => d.id === chat.dimId) : null;
  const currentDim = !isCond ? (state.me?.dimensions || []).find((d) => d.id === chat.dimId) : null;
  const title = isCond ? '小念 · 更新我的条件' : `小念 · 聊聊「${dimMeta?.name || ''}」`;
  const sub = isCond ? '说说最近的时间、手头条件或新限制' : '不限轮次，聊透再记下来';
  const isBusy = Boolean(ui.busyMeChat);
  const hasModel = Boolean(state.llm?.live);

  let lastAssistantIdx = -1;
  (chat.messages || []).forEach((m, i) => {
    if (m.role === 'assistant') lastAssistantIdx = i;
  });

  const condPreviewItems = [];
  if (isCond && chat.draft) {
    const ch = chat.draft;
    if (ch.hoursPerWeek != null) condPreviewItems.push({ label: '能投入的', text: `每周约 ${ch.hoursPerWeek} 小时` });
    if (ch.budgetPerMonth != null) condPreviewItems.push({ label: '能投入的', text: `每月 ¥${ch.budgetPerMonth} 以内` });
    (ch.addHave || []).forEach((t) => condPreviewItems.push({ label: '新增「你有的」', text: t }));
    (ch.addWont || []).forEach((t) => condPreviewItems.push({ label: '新增「不做的」', text: t }));
    (ch.addLimit || []).forEach((t) => condPreviewItems.push({ label: '新增「限制的」', text: t }));
  }

  return `
    <div class="chat-inner">
      <div class="chat-head">
        <button type="button" class="chat-back-btn" data-action="close-me-chat" aria-label="返回">← 返回</button>
        <div class="chat-title-group">
          <span class="chat-avatar" aria-hidden="true">念</span>
          <div>
            <strong class="chat-title">${esc(title)}</strong>
            <div class="chat-subtitle">${esc(sub)}</div>
          </div>
        </div>
        <button type="button" class="chat-close-btn" data-action="close-me-chat" aria-label="关闭对话栏">×</button>
      </div>

      <div class="chat-body" id="chat-scroll">
        ${!hasModel ? `
          <div class="state-banner warn">
            <span>对话生成需要启用大模型；你也可以直接在左侧点对应条目「手动编辑」。</span>
            <button type="button" class="btn sm primary" data-action="open-settings-tab" data-tab="models">去配置</button>
          </div>
        ` : ''}

        ${(chat.messages || []).map((m, idx) => {
          if (m.role === 'user') {
            return `<div class="chat-row user"><div class="chat-bubble user">${esc(m.content)}</div></div>`;
          }
          const showOptions = idx === lastAssistantIdx && Array.isArray(m.options) && m.options.length > 0 && !isBusy;
          return `
            <div class="chat-row assistant">
              <div class="chat-bubble assistant">${esc(m.content)}</div>
              ${showOptions ? `
                <div class="chat-options" role="group" aria-label="快捷回答选项">
                  ${m.options.map((opt, oi) => `
                    <button type="button" class="chat-opt-btn" data-action="me-chat-option" data-idx="${oi}" ${!hasModel ? 'disabled' : ''}>${esc(opt)}</button>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}

        ${isBusy ? '<div class="chat-row assistant"><div class="chat-bubble assistant faint">小念在整理回应…</div></div>' : ''}

        ${chat.draft && (!isCond || condPreviewItems.length) ? `
          <div class="chat-preview-card">
            <div class="chat-preview-head">
              <strong>${isCond ? '整理好的条件调整' : `「${esc(dimMeta?.name || '')}」小念理解预览`}</strong>
              ${chat.savedRound === chat.round ? '<span class="chat-saved-tag">已同步左侧 ✓</span>' : ''}
            </div>

            ${isCond ? `
              <div class="chat-preview-list">
                ${condPreviewItems.map((it) => `
                  <div class="chat-preview-item"><span class="faint">${esc(it.label)}：</span><span>${esc(it.text)}</span></div>
                `).join('')}
              </div>
              <div class="chat-preview-foot">
                <button type="button" class="btn primary sm" data-action="commit-me-chat" ${chat.savedRound === chat.round ? 'disabled' : ''}>
                  ${chat.savedRound === chat.round ? '已更新到「我的条件」' : '确认更新条件'}
                </button>
                <span class="faint" style="font-size:12px;">还可继续补充</span>
              </div>
            ` : `
              <div class="chat-preview-block">
                <div class="chat-preview-k">关于你</div>
                <div class="chat-preview-v">${esc(chat.draft.about || '')}</div>
              </div>
              <div class="chat-preview-block">
                <div class="chat-preview-k">目标</div>
                ${chat.draft.goals?.length
                  ? `<ul class="chat-preview-ul">${chat.draft.goals.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`
                  : '<div class="chat-preview-v faint">暂未定具体目标，先按对你的了解留心机会</div>'}
              </div>
              <div class="chat-preview-block">
                <div class="chat-preview-k">列表摘要</div>
                <div class="chat-preview-v">${esc(chat.draft.summary || '')}</div>
              </div>
              <div class="chat-preview-foot">
                <button type="button" class="btn primary sm" data-action="commit-me-chat" ${chat.savedRound === chat.round ? 'disabled' : ''}>
                  ${chat.savedRound === chat.round ? '已点亮并同步左侧 ✓' : (currentDim?.lit ? '更新这张卡' : '写入并点亮')}
                </button>
                <span class="faint" style="font-size:12px;">还可继续往下聊微调</span>
              </div>
            `}
          </div>
        ` : ''}
      </div>

      <div class="chat-foot">
        <form class="chat-input-wrap" data-action="me-chat-send">
          <input class="chat-input" name="msg" placeholder="或者直接说说你的想法…" autocomplete="off" ${isBusy || !hasModel ? 'disabled' : ''} required>
          <button class="chat-send-btn" type="submit" aria-label="发送" ${isBusy || !hasModel ? 'disabled' : ''}>↑</button>
        </form>
      </div>
    </div>
  `;
}

export function summarizeUserAgent(ua) {
  const raw = String(ua || '').trim();
  if (!raw) return '客户端 / 本机请求';
  let browser = '浏览器';
  if (/Edg\//i.test(raw)) browser = 'Edge';
  else if (/Chrome\//i.test(raw) && !/Edg\//i.test(raw)) browser = 'Chrome';
  else if (/Firefox\//i.test(raw)) browser = 'Firefox';
  else if (/Safari\//i.test(raw) && !/Chrome\//i.test(raw)) browser = 'Safari';
  else if (/curl\//i.test(raw)) browser = 'curl';

  let os = '';
  if (/iPhone|iPad/i.test(raw)) os = 'iPhone / iPad';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/Macintosh|Mac OS X/i.test(raw)) os = 'macOS';
  else if (/Windows/i.test(raw)) os = 'Windows';
  else if (/Linux/i.test(raw)) os = 'Linux';

  return os ? `${browser} · ${os}` : browser;
}

export function renderAuthView(auth) {
  const isSetup = Boolean(auth.setupRequired);
  const mode = isSetup ? 'setup' : (auth.mode === 'register' ? 'register' : 'login');
  const busy = Boolean(auth.submitting);
  const title = isSetup
    ? (auth.legacyDataPresent ? '认领并初始化主人账号' : '初始化主人账号')
    : mode === 'register' ? '凭邀请码注册' : '登录 Nian';

  return `
    <section class="auth-card" aria-label="${esc(title)}">
      <div class="auth-brand-row">
        <span class="brand-mark" aria-hidden="true">
          <span class="brand-dot"></span>
          <span class="brand-char">念</span>
        </span>
        <div>
          <div class="auth-brand-name">Nian</div>
          <div class="auth-brand-tag">每天只为你留最值得拍板的决定</div>
        </div>
      </div>

      <div class="auth-head">
        <h1 class="auth-title">${esc(title)}</h1>
        ${isSetup ? '<p class="auth-sub">创建本机的第一位主人账号后，你的档案、决策和模型凭据会独立保存在个人空间里。</p>' : ''}
        ${mode === 'register' ? '<p class="auth-sub">注册后将拥有独立空间与自有模型密钥配置。</p>' : ''}
      </div>

      ${isSetup && auth.legacyDataPresent ? `
        <div class="auth-legacy-note">
          检测到本机已有历史记录与模型配置，创建主人账号后将自动迁移归属于你，不会丢失。
        </div>
      ` : ''}

      ${auth.error ? `
        <div class="auth-error" role="alert">${esc(auth.error)}</div>
      ` : ''}

      ${isSetup ? `
        <form class="auth-form" data-action="auth-setup">
          <label class="auth-field">
            <span>账号名 / 邮箱</span>
            <input class="input" name="username" value="${esc(auth.draftUsername || '')}" placeholder="例如：ecc 或 name@example.com" autocomplete="username" minlength="3" maxlength="64" required>
          </label>
          <label class="auth-field">
            <span>怎么称呼你（可选）</span>
            <input class="input" name="displayName" value="${esc(auth.draftDisplayName || '')}" placeholder="默认使用账号名" maxlength="40">
          </label>
          <label class="auth-field">
            <span>设置密码（至少 8 位）</span>
            <input class="input" type="password" name="password" placeholder="8–128 位字符" autocomplete="new-password" minlength="8" maxlength="128" required>
          </label>
          <label class="auth-field">
            <span>确认密码</span>
            <input class="input" type="password" name="confirmPassword" placeholder="再输入一次密码" autocomplete="new-password" minlength="8" maxlength="128" required>
          </label>
          <button class="btn primary auth-submit" type="submit" ${busy ? 'disabled' : ''}>
            ${busy ? '正在初始化…' : (auth.legacyDataPresent ? '认领并进入小念' : '创建并进入小念')}
          </button>
        </form>
      ` : mode === 'register' ? `
        <form class="auth-form" data-action="auth-register">
          <label class="auth-field">
            <span>邀请码</span>
            <input class="input mono" name="inviteCode" value="${esc(auth.draftInviteCode || '')}" placeholder="例如：NIAN-XXXX-XXXX" autocomplete="off" required>
          </label>
          <label class="auth-field">
            <span>账号名 / 邮箱</span>
            <input class="input" name="username" value="${esc(auth.draftUsername || '')}" placeholder="3–64 位字母、数字或邮箱" autocomplete="username" minlength="3" maxlength="64" required>
          </label>
          <label class="auth-field">
            <span>怎么称呼你（可选）</span>
            <input class="input" name="displayName" value="${esc(auth.draftDisplayName || '')}" placeholder="默认使用账号名" maxlength="40">
          </label>
          <label class="auth-field">
            <span>设置密码（至少 8 位）</span>
            <input class="input" type="password" name="password" placeholder="8–128 位字符" autocomplete="new-password" minlength="8" maxlength="128" required>
          </label>
          <button class="btn primary auth-submit" type="submit" ${busy ? 'disabled' : ''}>
            ${busy ? '正在注册…' : '注册并登录'}
          </button>
        </form>
        <div class="auth-switch">
          <button type="button" class="mini-link" data-action="switch-auth-mode" data-mode="login">已有账号？返回登录</button>
        </div>
      ` : `
        <form class="auth-form" data-action="auth-login">
          <label class="auth-field">
            <span>账号名 / 邮箱</span>
            <input class="input" name="username" value="${esc(auth.draftUsername || '')}" placeholder="输入你的账号名或邮箱" autocomplete="username" required>
          </label>
          <label class="auth-field">
            <span>密码</span>
            <input class="input" type="password" name="password" placeholder="输入密码" autocomplete="current-password" required>
          </label>
          <label class="auth-remember">
            <input type="checkbox" name="remember" checked>
            <span>在这个设备上保持登录（30 天）</span>
          </label>
          <button class="btn primary auth-submit" type="submit" ${busy ? 'disabled' : ''}>
            ${busy ? '正在登录…' : '登录'}
          </button>
        </form>
        <div class="auth-switch">
          ${auth.registrationEnabled
            ? '<button type="button" class="mini-link" data-action="switch-auth-mode" data-mode="register">有邀请码？注册账号</button>'
            : '<button type="button" class="mini-link muted" data-action="switch-auth-mode" data-mode="register">当前仅限受邀注册 · 凭邀请码加入</button>'}
        </div>
      `}
    </section>
  `;
}
