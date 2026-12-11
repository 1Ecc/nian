/* 「我」B2 系列共用逻辑：状态、卡组、拍板联动、对话、画像浮层。页面只提供 render() 和各段模板。 */
const N = window.NIAN; const { icon, esc, toast, sleep } = N;
const main = N.mountShell(document.body);
document.body.classList.add('v-' + (document.currentScript?.dataset.variant || 'b2'));
const isNew = N.STATE === 'new';
const S = { dims: structuredClone(N.DIMS), cond: structuredClone(N.COND), idx: 0, done: [], drawer: null, chats: {},
  parts: isNew ? [] : structuredClone(N.PORTRAIT.parts), expanded: false, menu: false, fresh: null,
  deck: 'open' /* open | collapsed | hidden | done | gone */ };
try { const v = localStorage.getItem('nian-me-deck'); if (v === 'hidden' && !isNew) S.deck = 'hidden'; } catch {}
if (isNew) S.dims.forEach((d) => { d.state = 'empty'; d.clarity = 0; d.prompt = d.prompt || `「${d.name}」这块，你现在更接近哪一种？`; });

/* 卡组：发现卡 + 猜测卡 + 提问卡 */
function buildDeck() {
  if (isNew) {
    return [
      ...S.dims.map((d) => ({ type: 'ask', dim: d.id, title: d.prompt || '', opts: d.options })),
      { type: 'time', title: '每周大概能挤出多少时间，给自己做点东西？' },
    ];
  }
  const g = S.dims.find((d) => d.id === 'growth');
  const f = S.dims.find((d) => d.id === 'finance');
  return [
    ...N.DISCOVERIES.map((x) => ({ type: 'disc', ...x })),
    { type: 'guess', dim: 'growth', title: '你是不是在悄悄攒一项新本事：用 AI 做 3D？', why: g.guess, evidence: [{ card: 'Blender + AI 绑骨 30 分钟', act: '再等等' }, { card: 'Meshy 4 生成可动角色', act: '再等等' }, { card: '16 天做出小王子 3D 游戏', act: '再等等' }, { card: 'Tripo 3D 一键拓扑', act: '再等等' }], effect: '确认后，3D 相关的「再等等」卡条件一到会更早叫醒你' },
    { type: 'ask', dim: 'finance', title: f.prompt, opts: f.options },
  ];
}
let DECK = buildDeck();

function score() {
  const w = { lit: 1, guess: .35, empty: 0 };
  const dimS = S.dims.reduce((s, d) => s + w[d.state] * (d.state === 'lit' ? (d.clarity || 2) / 4 : 1), 0) / 7;
  const condS = isNew && !S.cond.investSet ? 0 : .9;
  return Math.round((dimS * .75 + condS * .25) * 100);
}

