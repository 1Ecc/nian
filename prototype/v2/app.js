import { COPY } from './copy.js';
import { createSeedState } from './seed.js';
import { buildLaunchArtifacts, downloadTextFile, renderBlueprintShareDataUrl } from './share-card.js';
import { computeEnergySummary, esc, renderFollowView, renderMeView, renderSignalsView, renderTodayView } from './views.js';

const STORAGE_KEY = 'nian_v2_proto_state_v1';

function loadState() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  const seed = createSeedState();
  seed.ui = {
    route: 'today',
    followTab: 'trials',
    signalTab: 'shifts',
    shiftFilter: 'all',
    fateFilter: 'all',
    itemQuery: '',
    justForgedId: null,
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
  const pendingCount = state.today.cards.filter((c) => !c.decision).length;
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
      ${ICONS[n.id]}
      <span>${esc(n.label.replace('（我）', ''))}</span>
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
              <label style="display:flex;gap:8px;align-items:center;font-size:13px;">
                <input type="radio" name="dest" value="daily" checked> 放入下次日批优先评估
              </label>
              <label style="display:flex;gap:8px;align-items:center;font-size:13px;">
                <input type="radio" name="dest" value="wish"> 直接种进「跟进 → 在等」替我守着条件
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

  if (m.type === 'morning') {
    const due = state.today.dueTrials.filter((d) => !d.resolved).length;
    const aw = state.today.awakenedWaits.filter((a) => !a.resolved).length;
    const text = COPY.morningMessage(state.today.scannedCount, state.today.cards.length, due, aw);
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal narrow" role="dialog" aria-modal="true" aria-label="晨间推送预览">
          <div class="modal-head"><strong>入口预览：晨间它先开口</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <div class="modal-body">
            <div class="morning-clock">${esc(state.settings.pushTime)}</div>
            <div class="morning-card">
              <div class="card-top"><strong>小念 Nian</strong><span class="faint" style="font-size:12px;">微信推送 · 刚刚</span></div>
              <p>${esc(text)}</p>
              <span class="faint" style="font-size:12px;">无够格事项且无到期/觉醒时不推送、不打扰。</span>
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
    const target = m.target || state.settings.defaultLaunchTarget || 'claude-code';
    const art = buildLaunchArtifacts(card, target);
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const shareUrl = target === 'bundle' ? renderBlueprintShareDataUrl(card, COPY.ambitionLabel[card.ambitionType], isDark) : '';

    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="装填发射">
          <div class="modal-head">
            <div>
              <span class="bp-serial">${esc(card.serial || '#NIAN-DRAFT')}</span>
              <strong style="margin-left:8px;">装填发射给外部 Agent</strong>
            </div>
            <button class="btn ghost sm" type="button" data-action="close-modal">关闭</button>
          </div>
          <div class="modal-body">
            <div class="launch-targets">
              ${COPY.launchTargets.map((lt) => `
                <button type="button" class="target-slot ${target === lt.id ? 'active' : ''}" data-action="select-launch-target" data-target="${esc(lt.id)}">
                  <strong style="font-size:13px;">${esc(lt.name)}</strong>
                  <span class="faint" style="font-size:11.5px;">${esc(lt.tag)}</span>
                </button>
              `).join('')}
            </div>

            ${target === 'bundle' ? `
              <div class="share-preview">
                <img src="${shareUrl}" alt="蓝图金卡分享长图预览">
                <a class="btn gold sm" href="${shareUrl}" download="${esc((card.serial || 'nian').replace('#', ''))}-blueprint.png">保存高清蓝图 PNG</a>
              </div>
            ` : `
              <div>
                <div class="card-top" style="margin-bottom:6px;">
                  <span class="faint" style="font-size:12px;">${esc(art.previewLabel)}</span>
                  <div style="display:flex;gap:6px;">
                    <button class="btn sm" type="button" data-action="copy-launch">一键复制指令</button>
                    <button class="btn sm" type="button" data-action="download-launch">下载 prompt.md</button>
                  </div>
                </div>
                <pre class="code-preview">${esc(art.command)}</pre>
              </div>
            `}
          </div>
          <div class="modal-foot">
            <button class="btn ghost" type="button" data-action="close-modal">先不发射</button>
            <button class="btn gold" type="button" data-action="confirm-launch" data-id="${esc(card.id)}" data-target="${esc(target)}">确认发射 → 飞入「在试」槽位</button>
          </div>
        </div>
      </div>
    `;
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

  if (m.type === 'goal-dialog') {
    const dim = COPY.dimensions.find((d) => d.id === m.dim) || COPY.dimensions[0];
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-label="对话建档">
          <div class="modal-head"><strong>${esc(dim.name)} · 对话建档</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <div class="modal-body">
            <div class="refine-chat" style="max-height:240px;">
              ${m.messages.map((msg) => `<div class="bubble ${msg.role}">${esc(msg.content)}</div>`).join('')}
            </div>
            <form class="refine-form" data-action="goal-dialog-send">
              <input class="input" name="msg" placeholder="用人话回一句目标、每周小时和底线…" required>
              <button class="btn primary sm" type="submit">回复</button>
            </form>
          </div>
          <div class="modal-foot">
            <button class="btn ghost" type="button" data-action="close-modal">先取消</button>
            <button class="btn primary" type="button" data-action="goal-dialog-commit">确认同步进轨道</button>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'bio-draft') {
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal narrow" role="dialog" aria-modal="true" aria-label="自我介绍起草">
          <div class="modal-head"><strong>贴一段自我介绍起草</strong><button class="btn ghost sm" type="button" data-action="close-modal">关闭</button></div>
          <form data-action="submit-bio-draft">
            <div class="modal-body">
              <textarea class="input" name="bio" rows="4" placeholder="说说你最近想做成的事、手里有什么技能、每周能挤出几小时、讨厌什么方向…" required></textarea>
            </div>
            <div class="modal-foot">
              <button class="btn ghost" type="button" data-action="close-modal">取消</button>
              <button class="btn primary" type="submit">生成轨道草案</button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (m.type === 'settings') {
    const s = state.settings;
    const st = s.activeTab || 'general';
    root.innerHTML = `
      <div class="backdrop" data-action="close-modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-label="设置">
          <div class="modal-head"><strong>设置</strong><button class="btn ghost sm" type="button" data-action="close-modal">完成</button></div>
          <div class="settings-layout">
            <div class="settings-menu">
              ${[
                ['general', '通用与外观'],
                ['models', '模型连接'],
                ['push', '推送渠道'],
                ['agents', '外部 Agent 连接器'],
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
        <div class="faint" style="font-size:12px;margin-bottom:6px;">克制强调色</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${[['amber', '琥珀金'], ['ink', '曜石黑'], ['teal', '远山青'], ['indigo', '靛蓝']].map(([v, label]) => `
            <button type="button" class="btn sm ${s.accent === v ? 'primary' : ''}" data-action="set-accent" data-val="${v}">${label}</button>
          `).join('')}
        </div>
      </div>
      <div>
        <h3 style="margin-bottom:8px;">晨间主动开口时间</h3>
        <input type="time" class="input" style="width:160px;" value="${esc(s.pushTime)}" data-action="set-push-time">
        <p class="faint" style="font-size:12px;margin-top:6px;">日批将在推送前 40 分钟静默完成刷、筛与推演。</p>
      </div>
    `;
  }

  if (tab === 'models') {
    const editing = s.connections.find((c) => c.id === state.ui.editingConnId);
    return `
      <div>
        <div class="card-top" style="margin-bottom:10px;">
          <h3>模型连接（订阅 CLI + BYOK）</h3>
          <span class="faint" style="font-size:12px;">平台不代管额度，不自动跨连接扣费</span>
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
              <div class="faint mono" style="font-size:12px;">写卡：${esc(c.translateModel)} · 归并：${esc(c.siftModel || '跟随写卡')} · 过两招：${esc(c.refineModel || '跟随写卡')}</div>
              <div class="faint" style="font-size:12px;">测试状态：${esc(c.lastTested)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <form class="panel" style="padding:14px;" data-action="save-conn">
        <strong>${editing ? `编辑连接：${esc(editing.name)}` : '新增 / 测试连接草稿'}</strong>
        <input type="hidden" name="id" value="${esc(editing?.id || '')}">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <input class="input" name="name" placeholder="连接名称" value="${esc(editing?.name || '')}" required>
          <select class="input" name="provider">
            <option value="claude-cli" ${editing?.provider === 'claude-cli' ? 'selected' : ''}>本机 Claude Code 订阅</option>
            <option value="codex-cli" ${editing?.provider === 'codex-cli' ? 'selected' : ''}>本机 Codex CLI 订阅</option>
            <option value="openai" ${editing?.provider === 'openai' ? 'selected' : ''}>OpenAI 兼容 BYOK</option>
            <option value="anthropic" ${editing?.provider === 'anthropic' ? 'selected' : ''}>Anthropic BYOK</option>
          </select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <input class="input" name="translateModel" placeholder="写卡模型（如 claude-sonnet-4-5）" value="${esc(editing?.translateModel || '')}" required>
          <input class="input" name="siftModel" placeholder="归并模型（留空跟随写卡）" value="${esc(editing?.siftModel || '')}">
        </div>
        <input class="input" type="password" name="apiKey" placeholder="API Key（仅写不读；重新打开保持留空，订阅路径可留空）">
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
        <h3 style="margin-bottom:8px;">微信与浏览器通知通道</h3>
        <div class="panel" style="padding:14px;">
          <div class="card-top"><span>Server酱 SendKey</span><span class="pill ${s.pushChannels.serverchanConfigured ? 'live' : ''}">${s.pushChannels.serverchanConfigured ? `已配置 (${esc(s.pushChannels.serverchanMask)})` : '未配置'}</span></div>
          <div class="card-top"><span>企业微信群机器人</span><span class="pill">${s.pushChannels.wecomConfigured ? '已配置' : '未配置'}</span></div>
          <div class="card-top"><span>浏览器 Web Push</span><button class="btn sm" type="button" data-action="toggle-webpush">${s.pushChannels.webPushEnabled ? '已开启' : '申请通知权限'}</button></div>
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

  if (tab === 'agents') {
    return `
      <div>
        <h3 style="margin-bottom:6px;">外部 Agent 连接器（一期导出偏好 → 二期真派单）</h3>
        <p class="muted" style="font-size:13px;margin-bottom:12px;">一期专注把蓝图金卡编译成目标工具最顺手的开工包；二期开放本机 CLI / MCP 授权执行并回传验收卡。</p>
        <div style="display:grid;gap:8px;">
          ${COPY.launchTargets.map((lt) => `
            <div class="row-item">
              <div><strong>${esc(lt.name)}</strong><div class="faint" style="font-size:12px;">${esc(lt.tag)}</div></div>
              <button class="btn sm ${s.defaultLaunchTarget === lt.id ? 'primary' : ''}" type="button" data-action="set-default-target" data-target="${esc(lt.id)}">
                ${s.defaultLaunchTarget === lt.id ? '默认发射槽' : '设为默认'}
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  return `
    <div>
      <h3 style="margin-bottom:6px;">数据主权与本地存储</h3>
      <p class="muted" style="font-size:13px;margin-bottom:12px;">全部档案、账本、蓝图与反馈事件均存在你自己的本机仓库里。凭据仅存于 0600 权限文件中，绝不上传第三方。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn primary sm" type="button" data-action="export-state-json">导出全量档案与账本 JSON</button>
        <button class="btn danger sm" type="button" data-action="reset-demo">重置原型演示状态</button>
      </div>
    </div>
  `;
}

function findLaunchSourceCard(cardId) {
  const fromToday = state.today.cards.find((c) => c.id === cardId);
  if (fromToday) return fromToday;
  const fromTrial = state.follow.trials.find((t) => t.id === cardId);
  if (fromTrial) {
    return {
      id: fromTrial.id,
      serial: fromTrial.serial || '#NIAN-TRIAL',
      title: fromTrial.title,
      goal: fromTrial.goal,
      ambitionType: fromTrial.ambitionType || 'depth',
      blueprint: fromTrial.blueprint,
      recipe: { tools: fromTrial.blueprint?.recipe || [] },
      test: { steps: fromTrial.steps.map((s) => s.t), pass: fromTrial.pass, stop: fromTrial.stop },
    };
  }
  return state.today.cards[0];
}

function applyRefineRound(card, key, customText) {
  const userText = customText || COPY.refineCapsules.find((c) => c.key === key)?.label || '优化这个方案';
  card.refineMessages.push({ role: 'user', content: userText });

  let reply = '';
  let patch = { ...(card.draftPatch || {}) };

  if (key === 'cut_4h' || /4\s*小时|砍|压缩/.test(userText)) {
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
    reply = `已按「${userText}」重配分工：用你手头最顺手的 Claude Code 做脚手架，删掉额外订阅成本，建议现在即可定稿锻造。`;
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
    result: null,
  };
  state.follow.trials.unshift(tr);
  return tr;
}

function render() {
  applyTheme();
  renderNav();
  const route = state.ui.route || 'today';
  const view = document.getElementById('view');
  if (route === 'today') view.innerHTML = renderTodayView(state);
  else if (route === 'follow') view.innerHTML = renderFollowView(state);
  else if (route === 'signals') view.innerHTML = renderSignalsView(state);
  else view.innerHTML = renderMeView(state);
  renderModal();
}

function syncRouteFromHash() {
  const h = (location.hash || '#/today').replace(/^#\//, '');
  const valid = ['today', 'follow', 'signals', 'me'];
  state.ui.route = valid.includes(h) ? h : 'today';
  render();
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const act = el.dataset.action;
  const id = el.dataset.id;

  if (act === 'close-modal-backdrop' && e.target !== el) return;
  if (act === 'close-modal' || act === 'close-modal-backdrop') { state.ui.modal = null; save(); renderModal(); return; }
  if (act === 'open-drop') { state.ui.modal = { type: 'drop' }; renderModal(); return; }
  if (act === 'open-morning') { state.ui.modal = { type: 'morning' }; renderModal(); return; }
  if (act === 'enter-from-morning') { state.ui.modal = null; location.hash = '#/today'; syncRouteFromHash(); return; }
  if (act === 'open-settings') { state.ui.modal = { type: 'settings' }; renderModal(); return; }
  if (act === 'reset-demo') { sessionStorage.removeItem(STORAGE_KEY); state = loadState(); syncRouteFromHash(); toast('已恢复初始演示数据'); return; }

  if (act === 'toggle-expand') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { c.expanded = !c.expanded; save(); render(); }
    return;
  }

  if (act === 'toggle-refine') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { c.refineOpen = !c.refineOpen; save(); render(); }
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
      save();
      render();
      toast(`已锻造蓝图金卡 ${c.serial}`);
    }
    return;
  }

  if (act === 'open-launch' || act === 'open-trial-launch') {
    state.ui.modal = { type: 'launch', cardId: id, target: state.settings.defaultLaunchTarget };
    renderModal();
    return;
  }

  if (act === 'select-launch-target') {
    if (state.ui.modal?.type === 'launch') {
      state.ui.modal.target = el.dataset.target;
      renderModal();
    }
    return;
  }

  if (act === 'copy-launch') {
    const card = findLaunchSourceCard(state.ui.modal.cardId);
    const art = buildLaunchArtifacts(card, state.ui.modal.target);
    navigator.clipboard?.writeText(art.command).then(() => toast('已复制开工指令到剪贴板')).catch(() => toast('请手动复制预览框内指令'));
    return;
  }

  if (act === 'download-launch') {
    const card = findLaunchSourceCard(state.ui.modal.cardId);
    const art = buildLaunchArtifacts(card, state.ui.modal.target);
    downloadTextFile(art.filename, art.files['prompt.md'] || art.command);
    toast(`已导出 ${art.filename}`);
    return;
  }

  if (act === 'confirm-launch') {
    const card = findLaunchSourceCard(id);
    if (card) {
      card.decision = 'try';
      ensureTrialFromCard(card, el.dataset.target);
      if (state.today.cards.every((x) => x.decision)) state.today.finishedAt = Date.now();
      state.ui.modal = null;
      state.ui.followTab = 'trials';
      save();
      location.hash = '#/follow';
      syncRouteFromHash();
      const targetName = COPY.launchTargets.find((x) => x.id === el.dataset.target)?.name || el.dataset.target;
      toast(`已装填发射至 ${targetName}，并入槽「在试」`);
    }
    return;
  }

  if (act === 'decide') {
    const c = state.today.cards.find((x) => x.id === id);
    const v = el.dataset.v;
    if (!c) return;
    c.decision = v;
    if (v === 'try') {
      ensureTrialFromCard(c);
      toast('已加入「跟进 → 在试」');
    } else if (v === 'wait') {
      state.follow.waits.unshift({
        id: `wait-${c.id}`,
        origin: 'card',
        title: c.title,
        waitFor: c.waitFor,
        sinceDays: 1,
        lastChecked: '刚刚加入',
        readyItems: ['基础能力边界已出现'],
        missingItems: [c.waitFor],
      });
      toast('已收入「跟进 → 在等」蓄能拼图');
    } else {
      toast('已记入对账，清醒取舍');
    }
    if (state.today.cards.every((x) => x.decision)) state.today.finishedAt = Date.now();
    save();
    render();
    return;
  }

  if (act === 'undo-decide') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { c.decision = null; c.reason = ''; state.today.finishedAt = null; save(); render(); toast('已撤回，重新选吧'); }
    return;
  }

  if (act === 'set-reason') {
    const c = state.today.cards.find((x) => x.id === id);
    if (c) { c.reason = el.dataset.reason; save(); render(); toast('理由已记入教学样本'); }
    return;
  }

  if (act === 'backlog-decide') {
    const b = state.today.backlogCards.find((x) => x.id === id);
    if (b) { b.decision = el.dataset.v; save(); render(); toast('已记录拍板'); }
    return;
  }

  if (act === 'resolve-due') {
    const d = state.today.dueTrials.find((x) => x.id === id);
    if (d) {
      d.resolved = true;
      if (el.dataset.r === 'win') {
        state.follow.ledger.wins.unshift({ id: `win-${Date.now()}`, serial: '#NIAN-011', title: d.title, date: '今天', badge: '7 天验证通关', impact: '已按成立标准收口完成' });
        toast('太棒了！已记入作品陈列柜');
      } else if (el.dataset.r === 'stop') {
        state.follow.ledger.stops.unshift({ id: `st-${Date.now()}`, title: d.title, when: '今天安全止损', saved: '按止损线果断撤退，释放精力槽位' });
        toast(COPY.stopComfort);
      } else {
        toast('已标记转向继续试');
      }
      save();
      render();
    }
    return;
  }

  if (act === 'accept-awakened' || act === 'snooze-awakened') {
    const a = state.today.awakenedWaits.find((x) => x.id === id);
    if (a) {
      a.resolved = true;
      if (act === 'accept-awakened') {
        state.follow.trials.unshift({
          id: `trial-${a.id}`,
          goal: '远方梦想 · 觉醒接住',
          title: a.title,
          tier: 'raw',
          weeklyHours: 2.5,
          day: 1,
          total: 7,
          steps: [{ t: '拉通刚补齐的插件模板跑 1 个测试镜头', done: false }, { t: '输出 30 秒对比样片', done: false }],
          pass: '1 个周末内出 30 秒可用样片',
          stop: '角色连续崩溃超 2 次即停',
          notes: [{ at: '今天', kind: 'progress', text: a.triggerReason }],
        });
        toast('已接住觉醒念头并占入「在试」');
      } else {
        toast('好，让它再多养一周');
      }
      save();
      render();
    }
    return;
  }

  if (act === 'follow-tab') { state.ui.followTab = el.dataset.tab; save(); render(); return; }
  if (act === 'signal-tab') { state.ui.signalTab = el.dataset.tab; save(); render(); return; }
  if (act === 'funnel-range') { state.signals.funnelRange = el.dataset.range; save(); render(); return; }
  if (act === 'shift-filter') { state.ui.shiftFilter = el.dataset.kind; save(); render(); return; }

  if (act === 'settle-trial') {
    const tr = state.follow.trials.find((x) => x.id === id);
    if (!tr) return;
    tr.result = el.dataset.r;
    if (el.dataset.r === 'win') {
      state.follow.ledger.wins.unshift({ id: `win-${Date.now()}`, serial: tr.serial || '#NIAN-WIN', title: tr.title, date: '今天', badge: '刚通关作品', impact: tr.pass });
      state.follow.ledger.stats.forgedWins += 1;
      if (!state.me.have.some((h) => h.includes(tr.title.slice(0, 6)))) {
        state.me.have.push(`${tr.title.slice(0, 12)}经验（作品同步）`);
      }
      toast(COPY.winCongrats);
    } else {
      state.follow.ledger.stops.unshift({ id: `st-${Date.now()}`, title: tr.title, when: '今天安全止损', saved: '释放主力槽位，避开沉没成本' });
      toast(COPY.stopComfort);
    }
    save();
    render();
    return;
  }

  if (act === 'open-wish') { state.ui.modal = { type: 'wish' }; renderModal(); return; }

  if (act === 'simulate-awaken') {
    const w = state.follow.waits.find((x) => x.id === id);
    if (w) {
      state.follow.waits = state.follow.waits.filter((x) => x.id !== id);
      state.today.awakenedWaits.unshift({
        id: `aw-${Date.now()}`,
        title: w.title,
        sinceDays: w.sinceDays,
        triggerReason: `缺失积木「${w.missingItems[0] || w.waitFor}」今日在最新信号中已补齐。`,
        resolved: false,
      });
      save();
      location.hash = '#/today';
      syncRouteFromHash();
      toast('条件齐备！已推送觉醒提醒回「今日」');
    }
    return;
  }

  if (act === 'drop-wait') {
    state.follow.waits = state.follow.waits.filter((x) => x.id !== id);
    save();
    render();
    toast('已放掉该条守候');
    return;
  }

  if (act === 'reopen-ledger') {
    const m = state.follow.ledger.missed.find((x) => x.id === id);
    if (m) {
      m.reopened = true;
      toast('已复活该方向，已排入「在试」准备验证');
      state.follow.trials.unshift({
        id: `trial-reopen-${Date.now()}`,
        goal: '悔棋复活验证',
        title: m.title,
        tier: 'raw',
        weeklyHours: 3,
        day: 1,
        total: 7,
        steps: [{ t: '拉取 GitHub 4k 星新方案跑通 1 个样本', done: false }],
        pass: '一个周末内跑通最小版本',
        stop: '仍需重度后端维护即止损',
        notes: [],
      });
      save();
      render();
    }
    return;
  }

  if (act === 'rescue-item') {
    const it = state.signals.items.find((x) => x.id === id);
    if (it) {
      it.rescued = true;
      state.signals.drops.unshift({ id: `dr-${Date.now()}`, text: `【捞回】${it.title}`, when: '刚刚', status: '下次日批优先处理并记录纠偏' });
      save();
      render();
      toast('已捞回，下次优先进推演');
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

  if (act === 'open-goal-dialog') {
    const dim = COPY.dimensions.find((d) => d.id === el.dataset.dim) || COPY.dimensions[0];
    state.ui.modal = {
      type: 'goal-dialog',
      dim: dim.id,
      messages: [
        { role: 'assistant', content: `聊聊「${dim.name}」：我们聊 3 句就行——你想做成一件什么具体的事？每周能真实挤出几小时？有哪类做法是你绝对不碰的？` },
      ],
    };
    renderModal();
    return;
  }

  if (act === 'goal-dialog-commit') {
    const dim = COPY.dimensions.find((d) => d.id === state.ui.modal.dim) || COPY.dimensions[0];
    const lastUser = [...state.ui.modal.messages].reverse().find((x) => x.role === 'user')?.content || `${dim.name}新目标探索`;
    state.me.goals.push({
      id: `g-${Date.now()}`,
      dimension: dim.id,
      dimensionLabel: dim.name,
      title: lastUser.slice(0, 34),
      priority: `轨道 ${state.me.goals.length + 1}`,
      hoursPerWeek: 2.5,
      usedHours: 0,
      budgetPerMonth: '¥100',
      ladderTo: '',
      ladderNote: '',
      dialogSummary: '刚通过对话建档确认，将在下次日批匹配对应配方。',
    });
    state.ui.modal = null;
    save();
    render();
    toast('目标轨道已更新');
    return;
  }

  if (act === 'open-bio-draft') { state.ui.modal = { type: 'bio-draft' }; renderModal(); return; }

  if (act === 'rm-have') { state.me.have.splice(Number(el.dataset.idx), 1); save(); render(); return; }
  if (act === 'rm-wont') { state.me.wont.splice(Number(el.dataset.idx), 1); save(); render(); return; }
  if (act === 'rm-learned') { state.me.confirmedLearned.splice(Number(el.dataset.idx), 1); save(); render(); toast('已撤回该偏好记忆'); return; }
  if (act === 'confirm-learned') {
    const p = state.me.learnedProposals.find((x) => x.id === id);
    if (p) { p.status = 'confirmed'; state.me.confirmedLearned.unshift(p.text); save(); render(); toast('已正式写入小念的记忆'); }
    return;
  }
  if (act === 'dismiss-learned') {
    const p = state.me.learnedProposals.find((x) => x.id === id);
    if (p) { p.status = 'dismissed'; save(); render(); toast('已撤回，之后不会再提'); }
    return;
  }

  // 设置弹窗内部动作
  if (act === 'settings-tab') { state.settings.activeTab = el.dataset.tab; renderModal(); return; }
  if (act === 'set-theme') { state.settings.theme = el.dataset.val; save(); applyTheme(); renderModal(); return; }
  if (act === 'set-accent') { state.settings.accent = el.dataset.val; save(); applyTheme(); renderModal(); return; }
  if (act === 'set-default-target') { state.settings.defaultLaunchTarget = el.dataset.target; save(); renderModal(); toast('默认发射槽位已更新'); return; }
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
    downloadTextFile(`nian-backup-${state.today.day}.json`, JSON.stringify(state, null, 2));
    toast('已导出全量 JSON 备份');
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.action === 'toggle-step') {
    const tr = state.follow.trials.find((x) => x.id === el.dataset.id);
    if (tr) { tr.steps[Number(el.dataset.idx)].done = el.checked; save(); render(); }
  }
  if (el.dataset.action === 'fate-filter') { state.ui.fateFilter = el.value; save(); render(); }
  if (el.dataset.action === 'set-push-time') { state.settings.pushTime = el.value || '08:00'; save(); toast('晨间推送时间已更新'); }
});

document.addEventListener('input', (e) => {
  if (e.target.dataset.action === 'item-search') {
    state.ui.itemQuery = e.target.value;
    save();
    render();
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
      state.signals.drops.unshift({ id: `dr-${Date.now()}`, text, when: '刚刚', status: '已排入下次日批优先评估' });
      toast('小念收下了，下次日批先看这条');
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

  if (act === 'submit-wish') {
    state.follow.waits.unshift({
      id: `wait-${Date.now()}`,
      origin: 'wish',
      title: String(fd.get('title') || '').trim(),
      waitFor: String(fd.get('missing') || '').trim(),
      sinceDays: 1,
      lastChecked: '刚刚种下',
      readyItems: [String(fd.get('ready') || '').trim()],
      missingItems: [String(fd.get('missing') || '').trim()],
    });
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
      note: isX ? 'X 账号实时盯防需接付费数据源' : '已加入下次日批抓取',
    });
    save();
    render();
    toast(isX ? '已记录该 X 账号（暂需付费源）' : '已添加信源');
    return;
  }

  if (act === 'add-have') {
    state.me.have.push(String(fd.get('val') || '').trim());
    save();
    render();
    return;
  }

  if (act === 'add-wont') {
    state.me.wont.push(String(fd.get('val') || '').trim());
    save();
    render();
    return;
  }

  if (act === 'goal-dialog-send') {
    const msg = String(fd.get('msg') || '').trim();
    state.ui.modal.messages.push({ role: 'user', content: msg });
    state.ui.modal.messages.push({ role: 'assistant', content: `收到，我记下「${msg.slice(0, 28)}」。按这个方向，以后推卡我会优先匹配一周内能出最小结果的配方。点击右下角即可确认同步进轨道。` });
    renderModal();
    return;
  }

  if (act === 'submit-bio-draft') {
    const bio = String(fd.get('bio') || '').trim();
    state.me.have.push(`自我介绍抽取：${bio.slice(0, 18)}…`);
    state.ui.modal = null;
    save();
    render();
    toast('已根据介绍整理出新条目并写入档案');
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
      refineModel: '',
      learnModel: '',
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

window.addEventListener('hashchange', syncRouteFromHash);
syncRouteFromHash();
