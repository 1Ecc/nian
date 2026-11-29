import { COPY } from './copy.js';
import { createSeedState } from './seed.js';
import {
  buildLaunchArtifacts,
  buildPromptMarkdown,
  downloadTextFile,
  renderBlueprintShareDataUrl,
  renderShareCardDataUrl,
  slugifyFilename,
} from './share-card.js';
import {
  computeEnergySummary,
  esc,
  getDueTrials,
  getRefineCapsules,
  getTodayDeck,
  renderBadgeModal,
  renderDueModal,
  renderFollowDetailModal,
  renderFollowView,
  renderMeChatPane,
  renderMeView,
  renderOnboardingModal,
  renderSignalsView,
  renderTodayRefinePane,
  renderTodayView,
  safeUrl,
} from './views.js';

const STORAGE_KEY = 'nian_v2_proto_state_v6';

function loadState() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed?.me?.dimensions
        && parsed?.signals?.shifts?.[0]?.evidence
        && parsed?.signals?.items?.[0]?.excerpt
        && parsed?.today?.cards?.[0]?.slot
        && parsed?.follow?.ledger?.badges?.length === 14
      ) {
        return parsed;
      }
    }
  } catch { /* ignore */ }
  const seed = createSeedState();
  seed.ui = {
    route: 'today',
    todayIndex: 0,
    todayRefineId: null,
    todayDir: null,
    wildSkipped: false,
    wildForceOpen: false,
    freshStampId: null,
    followTab: 'trials',
    waitFilter: 'all',
    waitQuery: '',
    recordFilter: 'all',
    recordQuery: '',
    recordOnlyReopen: false,
    albumTab: 'badges',
    albumPage: 0,
    launchTab: 'prompt',
    signalTab: 'shifts',
    shiftFilter: 'all',
    fateFilter: 'all',
    itemQuery: '',
    openExcerpts: {},
    jumpCardId: null,
    justForgedId: null,
    justLitDimId: null,
    meChat: null,
    modal: null,
    editingConnId: null,
    deleteArmedConnId: null,
  };
  return seed;
}

let state = loadState();
const save = () => {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
};

function applyTheme() {
  const s = state.settings;
  const resolved = s.theme === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : s.theme;
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-accent', s.accent || 'amber');
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

const ICONS = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>',
  follow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  signals: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16M4 15l4-4 4 3 6-7"/></svg>',
  me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
};

function renderNav() {
  const route = state.ui.route || 'today';
  const deck = getTodayDeck(state);
  const pendingCount = deck.coreCards.filter((c) => !c.decision).length
    + (deck.coreAllDecided ? deck.wildCards.filter((c) => !c.decision).length : 0);
  const activeTrials = state.follow.trials.filter((t) => !t.result).length;
  const badges = { today: pendingCount || '', follow: activeTrials || '', signals: '', me: '' };

  document.getElementById('nav').innerHTML = COPY.nav.map((n) => `
    <a class="nav-item ${route === n.id ? 'active' : ''}" href="${n.hash}">
      <span class="nav-left">${ICONS[n.id]}<span>${esc(n.label)}</span></span>
      ${badges[n.id] ? `<span class="nav-badge">${badges[n.id]}</span>` : ''}
    </a>
  `).join('');

  document.getElementById('mobile-nav').innerHTML = COPY.nav.map((n) => `
    <a class="mobile-tab ${route === n.id ? 'active' : ''}" href="${n.hash}">
      <span class="mobile-tab-ico-wrap">
        ${ICONS[n.id]}
        ${badges[n.id] ? `<span class="mobile-tab-badge">${badges[n.id]}</span>` : ''}
      </span>
      <span>${esc(n.label)}</span>
    </a>
  `).join('');
}