const remaining = () => Math.max(0, DECK.length - S.idx);
/* 画像联动：卡上拍板会直接改写上面的「关于你」 */
function writePortrait(fn, freshText) {
  fn(); S.fresh = freshText; S.parts.forEach((p) => p.flash && setTimeout(() => (p.flash = false), 1900));
  clearTimeout(writePortrait.t); writePortrait.t = setTimeout(() => { S.fresh = null; render(); }, 4200);
}
const findPart = (start) => S.parts.find((p) => p.t.startsWith(start));
function order() { const r = { lit: 0, guess: 1, empty: 2 }; return [...S.dims].sort((a, b) => r[a.state] - r[b.state]); }
function ensureChat(d) { return S.chats[d.id] || (S.chats[d.id] = { msgs: [{ who: 'nian', t: d.state === 'empty' ? (d.prompt || `聊聊「${d.name}」？`) : `接着聊「${d.name}」。最近有什么变化？` }], options: d.options, round: 0 }); }
/* ---------- 行为 ---------- */
async function act(kind, payload) {
  const card = main.querySelector(`.kcard[data-pos="0"]`); if (!card) return;
  const c = DECK[S.idx];
  if (kind === 'keep' || kind === 'no') {
    const st = document.createElement('div'); st.className = 'stamp ' + (kind === 'no' ? 'no' : ''); st.textContent = kind === 'keep' ? (S.stampKeep || '记下') : (S.stampNo || '不对'); card.appendChild(st);
    await sleep(520);
  }
  card.classList.add(kind === 'keep' ? 'out-r' : kind === 'no' ? 'out-l' : 'out-u');
  await sleep(320);
  applyCard(c, kind, payload);
  S.done[S.idx] = kind; S.idx++;
  if (S.idx >= DECK.length) {
    S.deck = 'done'; render();
    setTimeout(() => { S.leaving = true; render(); }, 2600);
    setTimeout(() => { S.leaving = false; S.deck = 'gone'; render(); }, 3150);
    return;
  }
  render();
}
function applyCard(c, kind, payload) {
  if (kind === 'skip') return;
  if (c.type === 'disc' && kind === 'keep') {
    if (c.kind === 'wont') { S.cond.wont.push({ text: c.add, src: 'auto', blocked: 5 }); writePortrait(() => { const i = S.parts.indexOf(findPart('不碰重运营')); S.parts.splice(i + 1, 0, { t: '，' }, { t: '也不想碰要日更的事', ref: 'wont', src: '你刚在认识卡上确认的', fx: '近 7 天多挡掉 5 条', flash: true }); }, '也不想碰要日更的事'); }
    if (c.kind === 'invest') { S.cond.invest.hours = 10; writePortrait(() => { const p = findPart('每周大概'); p.t = '每周大概能挤出 10 小时'; p.flash = true; p.src = '你刚在认识卡上确认的'; p.fx = '可以同时开 2 个试做'; }, '每周大概能挤出 10 小时'); }
    if (c.kind === 'dim') { const d = S.dims.find((x) => x.id === c.targetDim); d.clarity = 4; d.summary = c.add + '；' + d.summary; writePortrait(() => { const p = findPart('偏爱'); p.t = '偏爱一个周末就能见真章、能当场演示的小工具'; p.flash = true; p.src = '你刚在认识卡上确认的'; }, '偏爱能当场演示的小工具'); }
    toast(`记进「${c.target}」了`, () => {});
  }
  if (c.type === 'guess' && kind === 'keep') { setLit('growth', { summary: '在攒「用 AI 做 3D」的本事，为将来的叙事游戏铺路', about: '持续关注 AI 辅助 3D 建模和绑骨的进展。', goals: [] }); toast('「成长」点亮了', () => {}); writePortrait(() => { const p = S.parts.find((x) => x.guess); if (p) { p.guess = false; p.t = '在攒一项新本事：用 AI 做 3D'; p.flash = true; p.src = '你刚确认的'; p.fx = '3D 类「再等等」卡会更早叫醒你'; } }, '在攒一项新本事：用 AI 做 3D'); }
  if (c.type === 'guess' && kind === 'no') { const d = S.dims.find((x) => x.id === 'growth'); d.state = 'empty'; const p = S.parts.find((x) => x.guess); if (p) p.gone = true; toast('好，划掉这个猜测'); }
  if (c.type === 'disc' && kind === 'no') toast('收到。类似的小念会少提，也会看看哪里理解偏了。');
  if (c.type === 'ask' && kind === 'answer') {
    const d = S.dims.find((x) => x.id === c.dim);
    setLit(d.id, { summary: payload.replace('还没想具体，', '').replace('先聊聊', '想聊聊'), about: `你说：「${payload}」。小念先这样记，之后聊细。`, goals: [] }, 1);
    toast(`「${d.name}」点亮了`, () => {});
    const said = payload.replace(/^还没想具体，先(随便)?聊聊/, '还在摸索').replace(/^想/, '想');
    writePortrait(() => { S.parts.push({ t: (S.parts.length ? '\n' : '') + `${d.name}上，你` }, { t: said, ref: d.id, src: '你刚在认识卡上选的', fx: '明天起按这个挑卡', flash: true }, { t: '。' }); }, `${d.name}：${said}`);
  }
  if (c.type === 'time') { S.cond.invest.hours = payload; S.cond.investSet = true; writePortrait(() => { S.parts.push({ t: '\n你' }, { t: `每周大概能挤出 ${payload} 小时`, ref: 'invest', src: '你刚选的', fx: '决定试做步骤拆多细', flash: true }, { t: '。' }); }, `每周 ${payload} 小时`); }
}
function setLit(id, data, clarity = 2) {
  const d = S.dims.find((x) => x.id === id);
  Object.assign(d, data, { state: 'lit', clarity, updated: '刚刚', impact: { cards: 0 }, timeline: [{ when: '今天', title: `点亮了「${d.name}」`, detail: '从认识卡组里记下。' }, ...(d.timeline || [])] });
  S.justLit = id; setTimeout(() => (S.justLit = null), 1500);
}

