import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { toEpochMs } from '../../core/cards.js';
import { cx, html } from '../../core/html.js';
import { refreshState } from '../shared/run.js';

/*
 * 正在写卡、还没有卡时的今日页：一张安静的进度纸（三步进度 + 一个数 + 一列清单），
 * 纸后面铺一层缓缓流动的信号标题：第一步一条条闪过，第二步被划掉，写卡时有几条亮成金色。
 * 进度取自后端的 run.stage。成员的私人写卡是 reading / ranking / writing：抓取和归并是早上的公共步骤，
 * 这里只读今天整理好的变化、对照「我」挑、写成卡，清单列的是对照用的念头。
 * 管理员或单用户模式真的在抓取时，仍是 fetching / sifting / translating，清单列信源。
 * 背景流只是氛围，不代表具体哪条入选。
 */

const PRIVATE_STEPS = [
  { id: 'reading', label: '读取变化', note: (n) => (n ? `公共信号早上已整理好，今天归并出 ${n} 个变化` : '公共信号早上已整理好，正在读取') },
  { id: 'ranking', label: '对照你挑', note: () => '按「我」里在琢磨的事、手里的牌和底线，挑出跟你有关的' },
  { id: 'writing', label: '写成卡', note: () => '把最值得拍板的写成卡，马上就好' },
];

const FETCH_STEPS = [
  { id: 'fetching', label: '抓取', note: (n) => `从 ${n} 个信源抓今天的新东西` },
  { id: 'sifting', label: '筛选', note: () => '同一件事的多条报道合成一件，再按你的方向和本周精力挑' },
  { id: 'translating', label: '写卡', note: () => '把最值得拍板的写成卡，马上就好' },
];
const MAX_ROWS = 8;
const LANES = 8;
const FLIP_MS = 160;

const isFetchRun = (run) => FETCH_STEPS.some((s) => s.id === run?.stage);

function phaseOf(steps, run) {
  const i = steps.findIndex((s) => s.id === run?.stage);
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

/** 私人写卡对照的念头：「我」里的目标，最多 4 条。 */
function intentRows(server) {
  return (server.profile?.goals || []).filter(Boolean).slice(0, 4);
}

export function ScanStage({ server }) {
  const run = server.run || {};
  const fetchRun = isFetchRun(run);
  const STEPS = fetchRun ? FETCH_STEPS : PRIVATE_STEPS;
  const phase = phaseOf(STEPS, run);
  const sources = useMemo(() => (server.sources || []).filter((s) => s.on && s.runnable !== false), [server.sources]);
  const titles = useMemo(() => streamTitles(server, sources), [server.signals, server.backlog, sources]);
  const shiftCount = Number(server.signals?.shifts || server.funnel?.today?.formed || 0);
  const scanned = useTween(fetchRun ? Number(run.scanned || server.today?.scannedCount || 0) : shiftCount);
  const rows = fetchRun ? sources.slice(0, MAX_ROWS) : [];
  const more = fetchRun ? sources.length - rows.length : 0;
  const intents = fetchRun ? [] : intentRows(server);

  return html`
    <section class="scan-stage" role="status" aria-live="polite" aria-label=${fetchRun ? '正在扫描今天的信源' : '正在按你的情况写今天的卡'}>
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
            <span class="scan-num-k">${fetchRun ? '条信号已经过眼' : '个今天的变化'}</span>
            <p class="scan-note">${STEPS[phase].note(fetchRun ? sources.length || '各' : shiftCount)}</p>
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
          ${intents.length ? html`
            <ul class="scan-ledger" aria-label="对照你在琢磨的事">
              ${intents.map((g, i) => html`
                <li key=${i} class=${cx('scan-src', phase > 0 ? 'is-done' : 'is-run')}>
                  <span class="scan-src-n">${g}</span>
                  <span class="scan-src-s">${phase > 0 ? '对照中' : '等候'}</span>
                  <span class="scan-src-i" aria-hidden="true"></span>
                </li>
              `)}
            </ul>
          ` : null}
        </div>
        <div class="scan-foot">
          <span>${fetchRun ? '不用守着，扫完会把卡放在这里。' : '不用守着，写好会把卡放在这里。'}</span>
          <span class="scan-foot-links">
            <button type="button" class="today-link-btn" onClick=${refreshState}>刷新状态</button>
            <a class="today-link-btn" href="#/signals">先去看原始信号 →</a>
          </span>
        </div>
      </div>
    </section>
  `;
}
