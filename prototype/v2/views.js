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

function renderRecipeBox(recipe) {
  if (!recipe) return '';
  return `
    <div class="recipe-box">
      <div class="recipe-head">
        <strong>客观造物配方</strong>
        <span class="mono muted">${esc(recipe.effort)} · ${esc(recipe.cost)}</span>
      </div>
      <div class="recipe-tools">
        ${(recipe.tools || []).map((t) => `
          <div class="tool-chip">
            <b>${esc(t.name)}</b>
            <span>${esc(t.role)}</span>
          </div>
        `).join('')}
      </div>
      ${recipe.references?.length ? `
        <div class="muted" style="font-size:12px;">
          参考出处：${recipe.references.map((r) => `<a class="sig-link" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a>`).join(' · ')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderRefinePanel(card) {
  const patch = card.draftPatch;
  const previewYours = patch?.yours || card.yours;
  const previewCost = patch?.cost || card.cost;
  const previewSteps = patch?.test?.steps || card.test.steps;
  return `
    <div class="refine-panel">
      <div class="refine-lock">
        <div class="card-top">
          <strong style="font-size:12.5px;">卡内过两招 · 受控共创预览</strong>
          <span class="pill accent">第 ${Math.min(4, (card.refineMessages?.length ? Math.ceil(card.refineMessages.length / 2) : 0))} / 4 轮</span>
        </div>
        <div><span class="faint">你的版本：</span><span class="${patch?.yours ? 'diff-mark' : ''}">${esc(previewYours)}</span></div>
        <div><span class="faint">预算投入：</span><span class="mono ${patch?.cost ? 'diff-mark' : ''}">${esc(previewCost)}</span></div>
        <div><span class="faint">验证步数：</span><span class="${patch?.test?.steps ? 'diff-mark' : ''}">${previewSteps.length} 步（${esc(previewSteps[0] || '')} …）</span></div>
      </div>

      ${card.refineMessages?.length ? `
        <div class="refine-chat">
          ${card.refineMessages.map((m) => `<div class="bubble ${m.role === 'user' ? 'user' : 'assistant'}">${esc(m.content)}</div>`).join('')}
        </div>
      ` : '<p class="muted" style="font-size:12.5px;">点一个快捷切口或直接说你的约束，我帮你当场压实成可开工蓝图。</p>'}

      <div class="capsule-row">
        ${COPY.refineCapsules.map((c) => `
          <button type="button" class="capsule" data-action="refine-capsule" data-id="${esc(card.id)}" data-key="${esc(c.key)}">${esc(c.label)}</button>
        `).join('')}
      </div>

      <form class="refine-form" data-action="refine-submit" data-id="${esc(card.id)}">
        <input class="input" name="msg" placeholder="例如：去掉后端，只留纯前端和 1 个真样本" required>
        <button class="btn primary sm" type="submit">过一招</button>
      </form>

      <div class="card-top">
        <button type="button" class="btn ghost sm" data-action="toggle-refine" data-id="${esc(card.id)}">先收起</button>
        <button type="button" class="btn gold sm" data-action="forge-blueprint" data-id="${esc(card.id)}">定稿 · 锻造蓝图金卡</button>
      </div>
    </div>
  `;
}

function renderCard(card, state) {
  const isBlueprint = card.tier === 'blueprint';
  const patch = card.draftPatch;
  const effectiveYours = card.blueprint?.coreBet || patch?.yours || card.yours;
  const effectiveCost = patch?.cost || card.cost;
  const effectiveSteps = card.blueprint?.steps || patch?.test?.steps || card.test.steps;
  const effectivePass = card.blueprint?.passLine || patch?.test?.pass || card.test.pass;
  const effectiveStop = card.blueprint?.stopLine || patch?.test?.stop || card.test.stop;

  const isJustForged = state.ui?.justForgedId === card.id;
  const energy = computeEnergySummary(state);

  return `
    <article class="op-card ${isBlueprint ? 'is-blueprint' : ''} ${isJustForged ? 'just-forged' : ''} ${card.decision ? 'is-decided' : ''}" data-card-id="${esc(card.id)}">
      <div class="card-top">
        <div class="card-badges">
          <span class="pill">${esc(card.goal)}</span>
          <span class="pill ${card.ambitionType === 'avoid' ? 'warn' : card.ambitionType === 'wildcard' ? 'accent' : ''}">${esc(COPY.ambitionLabel[card.ambitionType] || card.ambitionType)}</span>
          ${card.flag ? `<span class="pill">${esc(card.flag)}</span>` : ''}
        </div>
        ${isBlueprint ? `<span class="bp-serial">BLUEPRINT ${esc(card.serial)}</span>` : `<span class="faint mono" style="font-size:12px;">${esc(effectiveCost)}</span>`}
      </div>

      <h3 class="card-title">${esc(card.title)}</h3>
      <p class="card-hook">${esc(card.hook)}</p>

      <div class="card-quick-strip">
        <div><span class="faint">造物配方：</span>${(card.recipe?.tools || []).map((t) => esc(t.name)).join(' + ')}</div>
        <div><span class="faint">你的版本：</span><span class="${patch?.yours ? 'diff-mark' : ''}">${esc(effectiveYours)}</span></div>
      </div>

      ${isBlueprint && card.blueprint ? `
        <div class="blueprint-spec">
          <div class="card-top">
            <strong style="color:var(--bp-gold);font-size:13px;">已定稿行动蓝图（锁定 Spec）</strong>
            <span class="mono faint" style="font-size:11.5px;">MVP 边界已锁定 · 可直接装填发射</span>
          </div>
          <div class="bp-grid">
            <div class="bp-cell">
              <h5>核心赌注 & MVP 边界</h5>
              <div>${esc(card.blueprint.coreBet)}</div>
              <div class="faint" style="margin-top:4px;">边界：${(card.blueprint.mvpScope || []).map(esc).join('；')}</div>
            </div>
            <div class="bp-cell">
              <h5>赢与停红线</h5>
              <div><strong>成立：</strong>${esc(effectivePass)}</div>
              <div class="muted" style="margin-top:4px;"><strong>止损：</strong>${esc(effectiveStop)}</div>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="suggest-line">
        <div class="suggest-text">
          小念建议：<strong>${esc(COPY.decisionLabel[card.suggest])}</strong>
          ${energy.isFull && card.suggest === 'try' ? '（当前主力槽位已满，可先在跟进结算）' : ''}
          — ${esc(card.suggestWhy)}
        </div>
        <button type="button" class="btn ghost sm" data-action="toggle-expand" data-id="${esc(card.id)}">
          ${card.expanded ? '收起依据' : '看 6 段依据与配方'}
        </button>
      </div>

      ${card.expanded ? `
        <div class="card-detail">
          <div class="detail-sec">
            <h4>1. 发生了什么（可核对出处）</h4>
            ${card.signals.map((s) => `
              <div class="sig-row">
                <span><span class="pill" style="margin-right:6px;">${esc(s.src)}</span>${esc(s.title)} <span class="faint">(${esc(s.when)})</span></span>
                <a class="sig-link" href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">原文 ↗</a>
              </div>
            `).join('')}
          </div>

          <div class="detail-sec">
            <h4>2. 客观造物配方</h4>
            ${renderRecipeBox(card.recipe)}
          </div>

          <div class="detail-sec">
            <h4>3. 什么变得可能了</h4>
            <p class="muted">${esc(card.shift)}</p>
          </div>

          <div class="detail-sec">
            <h4>4. ${esc(card.yoursTitle)} & ${esc(card.fitTitle)}</h4>
            <p class="${patch?.yours ? 'diff-mark' : ''}" style="margin-bottom:8px;">${esc(effectiveYours)}</p>
            <ul class="detail-list">${card.fit.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
          </div>

          <div class="detail-sec">
            <h4>5. 最便宜的验证（${card.test.days} 天窗口）</h4>
            <ol class="detail-list">${effectiveSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
            <p style="margin-top:8px;font-size:13px;"><strong>成立标准：</strong>${esc(effectivePass)}</p>
            <p class="muted" style="font-size:13px;"><strong>止损线：</strong>${esc(effectiveStop)}</p>
          </div>

          <div class="detail-sec">
            <h4>6. 反方意见与边界</h4>
            <ul class="detail-list">${card.against.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
          </div>
        </div>
      ` : ''}

      <div class="card-actions">
        <div class="decision-group">
          ${['try', 'wait', 'pass'].map((v) => {
            const active = card.decision === v;
            const isSuggest = !card.decision && card.suggest === v;
            return `
              <button type="button" class="btn sm ${active || isSuggest ? 'primary' : ''}"
                data-action="decide" data-id="${esc(card.id)}" data-v="${v}">
                ${active ? '✓ ' : ''}${esc(COPY.decisionLabel[v])}
              </button>
            `;
          }).join('')}
          ${card.decision ? `<button type="button" class="btn ghost sm" data-action="undo-decide" data-id="${esc(card.id)}">改主意</button>` : ''}
        </div>

        <div class="craft-group">
          ${!isBlueprint ? `
            <button type="button" class="btn sm" data-action="toggle-refine" data-id="${esc(card.id)}">
              ${card.refineOpen ? '收起过两招' : '过两招 / 打磨蓝图'}
            </button>
          ` : `
            <button type="button" class="btn gold sm" data-action="open-launch" data-id="${esc(card.id)}">
              装填发射给外部 Agent
            </button>
          `}
        </div>
      </div>

      ${card.decision === 'pass' ? `
        <div class="reason-bar">
          <div>
            <span>${esc(COPY.passComfort)}</span>
            ${card.reason ? `<span class="pill accent" style="margin-left:6px;">理由：${esc(card.reason)}</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${COPY.passReasons.map((r) => `
              <button type="button" class="capsule" data-action="set-reason" data-id="${esc(card.id)}" data-reason="${esc(r)}">${esc(r)}</button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${card.refineOpen && !isBlueprint ? renderRefinePanel(card) : ''}
    </article>
  `;
}

export function renderTodayView(state) {
  const t = state.today;
  const energy = computeEnergySummary(state);
  const activeCards = t.cards;
  const decidedCount = activeCards.filter((c) => Boolean(c.decision)).length;
  const allDone = activeCards.length > 0 && decidedCount === activeCards.length;
  const dueList = t.dueTrials.filter((d) => !d.resolved);
  const awakenedList = t.awakenedWaits.filter((a) => !a.resolved);

  return `
    <div class="page-head">
      <div>
        <h1 class="page-title">今日</h1>
        <p class="page-sub">
          ${esc(t.day)} · 替你看了 <span class="mono">${t.scannedCount}</span> 条信号，值得你出手的念头有 <span class="mono">${activeCards.length}</span> 个（每天最多 3 张）
        </p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <span class="pill ${energy.isFull ? 'warn' : 'accent'}">
          主力槽位 <span class="mono">${energy.usedSlots}/${energy.maxSlots}</span> · 本周余 <span class="mono">${energy.remainingHours}h</span>
        </span>
      </div>
    </div>

    ${(dueList.length || awakenedList.length) ? `
      <section class="priority-stack" aria-label="到期验收与觉醒提醒">
        ${dueList.map((d) => `
          <div class="alert-card due">
            <div>
              <span class="pill warn">在试到期验收 · 第 ${d.day}/${d.total} 天</span>
              <div class="alert-title">${esc(d.title)}</div>
              <div class="alert-meta">成立标准：${esc(d.pass)} ｜ 止损线：${esc(d.stop)}</div>
            </div>
            <div class="alert-actions">
              <button class="btn primary sm" type="button" data-action="resolve-due" data-id="${esc(d.id)}" data-r="win">成了，继续加注</button>
              <button class="btn sm" type="button" data-action="resolve-due" data-id="${esc(d.id)}" data-r="pivot">转向调整</button>
              <button class="btn ghost sm" type="button" data-action="resolve-due" data-id="${esc(d.id)}" data-r="stop">安全止损</button>
            </div>
          </div>
        `).join('')}

        ${awakenedList.map((a) => `
          <div class="alert-card awakened">
            <div>
              <span class="pill live"><span class="live-dot"></span>蓄能条件补齐 · 念头觉醒</span>
              <div class="alert-title">${esc(a.title)}（你已守候 ${a.sinceDays} 天）</div>
              <div class="alert-meta">新补齐依据：${esc(a.triggerReason)}</div>
            </div>
            <div class="alert-actions">
              <button class="btn primary sm" type="button" data-action="accept-awakened" data-id="${esc(a.id)}">接住，放入在试</button>
              <button class="btn ghost sm" type="button" data-action="snooze-awakened" data-id="${esc(a.id)}">再养一周</button>
            </div>
          </div>
        `).join('')}
      </section>
    ` : ''}

    ${allDone ? `
      <div class="closing-banner">
        <div>
          <strong>${esc(COPY.closingBanner(activeCards.length, formatDuration((t.finishedAt || Date.now()) - t.seenAt)))}</strong>
          <p class="muted" style="font-size:12.5px;margin-top:3px;">所有决定已同步进「跟进」与教学事件记录，可随时改主意。</p>
        </div>
        <a class="btn sm" href="#/follow">去跟进看看 →</a>
      </div>
    ` : ''}

    <section class="cards-stack" aria-label="今日机会卡">
      ${activeCards.length ? activeCards.map((c) => renderCard(c, state)).join('') : `
        <div class="panel">
          <p>${esc(COPY.emptyToday(t.scannedCount))}</p>
          <div><a class="btn sm" href="#/signals">查看信号漏斗</a></div>
        </div>
      `}
    </section>

    ${t.backlogCards.length ? `
      <section class="panel" aria-label="3 天内未拍卡片">
        <div class="card-top">
          <strong>前几天还没拍的（保留 3 天）</strong>
          <span class="faint" style="font-size:12px;">到期前随时可拍</span>
        </div>
        ${t.backlogCards.map((b) => `
          <div class="row-item">
            <div>
              <span class="pill" style="margin-right:6px;">${esc(b.day)} · ${esc(b.goal)}</span>
              <strong>${esc(b.title)}</strong>
              <div class="muted" style="font-size:12.5px;margin-top:3px;">${esc(b.hook)}</div>
            </div>
            <div style="display:flex;gap:6px;">
              ${b.decision ? `<span class="pill accent">已选：${esc(COPY.decisionLabel[b.decision])}</span>` : `
                <button class="btn sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="try">试一下</button>
                <button class="btn sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="wait">再等等</button>
                <button class="btn ghost sm" type="button" data-action="backlog-decide" data-id="${esc(b.id)}" data-v="pass">不做</button>
              `}
            </div>
          </div>
        `).join('')}
      </section>
    ` : ''}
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
  const f = sig.funnel[range];
  const tab = state.ui.signalTab || 'shifts';
  const kindFilter = state.ui.shiftFilter || 'all';
  const itemQuery = (state.ui.itemQuery || '').toLowerCase();
  const fateFilter = state.ui.fateFilter || 'all';

  const filteredShifts = sig.shifts.filter((s) => kindFilter === 'all' || s.kind === kindFilter);
  const filteredItems = sig.items.filter((it) => {
    const okFate = fateFilter === 'all' || it.fate === fateFilter;
    const okQ = !itemQuery || it.title.toLowerCase().includes(itemQuery) || it.source.toLowerCase().includes(itemQuery);
    return okFate && okQ;
  });

  return `
    <div class="page-head">
      <div>
        <h1 class="page-title">信号</h1>
        <p class="page-sub">每条信号去了哪、拆出了什么造物配方、为什么没出卡，全部透明可捞回</p>
      </div>
      <div class="tabs">
        <button class="tab ${range === 'today' ? 'active' : ''}" type="button" data-action="funnel-range" data-range="today">今天</button>
        <button class="tab ${range === 'week' ? 'active' : ''}" type="button" data-action="funnel-range" data-range="week">近 7 天</button>
      </div>
    </div>

    <div class="funnel-4">
      <div class="funnel-step"><span class="faint" style="font-size:12px;">1. 看了多少条（公共池）</span><strong>${f.items}</strong></div>
      <div class="funnel-step"><span class="faint" style="font-size:12px;">2. 归并变化</span><strong>${f.shifts}</strong></div>
      <div class="funnel-step"><span class="faint" style="font-size:12px;">3. 拆出造物配方</span><strong>${f.recipes}</strong></div>
      <div class="funnel-step"><span class="faint" style="font-size:12px;">4. 写成个人卡</span><strong>${f.cards}</strong></div>
    </div>
    <p class="faint" style="font-size:12px;margin-top:-12px;">口径说明：${esc(f.scopeNote)}</p>

    <div class="tabs" style="align-self:start;flex-wrap:wrap;">
      <button class="tab ${tab === 'shifts' ? 'active' : ''}" type="button" data-action="signal-tab" data-tab="shifts">变化与配方</button>
      <button class="tab ${tab === 'emerging' ? 'active' : ''}" type="button" data-action="signal-tab" data-tab="emerging">正在成形（预告 ${sig.emerging.length}）</button>
      <button class="tab ${tab === 'items' ? 'active' : ''}" type="button" data-action="signal-tab" data-tab="items">全部与略过（可捞回）</button>
      <button class="tab ${tab === 'sources' ? 'active' : ''}" type="button" data-action="signal-tab" data-tab="sources">信号源 (${sig.sources.length})</button>
      <button class="tab ${tab === 'drops' ? 'active' : ''}" type="button" data-action="signal-tab" data-tab="drops">你丢进来的 (${sig.drops.length})</button>
    </div>

    ${tab === 'shifts' ? `
      <div class="panel">
        <div class="card-top">
          <strong>归并变化与造物配方</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${['all', '能力', '作品', '工具'].map((k) => `
              <button class="capsule ${kindFilter === k ? 'pill accent' : ''}" type="button" data-action="shift-filter" data-kind="${k}">${k === 'all' ? '全部类型' : k}</button>
            `).join('')}
          </div>
        </div>
        ${filteredShifts.map((s) => `
          <div class="row-item">
            <div style="flex:1;min-width:240px;">
              <div class="card-badges">
                <span class="pill">${esc(s.kind)}</span>
                <span class="pill ${s.fate === 'card' ? 'accent' : ''}">${s.fate === 'card' ? `已出卡：${esc(s.cardTitle)}` : '未出卡'}</span>
                <span class="faint mono" style="font-size:11.5px;">${s.count} 条依据</span>
              </div>
              <div style="font-weight:600;margin-top:6px;">${esc(s.title)}</div>
              <div class="muted" style="font-size:12.5px;margin-top:3px;">理由：${esc(s.reason)}</div>
              <div class="faint mono" style="font-size:12px;margin-top:4px;">配方：${s.recipe.tools.map(esc).join(' + ')} · ${esc(s.recipe.effort)} · ${esc(s.recipe.cost)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    ${tab === 'emerging' ? `
      <div class="panel">
        <strong>正在成形的变化（早期苗头预告）</strong>
        <p class="muted" style="font-size:12.5px;">这几件事连续几天在攒弱证据，还不够格出卡，小念先替你盯着缺的那块拼图。</p>
        ${sig.emerging.map((e) => `
          <div class="row-item">
            <div>
              <strong>${esc(e.title)}</strong>
              <div class="muted" style="font-size:12.5px;margin-top:4px;">已观察 ${e.daysSeen} 天（${e.evidenceCount} 条信号）· <span style="color:var(--warn);">${esc(e.missingEvidence)}</span></div>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    ${tab === 'items' ? `
      <div class="panel">
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input class="input" style="flex:1;min-width:180px;" placeholder="按标题或来源关键词检索…" value="${esc(state.ui.itemQuery || '')}" data-action="item-search">
          <select class="input" style="width:auto;" data-action="fate-filter">
            <option value="all" ${fateFilter === 'all' ? 'selected' : ''}>全部去向</option>
            <option value="shift" ${fateFilter === 'shift' ? 'selected' : ''}>进变化</option>
            <option value="offtopic" ${fateFilter === 'offtopic' ? 'selected' : ''}>不对齐轨道</option>
            <option value="weak" ${fateFilter === 'weak' ? 'selected' : ''}>弱信号</option>
            <option value="dup" ${fateFilter === 'dup' ? 'selected' : ''}>重复折叠</option>
          </select>
        </div>
        ${filteredItems.map((it) => `
          <div class="row-item">
            <div style="flex:1;min-width:220px;">
              <span class="pill" style="margin-right:6px;">${esc(it.source)}</span>
              <span class="pill" style="margin-right:6px;">${esc(it.fate)}</span>
              <strong>${esc(it.title)}</strong>
              <div class="muted" style="font-size:12.5px;margin-top:3px;">${esc(it.reason)}</div>
            </div>
            ${it.fate !== 'shift' ? (it.rescued
              ? '<span class="pill accent">已捞回至下轮优先</span>'
              : `<button class="btn sm" type="button" data-action="rescue-item" data-id="${esc(it.id)}">捞回来</button>`) : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}

    ${tab === 'sources' ? `
      <div class="panel">
        <form class="refine-form" data-action="add-source">
          <input class="input" name="src" placeholder="添加 RSS 订阅地址、关键词或 @X账号" required>
          <button class="btn primary sm" type="submit">添加信源</button>
        </form>
        ${sig.sources.map((src) => {
          const ratio = src.weekFetched ? `${((src.weekCards / src.weekFetched) * 100).toFixed(1)}%` : '—';
          return `
            <div class="row-item">
              <div style="flex:1;min-width:220px;">
                <div class="card-badges">
                  ${src.status === 'ok' ? '<span class="pill live"><span class="live-dot"></span>正常</span>' : src.status === 'error' ? '<span class="pill danger">抓取受限</span>' : '<span class="pill">未开启</span>'}
                  <strong>${esc(src.name)}</strong>
                  <span class="faint" style="font-size:12px;">${esc(src.kind)}</span>
                </div>
                <div class="muted mono" style="font-size:12px;margin-top:4px;">近 7 天抓取 ${src.weekFetched} → 进卡 ${src.weekCards}（产出比 ${ratio}）</div>
                ${src.note ? `<div class="faint" style="font-size:12px;margin-top:2px;">${esc(src.note)}</div>` : ''}
              </div>
              <button class="btn sm" type="button" data-action="toggle-source" data-id="${esc(src.id)}">${src.enabled ? '停用' : '启用'}</button>
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}

    ${tab === 'drops' ? `
      <div class="panel">
        <div class="card-top">
          <strong>你丢给小念的线索</strong>
          <button class="btn primary sm" type="button" data-action="open-drop">+ 再丢一条</button>
        </div>
        ${sig.drops.map((d) => `
          <div class="row-item">
            <div>
              <strong>${esc(d.text)}</strong>
              <div class="muted" style="font-size:12.5px;margin-top:3px;">${esc(d.when)} · <span class="pill accent">${esc(d.status)}</span></div>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}

export function renderMeView(state) {
  const me = state.me;
  const energy = computeEnergySummary(state);

  return `
    <div class="page-head">
      <div>
        <h1 class="page-title">目标（我）</h1>
        <p class="page-sub">对话式建档与活记忆：你的多身份轨道、筹码底线，以及小念从你这里学到的偏好</p>
      </div>
      <span class="pill accent">本周总预算 <span class="mono">${energy.budget}h</span> · 已占 <span class="mono">${energy.usedHours}h</span></span>
    </div>

    <section class="panel">
      <div class="card-top">
        <strong>按创造维度新建或更新轨道（Muse 式对话建档）</strong>
        <button class="btn ghost sm" type="button" data-action="open-bio-draft">贴一段自我介绍起草</button>
      </div>
      <div class="dim-grid">
        ${COPY.dimensions.map((d) => `
          <button class="dim-btn" type="button" data-action="open-goal-dialog" data-dim="${esc(d.id)}">
            <strong style="font-size:13.5px;">+ ${esc(d.name)}</strong>
            <span class="faint" style="font-size:12px;">${esc(d.hint)}</span>
          </button>
        `).join('')}
      </div>
    </section>

    <section class="panel">
      <strong>当前目标轨道与梦想阶梯</strong>
      ${me.goals.map((g) => `
        <div class="row-item">
          <div style="flex:1;min-width:240px;">
            <div class="card-badges">
              <span class="pill accent">${esc(g.priority)}</span>
              <span class="pill">${esc(g.dimensionLabel)}</span>
              <span class="mono faint" style="font-size:12px;">${g.hoursPerWeek}h/周（已占 ${g.usedHours}h）· 预算 ${esc(g.budgetPerMonth)}</span>
            </div>
            <div style="font-weight:600;margin-top:6px;">${esc(g.title)}</div>
            <div class="muted" style="font-size:12.5px;margin-top:3px;">${esc(g.dialogSummary)}</div>
            ${g.ladderNote ? `<div class="ladder-box" style="margin-top:8px;font-size:12.5px;"><span class="pill gold">梦想阶梯</span><span>${esc(g.ladderNote)}</span></div>` : ''}
          </div>
          <button class="btn sm" type="button" data-action="open-goal-dialog" data-dim="${esc(g.dimension)}" data-gid="${esc(g.id)}">对话更新</button>
        </div>
      `).join('')}
    </section>

    <section class="panel">
      <strong>你的牌面：筹码与明确不做的底线</strong>
      <div>
        <div class="faint" style="font-size:12px;margin-bottom:6px;">已有筹码与资源（试成作品会自动提议同步进来）</div>
        <div class="chip-list">
          ${me.have.map((h, i) => `<span class="chip">${esc(h)} <button type="button" aria-label="移除" data-action="rm-have" data-idx="${i}">×</button></span>`).join('')}
        </div>
        <form class="refine-form" style="margin-top:8px;" data-action="add-have">
          <input class="input" name="val" placeholder="补一条新筹码或工具能力…" required>
          <button class="btn sm" type="submit">加上</button>
        </form>
      </div>
      <div style="padding-top:8px;border-top:1px solid var(--line);">
        <div class="faint" style="font-size:12px;margin-bottom:6px;">明确不做的底线（推卡时硬过滤）</div>
        <div class="chip-list">
          ${me.wont.map((w, i) => `<span class="chip">${esc(w)} <button type="button" aria-label="移除" data-action="rm-wont" data-idx="${i}">×</button></span>`).join('')}
        </div>
        <form class="refine-form" style="margin-top:8px;" data-action="add-wont">
          <input class="input" name="val" placeholder="补一条明确不做的事…" required>
          <button class="btn sm" type="submit">加上</button>
        </form>
      </div>
    </section>

    <section class="panel">
      <strong>小念从你这里学到的（全行为教学飞轮 · 透明可撤）</strong>
      ${me.learnedProposals.filter((p) => p.status === 'pending').map((p) => `
        <div class="row-item">
          <div style="flex:1;min-width:240px;">
            <span class="pill accent" style="margin-bottom:4px;">本周新归纳提议</span>
            <div style="font-weight:500;">${esc(p.text)}</div>
            <div class="faint" style="font-size:12px;margin-top:3px;">依据：${esc(p.evidence)}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn primary sm" type="button" data-action="confirm-learned" data-id="${esc(p.id)}">记住</button>
            <button class="btn ghost sm" type="button" data-action="dismiss-learned" data-id="${esc(p.id)}">不对，撤掉</button>
          </div>
        </div>
      `).join('')}
      ${me.confirmedLearned.map((item, idx) => `
        <div class="row-item">
          <span class="muted">${esc(item)}</span>
          <button class="btn ghost sm" type="button" data-action="rm-learned" data-idx="${idx}">撤掉</button>
        </div>
      `).join('')}
    </section>
  `;
}