function bind() {
  main.onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) { if (S.menu) { S.menu = false; render(); } return; }
    const d = t.dataset;
    if (d.a) return act(d.a);
    if (S.menu && !t.closest('.p-top')) { S.menu = false; render(); }
    if (d.opt !== undefined) return act('answer', DECK[S.idx].opts[+d.opt]);
    if (d.hours) return act('answer', +d.hours);
    if (d.pmenu !== undefined) { S.menu = !S.menu; render(); return; }
    if (S.menu && !t.closest('.pmenu')) { S.menu = false; }
    if (d.rescan !== undefined) {
      S.menu = false; if (isNew) { toast('（演示）跳转到「今日」'); return; }
      toast('正在重读你近 14 天的 31 次拍板…'); await sleep(1400);
      S.idx = 0; S.done = []; S.deck = S.deck === 'hidden' ? 'collapsed' : 'open';
      DECK = buildDeck().slice(0, 1).map((x) => ({ ...x, text: '你最近点开「怎么做」的，大多是涉及 3D 的卡。', target: '成长', effect: '记下后，3D 相关的卡会多给你一点' })); render(); return;
    }
    if (d.expand !== undefined) { S.expanded = !S.expanded; render(); return; }
    if (d.ref !== undefined) return openPop(t);
    if (d.collapse !== undefined) { S.deck = S.deck === 'collapsed' ? 'open' : 'collapsed'; render(); return; }
    if (d.hide !== undefined) { const prev = S.deck; S.deck = 'hidden'; try { localStorage.setItem('nian-me-deck', 'hidden'); } catch {} render(); toast(isNew ? '好，先跳过。以后想补随时点七个方向。' : '已隐藏。以后新认识只在「关于你」卡上提醒一下。', () => { S.deck = prev; try { localStorage.removeItem('nian-me-deck'); } catch {} render(); }); return; }
    if (d.peek !== undefined) { S.deck = 'open'; render(); main.querySelector('#decksec')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (d.toggledeck !== undefined) { S.menu = false; const off = S.deck === 'hidden' || S.deck === 'gone'; S.deck = off ? (remaining() ? 'open' : 'gone') : 'hidden'; try { off ? localStorage.removeItem('nian-me-deck') : localStorage.setItem('nian-me-deck', 'hidden'); } catch {} render(); toast(off ? (remaining() ? '新认识会显示在页面上' : '会显示。眼下没有待看的新认识') : '已隐藏新认识'); return; }
    if (d.fixall !== undefined || d.share !== undefined) { S.menu = false; S.expanded = true; render(); toast(d.share !== undefined ? '（演示）会生成一张可分享的人设卡长图' : '（演示）点任意画线的一句就能改；整段改写走对话'); return; }
    if (d.open) { S.drawer = d.open; render(); return; }
    if (d.close !== undefined) { S.drawer = null; render(); return; }
    if (d.talk !== undefined) { S.chats[S.drawer] = null; delete S.chats[S.drawer]; S.chats[S.drawer] = { msgs: [{ who: 'nian', t: '接着聊。最近有什么变化？' }], options: S.dims.find((x) => x.id === S.drawer).options, round: 0 }; render(); return; }
    if (d.pick !== undefined) return talk(S.chats[S.drawer].options[+d.pick]);
    if (d.save !== undefined) { const c = S.chats[S.drawer]; setLit(S.drawer, c.draft); delete S.chats[S.drawer]; const nm = S.dims.find((x) => x.id === S.drawer).name; S.drawer = null; render(); toast(`「${nm}」点亮了，把握度涨了`, () => {}); return; }
    if (d.more !== undefined) { const c = S.chats[S.drawer]; c.draft = null; c.msgs.push({ who: 'nian', t: '好，还想补什么？' }); c.options = ['目标再具体一点', '补充一下我的现状', '差不多了']; render(); return; }
    if (d.guess) { const g = S.dims.find((x) => x.id === 'growth'); if (d.guess === 'yes') setLit('growth', { summary: '在攒「用 AI 做 3D」的本事', about: '持续关注 AI 辅助 3D 建模的进展。', goals: [] }); else g.state = 'empty'; S.drawer = null; render(); toast(d.guess === 'yes' ? '「成长」点亮了' : '划掉了'); return; }
    if (d.h) { S.cond.invest.hours = Math.max(1, Math.min(30, S.cond.invest.hours + +d.h)); render(); main.querySelector('#consq')?.classList.add('bump'); return; }
    if (d.b) { S.cond.invest.budget = Math.max(0, S.cond.invest.budget + +d.b); render(); return; }
    if (d.addhave !== undefined) { const v = prompt('手里又多了什么牌？'); if (v) { S.cond.have.push({ text: v, src: 'me' }); render(); } return; }
  };
  main.querySelectorAll('[data-free]').forEach((f) => f.onsubmit = (e) => { e.preventDefault(); const v = f.querySelector('input').value.trim(); if (v) act('answer', v); });
  main.querySelectorAll('[data-say]').forEach((f) => f.onsubmit = (e) => { e.preventDefault(); const v = f.querySelector('input').value.trim(); if (v) talk(v); });
}
async function talk(text) {
  const d = S.dims.find((x) => x.id === S.drawer); const c = ensureChat(d);
  c.msgs.push({ who: 'me', t: text }); c.typing = true; c.round++; render();
  await sleep(900); c.typing = false; const r = N.chatScript(d, text, c.round);
  c.msgs.push({ who: 'nian', t: r.reply }); c.options = r.options || null; c.draft = r.draft || null; render();
  const b = main.querySelector('#drb'); if (b) b.scrollTop = b.scrollHeight;
}
let pop;
const WHERE = { career: '职业', interest: '兴趣', growth: '成长', efficiency: '效率提升', finance: '金融', health: '健康', other: '其他', wont: '不做的', invest: '能投入的', limits: '限制的' };
function openPop(btn) {
  closePop(); const p = S.parts[+btn.dataset.ref]; btn.classList.add('on');
  const scrim = document.createElement('div'); scrim.className = 'pscrim'; scrim.onclick = closePop;
  pop = document.createElement('div'); pop.className = 'pop'; pop.setAttribute('role', 'dialog');
  pop.innerHTML = `<h4>「${esc(p.t)}」</h4><dl><dt>记在</dt><dd>${WHERE[p.ref] || p.ref}</dd><dt>来自</dt><dd>${esc(p.src)}</dd><dt>影响</dt><dd><b>${esc(p.fx)}</b></dd></dl>
    <div class="row">${p.guess ? '<button class="btn sm primary" data-y>猜对了</button><button class="btn sm ghost" data-n>不是</button>' : '<button class="btn sm primary" data-ok>对</button><button class="btn sm" data-fix>改一下</button><button class="btn sm ghost" data-del>删掉</button>'}</div>`;
  document.body.append(scrim, pop);
  const r = btn.getBoundingClientRect(); pop.style.left = Math.max(12, Math.min(r.left + scrollX, innerWidth - 340)) + 'px'; pop.style.top = (r.bottom + scrollY + 10) + 'px';
  pop.onclick = (e) => {
    const d = e.target.dataset;
    if (d.ok !== undefined) { closePop(); toast('好，这句不动。'); }
    if (d.del !== undefined) { p.gone = true; closePop(); render(); toast('划掉了，明天起不再按这句挑卡。', () => { p.gone = false; render(); }); }
    if (d.y !== undefined || d.n !== undefined) { closePop(); const i = DECK.findIndex((c) => c.type === 'guess'); if (i >= S.idx) { applyCard(DECK[i], d.y !== undefined ? 'keep' : 'no'); DECK.splice(i, 1); if (S.idx >= DECK.length) S.deck = 'gone'; } render(); }
    if (d.fix !== undefined) { pop.querySelector('.row').outerHTML = `<textarea placeholder="更准确的说法是…">${esc(p.t)}</textarea><div class="row"><button class="btn sm primary" data-savefix>改好了</button></div>`; pop.querySelector('textarea').focus(); }
    if (d.savefix !== undefined) { const old = p.t; p.t = pop.querySelector('textarea').value.trim() || p.t; p.flash = true; p.src = '你刚改的'; closePop(); writePortrait(() => {}, p.t); render(); toast('改好了，明天生效。', () => { p.t = old; render(); }); }
  };
}
function closePop() { pop?.remove(); document.querySelector('.pscrim')?.remove(); pop = null; }

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePop();
  if (S.drawer || e.target.matches('input, textarea')) { if (e.key === 'Escape') { S.drawer = null; render(); } return; }
  const c = DECK[S.idx]; if (!c || S.deck !== 'open') return;
  if (c.type === 'disc' || c.type === 'guess') { if (e.key === 'y') act('keep'); if (e.key === 'n') act('no'); }
  if (e.key === 'ArrowRight') act('skip');
  if (['1', '2', '3'].includes(e.key)) { if (c.type === 'ask') act('answer', c.opts[+e.key - 1]); if (c.type === 'time') act('answer', [3, 8, 15][+e.key - 1]); }
});
