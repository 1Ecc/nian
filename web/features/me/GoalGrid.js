// 「目标」（ADR-0019）：按原有顺序预览前两件，其余在方向面板里看。
// 方向只负责归类和开场白，影响推荐的是格子里的那几件事（ADR-0018）。点格子在右侧打开这个方向；空格子接了模型就直接开聊。
// 第六格是「不知道放哪」：随便聊，或先写一句。还没放进方向的事在格子上方给一行，点一下归进去。
import { cx, html } from '../../core/html.js';
import { slices } from '../../core/store.js';
import { Svg } from '../../ui/Svg.js';
import { modeOf } from '../memory/model.js';
import { chatAbout, moveGoal, openDirection, openTile } from './actions.js';
import { DIRS, ago, goalBoard, goalStamp } from './portrait.js';

const PLUS = '<path d="M12 5v14M5 12h14"/>';

function GoalLine({ intent }) {
  const stamp = goalStamp(intent);
  return html`
    <span class=${cx('me-tg', modeOf(intent) === 'watch' && 'is-watch')} title=${intent.text}>
      <span class=${cx('me-tg-s', `is-${stamp.id}`)}>${stamp.label}</span>${intent.text}
    </span>
  `;
}

function GoalTile({ tile, on, just, canChat, editable }) {
  const lit = tile.current.length > 0 || tile.resting.length > 0;
  const shown = tile.current.slice(0, 2);
  const more = tile.current.length - shown.length;
  const push = tile.current.filter((i) => modeOf(i) !== 'watch').length;
  const watch = tile.current.length - push;
  const latest = [...tile.current, ...tile.resting].map((i) => i.updatedAt).filter(Boolean).sort().at(-1);
  const label = lit ? `${tile.name}，${tile.current.length} 件在盯` : `${tile.name}，还空着`;
  return html`
    <button type="button" class=${cx('me-tile', lit ? 'is-lit' : 'is-empty', on && 'is-on', just && 'just-lit')} aria-label=${label}
      disabled=${!editable && !lit} onClick=${() => openTile(tile.id, { lit, canChat })}>
      <span class="me-tile-top">
        <span class="me-tile-ic"><${Svg} paths=${tile.icon} stroke=${1.65} /></span>
        <span class="me-tile-name">${tile.name}</span>
        <span class="me-tile-mark" aria-hidden="true">${lit ? '›' : '+'}</span>
      </span>
      ${shown.length ? html`
        <span class="me-tile-goals">
          ${shown.map((i) => html`<${GoalLine} key=${i.id} intent=${i} />`)}
        </span>`
        : html`<span class="me-tile-sum">${lit ? `${tile.resting.length} 件先放着了，点开看看。` : tile.hint}</span>`}
      ${lit ? html`<span class="me-tile-foot">
        <span class="me-tile-count">${[push && `推进 ${push}`, watch && `先看看 ${watch}`].filter(Boolean).join(' · ')}</span>
        ${more ? html`<span class="me-tg-more">还有 ${more} 件</span>`
          : latest ? html`<span class="me-tile-date">${ago(latest)}更新</span>` : null}
      </span>` : html`<span class="me-tile-start">${canChat ? '点一下，30 秒聊三句。' : '点一下，写一句。'}</span>`}
    </button>
  `;
}

/** 第六格：不知道放哪个方向。 */
function OpenTile({ canChat, editable }) {
  return html`
    <button type="button" class="me-tile is-add" disabled=${!editable} onClick=${() => (canChat ? chatAbout(null) : openDirection(null, { adding: true }))}>
      <span class="me-tile-top">
        <span class="me-tile-ic"><${Svg} paths=${PLUS} stroke=${1.8} /></span>
        <span class="me-tile-name">不知道放哪</span>
      </span>
      <span class="me-tile-sum">${canChat ? '直接跟小念说最近在琢磨什么，它来归类。' : '先写一句想让小念盯的事，之后再放进方向。'}</span>
    </button>
  `;
}

/** 还没放进方向的事：点一个方向就归进去。 */
function LooseRow({ goals, editable }) {
  return html`
    <div class="me-loose" role="group" aria-label="还没放进方向的事">
      <p class="me-loose-k">这${goals.length > 1 ? ` ${goals.length} 件` : '件'}还没放进方向，点一个就归进去：</p>
      ${goals.map((g) => html`
        <div key=${g.id} class="me-loose-i">
          <button type="button" class="me-loose-t" onClick=${() => openDirection(null, { focusId: g.id })}>${g.text}</button>
          ${editable ? html`<span class="me-loose-dirs">
            ${DIRS.map((d) => html`<button key=${d.id} type="button" class="me-chip" onClick=${() => moveGoal(g.id, d.id)}>${d.name}</button>`)}
          </span>` : null}
        </div>`)}
    </div>
  `;
}

export function GoalGrid({ memory, authenticated, canChat }) {
  const { drawer, justLitDimId } = slices.me.value;
  const { tiles, loose } = goalBoard(memory);
  const empty = tiles.filter((t) => !t.current.length && !t.resting.length).length;
  return html`
    <section class="me-section" id="me-goals" aria-label="目标">
      <div class="me-sec-head">
        <h2 class="me-sec-title">目标 <small>想做成的、想先看看的，按方向放好</small></h2>
        ${empty ? html`<span class="me-sec-note">还有 ${empty} 个方向空着</span>` : null}
      </div>
      ${loose.length ? html`<${LooseRow} goals=${loose} editable=${authenticated} />` : null}
      <div class="me-grid">
        ${tiles.map((t) => html`<${GoalTile} key=${t.id} tile=${t} canChat=${canChat} editable=${authenticated}
          on=${drawer?.mode === 'dir' && drawer.dirId === t.id} just=${justLitDimId === t.id} />`)}
        <${OpenTile} canChat=${canChat} editable=${authenticated} />
      </div>
    </section>
  `;
}
