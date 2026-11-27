import { COPY } from './copy.js';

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

export function computeEnergySummary(state) {
  const active = state.follow.trials.filter((t) => !t.result);
  const usedHours = active.reduce((sum, t) => sum + (Number(t.weeklyHours) || 0), 0);
  const maxSlots = state.follow.slots.maxSlots;
  const budget = state.follow.slots.weeklyBudgetHours;
  return {
    maxSlots,
    usedSlots: active.length,
    isFull: active.length >= maxSlots,
    budget,
    usedHours,
    remainingHours: Math.max(0, +(budget - usedHours).toFixed(1)),
  };
}

export function formatDuration(ms) {
  const sec = Math.max(12, Math.round(ms / 1000));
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
  const coreAllDecided = coreCards.length > 0 && coreCards.every((c) => Boolean(c.decision));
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
  if (card.decision === 'try') return `已放进跟进，${card.test?.days || 7} 天后来问你结果。`;
  if (card.decision === 'wait') {
    if (card.slot === 'awaken') return '好，继续替你盯着，有新动静再叫你。';
    return `等到“${card.waitFor || '条件更成熟'}”再叫你。`;
  }
  return '一个月后告诉你后来怎样了。';
}

function renderHowHeDidIt(recipe) {
  if (!recipe) return '';
  return `
    <div class="today-recipe">
      <ul class="today-recipe-tools">
        ${(recipe.tools || []).map((t) => `
          <li><strong>${esc(t.name)}</strong><span class="faint"> — </span><span>${esc(t.role)}</span></li>
        `).join('')}
      </ul>
      <div class="today-recipe-meta">
        <span>投入与花费：${esc(recipe.effort || '—')} · ${esc(recipe.cost || '—')}</span>
      </div>
      ${recipe.references?.length ? `
        <div class="today-recipe-refs">
          参考：${recipe.references.map((r) => `<a class="today-sig-link" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a>`).join(' · ')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderDeckCard(card, state, deck) {
  const isFixed = card.tier === 'blueprint';
  const patch = card.draftPatch;
  const effectiveYours = card.blueprint?.coreBet || patch?.yours || card.yours;
  const effectiveCost = patch?.cost || card.cost;
  const effectiveSteps = card.blueprint?.steps || patch?.test?.steps || card.test?.steps || [];
  const effectivePass = card.blueprint?.passLine || patch?.test?.pass || card.test?.pass || '';
  const effectiveStop = card.blueprint?.stopLine || patch?.test?.stop || card.test?.stop || '';
  const energy = computeEnergySummary(state);
  const launchTargetId = state.settings?.defaultLaunchTarget || 'claude-code';
  const launchTargetName = COPY.launchTargets.find((x) => x.id === launchTargetId)?.name || 'Claude Code';
  const isRefining = state.ui?.todayRefineId === card.id;

  const wildBanner = card.slot === 'wild' ? `
    <div class="wild-intro">
      <span>${deck.coreAllDecided ? '三张拍完了。还有一张野的，不算数，看看就好。' : '多给你一张野的，不算在每天 3 张里，看看就好。'}</span>
      <button type="button" class="wild-skip-btn" data-action="skip-wild">${deck.coreAllDecided ? '不看了' : '回到前面'}</button>
    </div>
  ` : '';

  if (card.decision) {
    const reasons = COPY.decisionReasons[card.decision] || COPY.passReasons;
    return `
      ${wildBanner}
      <article class="today-card is-decided" data-card-id="${esc(card.id)}">
        <div class="stamp ${state.ui?.freshStampId === card.id ? 'stamp-in' : ''}" role="img" aria-label="已拍板：${esc(COPY.decisionLabel[card.decision])}">
          ${esc(COPY.decisionMark[card.decision] || '')}
        </div>
        <div class="today-card-meta">
          <span>${esc(cardMetaLabel(card))}</span>
          <span class="meta-sep">·</span>
          <span>已拍板：${esc(COPY.decisionLabel[card.decision])}</span>
        </div>
        <h2 class="today-card-title">${esc(card.title)}</h2>
        <p class="today-after">${esc(afterDecisionText(card))}</p>
        ${card.reason ? `
          <p class="today-reason-saved">你的理由：${esc(card.reason)}</p>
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
        </div>
      </article>
    `;
  }

  return `
    ${wildBanner}
    <article class="today-card ${isFixed ? 'is-fixed' : ''} ${isRefining ? 'is-refining' : ''}" data-card-id="${esc(card.id)}">
      <div class="today-card-meta">
        <span>${esc(cardMetaLabel(card))}</span>
        ${isFixed ? '<span class="meta-sep">·</span><span class="meta-fixed">已定稿</span>' : ''}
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
            <strong>${esc(COPY.decisionLabel[card.suggest])}</strong>
            <span class="faint"> — </span>${esc(card.suggestWhy)}${energy.isFull && card.suggest === 'try' ? '（这周在试的已经满了）' : ''}
          </dd>
        </div>
      </dl>

      <div class="today-layer-toggles">
        <button type="button" class="layer-toggle ${card.openSection === 'how' ? 'active' : ''}"
          data-action="toggle-how" data-id="${esc(card.id)}" aria-expanded="${card.openSection === 'how'}">
          怎么做 ${card.openSection === 'how' ? '▴' : '▾'}
        </button>
        <button type="button" class="layer-toggle ${card.openSection === 'why' ? 'active' : ''}"
          data-action="toggle-why" data-id="${esc(card.id)}" aria-expanded="${card.openSection === 'why'}">
          为什么这么说 ${card.openSection === 'why' ? '▴' : '▾'}
        </button>
      </div>

      ${card.openSection === 'how' ? `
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
              <h4>他是怎么做到的</h4>
              ${renderHowHeDidIt(card.recipe)}
            </section>
          ` : ''}
        </div>
      ` : ''}

      ${card.openSection === 'why' ? `
        <div class="today-detail">
          <section class="today-detail-sec">
            <h4>发生了什么</h4>
            <ul class="today-signals">
              ${(card.signals || []).map((s) => `
                <li>
                  <span class="today-sig-src">${esc(s.src)}</span>
                  ${safeUrl(s.url) !== '#'
                    ? `<a class="today-sig-link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ↗</a>`
                    : `<span>${esc(s.title)}</span>`}
                  <span class="faint">${esc(s.when)}</span>
                </li>
              `).join('')}
            </ul>
          </section>
          <section class="today-detail-sec">
            <h4>什么变得可能了</h4>
            <p>${esc(card.shift)}</p>
          </section>
          <section class="today-detail-sec">
            <h4>为什么是你</h4>
            <ul class="today-bullets">${(card.fit || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
          </section>
          <section class="today-detail-sec">
            <h4>反方意见</h4>
            <ul class="today-bullets">${(card.against || []).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
          </section>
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
          <button type="button" class="today-link-btn is-accent" data-action="open-launch" data-id="${esc(card.id)}">交给 ${esc(launchTargetName)} 开工</button>
        `}
      </div>
    </article>
  `;
}

function renderClosingSlide(state, deck) {
  const t = state.today;
  const elapsedText = formatDuration((t.finishedAt || Date.now()) - t.seenAt);
  const pendingBacklog = (t.backlogCards || []).filter((b) => !b.decision).length;
  return `
    <article class="today-card today-closing-card">
      <div class="today-card-meta">今日拍板完成</div>
      <h2 class="today-card-title">${esc(COPY.closingBanner(deck.coreCards.length, elapsedText))}</h2>
      <p class="today-card-hook">所有决定已同步进「跟进」，点上方圆点可以随时回去改主意。</p>
      <div class="today-closing-actions">
        <a class="btn primary" href="#/follow">去看跟进 →</a>
      </div>

      ${(t.backlogCards || []).length ? `
        <div class="today-backlog">
          <div class="today-backlog-head">
            <strong>前几天没拍的（${pendingBacklog} 件）</strong>
            <span class="faint">过了三天就不再拿出来</span>
          </div>
          <div class="today-backlog-list">
            ${t.backlogCards.map((b) => `
              <div class="today-backlog-row">
                <div class="today-backlog-info">
                  <div class="today-backlog-meta">${esc(b.day)} · ${esc(b.goal)}</div>
                  <div class="today-backlog-title">${esc(b.title)}</div>
                  <div class="today-backlog-hook">${esc(b.hook)}</div>
                </div>
                <div class="today-backlog-actions">
                  ${b.decision ? `<span class="today-backlog-done">已选：${esc(COPY.decisionLabel[b.decision])}</span>` : `
                    <button class="btn sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="try">试一下</button>
                    <button class="btn sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="wait">再等等</button>
                    <button class="btn ghost sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="pass">不做</button>
                  `}
                </div>
              </div>
            `).join('')}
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
          <div class="due-modal-actions">
            <button class="btn primary sm" type="button" data-action="resolve-due" data-id="${esc(due.id)}" data-r="win">成了，继续做</button>
            <button class="btn sm" type="button" data-action="resolve-due" data-id="${esc(due.id)}" data-r="pivot">再试几天</button>
            <button class="btn ghost sm" type="button" data-action="resolve-due" data-id="${esc(due.id)}" data-r="stop">没成，停掉</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderTodayRefinePane(state) {
  if (state.ui?.route !== 'today' || !state.ui?.todayRefineId) return '';
  const card = (state.today?.cards || []).find((c) => c.id === state.ui.todayRefineId);
  if (!card) return '';
  const patch = card.draftPatch;
  const previewYours = patch?.yours || card.yours;
  const previewCost = patch?.cost || card.cost;
  const previewSteps = patch?.test?.steps || card.test?.steps || [];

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

        ${card.refineMessages?.length ? card.refineMessages.map((m) => `
          <div class="chat-row ${m.role === 'user' ? 'user' : 'assistant'}">
            <div class="chat-bubble ${m.role === 'user' ? 'user' : 'assistant'}">${esc(m.content)}</div>
          </div>
        `).join('') : `
          <div class="chat-row assistant">
            <div class="chat-bubble assistant">点一个快捷切口，或者直接告诉我想怎么调，我帮你压实成能动手的样子。</div>
          </div>
        `}

        <div class="today-refine-capsules">
          ${COPY.refineCapsules.map((c) => `
            <button type="button" class="chat-opt-btn" data-action="refine-capsule" data-id="${esc(card.id)}" data-key="${esc(c.key)}">${esc(c.label)}</button>
          `).join('')}
        </div>
      </div>

      <div class="chat-foot today-refine-foot">
        <form class="chat-input-wrap" data-action="refine-submit" data-id="${esc(card.id)}">
          <input class="chat-input" name="msg" placeholder="例如：去掉后端，只留纯前端和 1 个样本" autocomplete="off" required>
          <button class="btn primary sm" type="submit" style="border-radius:99px;">发送</button>
        </form>
        <div class="today-refine-actions">
          <button type="button" class="btn primary sm" data-action="forge-blueprint" data-id="${esc(card.id)}">就这么定</button>
          <button type="button" class="btn ghost sm" data-action="close-today-refine">收起</button>
        </div>
      </div>
    </div>
  `;
}

export function renderTodayView(state) {
  const t = state.today;
  const deck = getTodayDeck(state);
  const dueList = (t.dueTrials || []).filter((d) => !d.resolved);
  const mainCount = deck.mainCards.length;
  const awakenCount = deck.awakenCards.length;

  let lead = '';
  let sub = '';
  if (!deck.ordered.length) {
    lead = `今天替你看了 ${t.scannedCount} 条，还没写成卡。`;
    sub = `${esc(COPY.emptyToday(t.scannedCount))} <a class="today-inline-link" href="#/signals">去看信号漏斗</a>`;
  } else if (deck.coreAllDecided) {
    lead = `今天的 ${deck.coreCards.length} 件事拍完了。`;
    sub = `用时 ${formatDuration((t.finishedAt || Date.now()) - t.seenAt)}。${deck.wildCards.length ? '还有一张额外的野卡，看看就好。' : '<a class="today-inline-link" href="#/follow">去看跟进</a>'}`;
  } else {
    lead = mainCount > 0
      ? `今天替你看了 ${t.scannedCount} 条，<br>值得你拍板的有 <span class="today-accent">${mainCount}</span> 件。`
      : `今天替你看了 ${t.scannedCount} 条，没有新的主卡。`;
    const awakenNote = awakenCount > 0
      ? `<span class="today-sub-awaken">另外，你等的${awakenCount === 1 ? '一件事' : ` ${awakenCount} 件事`}有动静了。</span>`
      : '';
    sub = `其余的都替你略过了。<a class="today-inline-link" href="#/signals">看它是怎么筛的</a>${awakenNote}`;
  }

  const slides = deck.slides;
  const idx = Math.max(0, Math.min(state.ui?.todayIndex || 0, Math.max(0, slides.length - 1)));
  const currentSlide = slides[idx];
  const dir = state.ui?.todayDir;
  const slideAnimClass = dir === 'next' ? 'slide-in-right' : dir === 'prev' ? 'slide-in-left' : '';

  return `
    <div class="today-page">
      <header class="today-head">
        <p class="today-eyebrow">${esc(formatTodayDate(t.day))}</p>
        <h1 class="today-lead">${lead}</h1>
        <p class="today-sub">${sub}</p>
      </header>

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
          <div class="deck-dots" role="tablist" aria-label="卡片进度">
            ${slides.map((s, i) => {
              if (s.type === 'closing') {
                return `<button type="button" class="deck-dot is-closing ${i === idx ? 'is-current' : ''}" data-action="today-goto" data-index="${i}" aria-label="收尾页" aria-selected="${i === idx}"></button>`;
              }
              const slotClass = s.card.slot === 'awaken' ? 'is-awaken' : s.card.slot === 'wild' ? 'is-wild' : 'is-main';
              const decidedClass = s.card.decision ? 'is-decided' : '';
              return `<button type="button" class="deck-dot ${slotClass} ${decidedClass} ${i === idx ? 'is-current' : ''}" data-action="today-goto" data-index="${i}" aria-label="第 ${i + 1} 张：${esc(s.card.title)}" aria-selected="${i === idx}"></button>`;
            }).join('')}
          </div>

          <div class="deck-stage">
            <button type="button" class="deck-nav prev" data-action="today-prev" ${idx <= 0 ? 'disabled' : ''} aria-label="上一张">‹</button>
            <div class="deck-viewport ${slideAnimClass}">
              ${currentSlide.type === 'closing' ? renderClosingSlide(state, deck) : renderDeckCard(currentSlide.card, state, deck)}
            </div>
            <button type="button" class="deck-nav next" data-action="today-next" ${idx >= slides.length - 1 ? 'disabled' : ''} aria-label="下一张">›</button>
          </div>

          ${slides.length > 1 ? '<p class="mobile-swipe-hint">左右滑动翻页 · 点击上方按钮拍板</p>' : ''}
        </section>
      ` : `
        <div class="today-card">
          <p>${esc(COPY.emptyToday(t.scannedCount))}</p>
          <div style="margin-top:12px;"><a class="btn sm" href="#/signals">查看信号漏斗</a></div>
        </div>
      `}
    </div>
  `;
}

export function renderFollowView(state) {
  const tab = state.ui.followTab || 'trials';
  const energy = computeEnergySummary(state);
  const activeTrials = state.follow.trials.filter((t) => !t.result);
  const waits = state.follow.waits;
  const ledger = state.follow.ledger;
  const pct = Math.min(100, Math.round((energy.usedHours / energy.budget) * 100));

  return `
    <div class="page-head">
      <div>
        <h1 class="page-title">跟进</h1>
        <p class="page-sub">克制精力管理、替你养长期念头，以及判断力战绩对账</p>
      </div>
      <div class="tabs" role="tablist">
        <button class="tab ${tab === 'trials' ? 'active' : ''}" type="button" data-action="follow-tab" data-tab="trials">在试 (${activeTrials.length}/${energy.maxSlots})</button>
        <button class="tab ${tab === 'waits' ? 'active' : ''}" type="button" data-action="follow-tab" data-tab="waits">在等 (${waits.length})</button>
        <button class="tab ${tab === 'ledger' ? 'active' : ''}" type="button" data-action="follow-tab" data-tab="ledger">对账 · 战绩</button>
      </div>
    </div>

    ${tab === 'trials' ? `
      <div class="energy-meter">
        <div class="meter-top">
          <div>
            <strong>本周主力精力槽位</strong>
            <span class="muted" style="margin-left:8px;font-size:13px;">占用 <span class="mono">${energy.usedSlots} / ${energy.maxSlots}</span> 席 · 已安排 <span class="mono">${energy.usedHours}h</span> · 剩余 <span class="mono">${energy.remainingHours}h</span></span>
          </div>
          <div class="slot-dots" aria-hidden="true">
            ${Array.from({ length: energy.maxSlots }).map((_, i) => `<span class="slot-pip ${i < energy.usedSlots ? 'used' : ''}"></span>`).join('')}
          </div>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        ${energy.isFull ? `<div class="pill warn" style="justify-self:start;">主力槽位已满 · 小念会在每日出卡时自动建议先收口或再等等</div>` : ''}
      </div>

      ${activeTrials.length ? activeTrials.map((tr) => {
        const doneCount = tr.steps.filter((s) => s.done).length;
        return `
          <article class="trial-card ${tr.tier === 'blueprint' ? 'is-blueprint' : ''}">
            <div class="card-top">
              <div class="card-badges">
                <span class="pill">${esc(tr.goal)}</span>
                ${tr.serial ? `<span class="bp-serial">${esc(tr.serial)}</span>` : ''}
                ${tr.launchTarget ? `<span class="pill accent">已发射 → ${esc(COPY.launchTargets.find((x) => x.id === tr.launchTarget)?.name || tr.launchTarget)}</span>` : ''}
              </div>
              <span class="mono muted" style="font-size:12px;">第 ${tr.day}/${tr.total} 天 · ${tr.weeklyHours}h/周</span>
            </div>

            <h3>${esc(tr.title)}</h3>

            <div class="chk-list">
              <div class="card-top" style="font-size:12px;color:var(--ink-3);margin-bottom:2px;">
                <span>阶段节点</span>
                <span class="mono">${doneCount}/${tr.steps.length}</span>
              </div>
              ${tr.steps.map((s, idx) => `
                <label class="chk-item ${s.done ? 'done' : ''}">
                  <input type="checkbox" ${s.done ? 'checked' : ''} data-action="toggle-step" data-id="${esc(tr.id)}" data-idx="${idx}">
                  <span>${esc(s.t)}</span>
                </label>
              `).join('')}
            </div>

            <div style="display:grid;gap:4px;font-size:13px;padding:10px 12px;border-radius:10px;background:var(--surface-2);">
              <div><strong>通关线：</strong>${esc(tr.pass)}</div>
              <div class="muted"><strong>撤退止损线：</strong>${esc(tr.stop)}</div>
            </div>

            ${tr.notes?.length ? `
              <div class="notes-list">
                ${tr.notes.map((n) => `<div class="note-row"><span class="mono faint">[${esc(n.at)}]</span> ${n.kind === 'blocker' ? '⚠ ' : ''}${esc(n.text)}</div>`).join('')}
              </div>
            ` : ''}

            <form class="refine-form" data-action="add-trial-note" data-id="${esc(tr.id)}">
              <input class="input" name="note" placeholder="随手记一句进展或卡点（回车记入）" required>
              <button class="btn sm" type="submit">记一笔</button>
            </form>

            <div class="card-actions" style="margin-top:4px;">
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="btn primary sm" type="button" data-action="settle-trial" data-id="${esc(tr.id)}" data-r="win">通关 · 成为作品</button>
                <button class="btn ghost sm" type="button" data-action="settle-trial" data-id="${esc(tr.id)}" data-r="stop">安全止损</button>
              </div>
              <button class="btn sm" type="button" data-action="open-trial-launch" data-id="${esc(tr.id)}">再看发射规格</button>
            </div>
          </article>
        `;
      }).join('') : `<div class="panel"><p class="muted">当前没有占槽的试做，去「今日」挑一件心动的事动手吧。</p></div>`}
    ` : ''}

    ${tab === 'waits' ? `
      <div class="card-top">
        <p class="muted" style="font-size:13px;">把此刻做不了的长期梦想交给小念替你守着，条件齐了自动叫醒你。</p>
        <button class="btn primary sm" type="button" data-action="open-wish">+ 种一个念头</button>
      </div>

      ${state.signals.drops?.length ? `
        <section class="panel" style="padding:14px 16px;gap:8px;" aria-label="你丢给小念的线索">
          <div class="card-top">
            <strong style="font-size:13.5px;">你丢给小念 · 待评估线索（${state.signals.drops.length}）</strong>
            <button class="btn ghost sm" type="button" data-action="open-drop">+ 再丢一条</button>
          </div>
          ${state.signals.drops.map((d) => `
            <div class="row-item" style="padding:8px 0;">
              <div style="flex:1;min-width:200px;">
                <div style="font-size:13.5px;font-weight:500;">${esc(d.text)}</div>
                <div class="faint" style="font-size:12px;margin-top:2px;">${esc(d.when)} · ${esc(d.status)}</div>
              </div>
            </div>
          `).join('')}
        </section>
      ` : ''}

      ${waits.map((w) => `
        <article class="wait-card">
          <div class="card-top">
            <div class="card-badges">
              <span class="pill live"><span class="live-dot"></span>追踪中 · 已守候 ${w.sinceDays} 天</span>
              <span class="pill ${w.origin === 'wish' ? 'accent' : ''}">${w.origin === 'wish' ? '主动种下的梦想' : '来自旧卡再等等'}</span>
            </div>
            <span class="faint mono" style="font-size:11.5px;">上次扫描 ${esc(w.lastChecked)}</span>
          </div>

          <h3>${esc(w.title)}</h3>
          <p class="muted" style="font-size:13px;">触发条件：${esc(w.waitFor)}</p>

          <div class="puzzle-grid">
            ${(w.readyItems || []).map((r) => `<div class="puzzle-block ready"><span>✓</span><span><strong>已就绪：</strong>${esc(r)}</span></div>`).join('')}
            ${(w.missingItems || []).map((m) => `<div class="puzzle-block missing"><span>◌</span><span><strong>待补齐：</strong>${esc(m)}</span></div>`).join('')}
          </div>

          <div class="card-actions" style="margin-top:4px;">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn sm" type="button" data-action="simulate-awaken" data-id="${esc(w.id)}">模拟条件齐备 → 觉醒回今日</button>
              <button class="btn ghost sm" type="button" data-action="drop-wait" data-id="${esc(w.id)}">放掉不养了</button>
            </div>
          </div>
        </article>
      `).join('')}
    ` : ''}

    ${tab === 'ledger' ? `
      <div class="stats-4">
        <div class="stat-tile"><span class="faint" style="font-size:12px;">替你过滤噪音</span><div class="stat-num">${ledger.stats.filteredNoise}</div></div>
        <div class="stat-tile"><span class="faint" style="font-size:12px;">本月严肃拍板</span><div class="stat-num">${ledger.stats.decidedCount}</div></div>
        <div class="stat-tile"><span class="faint" style="font-size:12px;">铸成作品金卡</span><div class="stat-num">${ledger.stats.forgedWins}</div></div>
        <div class="stat-tile"><span class="faint" style="font-size:12px;">神预判避坑</span><div class="stat-num">${ledger.stats.goodPasses}</div></div>
      </div>

      <section class="panel">
        <strong>作品陈列柜（通关蓝图金卡）</strong>
        <div class="trophy-grid">
          ${ledger.wins.map((w) => `
            <div class="trophy-card">
              <div class="card-top"><span class="bp-serial">${esc(w.serial)}</span><span class="faint mono" style="font-size:11.5px;">${esc(w.date)}</span></div>
              <strong>${esc(w.title)}</strong>
              <p class="muted" style="font-size:12.5px;">${esc(w.impact)}</p>
              <span class="pill gold" style="justify-self:start;">${esc(w.badge)}</span>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="panel">
        <strong>神预判（1 个月后回头看：放对了）</strong>
        ${ledger.goodPasses.map((g) => `
          <div class="row-item">
            <div>
              <strong>${esc(g.title)}</strong> <span class="pill" style="margin-left:6px;">${esc(g.when)}</span>
              <div class="muted" style="font-size:12.5px;margin-top:3px;">${esc(g.reason)}</div>
            </div>
            <a class="sig-link" href="${esc(safeUrl(g.evidenceUrl))}" target="_blank" rel="noopener noreferrer">依据 ↗</a>
          </div>
        `).join('')}
      </section>

      <section class="panel">
        <strong>悔棋区（可能放早了 · 支持一键复活）</strong>
        ${ledger.missed.map((m) => `
          <div class="row-item">
            <div>
              <strong>${esc(m.title)}</strong> <span class="pill warn" style="margin-left:6px;">${esc(m.when)}</span>
              <div class="muted" style="font-size:12.5px;margin-top:3px;">${esc(m.now)}</div>
            </div>
            ${m.reopened ? '<span class="pill accent">已复活至今日</span>' : `<button class="btn primary sm" type="button" data-action="reopen-ledger" data-id="${esc(m.id)}">复活重开</button>`}
          </div>
        `).join('')}
      </section>

      <section class="panel">
        <strong>安全止损档案</strong>
        ${ledger.stops.map((s) => `
          <div class="row-item">
            <div><strong>${esc(s.title)}</strong> <span class="pill" style="margin-left:6px;">${esc(s.when)}</span><div class="muted" style="font-size:12.5px;margin-top:3px;">${esc(s.saved)}</div></div>
          </div>
        `).join('')}
      </section>

      <section class="panel">
        <strong>成就图鉴（克制记录你的判断复利）</strong>
        <div class="badge-wall">
          ${ledger.badges.map((b) => `
            <div class="badge-item ${b.unlocked ? '' : 'locked'}">
              <div class="badge-medallion" aria-hidden="true">★</div>
              <strong style="font-size:13px;">${esc(b.name)}</strong>
              <span class="faint" style="font-size:11.5px;">${esc(b.desc)}</span>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}
  `;
}

export function renderSignalsView(state) {
  const sig = state.signals;
  const range = sig.funnelRange || 'today';
  const f = sig.funnel[range] || sig.funnel.today;
  const tab = state.ui.signalTab || 'shifts';
  const kindFilter = state.ui.shiftFilter || 'all';
  const fateFilter = state.ui.fateFilter || 'all';
  const itemQuery = (state.ui.itemQuery || '').trim().toLowerCase();
  const openExcerpts = state.ui.openExcerpts || {};

  const enabledSources = sig.sources.filter((s) => s.enabled);
  const errorSources = enabledSources.filter((s) => s.status === 'error');
  const todayDay = state.today.day;

  const visibleShifts = sig.shifts
    .filter((s) => (range === 'week' || s.day === todayDay))
    .filter((s) => kindFilter === 'all' || s.kind === kindFilter);
  const activeKindMeta = kindFilter !== 'all' ? COPY.signalKinds.find((k) => k.id === kindFilter) : null;

  const visibleItems = sig.items
    .filter((it) => (range === 'week' || it.day === todayDay))
    .filter((it) => fateFilter === 'all' || it.fate === fateFilter)
    .filter((it) => !itemQuery
      || it.title.toLowerCase().includes(itemQuery)
      || (it.origTitle || '').toLowerCase().includes(itemQuery)
      || it.source.toLowerCase().includes(itemQuery)
      || (it.author || '').toLowerCase().includes(itemQuery));

  const visibleEmerging = sig.emerging
    .filter((e) => (range === 'week' || e.day === todayDay));

  const cardRows = range === 'week'
    ? [...state.today.cards.map((c) => ({ ...c, day: todayDay, isToday: true })), ...(sig.cardHistory || []).map((c) => ({ ...c, isToday: false }))]
    : state.today.cards.map((c) => ({ ...c, day: todayDay, isToday: true }));

  const decisionStateText = (card) => {
    if (!card.decision) return '待拍板 →';
    return `已拍：${COPY.decisionLabel[card.decision] || card.decision} →`;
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
              <span>信号源 ${enabledSources.length}/${sig.sources.length}${errorSources.length ? ' · 含异常' : ''}</span>
              <span class="sig-chevron" aria-hidden="true">›</span>
            </button>
          </div>
        </div>
      </header>

      <div class="sig-funnel-tabs" role="tablist" aria-label="信号漏斗阶段">
        <button type="button" role="tab" aria-selected="${tab === 'items'}"
          class="sig-funnel-tab ${tab === 'items' ? 'active' : ''}" data-action="signal-tab" data-tab="items">
          <span class="sig-funnel-num mono">${f.scanned.toLocaleString('en-US')}</span>
          <span class="sig-funnel-lbl">${range === 'today' ? '今天它刷了' : '近 7 天它刷了'}</span>
        </button>
        <button type="button" role="tab" aria-selected="${tab === 'shifts'}"
          class="sig-funnel-tab ${tab === 'shifts' ? 'active' : ''}" data-action="signal-tab" data-tab="shifts">
          <span class="sig-funnel-num mono">${f.shifts}</span>
          <span class="sig-funnel-lbl">筛出的变化</span>
        </button>
        <button type="button" role="tab" aria-selected="${tab === 'cards'}"
          class="sig-funnel-tab ${tab === 'cards' ? 'active' : ''}" data-action="signal-tab" data-tab="cards">
          <span class="sig-funnel-num mono">${f.cards}</span>
          <span class="sig-funnel-lbl">写成卡交给你</span>
        </button>
        <button type="button" role="tab" aria-selected="${tab === 'emerging'}"
          class="sig-funnel-tab ${tab === 'emerging' ? 'active' : ''}" data-action="signal-tab" data-tab="emerging">
          <span class="sig-funnel-num mono">${f.emerging}</span>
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
            <input id="sig-item-search" class="sig-search-input" type="search" placeholder="搜标题或来源…" value="${esc(state.ui.itemQuery || '')}" data-action="item-search">
          </div>

          <div class="sig-list">
            ${visibleItems.length ? visibleItems.map((it) => {
              const fateInfo = COPY.fateMeta[it.fate] || { label: it.fate };
              const canRescue = it.fate !== 'shift';
              const isOpen = Boolean(openExcerpts[it.id]);
              return `
                <article class="sig-item-card" data-item-card="${esc(it.id)}">
                  <div class="sig-item-top">
                    <div class="sig-item-meta">
                      <span class="sig-src-dot" aria-hidden="true"></span>
                      <span class="sig-src-name">${esc(it.source)}</span>
                      ${it.author ? `<span class="sig-sep">·</span><span>${esc(it.author)}</span>` : ''}
                      <span class="sig-sep">·</span>
                      <span>${esc(it.when)}</span>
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
                    ${it.fate === 'shift' && it.shiftId ? `
                      <button type="button" class="sig-why-link" data-action="open-shift-detail" data-id="${esc(it.shiftId)}">
                        <span>↳ 归入变化：${esc(it.shiftTitle)}</span>
                        <span aria-hidden="true">›</span>
                      </button>
                    ` : `
                      <span class="sig-why-text">↳ 略过：${esc(it.reason)}</span>
                    `}
                    <button type="button" class="sig-excerpt-toggle" data-action="toggle-item-excerpt" data-id="${esc(it.id)}" aria-expanded="${isOpen}">
                      ${isOpen ? '收起摘要 ▴' : '摘要 ▾'}
                    </button>
                  </div>

                  ${isOpen ? `
                    <div class="sig-item-excerpt">
                      ${it.origTitle ? `<div class="sig-orig-title">${esc(it.origTitle)}</div>` : ''}
                      <p>${esc(it.excerpt)}</p>
                    </div>
                  ` : ''}
                </article>
              `;
            }).join('') : '<div class="sig-empty">没有符合当前条件的条目。</div>'}
          </div>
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

          <div class="sig-list">
            ${visibleShifts.length ? visibleShifts.map((s) => {
              const toolsLine = (s.recipe?.tools || []).map((t) => t.name).join(' + ');
              const isCard = s.fate === 'card';
              const statusLabel = isCard ? '已写进今日卡 ›' : (s.prioritized ? '已标明日优先 ›' : '未成卡 ›');
              return `
                <article class="sig-card sig-shift-card" role="button" tabindex="0" data-action="open-shift-detail" data-id="${esc(s.id)}">
                  <div class="sig-card-top">
                    <div class="sig-card-k">
                      ${isCard ? '<span class="sig-live-dot" aria-hidden="true"></span>' : ''}
                      <span>${esc(s.kind)}</span>
                      <span class="sig-sep">·</span>
                      <span>${s.count} 条依据</span>
                    </div>
                    <span class="sig-card-status ${isCard ? 'is-card' : (s.prioritized ? 'is-prio' : '')}">${esc(statusLabel)}</span>
                  </div>
                  <h2 class="sig-card-title">${esc(s.title)}</h2>
                  <p class="sig-card-desc">${esc(isCard ? s.contrast : s.reason)}</p>
                  ${toolsLine ? `
                    <div class="sig-card-recipe mono">配方：${esc(toolsLine)} · ${esc(s.recipe.effort)} · ${esc(s.recipe.cost)}</div>
                  ` : ''}
                </article>
              `;
            }).join('') : '<div class="sig-empty">该分类下暂时没有归并出的变化。</div>'}
          </div>
        </section>
      ` : ''}

      ${tab === 'cards' ? `
        <section class="sig-tab-body" aria-label="写成卡交给你的结果">
          <div class="sig-list">
            ${cardRows.length ? cardRows.map((c) => `
              <article class="sig-card sig-card-row" role="button" tabindex="0" data-action="open-card-from-signal" data-id="${esc(c.id)}" data-today="${c.isToday ? '1' : '0'}">
                <div class="sig-card-top">
                  <div class="sig-card-k">
                    <span>${esc(c.goal)}</span>
                    ${!c.isToday && c.day ? `<span class="sig-sep">·</span><span>${esc(c.day.slice(5))}</span>` : ''}
                  </div>
                  <span class="sig-card-status ${!c.decision ? 'is-card' : ''}">${esc(decisionStateText(c))}</span>
                </div>
                <h2 class="sig-card-title">${esc(c.title)}</h2>
                ${c.shiftId ? `
                  <div>
                    <button type="button" class="sig-why-link" data-action="open-shift-detail" data-id="${esc(c.shiftId)}">
                      <span>↳ 译自变化：${esc(c.shiftTitle)}</span>
                    </button>
                  </div>
                ` : ''}
                <div class="sig-card-desc">小念建议：${esc(COPY.decisionLabel[c.suggest] || c.suggest)} · ${esc(c.cost)} — ${esc(c.suggestWhy)}</div>
              </article>
            `).join('') : '<div class="sig-empty">这段时间没有写出新卡。</div>'}
          </div>
        </section>
      ` : ''}

      ${tab === 'emerging' ? `
        <section class="sig-tab-body" aria-label="正在成形的早期预告">
          <div class="sig-list">
            ${visibleEmerging.length ? visibleEmerging.map((e) => `
              <article class="sig-card sig-em-card" role="button" tabindex="0" data-action="open-emerging-detail" data-id="${esc(e.id)}">
                <div class="sig-card-top">
                  <div class="sig-card-k">
                    <span>观察第 ${e.daysSeen} 天</span>
                    <span class="sig-sep">·</span>
                    <span>已攒 ${e.evidenceCount} 条线索</span>
                  </div>
                  <span class="sig-card-status ${e.sentToWait ? 'is-prio' : 'is-warn'}">${e.sentToWait ? '已转入在等 ›' : '还缺证据 ›'}</span>
                </div>
                <h2 class="sig-card-title">${esc(e.title)}</h2>
                <p class="sig-em-missing">还差：${esc(e.missingEvidence)}</p>
              </article>
            `).join('') : '<div class="sig-empty">暂时没有需要提前留意的弱苗头。</div>'}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

export function renderMeView(state) {
  const me = state.me;
  const cond = me.conditions;
  const chat = state.ui.meChat;
  const pendingList = (me.pendingDiscoveries || []).filter((p) => p.status === 'pending');
  const activeDisc = pendingList[0];

  const dimRows = COPY.dimensions.map((meta, idx) => {
    const data = (me.dimensions || []).find((d) => d.id === meta.id) || {
      id: meta.id, lit: false, updatedAt: 0, summary: '', about: '', goals: [], timeline: [],
    };
    return { meta, data, idx };
  });

  const litDims = dimRows
    .filter((x) => x.data.lit)
    .sort((a, b) => (b.data.updatedAt || 0) - (a.data.updatedAt || 0));
  const unlitDims = dimRows
    .filter((x) => !x.data.lit)
    .sort((a, b) => a.idx - b.idx);

  const renderDimRow = ({ meta, data }) => {
    const isChatting = chat?.mode === 'dimension' && chat.dimId === meta.id;
    const isJustLit = state.ui.justLitDimId === meta.id;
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
      text: `每周约 ${cond.invest.hoursPerWeek} 小时 · 每月 ¥${cond.invest.budgetPerMonth} 以内`,
      empty: false,
    },
    {
      key: 'have',
      label: '你有的',
      text: cond.have.length ? cond.have.map((x) => x.text).join('、') : '未填写 · 点此补充你手里的牌',
      empty: !cond.have.length,
    },
    {
      key: 'wont',
      label: '不做的',
      text: cond.wont.length ? cond.wont.map((x) => x.text).join('、') : '未填写 · 点此写下不想碰的底线',
      empty: !cond.wont.length,
    },
    {
      key: 'limits',
      label: '限制的',
      text: cond.limits.length ? cond.limits.map((x) => x.text).join('、') : '未填写 · 点此写下现实节奏约束',
      empty: !cond.limits.length,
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

export function renderMeChatPane(state) {
  if (state.ui.route !== 'me' || !state.ui.meChat) return '';
  const chat = state.ui.meChat;
  const isCond = chat.mode === 'conditions';
  const dimMeta = !isCond ? COPY.dimensions.find((d) => d.id === chat.dimId) : null;
  const currentDim = !isCond ? (state.me.dimensions || []).find((d) => d.id === chat.dimId) : null;
  const title = isCond ? '小念 · 更新我的条件' : `小念 · 聊聊「${dimMeta?.name || ''}」`;
  const sub = isCond ? '说说最近的时间、手头条件或新限制' : '不限轮次，聊透再记下来';

  let lastAssistantIdx = -1;
  chat.messages.forEach((m, i) => {
    if (m.role === 'assistant') lastAssistantIdx = i;
  });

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
        ${chat.messages.map((m, idx) => {
          if (m.role === 'user') {
            return `<div class="chat-row user"><div class="chat-bubble user">${esc(m.content)}</div></div>`;
          }
          const showOptions = idx === lastAssistantIdx && Array.isArray(m.options) && m.options.length > 0;
          return `
            <div class="chat-row assistant">
              <div class="chat-bubble assistant">${esc(m.content)}</div>
              ${showOptions ? `
                <div class="chat-options" role="group" aria-label="快捷回答选项">
                  ${m.options.map((opt, oi) => `
                    <button type="button" class="chat-opt-btn" data-action="me-chat-option" data-idx="${oi}">${esc(opt)}</button>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}

        ${chat.draft ? `
          <div class="chat-preview-card">
            <div class="chat-preview-head">
              <strong>${isCond ? '整理好的条件调整' : `「${esc(dimMeta?.name || '')}」小念理解预览`}</strong>
              ${chat.savedRound === chat.round ? '<span class="chat-saved-tag">已同步左侧 ✓</span>' : ''}
            </div>

            ${isCond ? `
              <div class="chat-preview-list">
                ${(chat.draft.items || []).map((it) => `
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
                <div class="chat-preview-v">${esc(chat.draft.about)}</div>
              </div>
              <div class="chat-preview-block">
                <div class="chat-preview-k">目标</div>
                ${chat.draft.goals?.length
                  ? `<ul class="chat-preview-ul">${chat.draft.goals.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`
                  : '<div class="chat-preview-v faint">暂未定具体目标，先按对你的了解留心机会</div>'}
              </div>
              <div class="chat-preview-block">
                <div class="chat-preview-k">列表摘要</div>
                <div class="chat-preview-v">${esc(chat.draft.summary)}</div>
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
          <input class="chat-input" name="msg" placeholder="或者直接说说你的想法…" autocomplete="off" required>
          <button class="chat-send-btn" type="submit" aria-label="发送">↑</button>
        </form>
      </div>
    </div>
  `;
}
