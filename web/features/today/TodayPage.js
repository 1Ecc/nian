import { useLayoutEffect, useState } from 'preact/hooks';
import { computeEnergySummary, getDueTrials } from '../../core/cards.js';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Button } from '../../ui/Button.js';
import { GuestPreviewGuard, openAuthDialog } from '../auth/index.js';
import { openDue } from '../follow/actions.js';
import { OnboardingPage } from '../onboarding/index.js';
import { openSettings } from '../settings/actions.js';
import { refreshState, runNow } from '../shared/run.js';
import { canScanManually } from '../../core/permissions.js';
import { consumeJump, startFirstRound } from './actions.js';
import { openChat } from '../memory/actions.js';
import { gapFocus } from '../memory/model.js';
import { MemoryChat } from '../memory/MemoryChat.js';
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
        <p class="today-eyebrow">${formatTodayShortDate(day)}${t.scannedCount != null && html`<span class="meta-sep">·</span>替你看了 ${Number(t.scannedCount).toLocaleString('zh-CN')} 条`}</p>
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
        ${head.canScan
          ? html`<${Button} size="sm" variant="primary" onClick=${runNow}>重试一次</${Button}>`
          : html`<span class="faint">到写卡时间会自动再试</span>`}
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

/** 空卡日的第 2、3 级：挑卡时离入选最近的几条（零额外 token）+ 一个能让明天更准的问题。 */
function NearMisses({ server }) {
  const near = server.today?.nearMisses || [];
  if (!near.length) return null;
  return html`
    <div class="near-misses">
      <p class="near-misses-k">离入选最近的几条</p>
      <ul>
        ${near.map((n) => html`<li key=${n.shiftId || n.title}><span class="near-t">${n.title}</span><span class="near-r">${n.reason}</span></li>`)}
      </ul>
    </div>
  `;
}

function EmptyAsk({ server }) {
  // 没模型、首轮代付也用完了：补一句「我」今天也换不来新卡，不劝用户白忙，只留接模型这条路（页头已有按钮）。
  const fr = server.firstRound;
  if (!server.llm?.live && !(fr?.eligible && !fr.used)) return null;
  const gap = server.me?.memory?.know?.gap;
  const goals = server.profile?.goals || [];
  const canChat = Boolean(server.llm?.live) && Boolean(server.me?.memory);
  const q = gap?.question
    ? `今天没挑到，可能是我还不知道：${gap.question}`
    : goals.length ? '今天没挑到，可能是我还不知道你最想帮谁、现在卡在哪。说一句，明天就用上。' : '小念还不知道你最近在琢磨什么。说一句，明天就按它挑。';
  return html`
    <div class="empty-ask">
      <p>${q}</p>
      ${canChat
        ? html`<${Button} size="sm" onClick=${() => openChat({ scene: 'empty', focus: gap ? gapFocus(gap) : { key: 'intent' } })}>说一句</${Button}>`
        : html`<a class="btn sm" href="#/me">去「我」说一句</a>`}
    </div>
  `;
}

/** 今天没有卡：说明为什么，给下一步。 */
function EmptyDeck({ head, server }) {
  const noModelYet = !head.hasModel && !server.run?.finishedAt;
  const note = server.today?.emptyNote || (head.hasModel ? server.run?.note : '') || (noModelYet ? '' : '每一条看过的原始信号去了哪里、为什么被略过，都可以在信号页里查到。');
  return html`
    <div class="today-card">
      ${note ? html`<p>${note}</p>` : null}
      ${head.firstRound ? html`
        <ul class="first-round-terms">
          <li>只送一次：用平台的模型，按你在「我」里说的写今天的卡。</li>
          <li>没挑到跟你有关的事，这次不算用掉，可以再试一次。</li>
          <li>之后每天到点写卡，需要接上你自己的模型（DeepSeek、通义等都行，几分钟配好）。</li>
        </ul>
      ` : null}
      ${head.hasModel ? html`<${CapacityNote} energy=${computeEnergySummary(server)} block canScan=${head.canScan} />` : null}
      ${head.firstRound?.waitingPublic ? html`<p class="settings-note">今天的公共信号还在整理，${server.settings?.publicAt || '06:00'} 之后再来生成。</p>` : null}
      <div class="empty-card-actions">
        ${head.firstRound ? html`
          <${Button} size="sm" variant="primary" busy=${head.isBusyRun} busyLabel="正在写卡…"
            disabled=${Boolean(head.firstRound.waitingPublic)} onClick=${startFirstRound}>用这次免费写卡</${Button}>
        ` : null}
        ${!head.hasModel ? html`<${Button} size="sm" variant=${head.firstRound ? undefined : 'primary'} onClick=${() => openSettings('models')}>接上我的模型</${Button}>` : null}
        ${head.hasModel && head.canScan && !head.runError ? html`
          <${Button} size="sm" variant="primary" busy=${head.isBusyRun} busyLabel="正在扫描…" onClick=${runNow}>立即扫描今天</${Button}>
        ` : null}
        ${head.hasModel && !head.canScan ? html`<${Button} size="sm" onClick=${() => openSettings('push')}>改写卡时间</${Button}>` : null}
        <a class="btn sm" href="#/signals">去信号页看看</a>
      </div>
    </div>
    ${head.hasModel || server.run?.finishedAt ? html`<${NearMisses} server=${server} /><${EmptyAsk} server=${server} />` : null}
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
  const head = describeTodayHead(server, { runningNow, canScan: canScanManually() }, deck);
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
      <${MemoryChat} />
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

/** 游客态常驻示例条：一句定位 + 注册入口，放在拦截层外面，点了不会弹示例预览。 */
function GuestBar() {
  return html`
    <div class="state-banner guest-bar" role="note">
      <span><span class="guest-bar-tag">示例</span>下面是演示用户的卡。小念每天替你翻信源，只挑 1–3 件值得你拍板的事。</span>
      <${Button} size="sm" variant="primary" onClick=${() => openAuthDialog({ mode: 'register' })}>注册，看我的</${Button}>
    </div>
  `;
}

/** 今日页：未登录清晰展示示例卡组，点击卡片或动作后弹出示例预览引导卡；已登录没建档先走首次建档。 */
export function TodayPage() {
  const { authenticated } = slices.session.value;
  const server = slices.server.value;
  if (!authenticated) {
    return html`<${GuestBar} /><${GuestPreviewGuard} modal=${TODAY_GUEST_MODAL}><${TodayDeckPage} server=${server} /></${GuestPreviewGuard}>`;
  }
  return server.profileReady ? html`<${TodayDeckPage} server=${server} />` : html`<${OnboardingPage} />`;
}