function renderModal() {
  const root = document.getElementById('modal-root');
  const m = state.ui.modal;
  if (!m) { root.innerHTML = ''; return; }

  if (m.type === 'drop') {
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal narrow" role="dialog" aria-modal="true" aria-label="丢给小念">
          <div class="modal-head"><strong>丢给小念</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <form id="drop-form" data-action="submit-drop">
            <div class="modal-body">
              <p class="muted" style="font-size:13px;">${esc(COPY.dropGuide)}</p>
              <textarea class="input" name="text" rows="4" placeholder="贴一个链接，或者记下一句一闪而过的念头…" required></textarea>
              <label style="display:flex;gap:8px;align-items:center;font-size:13.5px;">
                <input type="radio" name="dest" value="daily" checked> 放入明天早上自动筛选优先评估
              </label>
              <label style="display:flex;gap:8px;align-items:center;font-size:13.5px;">
                <input type="radio" name="dest" value="wish"> 直接放进「跟进 → 在等」替我守着条件
              </label>
            </div>
            <div class="modal-foot">
              <button class="btn ghost" type="button" data-action="close-modal">取消</button>
              <button class="btn primary" type="submit">丢进去</button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'due') {
    const d = getDueTrials(state).find((x) => x.id === m.id);
    if (!d) { root.innerHTML = ''; return; }
    root.innerHTML = renderDueModal(d);
    return;
  }

  if (m.type === 'morning') {
    const due = getDueTrials(state).length;
    const mainCount = state.today.cards.filter((c) => (c.slot || 'main') === 'main').length;
    const aw = state.today.cards.filter((c) => c.slot === 'awaken').length;
    const text = COPY.morningMessage(state.today.scannedCount, mainCount, due, aw);
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal narrow" role="dialog" aria-modal="true" aria-label="晨间推送预览">
          <div class="modal-head"><strong>入口预览：晨间它先开口</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <div class="modal-body">
            <div class="morning-clock">${esc(state.settings.pushTime)}</div>
            <div class="morning-card">
              <div class="card-top"><strong>小念 Nian</strong><span class="faint" style="font-size:12px;">微信推送 · 刚刚</span></div>
              <p>${esc(text)}</p>
              <span class="faint" style="font-size:12px;">没有新主卡、叫醒或到期试做时不推送、不打扰。</span>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn primary" type="button" data-action="enter-from-morning">点开直达「今日」</button>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'launch') {
    const card = findLaunchSourceCard(m.cardId);
    const tab = m.tab || state.ui.launchTab || 'prompt';
    const filename = slugifyFilename(card.title, card.serial);
    const markdown = buildPromptMarkdown(card);
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const shareUrl = tab === 'share' ? renderShareCardDataUrl({ kind: 'plan', data: card, isDark }) : '';
    const pngBase = filename.replace(/\.md$/, '') || 'nian-plan';
    const isExistingTrial = m.isTrial || state.follow.trials.some((t) => t.id === card.id || t.id === `trial-${card.id}`);

    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="开工指令">
          <div class="modal-head">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${COPY.rocketIcon}
              <strong>开工指令</strong>
              <span class="faint" style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(card.title)}</span>
            </div>
            <button class="btn ghost sm" type="button" data-action="close-modal">关闭</button>
          </div>
          <div class="modal-body">
            <div class="tabs" role="tablist" style="width:fit-content;">
              <button type="button" class="tab ${tab === 'prompt' ? 'active' : ''}" data-action="select-launch-tab" data-tab="prompt">开工指令（${esc(filename)}）</button>
              <button type="button" class="tab ${tab === 'share' ? 'active' : ''}" data-action="select-launch-tab" data-tab="share">分享长图</button>
            </div>

            ${tab === 'share' ? `
              <div class="share-preview">
                <img src="${shareUrl}" alt="方案分享长图预览">
                <a class="btn primary sm" href="${shareUrl}" download="${esc(pngBase)}-plan.png">保存分享长图 PNG</a>
              </div>
            ` : `
              <div>
                <div class="card-top" style="margin-bottom:8px;">
                  <span class="faint" style="font-size:12px;">统一格式，可直接丢给任意 AI 工具或代码助手开干</span>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn sm" type="button" data-action="copy-launch">一键复制指令</button>
                    <button class="btn sm" type="button" data-action="download-launch">下载 ${esc(filename)}</button>
                  </div>
                </div>
                <pre class="code-preview">${esc(markdown)}</pre>
              </div>
            `}
          </div>
          <div class="modal-foot">
            ${isExistingTrial ? `
              <button class="btn primary" type="button" data-action="close-modal">完成</button>
            ` : `
              <button class="btn ghost" type="button" data-action="close-modal">先放着</button>
              <button class="btn primary" type="button" data-action="confirm-launch" data-id="${esc(card.id)}">开始试做（放入在试）</button>
            `}
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'share') {
    const ledger = state.follow?.ledger || {};
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    let title = '分享长图';
    let downloadName = 'nian-share.png';
    let data = null;

    if (m.kind === 'work') {
      const work = (ledger.wins || []).find((w) => w.id === m.id);
      if (!work) { root.innerHTML = ''; return; }
      title = `作品卡片 · ${work.serial || ''}`;
      downloadName = `${slugifyFilename(work.title, work.serial).replace(/\.md$/, '')}-work.png`;
      data = work;
    } else if (m.kind === 'badge') {
      const badge = (ledger.badges || []).find((b) => b.id === m.id);
      if (!badge) { root.innerHTML = ''; return; }
      title = `成就勋章 · ${badge.name}`;
      downloadName = `nian-badge-${badge.id}.png`;
      data = badge;
    } else {
      title = '个人战绩长图';
      downloadName = 'nian-summary.png';
      data = { stats: ledger.stats || {}, works: ledger.wins || [], badges: ledger.badges || [] };
    }

    const shareUrl = renderShareCardDataUrl({ kind: m.kind || 'summary', data, isDark });
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="modal-head">
            <strong>${esc(title)}</strong>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="modal-body">
            <div class="share-preview">
              <img src="${shareUrl}" alt="${esc(title)}">
              <a class="btn primary sm" href="${shareUrl}" download="${esc(downloadName)}">保存分享长图 PNG</a>
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'follow-detail') {
    root.innerHTML = renderFollowDetailModal(state, m);
    return;
  }

  if (m.type === 'badge-detail') {
    root.innerHTML = renderBadgeModal(state, m.id);
    return;
  }

  if (m.type === 'wish') {
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal narrow" role="dialog" aria-modal="true" aria-label="种一个念头">
          <div class="modal-head"><strong>+ 种一个念头</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <form data-action="submit-wish">
            <div class="modal-body">
              <p class="muted" style="font-size:13px;">现在做不了没关系，写清楚缺哪块积木，小念替你盯着世界直到条件齐备。</p>
              <div><label class="faint" style="font-size:12px;">念头 / 梦想</label><input class="input" name="title" placeholder="例如：用本地模型做自己的数字分身播客" required></div>
              <div><label class="faint" style="font-size:12px;">目前已经就绪的积木</label><input class="input" name="ready" placeholder="例如：脚本流程已跑通" required></div>
              <div><label class="faint" style="font-size:12px;">还在等的关键积木</label><input class="input" name="missing" placeholder="例如：中文情感合成自然度过关且本地可跑" required></div>
            </div>
            <div class="modal-foot">
              <button class="btn ghost" type="button" data-action="close-modal">取消</button>
              <button class="btn primary" type="submit">种进「在等」</button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'me-dim-detail') {
    const meta = COPY.dimensions.find((d) => d.id === m.dimId);
    const dim = (state.me.dimensions || []).find((d) => d.id === m.dimId);
    if (!meta || !dim) { root.innerHTML = ''; return; }

    // 按日期分组动态
    const groups = [];
    (dim.timeline || []).forEach((item) => {
      let g = groups.find((x) => x.date === item.dateGroup);
      if (!g) { g = { date: item.dateGroup, items: [] }; groups.push(g); }
      g.items.push(item);
    });

    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal me-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(meta.name)}">
          <div class="me-detail-head">
            <div class="me-detail-title-wrap">
              <svg class="me-dim-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${meta.icon}</svg>
              <strong class="me-detail-title">${esc(meta.name)}</strong>
            </div>
            <div class="me-detail-tools">
              ${!m.editing ? `<button type="button" class="btn sm" data-action="continue-me-chat" data-dim="${esc(dim.id)}">继续聊聊</button>` : ''}
              <div class="me-menu-wrap">
                <button type="button" class="icon-circle-btn" data-action="toggle-dim-menu" aria-label="更多操作">···</button>
                ${m.menuOpen ? `
                  <div class="me-dropdown" role="menu">
                    <button type="button" role="menuitem" data-action="edit-dim-manual">${m.editing ? '取消手动编辑' : '手动编辑内容'}</button>
                    <button type="button" role="menuitem" class="danger-item" data-action="reset-dim" data-dim="${esc(dim.id)}">清空并重新聊</button>
                  </div>
                ` : ''}
              </div>
              <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
            </div>
          </div>

          <div class="me-detail-body">
            ${m.editing ? `
              <form class="me-manual-form" data-action="save-dim-manual" data-dim="${esc(dim.id)}">
                <div>
                  <label class="me-detail-k" for="dim-edit-about">关于你</label>
                  <textarea id="dim-edit-about" class="input" name="about" rows="3" required>${esc(dim.about)}</textarea>
                </div>
                <div>
                  <label class="me-detail-k" for="dim-edit-goals">目标（每行一条，可留空）</label>
                  <textarea id="dim-edit-goals" class="input" name="goals" rows="3" placeholder="暂未设定具体目标可留空">${esc((dim.goals || []).join('\n'))}</textarea>
                </div>
                <div>
                  <label class="me-detail-k" for="dim-edit-summary">列表 1 行摘要</label>
                  <input id="dim-edit-summary" class="input" name="summary" value="${esc(dim.summary)}" required>
                </div>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                  <button type="button" class="btn ghost sm" data-action="cancel-dim-manual">取消</button>
                  <button type="submit" class="btn primary sm">保存修改</button>
                </div>
              </form>
            ` : `
              <section class="me-detail-sec">
                <h3 class="me-detail-k">关于你</h3>
                <p class="me-detail-text">${esc(dim.about || '聊过之后，这里会记录小念对你的了解。')}</p>
              </section>

              <section class="me-detail-sec">
                <h3 class="me-detail-k">目标</h3>
                ${dim.goals?.length ? `
                  <ul class="me-detail-goals">
                    ${dim.goals.map((g) => `<li>${esc(g)}</li>`).join('')}
                  </ul>
                ` : '<p class="me-detail-empty">暂未设定具体目标，小念会先按上面对你的了解替你留心机会。</p>'}
              </section>

              <section class="me-detail-sec">
                <h3 class="me-detail-k">动态</h3>
                ${groups.length ? groups.map((g) => `
                  <div class="me-tl-group">
                    <div class="me-tl-date">${esc(g.date)}</div>
                    ${g.items.map((it) => `
                      <div class="me-tl-row">
                        <span class="me-tl-mark ${it.kind === 'auto' ? 'is-auto' : ''}" aria-hidden="true">${it.kind === 'auto' ? '○' : '✓'}</span>
                        <div class="me-tl-content">
                          <div class="me-tl-title">
                            <span>${esc(it.title)}</span>
                            ${it.revocable ? `<button type="button" class="me-revoke-btn" data-action="revoke-dim-timeline" data-dim="${esc(dim.id)}" data-tid="${esc(it.id)}">不对</button>` : ''}
                          </div>
                          ${it.detail ? `<div class="me-tl-desc">${esc(it.detail)}</div>` : ''}
                        </div>
                      </div>
                    `).join('')}
                  </div>
                `).join('') : '<p class="me-detail-empty">暂无记录</p>'}
              </section>
            `}
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'me-cond-edit') {
    const key = m.condKey;
    const meta = COPY.conditionMeta.find((c) => c.key === key) || COPY.conditionMeta[0];
    const cond = state.me.conditions;
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal narrow me-cond-modal" role="dialog" aria-modal="true" aria-label="${esc(meta.label)}">
          <div class="me-detail-head">
            <div>
              <strong class="me-detail-title">${esc(meta.label)}</strong>
              <div class="faint" style="font-size:12px;margin-top:2px;">${esc(meta.hint)}</div>
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            ${key === 'invest' ? `
              <form class="me-manual-form" data-action="save-cond-invest">
                <div>
                  <label class="me-detail-k" for="cond-hours">每周能腾出的时间（小时）</label>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <input id="cond-hours" class="input" type="number" min="1" max="80" step="0.5" name="hours" value="${Number(cond.invest.hoursPerWeek)}" required>
                    <button type="button" class="capsule" data-action="preset-invest" data-hours="4">4h</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-hours="8">8h</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-hours="14">14h</button>
                  </div>
                </div>
                <div>
                  <label class="me-detail-k" for="cond-budget">每月愿意投入的预算（¥）</label>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <input id="cond-budget" class="input" type="number" min="0" step="50" name="budget" value="${Number(cond.invest.budgetPerMonth)}" required>
                    <button type="button" class="capsule" data-action="preset-invest" data-budget="200">¥200</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-budget="500">¥500</button>
                    <button type="button" class="capsule" data-action="preset-invest" data-budget="1200">¥1200</button>
                  </div>
                </div>
                <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
                  <button type="button" class="btn ghost sm" data-action="close-modal">取消</button>
                  <button type="submit" class="btn primary sm">保存</button>
                </div>
              </form>
            ` : `
              <div class="me-cond-items">
                ${(cond[key] || []).length ? (cond[key] || []).map((item, idx) => `
                  <div class="me-cond-item-row">
                    <div>
                      <span>${esc(item.text)}</span>
                      ${item.fromAuto ? '<span class="me-auto-tag">小念归纳</span>' : ''}
                    </div>
                    <button type="button" class="me-rm-btn" data-action="rm-cond-item" data-key="${esc(key)}" data-idx="${idx}" aria-label="移除">×</button>
                  </div>
                `).join('') : '<p class="me-detail-empty">还没有写条目，在下面加一条就行。</p>'}
              </div>
              <form class="refine-form" data-action="add-cond-item" data-key="${esc(key)}">
                <input class="input" name="val" placeholder="${key === 'have' ? '例如：熟悉 Python、有 500 个行业群友…' : key === 'wont' ? '例如：不露脸拍口播、不做纯套壳…' : '例如：工作日晚上没整块时间…'}" required>
                <button type="submit" class="btn primary sm">加上</button>
              </form>
            `}
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'sig-shift-detail') {
    const s = state.signals.shifts.find((x) => x.id === m.shiftId);
    if (!s) { root.innerHTML = ''; return; }
    const kindMeta = COPY.signalKinds.find((k) => k.id === s.kind);
    const isCard = s.fate === 'card' && s.cardId;
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal sig-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(s.title)}">
          <div class="me-detail-head">
            <div class="sig-modal-k">
              <span class="sig-modal-kind">${esc(s.kind)}</span>
              ${kindMeta?.sub ? `<span class="faint">· ${esc(kindMeta.sub)}</span>` : ''}
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            <h2 class="sig-modal-title">${esc(s.title)}</h2>

            <section class="me-detail-sec">
              <h3 class="me-detail-k">什么变得可能了</h3>
              <p class="me-detail-text">${esc(s.contrast)}</p>
            </section>

            ${s.recipe?.tools?.length ? `
              <section class="me-detail-sec">
                <div class="sig-modal-sec-head">
                  <h3 class="me-detail-k">用到的东西</h3>
                  <span class="faint mono" style="font-size:12px;">${esc(s.recipe.effort)} · ${esc(s.recipe.cost)}</span>
                </div>
                <div class="sig-recipe-list">
                  ${s.recipe.tools.map((t) => `
                    <div class="sig-recipe-row">
                      <span class="sig-recipe-name">${esc(t.name)}</span>
                      <span class="sig-recipe-role">${esc(t.role)}</span>
                    </div>
                  `).join('')}
                </div>
              </section>
            ` : ''}

            <section class="me-detail-sec">
              <h3 class="me-detail-k">原始依据（${(s.evidence || []).length} 条）</h3>
              <div class="sig-ev-list">
                ${(s.evidence || []).map((ev) => `
                  <a class="sig-ev-row" href="${esc(safeUrl(ev.url))}" target="_blank" rel="noopener noreferrer">
                    <span class="sig-ev-src">${esc(ev.src)}</span>
                    <span class="sig-ev-title">${esc(ev.title)}</span>
                    <span class="sig-ev-when">${esc(ev.when)} ↗</span>
                  </a>
                `).join('')}
              </div>
            </section>

            <div class="sig-modal-foot">
              ${isCard ? `
                <div class="sig-modal-fate">已写成今日卡：<strong>${esc(s.cardTitle)}</strong></div>
                <button type="button" class="btn primary sm" data-action="open-card-from-signal" data-id="${esc(s.cardId)}" data-today="1">去今日看这张卡 →</button>
              ` : `
                <div class="sig-modal-fate faint">${esc(s.reason)}</div>
                <button type="button" class="btn sm ${s.prioritized ? 'primary' : ''}" data-action="prioritize-shift" data-id="${esc(s.id)}">
                  ${s.prioritized ? '已标记为明日优先 ✓' : '这条我想看，明天优先'}
                </button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'sig-emerging-detail') {
    const e = state.signals.emerging.find((x) => x.id === m.emergingId);
    if (!e) { root.innerHTML = ''; return; }
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal sig-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(e.title)}">
          <div class="me-detail-head">
            <div class="sig-modal-k">
              <span class="sig-modal-kind">预告</span>
              <span class="faint">· 观察第 ${e.daysSeen} 天</span>
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            <h2 class="sig-modal-title">${esc(e.title)}</h2>
            <p class="me-detail-text">${esc(e.summary)}</p>

            <div class="sig-em-gap-box">
              <div class="me-detail-k">还缺的关键拼图</div>
              <p>${esc(e.missingEvidence)}</p>
            </div>

            <section class="me-detail-sec">
              <h3 class="me-detail-k">已攒到的零星线索</h3>
              <div class="sig-ev-list">
                ${(e.clues || []).map((cl) => `
                  <a class="sig-ev-row" href="${esc(safeUrl(cl.url))}" target="_blank" rel="noopener noreferrer">
                    <span class="sig-ev-src">${esc(cl.src)}</span>
                    <span class="sig-ev-title">${esc(cl.title)}</span>
                    <span class="sig-ev-when">${esc(cl.when)} ↗</span>
                  </a>
                `).join('')}
              </div>
            </section>

            <div class="sig-modal-foot">
              <div class="sig-modal-fate faint">信号页只负责发现，长期盯守交给「跟进 · 在等」</div>
              ${e.sentToWait ? `
                <button type="button" class="btn sm" data-action="go-follow-waits">已放入「跟进 · 在等」→</button>
              ` : `
                <button type="button" class="btn primary sm" data-action="promote-emerging" data-id="${esc(e.id)}">替我盯着这个 → 放进「在等」</button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'sig-card-preview') {
    const c = (state.signals.cardHistory || []).find((x) => x.id === m.cardId);
    if (!c) { root.innerHTML = ''; return; }
    root.innerHTML = `
      <div class="backdrop light" data-action="close-modal-backdrop">
        <div class="modal narrow sig-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(c.title)}">
          <div class="me-detail-head">
            <div class="sig-modal-k">
              <span class="sig-modal-kind">${esc(c.day)}</span>
              <span class="faint">· ${esc(c.goal)}</span>
            </div>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="me-detail-body">
            <h2 class="sig-modal-title">${esc(c.title)}</h2>
            <p class="me-detail-text">小念当时建议：<strong>${esc(COPY.decisionLabel[c.suggest] || c.suggest)}</strong>（${esc(c.cost)}）— ${esc(c.suggestWhy)}</p>
            <div class="sig-modal-foot">
              <span class="sig-modal-fate">你的拍板：<strong>${esc(COPY.decisionLabel[c.decision] || c.decision)}</strong></span>
              <button type="button" class="btn sm" data-action="go-follow-ledger">去「跟进」看记录 →</button>
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'onboarding') {
    root.innerHTML = renderOnboardingModal(state, m);
    return;
  }

  if (m.type === 'settings') {
    const s = state.settings;
    const st = ['general', 'sources', 'models', 'push', 'data'].includes(s.activeTab) ? s.activeTab : 'general';
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="设置">
          <div class="modal-head">
            <strong>设置</strong>
            <button type="button" class="icon-circle-btn" data-action="close-modal" aria-label="关闭">×</button>
          </div>
          <div class="settings-layout">
            <div class="settings-menu">
              ${[
                ['general', '常规与外观'],
                ['sources', '信号源'],
                ['models', '模型连接'],
                ['push', '推送通知'],
                ['data', '数据与隐私'],
              ].map(([id, label]) => `
                <button type="button" class="settings-tab ${st === id ? 'active' : ''}" data-action="settings-tab" data-tab="${id}">${label}</button>
              `).join('')}
            </div>
            <div class="settings-pane">${renderSettingsPane(st)}</div>
          </div>
        </div>
      </div>
    `;
  }
}

