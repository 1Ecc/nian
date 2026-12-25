// 「我」（ADR-0019）：沿用 B2 的版式，数据全部来自结构化记忆（ADR-0018）。从上到下三块：
// 小念眼里的你（记忆：你是怎样的人）→ 目标（五个方向里你想做成、想先看看的事）→ 你的牌面（能投入的、手里的牌、不碰的、现实限制）。
// 页头原来「懂你几分」的位置换成「我知道 / 还不知道」两句；新认识默认收起、没有就不显示。点方向在右侧打开，聊天也在同一个位置。
import { useEffect } from 'preact/hooks';
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { GuestPreviewGuard } from '../auth/index.js';
import { clearReturn, resumeOpenDialog, undoRevision } from '../memory/actions.js';
import { MemoryChat } from '../memory/MemoryChat.js';
import { memoryOf } from '../memory/model.js';
import { askGap } from './actions.js';
import { DiscoveryDeck } from './DiscoveryDeck.js';
import { GoalGrid } from './GoalGrid.js';
import { MeDrawer } from './MeDrawer.js';
import { HandSection } from './MeSections.js';
import { PersonaCard } from './PersonaCard.js';
import { EMPTY_MEMORY, deckCards, isOnboarding } from './portrait.js';

const EMPTY_ME = { conditions: { invest: { hoursPerWeek: null, budgetPerMonth: null }, have: [], wont: [], limits: [] }, pendingDiscoveries: [] };

/** 我知道 / 还不知道：挂在页头右边。「我知道」从记忆里挑最影响推荐的两三条；「还不知道」一次只问一个缺口。 */
function KnowBox({ memory, canChat, authenticated }) {
  const known = memory.know?.known || [];
  const gap = memory.know?.gap;
  if (!known.length && !gap) return null;
  return html`
    <div class="me-know" aria-label="小念现在知道什么">
      ${known.length ? html`<p><span class="me-know-k">我知道</span>${known.join('，')}。</p>` : null}
      ${gap ? html`
        <p class="is-gap">
          <span class="me-know-k">还不知道</span>
          ${gap.question}
          ${authenticated ? html`<button type="button" class="me-say-btn" onClick=${() => askGap(gap, canChat)}>${canChat ? '说一句' : '补上'}</button>` : null}
        </p>`
        : html`<p class="is-quiet">最近挺清楚的。有新念头随时说。</p>`}
    </div>
  `;
}

const LEARNED_ACTION = { try: '试一下', wait: '再等等', pass: '不做', reason: '拍板理由', blocker: '卡点', go: '试成了', stop: '停掉' };
const dayText = (at) => {
  const d = new Date(at);
  return Number.isFinite(+d) ? `${d.getMonth() + 1}月${d.getDate()}日` : '';
};

/** 小念最近从你的决定里学到的（me.learned，最多 5 条）：每条一句人话 + 来自哪张卡，学错了能撤销。 */
function LearnedList({ learned, authenticated }) {
  if (!learned?.length) return null;
  return html`
    <section class="me-learned" aria-label="小念最近从你的决定里学到">
      <h2 class="me-learned-h">最近从你的决定里学到</h2>
      <ul>
        ${learned.map((l) => html`
          <li key=${l.id}>
            <p class="me-learned-text">${l.text}</p>
            <p class="me-learned-src">
              <span>${dayText(l.at)}</span>
              ${l.source?.cardTitle ? html`<span>来自「${l.source.cardTitle}」${LEARNED_ACTION[l.source.action] ? ` · ${LEARNED_ACTION[l.source.action]}` : ''}</span>` : null}
              ${authenticated && l.undoable && l.revisionId ? html`
                <button type="button" class="me-link" onClick=${() => undoRevision(l.revisionId)}>学错了，撤销</button>` : null}
            </p>
          </li>
        `)}
      </ul>
    </section>
  `;
}

function ReturnBar() {
  const { returnTo } = slices.memory.value;
  useEffect(() => () => clearReturn(), []);
  if (returnTo !== 'today') return null;
  return html`<a class="mem-return" href="#/today" onClick=${clearReturn}><span aria-hidden="true">←</span> 改好了，回到今天的卡</a>`;
}

const ME_GUEST_MODAL = {
  eyebrow: '示例预览',
  title: '登录后，让小念认识你',
  desc: '聊聊你想做成的事、每周能投入的时间和不碰的底线；小念会写出它眼里的你，并按它挑明天的卡。',
  ctaLabel: '登录并建立我的档案',
  prompt: '登录后告诉小念你想做成什么、每周有多少时间，明天给你的卡就会按你来写',
};

export function MePage() {
  const { authenticated } = slices.session.value;
  const server = slices.server.value;
  const me = { ...EMPTY_ME, ...(server.me || {}) };
  const memory = memoryOf(server) || EMPTY_MEMORY;
  const canChat = authenticated && Boolean(server.llm?.live);
  const cards = deckCards(me, memory);
  const onboarding = isOnboarding(memory);
  const pending = (me.pendingDiscoveries || []).filter((p) => p.status === 'pending').length;
  const { deckMode: storedMode, deckHandled } = slices.me.value;
  // 默认收起；记忆还空着的新用户默认展开，先快速认识一下。
  const deckMode = storedMode === 'auto' ? (onboarding ? 'open' : 'collapsed') : storedMode;
  useEffect(() => { if (authenticated) resumeOpenDialog(); }, [authenticated, me.openDialog?.sessionId]);

  const content = html`
    <div class="me-page">
      ${authenticated ? html`<${ReturnBar} />` : null}
      <header class="me-head">
        <div class="me-head-txt">
          <span class="me-eyebrow">我</span>
          <h1 class="me-lead">关于你</h1>
          <p class="me-sub">小念越了解你，明天的卡越准。每一句都能改。</p>
        </div>
        <${KnowBox} memory=${memory} canChat=${canChat} authenticated=${authenticated} />
      </header>

      <${PersonaCard} me=${me} memory=${memory} pending=${pending} authenticated=${authenticated} canChat=${canChat} deckMode=${deckMode} />
      <${LearnedList} learned=${me.learned} authenticated=${authenticated} />
      ${cards.length || deckHandled.length ? html`<${DiscoveryDeck} cards=${cards} mode=${deckMode} onboarding=${onboarding} />` : null}
      <${GoalGrid} memory=${memory} authenticated=${authenticated} canChat=${canChat} />
      <${HandSection} me=${me} memory=${memory} authenticated=${authenticated} canChat=${canChat} />

      ${authenticated ? html`<${MeDrawer} /><${MemoryChat} />` : null}
    </div>
  `;
  if (!authenticated) return html`<${GuestPreviewGuard} modal=${ME_GUEST_MODAL}>${content}</${GuestPreviewGuard}>`;
  return content;
}
