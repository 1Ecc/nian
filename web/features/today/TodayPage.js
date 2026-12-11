import { useLayoutEffect, useState } from 'preact/hooks';
import { computeEnergySummary, getDueTrials } from '../../core/cards.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { GuestPreviewGuard } from '../auth/index.js';
import { openDue } from '../follow/index.js';
import { OnboardingPage } from '../onboarding/index.js';
import { openSettings } from '../settings/index.js';
import { refreshState, runNow } from '../shared/run.js';
import { consumeJump } from './actions.js';
import { Deck, clampIndex } from './Deck.js';
import { CapacityNote } from './CapacityNote.js';
import { ScanStage } from './ScanStage.js';
import {
  describeTodayHead, formatTodayDate, formatTodayShortDate, getTodayDeck,
} from './model.js';

const FLASH_MS = 1400;

function TodayHead({ head, server }) {
  const t = server.today || {};
  const day = t.day || server.day;
  if (head.compact) {
    return html`
      <header class="today-head is-compact">
        <p class="today-eyebrow">${formatTodayShortDate(day)}<span class="meta-sep">·</span>替你看了 ${Number(t.scannedCount || 0).toLocaleString('zh-CN')} 条</p>
        <div class="today-lead-row">
          <h1 class="today-lead">${head.accent != null ? html`今天 <span class="today-accent">${head.accent}</span> 件值得拍板` : head.lead}</h1>
          <a class="today-how-link" href="#/signals">怎么筛的</a>
        </div>
      </header>
    `;
  }
  return html`
    <header class="today-head">
      <p class="today-eyebrow">${formatTodayDate(day)}</p>
      <h1 class="today-lead">${head.lead}</h1>
      ${head.sub || head.followLink ? html`
        <p class="today-sub">${head.sub}${head.followLink ? html`<a class="today-inline-link" href="#/follow">去看跟进</a>` : null}</p>
      ` : null}
    </header>
  `;
}

function Banners({ head, scanning }) {
  return html`
    ${head.isBusyRun && !scanning ? html`
      <div class="state-banner" role="status">
        <span>小念正在扫描并整理今天的信号…</span>
        <${Button} size="sm" onClick=${refreshState}>刷新状态</${Button}>
      </div>
    ` : null}
    ${head.runError ? html`
      <div class="state-banner warn">
        <span>上次运行未完成：${head.runError}</span>
        <${Button} size="sm" variant="primary" onClick=${runNow}>重试一次</${Button}>
      </div>
    ` : null}
    ${!head.hasModel ? html`
      <div class="state-banner warn">
        <span>还没有启用的模型连接，连接好模型后就能自动整理并写卡。</span>
        <${Button} size="sm" variant="primary" onClick=${() => openSettings('models')}>配置模型</${Button}>
      </div>
    ` : null}
  `;
}

/** 到期的在试：页头下方一行细字提醒，点开验收。 */
function DueLines({ list }) {
  if (!list.length) return null;
  return html`
    <div class="due-lines" role="group" aria-label="到期的在试">
      ${list.map((d) => html`
        <button key=${d.id} type="button" class="due-line" onClick=${() => openDue(d.id)}>
          <span class="due-line-dot" aria-hidden="true"></span>
          <span class="due-line-text">《${d.title}》试了 ${d.day} 天，结果怎样？</span>
          <span class="due-line-arrow" aria-hidden="true">→</span>
        </button>
      `)}
    </div>
  `;
}

/** 今天没有卡：说明为什么，给下一步。 */
function EmptyDeck({ head, server }) {
  return html`
    <div class="today-card">
      <p>${server.today?.emptyNote || server.run?.note || '每一条看过的原始信号去了哪里、为什么被略过，都可以在信号页里查到。'}</p>
      <${CapacityNote} energy=${computeEnergySummary(server)} block />
      <div class="empty-card-actions">
        ${!head.hasModel ? html`<${Button} size="sm" variant="primary" onClick=${() => openSettings('models')}>去配置模型</${Button}>` : null}
        ${!head.runError ? html`
          <${Button} size="sm" variant=${head.hasModel ? 'primary' : undefined} busy=${head.isBusyRun} busyLabel="正在扫描…" onClick=${runNow}>立即扫描今天</${Button}>
        ` : null}
        <a class="btn sm" href="#/signals">去信号页看看</a>
      </div>
    </div>
  `;
}

/** 从信号页跳来：定位到那张卡，滚到视野中间并闪一下。 */
function useJumpFlash() {
  const [flashId, setFlashId] = useState(null);
  const jumpCardId = slices.today.value.jumpCardId;
  useLayoutEffect(() => {
    const id = consumeJump();
    if (!id) return undefined;
    setFlashId(id);
    requestAnimationFrame(() => {
      document.querySelector(`.deck-slide.is-current [data-card-id="${CSS.escape(id)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    });
    const timer = setTimeout(() => setFlashId(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [jumpCardId]);
  return flashId;
}

function TodayDeckPage({ server }) {
  const today = slices.today.value;
  const { runningNow } = slices.shell.value;
  const flashId = useJumpFlash();
  const deck = getTodayDeck(server, { wildForceOpen: today.wildForceOpen });
  const head = describeTodayHead(server, { runningNow }, deck);
  // 正在扫描、还没有卡：整块换成扫描进度纸，不再叠一条横幅加一张空卡。
  const scanning = head.isBusyRun && !deck.slides.length;
  let body = html`<${EmptyDeck} head=${head} server=${server} />`;
  if (deck.slides.length) body = html`<${Deck} deck=${deck} index=${clampIndex(deck)} flashId=${flashId} />`;
  else if (scanning) body = html`<${ScanStage} server=${server} />`;
  return html`
    <div class="today-page">
      <${TodayHead} head=${head} server=${server} />
      <${Banners} head=${head} scanning=${scanning} />
      <${DueLines} list=${getDueTrials(server)} />
      ${body}
    </div>
  `;
}

const TODAY_GUEST_MODAL = {
  eyebrow: '示例预览',
  title: '登录后，每天为你筛出 ≤3 张决定卡',
  desc: '小念会结合你的方向、每周可用时间与不做的底线，从今天的公共变化里只挑最值得你动手的 1–3 件事，写成可拍板的卡。',
  ctaLabel: '登录 / 注册，开启我的今日',
  prompt: '登录后按你的方向与精力边界，每天为你筛出 ≤3 张决定卡',
  secondaryLabel: '先看今天的公共信号 →',
  secondaryHref: '#/signals',
};

/** 今日页：未登录清晰展示示例卡组，点击卡片或动作后弹出示例预览引导卡；已登录没建档先走首次建档。 */
export function TodayPage() {
  const { authenticated } = slices.session.value;
  const server = slices.server.value;
  if (!authenticated) {
    return html`<${GuestPreviewGuard} modal=${TODAY_GUEST_MODAL}><${TodayDeckPage} server=${server} /></${GuestPreviewGuard}>`;
  }
  return server.profileReady ? html`<${TodayDeckPage} server=${server} />` : html`<${OnboardingPage} />`;
}