function renderSettingsPane(tab) {
  const s = state.settings;
  if (tab === 'general') {
    return `
      <div>
        <h3 style="margin-bottom:10px;">外观与主题</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          ${[['light', '暖白亮色'], ['dark', '深邃暗色'], ['system', '跟随系统']].map(([v, label]) => `
            <button type="button" class="btn sm ${s.theme === v ? 'primary' : ''}" data-action="set-theme" data-val="${v}">${label}</button>
          `).join('')}
        </div>
        <div class="faint" style="font-size:12px;margin-bottom:6px;">强调色</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${[
            ['amber', '琥珀金', '#B8862D'],
            ['ink', '曜石黑', '#18181B'],
            ['teal', '远山青', '#0F766E'],
            ['indigo', '靛蓝', '#4338CA'],
          ].map(([v, label, hex]) => `
            <button type="button" class="btn sm ${s.accent === v ? 'primary' : ''}" data-action="set-accent" data-val="${v}">
              <span class="accent-swatch" style="background:${hex};" aria-hidden="true"></span>
              <span>${label}</span>
            </button>
          `).join('')}
        </div>
      </div>
      <div>
        <h3 style="margin-bottom:8px;">晨间主动开口时间</h3>
        <input type="time" class="input" style="width:160px;" value="${esc(s.pushTime)}" data-action="set-push-time">
        <p class="faint" style="font-size:12.5px;margin-top:6px;">每天会在推送前 40 分钟安静完成抓取与筛选。</p>
      </div>
    `;
  }

  if (tab === 'sources') {
    const sources = state.signals.sources || [];
    return `
      <div>
        <div class="card-top" style="margin-bottom:8px;">
          <h3>信号源管理</h3>
          <span class="faint" style="font-size:12.5px;">每天会自动从这里抓取并筛选，单个源出问题不影响其余</span>
        </div>
        <form class="refine-form" style="margin-bottom:12px;" data-action="add-source">
          <input class="input" name="src" placeholder="添加 RSS 地址、关键词或 @X账号" required>
          <button class="btn primary sm" type="submit">添加</button>
        </form>
        <div style="display:grid;gap:8px;">
          ${sources.map((src) => {
            const ratio = src.weekFetched ? `${((src.weekCards / src.weekFetched) * 100).toFixed(1)}%` : '—';
            return `
              <div class="row-item">
                <div style="flex:1;min-width:220px;">
                  <div class="card-badges">
                    <span class="sig-health-dot ${src.status === 'ok' ? 'ok' : src.status === 'error' ? 'warn' : 'off'}" aria-hidden="true"></span>
                    <strong>${esc(src.name)}</strong>
                    <span class="faint" style="font-size:12px;">${esc(src.kind)}</span>
                  </div>
                  <div class="muted mono" style="font-size:12px;margin-top:3px;">近 7 天抓取 ${src.weekFetched} → 进卡 ${src.weekCards}（产出比 ${ratio}）</div>
                  ${src.note ? `<div class="faint" style="font-size:12px;margin-top:2px;">${esc(src.note)}</div>` : ''}
                </div>
                <button class="btn sm" type="button" data-action="toggle-source" data-id="${esc(src.id)}">${src.enabled ? '停用' : '启用'}</button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  if (tab === 'models') {
    const editing = s.connections.find((c) => c.id === state.ui.editingConnId);
    return `
      <div>
        <div class="card-top" style="margin-bottom:10px;">
          <h3>模型连接（本机订阅与自有密钥）</h3>
          <span class="faint" style="font-size:12.5px;">只走你自己的连接，平台不代管额度</span>
        </div>
        <div style="display:grid;gap:10px;">
          ${s.connections.map((c) => `
            <div class="panel" style="padding:12px 14px;">
              <div class="card-top">
                <div>
                  <strong>${esc(c.name)}</strong>
                  <span class="pill ${c.active ? 'live' : ''}" style="margin-left:6px;">${c.active ? '当前使用中' : '未启用'}</span>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${c.active
                    ? `<button class="btn sm" type="button" data-action="pause-conn">暂停</button>`
                    : `<button class="btn primary sm" type="button" data-action="activate-conn" data-id="${esc(c.id)}">使用这条</button>`}
                  <button class="btn sm" type="button" data-action="edit-conn" data-id="${esc(c.id)}">编辑</button>
                  ${!c.active ? `
                    <button class="btn danger sm" type="button" data-action="del-conn" data-id="${esc(c.id)}">
                      ${state.ui.deleteArmedConnId === c.id ? '确认删除？' : '删除'}
                    </button>
                  ` : ''}
                </div>
              </div>
              <div class="faint mono" style="font-size:12px;">写卡：${esc(c.translateModel)} · 归并：${esc(c.siftModel || '跟随写卡')} · 改一改：${esc(c.refineModel || '跟随写卡')} · 归纳：${esc(c.learnModel || '跟随写卡')}</div>
              <div class="faint" style="font-size:12px;">测试状态：${esc(c.lastTested)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <form class="panel" style="padding:14px;" data-action="save-conn">
        <strong>${editing ? `编辑连接：${esc(editing.name)}` : '新增 / 测试连接草稿'}</strong>
        <input type="hidden" name="id" value="${esc(editing?.id || '')}">
        <div class="settings-form-grid">
          <input class="input" name="name" placeholder="连接名称" value="${esc(editing?.name || '')}" required>
          <select class="input" name="provider">
            <option value="claude-cli" ${editing?.provider === 'claude-cli' ? 'selected' : ''}>本机 Claude Code 订阅</option>
            <option value="codex-cli" ${editing?.provider === 'codex-cli' ? 'selected' : ''}>本机 Codex CLI 订阅</option>
            <option value="openai" ${editing?.provider === 'openai' ? 'selected' : ''}>OpenAI 兼容自有密钥</option>
            <option value="anthropic" ${editing?.provider === 'anthropic' ? 'selected' : ''}>Anthropic 自有密钥</option>
          </select>
        </div>
        <div class="settings-form-grid">
          <input class="input" name="translateModel" placeholder="写卡模型（如 claude-sonnet-4-5）" value="${esc(editing?.translateModel || '')}" required>
          <input class="input" name="siftModel" placeholder="归并模型（留空跟随写卡）" value="${esc(editing?.siftModel || '')}">
          <input class="input" name="refineModel" placeholder="改一改模型（留空跟随写卡）" value="${esc(editing?.refineModel || '')}">
          <input class="input" name="learnModel" placeholder="归纳模型（留空跟随写卡）" value="${esc(editing?.learnModel || '')}">
        </div>
        <input class="input" type="password" name="apiKey" placeholder="API Key（只写不读；重新打开保持留空，本机订阅可留空）">
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button class="btn sm" type="button" data-action="test-conn-draft">测试草稿</button>
          <button class="btn primary sm" type="submit">保存连接</button>
        </div>
      </form>
    `;
  }

  if (tab === 'push') {
    return `
      <div>
        <h3 style="margin-bottom:8px;">微信与推送通知</h3>
        <div class="panel" style="padding:14px;">
          <div class="card-top"><span>Server酱 SendKey</span><span class="pill ${s.pushChannels.serverchanConfigured ? 'live' : ''}">${s.pushChannels.serverchanConfigured ? `已配置 (${esc(s.pushChannels.serverchanMask)})` : '未配置'}</span></div>
          <div class="card-top"><span>企业微信群机器人</span><span class="pill ${s.pushChannels.wecomConfigured ? 'live' : ''}">${s.pushChannels.wecomConfigured ? '已配置' : '未配置'}</span></div>
          <div class="card-top"><span>浏览器通知（Web Push）</span><span class="pill">二期规划</span></div>
          <div><button class="btn primary sm" type="button" data-action="send-test-push">发送一条测试推送</button></div>
        </div>
      </div>
      <div>
        <h4 style="margin-bottom:8px;">最近推 / 未推日志</h4>
        ${s.pushLogs.map((l) => `
          <div class="row-item">
            <div><span class="mono faint" style="margin-right:8px;">${esc(l.day)}</span><span>${esc(l.detail)}</span></div>
          </div>
        `).join('')}
      </div>
    `;
  }

  return `
    <div>
      <h3 style="margin-bottom:6px;">数据主权与本地访问范围</h3>
      <p class="muted" style="font-size:13.5px;margin-bottom:12px;">全部档案、跟进记录、定稿方案与对话记录均存在你自己的本机仓库里；凭据仅存于 0600 权限文件中，绝不进导出文件。</p>
      <p class="faint" style="font-size:12.5px;margin-bottom:14px;">当前服务仅绑定本机回环地址（127.0.0.1），暂不开放手机或公网远程访问。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn primary sm" type="button" data-action="export-state-json">导出全部数据（JSON）</button>
        <button class="btn danger sm" type="button" data-action="reset-demo">重置演示状态</button>
      </div>
    </div>
  `;
}

function buildSnapshotFromCard(card) {
  if (!card) return null;
  return {
    goal: card.goal || '',
    title: card.title || '',
    hook: card.hook || '',
    cost: card.cost || '',
    yours: card.draftPatch?.yours || card.yours || '',
    cheaper: card.cheaper || '',
    recipe: card.recipe || null,
    signals: card.signals || [],
    shift: card.shift || '',
    fit: card.fit || [],
    against: card.against || [],
  };
}

function bumpBadge(badgeId, sourceTitle = '', sourceId = '', delta = 1) {
  const b = (state.follow?.ledger?.badges || []).find((x) => x.id === badgeId);
  if (!b) return null;
  b.progress = (b.progress || 0) + delta;
  if (!b.unlocked && b.progress >= (b.target || 1)) {
    b.unlocked = true;
    b.unlockedAt = '今天';
    b.sourceTitle = sourceTitle;
    b.sourceId = sourceId;
    return b.name;
  }
  return null;
}

function findLaunchSourceCard(cardId) {
  const fromToday = state.today.cards.find((c) => c.id === cardId);
  if (fromToday) return fromToday;
  const fromTrial = state.follow.trials.find((t) => t.id === cardId);
  if (fromTrial) {
    const snap = fromTrial.cardSnapshot || {};
    return {
      id: fromTrial.id,
      serial: fromTrial.serial || '#NIAN-TRIAL',
      title: fromTrial.title,
      goal: fromTrial.goal,
      yours: snap.yours || '',
      ambitionType: fromTrial.ambitionType || 'depth',
      blueprint: fromTrial.blueprint,
      recipe: { tools: fromTrial.blueprint?.recipe || snap.recipe?.tools || [] },
      test: { steps: fromTrial.steps.map((s) => s.t), pass: fromTrial.pass, stop: fromTrial.stop },
    };
  }
  return state.today.cards[0];
}

function applyRefineRound(card, key, customText) {
  const capsules = getRefineCapsules(card);
  const userText = customText || capsules.find((c) => c.key === key)?.label || '优化这个方案';
  card.refineMessages.push({ role: 'user', content: userText });

  let reply = '';
  let patch = { ...(card.draftPatch || {}) };

  if (key === 'cut_4h' || /1\s*小时|4\s*小时|砍|压缩/.test(userText)) {
    const isShort = Number(card.weeklyHours) > 0 && Number(card.weeklyHours) <= 4;
    if (isShort) {
      reply = '好，压到 1 小时最小验证：只拿 1 个现成例子跑通核心链路并录 60 秒视频，不用搭完整前端或配置。';
      patch = {
        ...patch,
        cost: '1 小时 · ¥0',
        yours: `1 小时最小验证：${card.title}（只测最核心那一步）`,
        test: {
          steps: ['准备 1 个现成最小样例', '跑通单步核心能力并截图/录屏', '发给 1 位目标对象看是否真能省麻烦'],
          pass: '1 小时内拿到可演示片段与明确反馈',
          stop: '超过 75 分钟核心步骤仍卡死即收手',
        },
      };
    } else {
      reply = '好，砍掉后端和持久化配置。只留单页 + 1 个真实样本演示，周六下午 3.5 小时就能跑出能录屏的效果。';
      patch = {
        ...patch,
        cost: '周六 3.5 小时 · ¥0',
        yours: `极致收窄：${card.title.replace(/把|用/, '只做最小单页验证 — ')}（跳过登录与后台配置）`,
        test: {
          steps: ['搭纯本地单页与 1 个核心脚本', '直接拿 1 组真实数据跑通主路径', '录 90 秒演示发给目标对象确认反馈'],
          pass: '90 秒录屏能一次性讲清价值并获得“继续做”回复',
          stop: '超过 4 小时核心链路仍报错就立刻收手',
        },
      };
    }
  } else if (key === 'critique' || /冷水|风险|挑剔/.test(userText)) {
    reply = '如果挑剔的用户只看前 30 秒，他们不会关心你用了多牛的模型，只在乎“比我平时手动做到底省了什么麻烦”。建议把止损线写得更硬。';
    patch = {
      ...patch,
      test: {
        ...(patch.test || card.test),
        stop: '前 2 位体验者 30 秒内没看懂价值，直接停掉切回重选题',
      },
    };
  } else if (key === 'shift_angle' || /切口|换个/.test(userText)) {
    reply = '换个更高抽象层级的切口：不做“一次性脚本”，而是做成可复用的模板规则包，既能交差还能当个人开源名片。';
    patch = {
      ...patch,
      yours: '做成一个开箱即用的单文件规则模板 + 2 分钟对照演示，既解决当下需求又沉淀公开作品。',
    };
  } else {
    reply = `已按「${userText}」重配分工：用你手头最顺手的 Claude Code 做脚手架，删掉额外订阅成本，觉得差不多就可以点「就这么定」了。`;
    patch = { ...patch, cost: '2~4 小时 · 现有订阅 ¥0' };
  }

  card.refineMessages.push({ role: 'assistant', content: reply });
  card.draftPatch = patch;
}

function forgeBlueprint(card) {
  const nextNum = 14 + state.follow.trials.filter((t) => t.serial).length;
  const serial = card.serial || `#NIAN-0${nextNum}`;
  const patch = card.draftPatch;
  card.tier = 'blueprint';
  card.serial = serial;
  card.refineOpen = false;
  card.blueprint = {
    serial,
    forgedAt: new Date().toISOString(),
    coreBet: patch?.yours || card.yours,
    mvpScope: (patch?.test?.steps || card.test.steps).slice(0, 2),
    nonGoals: ['不引入多余平台账号体系', '不超出设定止损工时'],
    recipe: card.recipe.tools || [],
    steps: patch?.test?.steps || card.test.steps,
    passLine: patch?.test?.pass || card.test.pass,
    stopLine: patch?.test?.stop || card.test.stop,
  };
  state.ui.justForgedId = card.id;
  setTimeout(() => {
    if (state.ui.justForgedId === card.id) {
      state.ui.justForgedId = null;
      save();
    }
  }, 800);
}

function ensureTrialFromCard(card, launchTarget = null) {
  const existing = state.follow.trials.find((t) => t.id === `trial-${card.id}`);
  if (existing) {
    if (launchTarget) existing.launchTarget = launchTarget;
    return existing;
  }
  const steps = (card.blueprint?.steps || card.draftPatch?.test?.steps || card.test.steps).map((s) => ({ t: s, done: false }));
  const tr = {
    id: `trial-${card.id}`,
    goal: card.goal,
    title: card.title,
    tier: card.tier,
    serial: card.serial,
    ambitionType: card.ambitionType,
    launchTarget,
    weeklyHours: card.weeklyHours || 3,
    day: 1,
    total: card.test.days || 7,
    steps,
    pass: card.blueprint?.passLine || card.test.pass,
    stop: card.blueprint?.stopLine || card.test.stop,
    notes: [],
    blueprint: card.blueprint,
    cardSnapshot: card.cardSnapshot || buildSnapshotFromCard(card),
    result: null,
  };
  state.follow.trials.unshift(tr);
  return tr;
}

function openMeDimChat(dimId) {
  const meta = COPY.dimensions.find((d) => d.id === dimId);
  const dim = (state.me.dimensions || []).find((d) => d.id === dimId);
  if (!meta) return;

  const isLit = Boolean(dim?.lit);
  const openingMsg = isLit
    ? `我目前对你在「${meta.name}」上的理解是：${dim.summary}。这次想调整哪一块，或者聊聊最近有什么新变化？`
    : meta.openingPrompt;
  const options = isLit
    ? [
      '调整一下目前的目标方向，换个更顺手的切口',
      '补充我最近的新变化或卡点',
      '帮我再收敛聚焦一点，别太散',
    ]
    : [...meta.initialOptions];

  state.ui.modal = null;
  state.ui.meChat = {
    mode: 'dimension',
    dimId,
    round: 0,
    savedRound: -1,
    messages: [{ role: 'assistant', content: openingMsg, options }],
    draft: null,
  };
  save();
  render();
}

function openConditionsChat() {
  const c = state.me.conditions;
  state.ui.modal = null;
  state.ui.meChat = {
    mode: 'conditions',
    round: 0,
    savedRound: -1,
    messages: [
      {
        role: 'assistant',
        content: `目前记着你每周约 ${c.invest.hoursPerWeek} 小时、每月 ¥${c.invest.budgetPerMonth} 预算，手头有 ${c.have.length} 项现有条件。最近条件或边界有什么变化吗？`,
        options: [
          '最近时间变紧了，每周只能腾出 4 小时左右',
          '我新掌握了一项工具或资源，想放进「你有的」',
          '有一类事以后不想再碰了，想加进「不做的」',
        ],
      },
    ],
    draft: null,
  };
  save();
  render();
}

function buildDimTurn(meta, currentDim, chat, userText) {
  const nextRound = chat.round + 1;
  const userEntries = chat.messages.filter((m) => m.role === 'user').map((m) => m.content);
  const allUser = [...userEntries, userText];
  const isVague = /还没想具体|先聊聊|随便聊聊/.test(userText);

  let reply = '';
  let options = [];

  if (nextRound === 1) {
    if (isVague) {
      reply = `没关系，本来就不用一开始就定死目标。先跟我说说，在「${meta.name}」这件事上，你平时最羡慕别人做到什么样子，或者最烦现在哪个点？`;
      options = [
        '羡慕有人能靠 AI 一个人把想法做出真东西',
        '最烦平时每天重复踩坑，想找更轻巧的破局方式',
        '其实有点想试新方向，只是不确定适不适合我',
      ];
    } else {
      reply = `收到，这个方向很实在。那你更偏爱哪种推进节奏——是“几天就能见真章的小原型”，还是“可以慢慢攒积木的长期线”？`;
      options = [
        '先做周末 4~8 小时能见真实反馈的小原型',
        '一边做小样片试水，一边替长期大方向攒积木',
        '先不急着定死节奏，主要看当下有没有值得出手的新变化',
      ];
    }
  } else if (nextRound === 2) {
    reply = `我已经差不多抓住你的感觉了，左边预览卡片给你理出了一版「关于你」和「目标」。你可以直接点下面写入，或者继续告诉我：有哪些做法是你特别排斥、想让我顺手避开的？`;
    options = [
      '我不喜欢纯追热点、没差异化的重运营套路',
      '太耗时间、一两个月才见反馈的重工程别推给我',
      '大概就是这样了，先记下来跑一周看看',
    ];
  } else {
    const roundMod = nextRound % 3;
    if (roundMod === 0) {
      reply = `明白，我把「${userText.slice(0, 22)}」揉进了最新一版理解里。你觉得现在的目标粒度够聚焦了吗，还要不要再往下砍一刀，或者换个更野的切口？`;
      options = [
        '再往小了收一收，优先能 1 晚跑通的切口',
        '可以更大胆一点，多给我推些跨界新玩法',
        '这版刚刚好，不用再改了',
      ];
    } else if (roundMod === 1) {
      reply = `记下了！这会直接影响我明天怎么替你挑信号。在「${meta.name}」里，你希望我更偏向帮你在“既有优势上放大”，还是“补一块原本不会的新能力”？`;
      options = [
        '优先放大我手里已有的产品与技术判断力',
        '借 AI 跨过以前卡住我的新门槛（比如视觉/代码/音频）',
        '两边都可以，只要事实和配方够硬核',
      ];
    } else {
      reply = `好，已同步微调草案。随时可以点下方「更新/写入」亮起左侧卡片，或者想继续聊透任意细节我都接着。`;
      options = [
        '把刚才说的补充进目标里，语气更具体一点',
        '我其实暂时不想定死具体目标，先留着「关于你」就行',
        '聊透了，现在就写进我的档案',
      ];
    }
  }

  // 根据全部历史用户表达动态合成简洁可信的草案
  const focusHint = allUser.find((t) => !/还没想具体|先聊聊|聊透了|这版刚刚好/.test(t)) || userText;
  const avoidHint = allUser.find((t) => /不喜欢|别推|避开|重运营|重工程/.test(t));
  const noGoalYet = /暂时不想定死具体目标/.test(userText) || (isVague && allUser.length === 1);

  const prevAbout = currentDim?.lit && currentDim.about ? `${currentDim.about} ` : '';
  const about = `${prevAbout}在「${meta.name}」上，你最看重「${focusHint.slice(0, 26)}」；${avoidHint ? `明确避开${avoidHint.slice(0, 20)}，` : ''}偏好能亲手验证、事实依据扎实的切口。`.trim();

  const goals = noGoalYet
    ? []
    : (currentDim?.lit && currentDim.goals?.length && nextRound === 1
      ? [...currentDim.goals]
      : [`围绕「${focusHint.slice(0, 24)}」找到低成本可验证的突破切口`]);
  if (!noGoalYet && allUser.some((t) => /长期|攒积木|跨界/.test(t)) && goals.length < 2) {
    goals.push('同步沉淀可复用的方法与作品积木');
  }

  const summary = goals.length
    ? `${focusHint.slice(0, 26)} · 偏轻快可验证切口`
    : `暂未定死目标，先围绕「${focusHint.slice(0, 20)}」留意机会`;

  return {
    nextRound,
    reply,
    options,
    draft: nextRound >= 2 ? { about, goals, summary } : null,
  };
}

function buildCondTurn(cond, chat, userText) {
  const nextRound = chat.round + 1;
  const changes = { ...(chat.draft?.changes || {}) };
  const items = [];

  const hourMatch = userText.match(/(\d+(?:\.\d+)?)\s*(?:小时|h)/i);
  const budgetMatch = userText.match(/(?:¥|￥|预算)\s*(\d+)/);

  if (hourMatch || /时间变紧|周末/.test(userText)) {
    const h = hourMatch ? Number(hourMatch[1]) : 4;
    changes.hoursPerWeek = h;
  }
  if (budgetMatch) {
    changes.budgetPerMonth = Number(budgetMatch[1]);
  }
  if (/掌握|新技能|学会|放进「你有的」|工具|资源/.test(userText)) {
    const clean = userText.replace(/我新掌握了一项工具或资源，想放进「你有的」/, '熟练用 AI 工具流做快速原型验证');
    changes.addHave = [...(changes.addHave || []), clean.slice(0, 32)];
  }
  if (/不想|不碰|底线|放进「不做的」|拒绝/.test(userText)) {
    const clean = userText.replace(/有一类事以后不想再碰了，想加进「不做的」/, '高消耗纯手工重复搬运与无壁垒杂活');
    changes.addWont = [...(changes.addWont || []), clean.slice(0, 32)];
  }
  if (/限制|工作日|线下|带娃|加班/.test(userText) || (!hourMatch && !budgetMatch && !changes.addHave && !changes.addWont)) {
    changes.addLimit = [...(changes.addLimit || []), userText.slice(0, 34)];
  }

  if (changes.hoursPerWeek != null) items.push({ label: '能投入的', text: `每周时间调整为约 ${changes.hoursPerWeek} 小时` });
  if (changes.budgetPerMonth != null) items.push({ label: '能投入的', text: `每月预算调整为 ¥${changes.budgetPerMonth}` });
  (changes.addHave || []).forEach((t) => items.push({ label: '新增「你有的」', text: t }));
  (changes.addWont || []).forEach((t) => items.push({ label: '新增「不做的」', text: t }));
  (changes.addLimit || []).forEach((t) => items.push({ label: '新增「限制的」', text: t }));

  return {
    nextRound,
    reply: '收到，我已经把你刚才说的边界变化理出来了。还要顺手补一条其它条件，还是直接确认更新？',
    options: [
      '顺便把每月尝试预算调到 ¥300 以内',
      '再补一条：工作日没整块时间，主要靠周末',
      '就这些，按下面的预览帮我更新吧',
    ],
    draft: items.length ? { changes, items } : null,
  };
}

function advanceMeChat(userText) {
  const chat = state.ui.meChat;
  if (!chat || !userText) return;
  chat.messages.push({ role: 'user', content: userText });

  if (chat.mode === 'conditions') {
    const out = buildCondTurn(state.me.conditions, chat, userText);
    chat.round = out.nextRound;
    chat.messages.push({ role: 'assistant', content: out.reply, options: out.options });
    if (out.draft) chat.draft = out.draft;
  } else {
    const meta = COPY.dimensions.find((d) => d.id === chat.dimId) || COPY.dimensions[0];
    const currentDim = (state.me.dimensions || []).find((d) => d.id === chat.dimId);
    const out = buildDimTurn(meta, currentDim, chat, userText);
    chat.round = out.nextRound;
    chat.messages.push({ role: 'assistant', content: out.reply, options: out.options });
    if (out.draft) chat.draft = out.draft;
  }

  save();
  render();
}

let todayAdvanceTimer = null;

function clearTodayAutoAdvance() {
  if (todayAdvanceTimer) {
    clearTimeout(todayAdvanceTimer);
    todayAdvanceTimer = null;
  }
}

function stepTodaySlide(delta) {
  clearTodayAutoAdvance();
  const deck = getTodayDeck(state);
  const maxIdx = Math.max(0, deck.slides.length - 1);
  const cur = Math.max(0, Math.min(state.ui.todayIndex || 0, maxIdx));
  const next = Math.max(0, Math.min(cur + delta, maxIdx));
  if (next === cur) return;
  state.ui.todayIndex = next;
  state.ui.todayDir = delta > 0 ? 'next' : 'prev';
  state.ui.freshStampId = null;
  save();
  render();
}

function render() {
  applyTheme();
  renderNav();
  const route = state.ui.route || 'today';
  const shell = document.getElementById('shell');
  const view = document.getElementById('view');
  const chatPane = document.getElementById('chat-pane');

  const isToday = route === 'today';
  const isMe = route === 'me';
  const isSig = route === 'signals';

  let flashTargetId = null;
  if (isToday && state.ui.jumpCardId) {
    flashTargetId = state.ui.jumpCardId;
    state.ui.jumpCardId = null;
    const targetCard = state.today.cards.find((c) => c.id === flashTargetId);
    if (targetCard?.slot === 'wild') {
      state.ui.wildForceOpen = true;
      state.ui.wildSkipped = false;
    }
    const deck = getTodayDeck(state);
    const idx = deck.slides.findIndex((s) => s.type === 'card' && s.card.id === flashTargetId);
    if (idx >= 0) {
      state.ui.todayIndex = idx;
      state.ui.todayDir = null;
    }
  }

  const chatOpen = (isMe && Boolean(state.ui.meChat)) || (isToday && Boolean(state.ui.todayRefineId));
  shell.classList.toggle('is-me-route', isMe);
  shell.classList.toggle('is-sig-route', isSig);
  shell.classList.toggle('chat-open', chatOpen);
  view.classList.toggle('me-stage', isMe);
  view.classList.toggle('sig-stage', isSig);

  if (isToday) view.innerHTML = renderTodayView(state);
  else if (route === 'follow') view.innerHTML = renderFollowView(state);
  else if (route === 'signals') view.innerHTML = renderSignalsView(state);
  else view.innerHTML = renderMeView(state);

  state.ui.todayDir = null;
  state.ui.freshStampId = null;

  chatPane.innerHTML = chatOpen ? (isToday ? renderTodayRefinePane(state) : renderMeChatPane(state)) : '';
  if (chatOpen) {
    const sc = document.getElementById('chat-scroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  if (isToday && flashTargetId) {
    const cardEl = view.querySelector(`[data-card-id="${CSS.escape(flashTargetId)}"]`);
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      cardEl.classList.add('card-jump-flash');
      setTimeout(() => cardEl.classList.remove('card-jump-flash'), 1400);
    }
  }

  renderModal();
}

function syncRouteFromHash() {
  const h = (location.hash || '#/today').replace(/^#\//, '');
  const valid = ['today', 'follow', 'signals', 'me'];
  const nextRoute = valid.includes(h) ? h : 'today';
  const prevRoute = state.ui.route;
  if (nextRoute !== 'today') clearTodayAutoAdvance();
  if (prevRoute && prevRoute !== nextRoute) {
    state.ui.modal = null;
    state.ui.todayRefineId = null;
    state.ui.meChat = null;
  }
  state.ui.route = nextRoute;
  render();
}

document.addEventListener('click', (e) => {
  if (e.target.closest('a[href]') && !e.target.closest('[data-action]')?.matches('a')) return;
  const el = e.target.closest('[data-action]');
  if (!el) {
    if (!e.target.closest('button, input, textarea, select, label')) {
      const itemCard = e.target.closest('[data-item-card]');
      if (itemCard && !(window.getSelection?.().toString().trim())) {
        const itemId = itemCard.dataset.itemCard;
        state.ui.openExcerpts = state.ui.openExcerpts || {};
        state.ui.openExcerpts[itemId] = !state.ui.openExcerpts[itemId];
        save();
        render();
      }
    }
    return;
  }
  const act = el.dataset.action;
  const id = el.dataset.id;

  if (act === 'close-modal-backdrop' && e.target !== el) return;
  if (act === 'close-modal' || act === 'close-modal-backdrop') { state.ui.modal = null; save(); renderModal(); return; }
  if (act === 'open-drop') { state.ui.modal = { type: 'drop' }; renderModal(); return; }
  if (act === 'open-morning') { state.ui.modal = { type: 'morning' }; renderModal(); return; }
  if (act === 'enter-from-morning') { state.ui.modal = null; location.hash = '#/today'; syncRouteFromHash(); return; }
  if (act === 'open-settings') { state.ui.modal = { type: 'settings' }; renderModal(); return; }
  if (act === 'open-onboarding') {
    const litIds = (state.me.dimensions || []).filter((d) => d.lit).map((d) => d.id);
    state.ui.modal = { type: 'onboarding', step: 1, dims: litIds.length ? litIds : ['interest', 'career'] };
    renderModal();
    return;
  }
  if (act === 'ob-toggle-dim') {
    const m = state.ui.modal;
    if (m?.type === 'onboarding') {
      const dim = el.dataset.dim;
      const list = m.dims || [];
      m.dims = list.includes(dim) ? list.filter((x) => x !== dim) : [...list, dim].slice(0, 3);
      renderModal();
    }
    return;
  }
  if (act === 'ob-next') {
    const m = state.ui.modal;
    if (m?.type === 'onboarding') {
      m.step = Number(el.dataset.step) || 1;
      renderModal();
    }
    return;
  }
  if (act === 'reset-demo') { sessionStorage.removeItem(STORAGE_KEY); state = loadState(); syncRouteFromHash(); toast('已恢复初始演示数据'); return; }

  if (act === 'today-prev') { stepTodaySlide(-1); return; }
  if (act === 'today-next') { stepTodaySlide(1); return; }
  if (act === 'today-goto') {
    clearTodayAutoAdvance();
    const target = Number(el.dataset.index);
    const cur = state.ui.todayIndex || 0;
    if (!Number.isNaN(target) && target !== cur) {
      state.ui.todayDir = target > cur ? 'next' : 'prev';
      state.ui.todayIndex = target;
      save();
      render();
    }
    return;
  }

  if (act === 'toggle-how') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { c.openSection = c.openSection === 'how' ? null : 'how'; save(); render(); }
    return;
  }

  if (act === 'toggle-why') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { c.openSection = c.openSection === 'why' ? null : 'why'; save(); render(); }
    return;
  }

  if (act === 'open-today-refine') {
    clearTodayAutoAdvance();
    state.ui.todayRefineId = id;
    save();
    render();
    return;
  }

  if (act === 'close-today-refine') {
    state.ui.todayRefineId = null;
    save();
    render();
    return;
  }

  if (act === 'open-due') {
    state.ui.modal = { type: 'due', id };
    renderModal();
    return;
  }

  if (act === 'skip-wild') {
    clearTodayAutoAdvance();
    const deck = getTodayDeck(state);
    state.ui.wildForceOpen = false;
    if (deck.coreAllDecided) {
      state.ui.wildSkipped = true;
      const closingIdx = deck.slides.findIndex((s) => s.type === 'closing');
      state.ui.todayIndex = closingIdx >= 0 ? closingIdx : Math.max(0, deck.slides.length - 1);
      state.ui.todayDir = 'next';
    } else {
      state.ui.todayIndex = 0;
      state.ui.todayDir = 'prev';
    }
    save();
    render();
    return;
  }

  if (act === 'refine-capsule') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { applyRefineRound(c, el.dataset.key, ''); save(); render(); }
    return;
  }

  if (act === 'forge-blueprint') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) {
      forgeBlueprint(c);
      state.ui.todayRefineId = null;
      save();
      render();
      toast('已定稿，可以查看开工指令了');
    }
    return;
  }

  if (act === 'open-launch' || act === 'open-trial-launch') {
    state.ui.modal = {
      type: 'launch',
      cardId: id,
      isTrial: act === 'open-trial-launch',
      tab: state.ui.launchTab || 'prompt',
    };
    renderModal();
    return;
  }

  if (act === 'select-launch-tab') {
    state.ui.launchTab = el.dataset.tab || 'prompt';
    if (state.ui.modal?.type === 'launch') {
      state.ui.modal.tab = state.ui.launchTab;
      save();
      renderModal();
    }
    return;
  }

  if (act === 'copy-launch') {
    const card = findLaunchSourceCard(state.ui.modal.cardId);
    const markdown = buildPromptMarkdown(card);
    const unlocked = bumpBadge('ach-prompt-launch', card.title, card.id);
    if (unlocked) save();
    navigator.clipboard?.writeText(markdown)
      .then(() => toast(unlocked ? `已复制开工指令 · 点亮勋章「${unlocked}」` : '已复制开工指令到剪贴板'))
      .catch(() => toast('请手动复制预览框内指令'));
    return;
  }

  if (act === 'download-launch') {
    const card = findLaunchSourceCard(state.ui.modal.cardId);
    const filename = slugifyFilename(card.title, card.serial);
    const markdown = buildPromptMarkdown(card);
    const unlocked = bumpBadge('ach-prompt-launch', card.title, card.id);
    if (unlocked) save();
    downloadTextFile(filename, markdown);
    toast(unlocked ? `已导出 ${filename} · 点亮勋章「${unlocked}」` : `已导出 ${filename}`);
    return;
  }

  if (act === 'confirm-launch') {
    const card = findLaunchSourceCard(id);
    if (card) {
      const wasDecided = Boolean(card.decision);
      card.decision = 'try';
      ensureTrialFromCard(card);
      if (card.slot === 'awaken' && card.waitId) {
        state.follow.waits = state.follow.waits.filter((w) => w.id !== card.waitId);
      }
      if (!wasDecided && state.follow?.ledger?.stats) {
        state.follow.ledger.stats.decidedCount = (state.follow.ledger.stats.decidedCount || 0) + 1;
      }
      bumpBadge('ach-prompt-launch', card.title, card.id);
      if (card.draftPatch || card.refineMessages?.length) bumpBadge('ach-cut-4h', card.title, card.id);
      if (card.slot === 'wild') bumpBadge('ach-wild-hunter', card.title, card.id);
      if (card.slot === 'awaken' && (card.waitedDays || 0) >= 20) bumpBadge('ach-wait-wind', card.title, card.id);
      const coreCards = state.today.cards.filter((x) => x.slot !== 'wild');
      if (coreCards.length && coreCards.every((x) => x.decision)) {
        state.today.finishedAt = state.today.finishedAt || Date.now();
      }
      if (state.ui.todayRefineId === card.id) state.ui.todayRefineId = null;
      state.ui.modal = null;
      state.ui.followTab = 'trials';
      save();
      location.hash = '#/follow';
      syncRouteFromHash();
      toast('已放入「跟进 → 在试」，可以按步骤推进了');
    }
    return;
  }

  if (act === 'decide') {
    clearTodayAutoAdvance();
    const c = state.today.cards.find((x) => x.id === id);
    const v = el.dataset.v;
    if (!c) return;
    const wasDecided = Boolean(c.decision);
    c.decision = v;
    if (state.ui.todayRefineId === c.id) state.ui.todayRefineId = null;
    if (!wasDecided && state.follow?.ledger?.stats) {
      state.follow.ledger.stats.decidedCount = (state.follow.ledger.stats.decidedCount || 0) + 1;
    }

    let badgeToast = null;
    if (v === 'try') {
      ensureTrialFromCard(c);
      if (c.slot === 'awaken' && c.waitId) {
        state.follow.waits = state.follow.waits.filter((w) => w.id !== c.waitId);
      }
      if (c.draftPatch || c.refineMessages?.length) badgeToast = bumpBadge('ach-cut-4h', c.title, c.id) || badgeToast;
      if (c.slot === 'wild') badgeToast = bumpBadge('ach-wild-hunter', c.title, c.id) || badgeToast;
      if (c.slot === 'awaken' && (c.waitedDays || 0) >= 20) badgeToast = bumpBadge('ach-wait-wind', c.title, c.id) || badgeToast;
      badgeToast = bumpBadge('ach-cross-field', c.title, c.id) || badgeToast;
      toast(badgeToast ? `已加入「在试」· 点亮勋章「${badgeToast}」` : '已加入「跟进 → 在试」');
    } else if (v === 'wait') {
      if (c.slot === 'awaken') {
        if (c.fromWait && !state.follow.waits.some((w) => w.id === c.fromWait.id)) {
          state.follow.waits.unshift({ ...c.fromWait, lastChecked: '刚刚继续等待' });
        }
        toast('好，再等一阵');
      } else {
        if (!state.follow.waits.some((w) => w.id === `wait-${c.id}`)) {
          state.follow.waits.unshift({
            id: `wait-${c.id}`,
            origin: 'card',
            title: c.title,
            waitFor: c.waitFor,
            sinceDays: 1,
            lastChecked: '刚刚加入',
            readyItems: ['基础能力边界已出现'],
            missingItems: [c.waitFor],
            cardSnapshot: buildSnapshotFromCard(c),
          });
        }
        toast('已放入「跟进 → 在等」');
      }
    } else {
      if (c.slot === 'awaken' && c.waitId) {
        state.follow.waits = state.follow.waits.filter((w) => w.id !== c.waitId);
      }
      badgeToast = bumpBadge('ach-five-pass', c.title, c.id);
      toast(badgeToast ? `已放过 · 点亮勋章「${badgeToast}」` : '已放过，把精力留给更值得的事');
    }

    const coreCards = state.today.cards.filter((x) => x.slot !== 'wild');
    if (coreCards.length && coreCards.every((x) => x.decision)) {
      state.today.finishedAt = state.today.finishedAt || Date.now();
      if (c.slot !== 'wild') state.ui.wildSkipped = false;
    }

    state.ui.freshStampId = c.id;
    save();
    render();

    const decidedId = c.id;
    todayAdvanceTimer = setTimeout(() => {
      todayAdvanceTimer = null;
      if (state.ui.route !== 'today' || state.ui.modal || state.ui.todayRefineId) return;
      const d = getTodayDeck(state);
      const cur = Math.max(0, Math.min(state.ui.todayIndex || 0, Math.max(0, d.slides.length - 1)));
      const curSlide = d.slides[cur];
      if (!curSlide || curSlide.type !== 'card' || curSlide.card.id !== decidedId || !curSlide.card.decision) return;
      let nextIdx = d.slides.findIndex((s, i) => i > cur && s.type === 'card' && !s.card.decision && !(s.card.slot === 'wild' && state.ui.wildSkipped));
      if (nextIdx < 0) nextIdx = d.slides.findIndex((s, i) => i < cur && s.type === 'card' && !s.card.decision && !(s.card.slot === 'wild' && state.ui.wildSkipped));
      if (nextIdx < 0) nextIdx = d.slides.findIndex((s) => s.type === 'closing');
      if (nextIdx >= 0 && nextIdx !== cur) {
        state.ui.todayDir = nextIdx > cur ? 'next' : 'prev';
        state.ui.todayIndex = nextIdx;
        save();
        render();
      }
    }, 900);
    return;
  }

  if (act === 'undo-decide') {
    clearTodayAutoAdvance();
    const c = state.today.cards.find((x) => x.id === id);
    if (c) {
      const prevDecision = c.decision;
      c.decision = null;
      c.reason = '';
      if (c.slot !== 'wild') {
        state.today.finishedAt = null;
        state.ui.wildSkipped = false;
      }
      if (prevDecision && state.follow?.ledger?.stats) {
        state.follow.ledger.stats.decidedCount = Math.max(0, (state.follow.ledger.stats.decidedCount || 0) - 1);
      }
      state.follow.trials = state.follow.trials.filter((t) => !(t.id === `trial-${c.id}` && !t.result));
      if (c.slot === 'awaken') {
        if (prevDecision === 'wait' && c.waitId) {
          state.follow.waits = state.follow.waits.filter((w) => w.id !== c.waitId);
        }
      } else {
        state.follow.waits = state.follow.waits.filter((w) => w.id !== `wait-${c.id}`);
      }
      save();
      render();
      toast('已撤回，重新选吧');
    }
    return;
  }

  if (act === 'set-reason') {
    clearTodayAutoAdvance();
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { c.reason = el.dataset.reason; save(); render(); toast('已记下理由'); }
    return;
  }

  if (act === 'backlog-decide') {
    const b = state.today.backlogCards.find((x) => x.id === id);
    if (b) { b.decision = el.dataset.v; save(); render(); toast('已记录拍板'); }
    return;
  }

  if (act === 'resolve-due') {
    const tr = state.follow.trials.find((x) => x.id === id);
    const d = getDueTrials(state).find((x) => x.id === id);
    if (tr || d) {
      const title = tr?.title || d.title;
      const snapshot = tr?.cardSnapshot || null;
      if (el.dataset.r === 'win') {
        if (tr) tr.result = 'win';
        const serialNum = (state.follow.ledger.wins || []).length + 1;
        state.follow.ledger.wins.unshift({
          id: `win-${Date.now()}`,
          serial: `#${String(serialNum).padStart(2, '0')}`,
          title,
          date: '今天',
          badge: '做成作品',
          impact: tr?.pass || '已按成立标准收口完成',
          svgIcon: '<path d="M12 3l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z"/>',
          cardSnapshot: snapshot,
        });
        if (state.follow?.ledger?.stats) state.follow.ledger.stats.worksCount = state.follow.ledger.wins.length;
        bumpBadge('ach-first-win', title, id);
        bumpBadge('ach-dual-track', title, id);
        toast(COPY.winCongrats);
      } else if (el.dataset.r === 'stop') {
        if (tr) tr.result = 'stop';
        const savedHours = Math.max(2, Math.round((tr?.weeklyHours || 2) * 2));
        state.follow.ledger.stops.unshift({
          id: `st-${Date.now()}`,
          title,
          when: '今天安全止损',
          saved: `果断收手，省下约 ${savedHours}h 留给更值得的事`,
          savedHours,
          cardSnapshot: snapshot,
        });
        bumpBadge('ach-clean-stop', title, id);
        toast(COPY.stopComfort);
      } else {
        if (tr) tr.total = Math.min(60, (tr.total || 7) + 7);
        toast('已延长 7 天，继续在「跟进」里盯着');
      }
      state.ui.modal = null;
      save();
      render();
    }
    return;
  }

  if (act === 'follow-tab') { state.ui.followTab = el.dataset.tab; save(); render(); return; }
  if (act === 'wait-filter') { state.ui.waitFilter = el.dataset.filter || 'all'; save(); render(); return; }
  if (act === 'record-filter') { state.ui.recordFilter = el.dataset.filter || 'all'; save(); render(); return; }
  if (act === 'album-tab') { state.ui.albumTab = el.dataset.tab || 'badges'; state.ui.albumPage = 0; save(); render(); return; }
  if (act === 'album-page') {
    const pageSize = window.innerWidth <= 820 ? 6 : 12;
    const items = (state.ui.albumTab || 'badges') === 'works'
      ? (state.follow?.ledger?.wins || [])
      : (state.follow?.ledger?.badges || []);
    const maxPage = Math.max(0, Math.ceil(items.length / pageSize) - 1);
    const next = Math.max(0, Math.min(maxPage, Number(el.dataset.page) || 0));
    state.ui.albumPage = next;
    save();
    render();
    return;
  }
  if (act === 'open-follow-detail') {
    state.ui.modal = { type: 'follow-detail', kind: el.dataset.kind, id };
    renderModal();
    return;
  }
  if (act === 'open-badge-detail') {
    state.ui.modal = { type: 'badge-detail', id };
    renderModal();
    return;
  }
  if (act === 'open-share-modal') {
    state.ui.modal = { type: 'share', kind: el.dataset.kind || 'summary', id: id || '' };
    renderModal();
    return;
  }
  if (act === 'signal-tab') { state.ui.signalTab = el.dataset.tab; save(); render(); return; }
  if (act === 'funnel-range') { state.signals.funnelRange = el.dataset.range; save(); render(); return; }
  if (act === 'shift-filter') { state.ui.shiftFilter = el.dataset.kind; save(); render(); return; }
  if (act === 'sig-fate-filter') { state.ui.fateFilter = el.dataset.fate; save(); render(); return; }
  if (act === 'open-settings-sources') {
    state.settings.activeTab = 'sources';
    state.ui.modal = { type: 'settings' };
    renderModal();
    return;
  }
  if (act === 'toggle-item-excerpt') {
    state.ui.openExcerpts = state.ui.openExcerpts || {};
    state.ui.openExcerpts[id] = !state.ui.openExcerpts[id];
    save();
    render();
    return;
  }
  if (act === 'open-shift-detail') {
    state.ui.modal = { type: 'sig-shift-detail', shiftId: id };
    renderModal();
    return;
  }
  if (act === 'open-emerging-detail') {
    state.ui.modal = { type: 'sig-emerging-detail', emergingId: id };
    renderModal();
    return;
  }
  if (act === 'open-card-from-signal') {
    const isToday = el.dataset.today === '1';
    if (isToday) {
      state.ui.modal = null;
      state.ui.jumpCardId = id;
      save();
      if (location.hash === '#/today') syncRouteFromHash();
      else location.hash = '#/today';
    } else {
      state.ui.modal = { type: 'sig-card-preview', cardId: id };
      renderModal();
    }
    return;
  }
  if (act === 'prioritize-shift') {
    const s = state.signals.shifts.find((x) => x.id === id);
    if (s) {
      s.prioritized = !s.prioritized;
      save();
      render();
      toast(s.prioritized ? '已记下：明天自动筛选优先为你评估这条' : '已取消明日优先标记');
    }
    return;
  }
  if (act === 'promote-emerging') {
    const e = state.signals.emerging.find((x) => x.id === id);
    if (e && !e.sentToWait) {
      e.sentToWait = true;
      state.follow.waits.unshift({
        id: `wait-${e.id}`,
        origin: 'wish',
        title: e.title,
        waitFor: e.missingEvidence,
        sinceDays: e.daysSeen || 1,
        lastChecked: '刚刚从预告转入',
        readyItems: [`已观察 ${e.daysSeen} 天，攒到 ${e.evidenceCount} 条线索`],
        missingItems: [e.missingEvidence],
        cardSnapshot: null,
      });
      const unlocked = bumpBadge('ach-promote-emerging', e.title, e.id);
      save();
      render();
      toast(unlocked ? `已放入「在等」· 点亮勋章「${unlocked}」` : '已放进「跟进 → 在等」，条件齐备叫醒你');
    }
    return;
  }
  if (act === 'go-follow-waits' || act === 'go-follow-ledger') {
    state.ui.modal = null;
    state.ui.followTab = act === 'go-follow-waits' ? 'waits' : 'ledger';
    save();
    location.hash = '#/follow';
    syncRouteFromHash();
    return;
  }

  if (act === 'settle-trial') {
    const tr = state.follow.trials.find((x) => x.id === id);
    if (!tr) return;
    tr.result = el.dataset.r;
    if (state.ui.modal?.type === 'follow-detail' && state.ui.modal.id === tr.id) {
      state.ui.modal = null;
    }
    if (el.dataset.r === 'win') {
      const serialNum = (state.follow.ledger.wins || []).length + 1;
      const winId = `win-${Date.now()}`;
      state.follow.ledger.wins.unshift({
        id: winId,
        serial: `#${String(serialNum).padStart(2, '0')}`,
        title: tr.title,
        date: '今天',
        badge: '做成作品',
        impact: tr.pass,
        svgIcon: '<path d="M12 3l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z"/>',
        cardSnapshot: tr.cardSnapshot || null,
      });
      if (state.follow?.ledger?.stats) {
        state.follow.ledger.stats.worksCount = state.follow.ledger.wins.length;
      }
      if (!state.me.conditions.have.some((h) => h.text.includes(tr.title.slice(0, 6)))) {
        state.me.conditions.have.push({ text: `${tr.title.slice(0, 12)}经验`, fromAuto: true });
      }
      let unlocked = bumpBadge('ach-first-win', tr.title, winId);
      if ((tr.day || 0) <= 3) unlocked = bumpBadge('ach-one-night', tr.title, winId) || unlocked;
      unlocked = bumpBadge('ach-dual-track', tr.title, winId) || unlocked;
      toast(unlocked ? `${COPY.winCongrats} 点亮勋章「${unlocked}」` : COPY.winCongrats);
    } else {
      const savedHours = Math.max(2, Math.round((tr.weeklyHours || 3) * 2));
      state.follow.ledger.stops.unshift({
        id: `st-${Date.now()}`,
        title: tr.title,
        when: '今天止损停掉',
        saved: `果断收手，省下约 ${savedHours}h 精力留给更值得的事`,
        savedHours,
        cardSnapshot: tr.cardSnapshot || null,
      });
      if (state.follow?.ledger?.stats) {
        state.follow.ledger.stats.savedHours = (state.follow.ledger.stats.savedHours || 0) + Math.round((tr.weeklyHours || 3) * 2);
      }
      const unlocked = bumpBadge('ach-clean-stop', tr.title, tr.id);
      toast(unlocked ? `${COPY.stopComfort} 点亮勋章「${unlocked}」` : COPY.stopComfort);
    }
    save();
    render();
    return;
  }

  if (act === 'open-wish') { state.ui.modal = { type: 'wish' }; renderModal(); return; }

  if (act === 'rm-wait-cond') {
    const w = state.follow.waits.find((x) => x.id === id);
    if (w) {
      const idx = Number(el.dataset.idx);
      const list = el.dataset.group === 'ready' ? w.readyItems : w.missingItems;
      if (Array.isArray(list) && idx >= 0 && idx < list.length) {
        list.splice(idx, 1);
        save();
        render();
      }
    }
    return;
  }

  if (act === 'simulate-awaken') {
    const w = state.follow.waits.find((x) => x.id === id);
    if (w) {
      state.ui.modal = null;
      state.follow.waits = state.follow.waits.filter((x) => x.id !== id);
      const reasonText = `缺失条件「${w.missingItems?.[0] || w.waitFor}」今日在最新信号中已补齐。`;
      state.today.cards.unshift({
        id: `card-aw-${Date.now()}`,
        slot: 'awaken',
        waitId: w.id,
        waitedDays: w.sinceDays || 1,
        waitFor: w.waitFor,
        fromWait: { ...w },
        shiftId: '',
        shiftTitle: '',
        goal: '远方念头 · 等到时机',
        flag: '',
        ambitionType: 'depth',
        tier: 'raw',
        serial: null,
        title: `趁条件补齐，周末先试最小一步：${w.title}`,
        hook: reasonText,
        cost: '1 个周末（约 3h）· ¥0',
        weeklyHours: 3,
        suggest: 'try',
        suggestWhy: `你等了 ${w.sinceDays || 1} 天的关键条件刚出现，先用 1 个周末做最小验证。`,
        signals: [{ src: 'GitHub', title: reasonText, when: '今天', url: 'https://github.com/trending' }],
        recipe: {
          tools: [{ name: '刚补齐的新工具', role: '打通之前卡住的关键环节' }],
          effort: '1 人 · 1 个周末',
          cost: '¥0',
          references: [{ title: '最新条件补齐线索', url: 'https://github.com/trending' }],
        },
        shift: reasonText,
        yoursTitle: '你的版本',
        yours: `沿用你之前准备好的基础（${(w.readyItems || []).join('、') || '已有想法'}），只花一个周末跑出 1 个可看结果的最小样本。`,
        fitTitle: '为什么是你',
        fit: [`这是你等了 ${w.sinceDays || 1} 天的念头，前置积木早已准备妥当`],
        test: {
          days: 7,
          steps: ['接入今天刚补齐的新条件跑通 1 个样本', '记录实际效果并与预期对比'],
          pass: '1 个周末内出 1 个能看能用的最小样本',
          stop: '连续调校 2 小时仍卡死在旧问题即停手',
        },
        cheaper: '先用现成公开样例跑通一次流程，暂不接自己的完整内容。',
        against: ['新工具刚发布可能存在早期兼容问题，先小步试水'],
        cardSnapshot: w.cardSnapshot || null,
        decision: null,
        reason: '',
        openSection: null,
        refineMessages: [],
        draftPatch: null,
        blueprint: null,
      });
      state.ui.todayIndex = 0;
      state.ui.todayDir = null;
      state.today.finishedAt = null;
      save();
      if (location.hash === '#/today') syncRouteFromHash();
      else location.hash = '#/today';
      toast('条件齐备，已生成叫醒卡放回「今日」');
    }
    return;
  }

  if (act === 'drop-wait') {
    if (state.ui.modal?.type === 'follow-detail' && state.ui.modal.id === id) {
      state.ui.modal = null;
    }
    state.follow.waits = state.follow.waits.filter((x) => x.id !== id);
    save();
    render();
    toast('已放掉，不再盯着这条');
    return;
  }

  if (act === 'reopen-ledger') {
    const m = state.follow.ledger.missed.find((x) => x.id === id);
    if (m) {
      m.reopened = true;
      if (state.ui.modal?.type === 'follow-detail' && state.ui.modal.id === id) {
        state.ui.modal = null;
      }
      state.follow.trials.unshift({
        id: `trial-reopen-${Date.now()}`,
        goal: '捡回来验证',
        title: m.title,
        tier: 'raw',
        weeklyHours: 3,
        day: 1,
        total: 7,
        steps: [{ t: '拉取新方案跑通 1 个最小样本', done: false }],
        pass: '一个周末内跑通最小版本',
        stop: '仍需重度维护即果断收手',
        notes: [],
        cardSnapshot: m.cardSnapshot || null,
      });
      const unlocked = bumpBadge('ach-reopen-pick', m.title, m.id);
      save();
      render();
      toast(unlocked ? `已捡回「在试」· 点亮勋章「${unlocked}」` : '已捡回来，放入「在试」准备验证');
    }
    return;
  }

  if (act === 'rescue-item') {
    const it = state.signals.items.find((x) => x.id === id);
    if (it) {
      it.rescued = !it.rescued;
      if (it.rescued) {
        state.signals.drops.unshift({ id: `dr-${Date.now()}`, text: `【捞回】${it.title}`, when: '刚刚', status: '下次自动筛选优先处理并记录纠偏' });
        toast('已捞回，下次自动筛选优先看');
      } else {
        toast('已取消捞回');
      }
      save();
      render();
    }
    return;
  }

  if (act === 'toggle-source') {
    const src = state.signals.sources.find((x) => x.id === id);
    if (src) {
      if (src.kind === 'X 账号') { toast('X 账号实时盯防需接付费数据源'); return; }
      src.enabled = !src.enabled;
      src.status = src.enabled ? 'ok' : 'disabled';
      save();
      render();
    }
    return;
  }

  if (act === 'open-me-dim') {
    const dimId = el.dataset.dim;
    const dim = (state.me.dimensions || []).find((d) => d.id === dimId);
    if (dim?.lit) {
      state.ui.modal = { type: 'me-dim-detail', dimId, menuOpen: false, editing: false };
      renderModal();
    } else {
      openMeDimChat(dimId);
    }
    return;
  }

  if (act === 'continue-me-chat') {
    openMeDimChat(el.dataset.dim);
    return;
  }

  if (act === 'open-cond-chat') {
    openConditionsChat();
    return;
  }

  if (act === 'close-me-chat') {
    state.ui.meChat = null;
    save();
    render();
    return;
  }

  if (act === 'me-chat-option') {
    const chat = state.ui.meChat;
    const lastAssist = [...(chat?.messages || [])].reverse().find((m) => m.role === 'assistant');
    const opt = lastAssist?.options?.[Number(el.dataset.idx)];
    if (opt) advanceMeChat(opt);
    return;
  }

  if (act === 'commit-me-chat') {
    const chat = state.ui.meChat;
    if (!chat?.draft) return;

    if (chat.mode === 'conditions') {
      const ch = chat.draft.changes || {};
      const cond = state.me.conditions;
      if (ch.hoursPerWeek != null) {
        cond.invest.hoursPerWeek = ch.hoursPerWeek;
        state.follow.slots.weeklyBudgetHours = ch.hoursPerWeek;
      }
      if (ch.budgetPerMonth != null) cond.invest.budgetPerMonth = ch.budgetPerMonth;
      (ch.addHave || []).forEach((t) => { if (!cond.have.some((x) => x.text === t)) cond.have.push({ text: t }); });
      (ch.addWont || []).forEach((t) => { if (!cond.wont.some((x) => x.text === t)) cond.wont.push({ text: t }); });
      (ch.addLimit || []).forEach((t) => { if (!cond.limits.some((x) => x.text === t)) cond.limits.push({ text: t }); });
      chat.savedRound = chat.round;
      save();
      render();
      toast('已同步更新「我的条件」');
      return;
    }

    const dim = (state.me.dimensions || []).find((d) => d.id === chat.dimId);
    const meta = COPY.dimensions.find((d) => d.id === chat.dimId);
    if (dim && meta) {
      const wasLit = dim.lit;
      dim.lit = true;
      dim.updatedAt = Date.now();
      dim.summary = chat.draft.summary;
      dim.about = chat.draft.about;
      dim.goals = [...(chat.draft.goals || [])];
      dim.timeline = dim.timeline || [];
      dim.timeline.unshift({
        id: `tl-${Date.now()}`,
        dateGroup: '今天',
        kind: 'chat',
        revocable: false,
        title: wasLit ? `和小念更新了「${meta.name}」` : `初次和小念聊了「${meta.name}」`,
        detail: dim.summary,
      });
      chat.savedRound = chat.round;
      state.ui.justLitDimId = dim.id;
      setTimeout(() => {
        if (state.ui.justLitDimId === dim.id) {
          state.ui.justLitDimId = null;
          save();
        }
      }, 900);
      save();
      render();
      toast(wasLit ? `已更新「${meta.name}」` : `已点亮「${meta.name}」并置顶`);
    }
    return;
  }

  if (act === 'toggle-dim-menu') {
    if (state.ui.modal?.type === 'me-dim-detail') {
      state.ui.modal.menuOpen = !state.ui.modal.menuOpen;
      renderModal();
    }
    return;
  }

  if (act === 'edit-dim-manual') {
    if (state.ui.modal?.type === 'me-dim-detail') {
      state.ui.modal.editing = !state.ui.modal.editing;
      state.ui.modal.menuOpen = false;
      renderModal();
    }
    return;
  }

  if (act === 'cancel-dim-manual') {
    if (state.ui.modal?.type === 'me-dim-detail') {
      state.ui.modal.editing = false;
      renderModal();
    }
    return;
  }

  if (act === 'reset-dim') {
    const dim = (state.me.dimensions || []).find((d) => d.id === el.dataset.dim);
    if (dim) {
      dim.lit = false;
      dim.updatedAt = 0;
      dim.summary = '';
      dim.about = '';
      dim.goals = [];
      dim.timeline = [];
      state.ui.modal = null;
      save();
      openMeDimChat(dim.id);
      toast('已清空该维度，重新开始聊吧');
    }
    return;
  }

  if (act === 'revoke-dim-timeline') {
    const dim = (state.me.dimensions || []).find((d) => d.id === el.dataset.dim);
    if (dim) {
      const target = (dim.timeline || []).find((x) => x.id === el.dataset.tid);
      if (target?.addedAbout && dim.about.includes(target.addedAbout)) {
        dim.about = dim.about.replace(target.addedAbout, '').trim();
      }
      dim.timeline = (dim.timeline || []).filter((x) => x.id !== el.dataset.tid);
      save();
      renderModal();
      toast('已撤回这条推断，小念会记下你的纠正');
    }
    return;
  }

  if (act === 'open-cond-edit') {
    state.ui.modal = { type: 'me-cond-edit', condKey: el.dataset.key };
    renderModal();
    return;
  }

  if (act === 'preset-invest') {
    const form = el.closest('form');
    if (form && el.dataset.hours) form.querySelector('[name="hours"]').value = el.dataset.hours;
    if (form && el.dataset.budget) form.querySelector('[name="budget"]').value = el.dataset.budget;
    return;
  }

  if (act === 'rm-cond-item') {
    const key = el.dataset.key;
    const idx = Number(el.dataset.idx);
    if (Array.isArray(state.me.conditions[key])) {
      state.me.conditions[key].splice(idx, 1);
      save();
      render();
    }
    return;
  }

  if (act === 'confirm-discovery') {
    const d = (state.me.pendingDiscoveries || []).find((x) => x.id === id);
    if (d) {
      d.status = 'confirmed';
      if (d.targetType === 'condition') {
        const list = state.me.conditions[d.condKey];
        if (Array.isArray(list) && !list.some((x) => x.text === d.addText)) {
          list.push({ text: d.addText, fromAuto: true });
        }
        toast('已记入「我的条件」');
      } else if (d.targetType === 'dimension') {
        const dim = (state.me.dimensions || []).find((x) => x.id === d.dimId);
        if (dim) {
          dim.lit = true;
          dim.updatedAt = Date.now();
          if (d.appendAbout && !dim.about.includes(d.appendAbout)) {
            dim.about = `${dim.about} ${d.appendAbout}`.trim();
          }
          dim.timeline = dim.timeline || [];
          dim.timeline.unshift({
            id: `tl-${Date.now()}`,
            dateGroup: '今天',
            kind: 'auto',
            revocable: true,
            title: d.timelineTitle || '小念补充了一点对你的理解',
            detail: d.timelineDesc || d.evidence,
            addedAbout: d.appendAbout || '',
          });
          toast('已记入对应维度卡片与动态');
        }
      }
      save();
      render();
    }
    return;
  }

  if (act === 'dismiss-discovery') {
    const d = (state.me.pendingDiscoveries || []).find((x) => x.id === id);
    if (d) {
      d.status = 'dismissed';
      save();
      render();
      toast('好，这条先不记');
    }
    return;
  }

  // 设置弹窗内部动作
  if (act === 'settings-tab') { state.settings.activeTab = el.dataset.tab; renderModal(); return; }
  if (act === 'set-theme') { state.settings.theme = el.dataset.val; save(); applyTheme(); renderModal(); return; }
  if (act === 'set-accent') { state.settings.accent = el.dataset.val; save(); applyTheme(); renderModal(); return; }
  if (act === 'set-default-target') { state.settings.defaultLaunchTarget = el.dataset.target; save(); renderModal(); toast('默认开工方式已更新'); return; }
  if (act === 'toggle-webpush') { state.settings.pushChannels.webPushEnabled = !state.settings.pushChannels.webPushEnabled; save(); renderModal(); return; }
  if (act === 'send-test-push') {
    state.settings.pushLogs.unshift({ day: '刚刚', status: 'pushed', detail: '测试推送已发出：早，这是小念的一条测试问候。' });
    save();
    renderModal();
    toast('测试推送已发送');
    return;
  }
  if (act === 'activate-conn') {
    state.settings.connections.forEach((c) => { c.active = c.id === id; });
    save();
    renderModal();
    toast('已切换活动模型连接');
    return;
  }
  if (act === 'pause-conn') {
    state.settings.connections.forEach((c) => { c.active = false; });
    save();
    renderModal();
    toast('已暂停模型调用，连接配置保留');
    return;
  }
  if (act === 'edit-conn') { state.ui.editingConnId = id; renderModal(); return; }
  if (act === 'del-conn') {
    if (state.ui.deleteArmedConnId === id) {
      state.settings.connections = state.settings.connections.filter((c) => c.id !== id);
      state.ui.deleteArmedConnId = null;
      save();
      renderModal();
      toast('已删除连接及其凭据映射');
    } else {
      state.ui.deleteArmedConnId = id;
      renderModal();
    }
    return;
  }
  if (act === 'test-conn-draft') {
    toast('草稿连通性模拟通过（不影响当前运行连接）');
    return;
  }
  if (act === 'export-state-json') {
    const cleanExport = {
      exportedAt: new Date().toISOString(),
      brand: 'nian',
      today: state.today,
      follow: state.follow,
      signals: state.signals,
      me: state.me,
      settings: {
        theme: state.settings.theme,
        accent: state.settings.accent,
        pushTime: state.settings.pushTime,
        language: state.settings.language,
      },
    };
    downloadTextFile(`nian-backup-${state.today.day}.json`, JSON.stringify(cleanExport, null, 2));
    toast('已导出个人数据 JSON（不含任何密钥）');
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.action === 'toggle-step') {
    const tr = state.follow.trials.find((x) => x.id === el.dataset.id);
    if (tr) { tr.steps[Number(el.dataset.idx)].done = el.checked; save(); render(); }
  }
  if (el.dataset.action === 'toggle-reopen-only') {
    state.ui.recordOnlyReopen = el.checked;
    save();
    render();
  }
  if (el.dataset.action === 'fate-filter') { state.ui.fateFilter = el.value; save(); render(); }
  if (el.dataset.action === 'set-push-time') { state.settings.pushTime = el.value || '08:00'; save(); toast('晨间推送时间已更新'); }
});

