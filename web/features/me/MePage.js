// 「我」：关于你。顶部是把握度和「小念眼里的你」人设卡，下面是这周的新认识（可收起 / 不看，处理完自动收走），
// 再往下是七个方向和你的牌面。维度详情、条件编辑和右侧对话沿用原来的弹窗与对话栏。
import { html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { GuestPreviewGuard } from '../auth/index.js';
import { ConditionDialog } from './ConditionDialog.js';
import { DimensionDialog } from './DimensionDialog.js';
import { DiscoveryDeck } from './DiscoveryDeck.js';
import { DirectionGrid, HandSection } from './MeSections.js';
import { PersonaCard } from './PersonaCard.js';
import { deckCards, grasp } from './portrait.js';

const EMPTY_ME = { dimensions: [], conditions: { invest: { hoursPerWeek: 0, budgetPerMonth: 0 }, have: [], wont: [], limits: [] }, pendingDiscoveries: [] };
const RING = 2 * Math.PI * 44;

function GraspRing({ value }) {
  return html`
    <div class="me-ring" role="img" aria-label=${`小念对你的把握 ${value}%`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="bg" cx="50" cy="50" r="44" />
        <circle class="fg" cx="50" cy="50" r="44" stroke-dasharray=${RING} stroke-dashoffset=${RING * (1 - value / 100)} />
      </svg>
      <span class="me-ring-v"><b>${value}%</b><small>把握</small></span>
    </div>
  `;
}

const ME_GUEST_MODAL = {
  eyebrow: '示例预览',
  title: '登录后，让小念认识你',
  desc: '聊聊你在意的方向、每周能投入的时间和不碰的底线；小念会写出它眼里的你，并按它挑明天的卡。',
  ctaLabel: '登录并建立我的档案',
  prompt: '登录后告诉小念你在意什么、每周有多少时间，明天给你的卡就会按你来写',
};

export function MePage() {
  const { authenticated } = slices.session.value;
  const me = { ...EMPTY_ME, ...(slices.server.value.me || {}) };
  const cards = deckCards(me);
  const pending = me.pendingDiscoveries.filter((p) => p.status === 'pending').length;

  const content = html`
    <div class="me-page">
      <header class="me-head">
        <div class="me-head-txt">
          <span class="me-eyebrow">我</span>
          <h1 class="me-lead">关于你</h1>
          <p class="me-sub">小念越懂你，明天的卡越准。</p>
        </div>
        <${GraspRing} value=${grasp(me)} />
      </header>

      <${PersonaCard} me=${me} pending=${pending} authenticated=${authenticated} />
      ${cards.length || slices.me.value.deckHandled.length ? html`<${DiscoveryDeck} cards=${cards} />` : null}
      <${DirectionGrid} me=${me} authenticated=${authenticated} />
      <${HandSection} me=${me} authenticated=${authenticated} />

      ${authenticated ? html`<${DimensionDialog} /><${ConditionDialog} />` : null}
    </div>
  `;
  if (!authenticated) return html`<${GuestPreviewGuard} modal=${ME_GUEST_MODAL}>${content}</${GuestPreviewGuard}>`;
  return content;
}
