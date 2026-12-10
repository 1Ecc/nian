import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { toEpochMs } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { refreshState } from '../shared/run.js';

/*
 * 正在扫描、还没有卡时的今日页：一张安静的进度纸（三步进度 + 已看条数 + 信源清单），
 * 纸后面铺一层缓缓流动的信号标题：抓取时一条条闪过，筛选时被划掉，写卡时有几条亮成金色。
 * 进度取自后端的 run.stage（fetching / sifting / translating）；背景流只是氛围，不代表具体哪条入选。
 */

const STEPS = [
  { id: 'fetching', label: '抓取', note: (n) => `从 ${n} 个信源抓今天的新东西` },
  { id: 'sifting', label: '筛选', note: () => '同一件事的多条报道合成一件，再按你的方向和本周精力挑' },
  { id: 'translating', label: '写卡', note: () => '把最值得拍板的写成卡，马上就好' },
];
const MAX_ROWS = 8;
const LANES = 8;
const FLIP_MS = 160;

function phaseOf(run) {
  const i = STEPS.findIndex((s) => s.id === run?.stage);
  return i < 0 ? 0 : i;
}

/** 数字缓缓追到目标值。 */
function useTween(target) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / 900);
      const v = Math.round(a + (target - a) * (1 - (1 - p) ** 3));
      setShown(v);
      from.current = v;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

/** 这次扫描开始后，信源是成功、失败，还是还在抓。 */
function sourceState(src, run, phase) {
  const started = toEpochMs(run?.startedAt);
  if (started && toEpochMs(src.lastErrorAt) >= started) return 'fail';
  if (started && toEpochMs(src.lastSuccessAt) >= started) return 'done';
  return phase > 0 ? 'done' : 'run';
}

const STATE_TEXT = { run: '抓取中', done: '已抓完', fail: '没抓到' };

/** 背景流用的标题：最近的信号、前几天没拍的卡、信源名，不够就重复。 */
function streamTitles(server, sources) {
  const seen = new Set();
  const list = [
    ...(server.signals?.emergingItems || []).map((x) => x.title),
    ...(server.backlog || []).map((x) => x.title),
    ...(server.today?.cards || []).map((x) => x.title),
    ...sources.map((s) => s.name),
  ].filter((t) => t && !seen.has(t) && seen.add(t));
  if (!list.length) return [];
  while (list.length < 14) list.push(...list.slice(0, 14 - list.length));
  return list;
}

function Stream({ titles, phase }) {
  const ref = useRef(null);
  useEffect(() => {
    const box = ref.current;
    if (!box || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const chips = Array.from(box.querySelectorAll('span'));
    const timer = setInterval(() => {
      const c = chips[Math.floor(Math.random() * chips.length)];
      if (!c) return;
      if (phase === 0) {
        c.classList.add('is-seen');
        setTimeout(() => c.classList.remove('is-seen'), 700);
      } else if (!c.classList.contains('is-pick')) {
        c.classList.add(phase === 2 && Math.random() < 0.3 ? 'is-pick' : 'is-drop');
      }
    }, phase === 0 ? FLIP_MS * 0.6 : FLIP_MS);
    return () => clearInterval(timer);
  }, [phase, titles.length]);

  return html`
    <div class="scan-stream" aria-hidden="true" ref=${ref}>
      ${Array.from({ length: LANES }, (_, k) => {
        const cut = (k * 7) % titles.length;
        const rot = titles.slice(cut).concat(titles.slice(0, cut));
        const list = k % 2 ? rot.reverse() : rot;
        return html`
          <div key=${k} class="scan-lane">
            <div class="scan-lane-in">
              ${list.concat(list).map((t, j) => html`<span key=${j}>${t}</span>`)}
            </div>
          </div>
        `;
      })}
    </div>
  `;
}

export function ScanStage({ server }) {
  const run = server.run || {};
  const phase = phaseOf(run);
  const sources = useMemo(() => (server.sources || []).filter((s) => s.on && s.runnable !== false), [server.sources]);
  const titles = useMemo(() => streamTitles(server, sources), [server.signals, server.backlog, sources]);
  const scanned = useTween(Number(run.scanned || server.today?.scannedCount || 0));
  const rows = sources.slice(0, MAX_ROWS);
  const more = sources.length - rows.length;

  return html`
    <section class="scan-stage" role="status" aria-live="polite" aria-label="正在扫描今天的信源">
      ${titles.length ? html`<${Stream} titles=${titles} phase=${phase} />` : null}
      <div class="scan-sheet">
        <ol class="scan-steps" data-phase=${phase}>
          <i class="scan-steps-line" aria-hidden="true"><b></b></i>
          ${STEPS.map((s, i) => html`
            <li key=${s.id} class=${cx('scan-step', i === phase && 'is-on', i < phase && 'is-done')} aria-current=${i === phase ? 'step' : undefined}>
              <span class="scan-step-dot">${i + 1}</span><span class="scan-step-l">${s.label}</span>
            </li>
          `)}
        </ol>
        <div class="scan-main">
          <div class="scan-counter">
            <span class="scan-num">${scanned.toLocaleString('zh-CN')}</span>
            <span class="scan-num-k">条信号已经过眼</span>
            <p class="scan-note">${STEPS[phase].note(sources.length || '各')}</p>
          </div>
          ${rows.length ? html`
            <ul class="scan-ledger" aria-label="信源">
              ${rows.map((src) => {
                const st = sourceState(src, run, phase);
                return html`
                  <li key=${src.id} class=${cx('scan-src', `is-${st}`)}>
                    <span class="scan-src-n">${src.name}</span>
                    <span class="scan-src-s">${STATE_TEXT[st]}</span>
                    <span class="scan-src-i" aria-hidden="true"></span>
                  </li>
                `;
              })}
              ${more > 0 ? html`<li class="scan-src is-more">还有 ${more} 个信源</li>` : null}
            </ul>
          ` : null}
        </div>
        <div class="scan-foot">
          <span>不用守着，扫完会把卡放在这里。</span>
          <span class="scan-foot-links">
            <button type="button" class="today-link-btn" onClick=${refreshState}>刷新状态</button>
            <a class="today-link-btn" href="#/signals">先去看原始信号 →</a>
          </span>
        </div>
      </div>
    </section>
  `;
}