document.addEventListener('input', (e) => {
  const act = e.target.dataset.action;
  if (act === 'item-search' || act === 'wait-search' || act === 'record-search') {
    const idMap = {
      'item-search': ['itemQuery', 'sig-item-search'],
      'wait-search': ['waitQuery', 'wait-search-input'],
      'record-search': ['recordQuery', 'record-search-input'],
    };
    const [uiKey, inputId] = idMap[act];
    const pos = e.target.selectionStart ?? e.target.value.length;
    state.ui[uiKey] = e.target.value;
    save();
    render();
    const nextInput = document.getElementById(inputId);
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    }
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target;
  const act = form.dataset.action;
  if (!act) return;
  e.preventDefault();
  const fd = new FormData(form);

  if (act === 'refine-submit') {
    const c = state.today.cards.find((x) => x.id === form.dataset.id);
    if (c) { applyRefineRound(c, null, String(fd.get('msg') || '').trim()); save(); render(); }
    return;
  }

  if (act === 'submit-drop') {
    const text = String(fd.get('text') || '').trim();
    const dest = fd.get('dest');
    if (dest === 'wish') {
      state.follow.waits.unshift({
        id: `wait-${Date.now()}`,
        origin: 'wish',
        title: text.slice(0, 36),
        waitFor: '等待匹配到更低成本的成熟配方',
        sinceDays: 1,
        lastChecked: '刚刚种下',
        readyItems: ['心里已有明确方向'],
        missingItems: ['低门槛工具链信号'],
      });
      toast('已直接种进「跟进 → 在等」');
    } else {
      state.signals.drops.unshift({ id: `dr-${Date.now()}`, text, when: '刚刚', status: '已排入明天早上优先评估' });
      toast('小念收下了，明天自动筛选先看这条');
    }
    state.ui.modal = null;
    save();
    render();
    return;
  }

  if (act === 'add-trial-note') {
    const tr = state.follow.trials.find((x) => x.id === form.dataset.id);
    if (tr) {
      tr.notes = tr.notes || [];
      tr.notes.unshift({ at: '刚刚', kind: 'progress', text: String(fd.get('note') || '').trim() });
      save();
      render();
    }
    return;
  }

  if (act === 'add-wait-cond') {
    const w = state.follow.waits.find((x) => x.id === form.dataset.id);
    const group = String(fd.get('group') || 'missing');
    const text = String(fd.get('text') || '').trim();
    if (w && text) {
      if (group === 'ready') {
        w.readyItems = w.readyItems || [];
        w.readyItems.push(text);
      } else {
        w.missingItems = w.missingItems || [];
        w.missingItems.push(text);
      }
      save();
      render();
      toast('已补充条件');
    }
    return;
  }

  if (act === 'submit-wish') {
    const title = String(fd.get('title') || '').trim();
    const waitId = `wait-${Date.now()}`;
    state.follow.waits.unshift({
      id: waitId,
      origin: 'wish',
      title,
      waitFor: String(fd.get('missing') || '').trim(),
      sinceDays: 1,
      lastChecked: '刚刚种下',
      readyItems: [String(fd.get('ready') || '').trim()],
      missingItems: [String(fd.get('missing') || '').trim()],
      cardSnapshot: null,
    });
    bumpBadge('ach-plant-seed', title, waitId);
    state.ui.modal = null;
    save();
    render();
    toast('已种下念头，条件齐备叫醒你');
    return;
  }

  if (act === 'add-source') {
    const text = String(fd.get('src') || '').trim();
    const isX = text.startsWith('@') || text.includes('x.com');
    state.signals.sources.unshift({
      id: `src-${Date.now()}`,
      name: text,
      kind: isX ? 'X 账号' : '自定义订阅',
      enabled: !isX,
      status: isX ? 'disabled' : 'ok',
      lastCount: 0,
      weekFetched: 0,
      weekCards: 0,
      note: isX ? 'X 账号实时盯防需接付费数据源' : '已加入下次自动筛选',
    });
    save();
    render();
    toast(isX ? '已记录该 X 账号（暂需付费源）' : '已添加信源');
    return;
  }

  if (act === 'me-chat-send') {
    const msg = String(fd.get('msg') || '').trim();
    if (msg) advanceMeChat(msg);
    return;
  }

  if (act === 'save-dim-manual') {
    const dim = (state.me.dimensions || []).find((d) => d.id === form.dataset.dim);
    if (dim) {
      dim.about = String(fd.get('about') || '').trim();
      dim.goals = String(fd.get('goals') || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      dim.summary = String(fd.get('summary') || '').trim();
      dim.updatedAt = Date.now();
      dim.timeline = dim.timeline || [];
      dim.timeline.unshift({
        id: `tl-${Date.now()}`,
        dateGroup: '今天',
        kind: 'chat',
        revocable: false,
        title: '手动微调了内容',
        detail: dim.summary,
      });
      state.ui.modal.editing = false;
      save();
      render();
      toast('已保存修改');
    }
    return;
  }

  if (act === 'save-cond-invest') {
    const hours = Math.max(1, Number(fd.get('hours') || 8));
    const budget = Math.max(0, Number(fd.get('budget') || 0));
    state.me.conditions.invest = { hoursPerWeek: hours, budgetPerMonth: budget };
    state.follow.slots.weeklyBudgetHours = hours;
    state.ui.modal = null;
    save();
    render();
    toast('投入预算已更新');
    return;
  }

  if (act === 'add-cond-item') {
    const key = form.dataset.key;
    const val = String(fd.get('val') || '').trim();
    if (val && Array.isArray(state.me.conditions[key])) {
      state.me.conditions[key].push({ text: val });
      save();
      render();
    }
    return;
  }

  if (act === 'ob-step2') {
    const m = state.ui.modal;
    if (m?.type === 'onboarding') {
      m.hours = Math.max(1, Number(fd.get('hours') || 10));
      m.budget = Math.max(0, Number(fd.get('budget') || 0));
      m.haveText = String(fd.get('haveText') || '').trim();
      m.wontText = String(fd.get('wontText') || '').trim();
      m.step = 3;
      renderModal();
    }
    return;
  }

  if (act === 'ob-finish') {
    const m = state.ui.modal;
    if (m?.type === 'onboarding') {
      const splitItems = (txt) => String(txt || '').split(/[；;\n]+/).map((s) => s.trim()).filter(Boolean).map((text) => ({ text }));
      const dimsPicked = m.dims || ['interest'];
      (state.me.dimensions || []).forEach((d) => {
        if (dimsPicked.includes(d.id) && !d.lit) {
          d.lit = true;
          d.updatedAt = Date.now();
          d.summary = d.summary || '刚开始点亮这个方向，先从最小可验证机会看起';
          d.about = d.about || '刚完成首次建档，期待借 AI 做出低投入高反馈的作品或突破。';
        }
      });
      state.me.confirmed = true;
      state.me.conditions.invest = { hoursPerWeek: Number(m.hours || 10), budgetPerMonth: Number(m.budget || 500) };
      state.follow.slots.weeklyBudgetHours = Number(m.hours || 10);
      if (m.haveText) state.me.conditions.have = splitItems(m.haveText);
      if (m.wontText) state.me.conditions.wont = splitItems(m.wontText);
      state.settings.pushTime = String(fd.get('pushTime') || '08:00');
      state.ui.modal = null;
      save();
      location.hash = '#/today';
      syncRouteFromHash();
      toast('建档完成，已为你回看近 7 天最值得拍板的机会');
    }
    return;
  }

  if (act === 'save-conn') {
    const connId = String(fd.get('id') || '').trim();
    const payload = {
      id: connId || `conn-${Date.now()}`,
      name: String(fd.get('name') || '').trim(),
      provider: String(fd.get('provider') || 'openai'),
      type: String(fd.get('provider') || '').includes('cli') ? 'subscription' : 'byok',
      translateModel: String(fd.get('translateModel') || '').trim(),
      siftModel: String(fd.get('siftModel') || '').trim(),
      refineModel: String(fd.get('refineModel') || '').trim(),
      learnModel: String(fd.get('learnModel') || '').trim(),
      active: false,
      lastTested: '尚未测试（密钥已隔离留空）',
    };
    if (connId) {
      const idx = state.settings.connections.findIndex((c) => c.id === connId);
      if (idx >= 0) payload.active = state.settings.connections[idx].active;
      state.settings.connections[idx] = payload;
    } else {
      state.settings.connections.push(payload);
    }
    state.ui.editingConnId = null;
    save();
    renderModal();
    toast('连接已保存（凭据绝不回传明文）');
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (state.ui.modal) {
      state.ui.modal = null;
      save();
      renderModal();
      return;
    }
    if (state.ui.route === 'me' && state.ui.meChat) {
      state.ui.meChat = null;
      save();
      render();
      return;
    }
    if (state.ui.route === 'today' && state.ui.todayRefineId) {
      state.ui.todayRefineId = null;
      save();
      render();
    }
    return;
  }
  if (state.ui.route === 'today' && !state.ui.modal && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const activeEl = document.activeElement;
    const isTyping = activeEl && (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName) || activeEl.isContentEditable);
    if (!isTyping && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      stepTodaySlide(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[role="button"][data-action]')) {
    if (e.key === ' ') e.preventDefault();
    e.target.click();
  }
});

let touchStartX = 0;
let touchStartY = 0;
const viewStage = document.getElementById('view');
if (viewStage) {
  viewStage.addEventListener('touchstart', (e) => {
    if (state.ui.route !== 'today' || state.ui.modal || e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  viewStage.addEventListener('touchend', (e) => {
    if (state.ui.route !== 'today' || state.ui.modal || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      stepTodaySlide(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
}

let lastIsMobileLayout = window.innerWidth <= 820;
window.addEventListener('resize', () => {
  const isMobile = window.innerWidth <= 820;
  if (isMobile !== lastIsMobileLayout) {
    lastIsMobileLayout = isMobile;
    if (state.ui.route === 'follow' && state.ui.followTab === 'ledger') {
      state.ui.albumPage = 0;
      render();
    }
  }
});

window.addEventListener('hashchange', syncRouteFromHash);
syncRouteFromHash();
