// 设置弹窗外壳与小工具（两版共用）。
(() => {
  const I = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    cube: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
    rss: '<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.9 9.9 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    chevR: '<path d="m9 6 6 6-6 6"/>',
    back: '<path d="m15 6-6 6 6 6"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.7-8.7M17 6l3 3M14.5 8.5l2 2"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    paste: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>',
    wand: '<path d="M15 4V2M15 10V8M12 5h-2M20 5h-2M17.8 7.8l1.4 1.4M17.8 2.2l1.4-1.4M3 21l12-12"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  };
  const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${I[n] || ''}</svg>`;
  const NAV = [['sun', '外观与时间'], ['cube', '模型连接'], ['rss', '信号源'], ['send', '写卡与推送'], ['db', '数据与隐私'], ['user', '账号与安全']];
  function shell(sub) {
    return `<div class="backdrop"><div class="dlg" role="dialog" aria-label="设置">
      <nav class="dlg-nav"><h2>设置</h2>${NAV.map(([i, l]) => `<button class="${l === '模型连接' ? 'on' : ''}">${icon(i)}${l}</button>`).join('')}</nav>
      <section class="dlg-main"><header class="dlg-head"><div><h3>模型连接</h3><p>${sub}</p></div><button class="x" aria-label="关闭">${icon('x')}</button></header>
      <div class="dlg-body" id="body"></div></section></div></div><div class="toast" id="toast"></div>`;
  }
  let tt;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2200);
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const markOf = (p, cls = '') => `<span class="mark ${cls}" style="--c:${p.color}">${p.mark}</span>`;
  Object.assign(window.M, { icon, shell, toast, esc, markOf });
})();

// 模型选择浮层：按已连接的服务商分组，带上下文 / 单价 / 推荐用途，可搜索。两版共用。
(() => {
  const { icon, esc, markOf, prov, models, price, ctx } = window.M;
  let open = null;
  function close() { open?.remove(); open = null; document.removeEventListener('mousedown', outside, true); }
  function outside(e) { if (open && !open.contains(e.target) && !e.target.closest('[data-picker-anchor]')) close(); }
  function picker(anchor, { value, conns, follow, followLabel, onPick }) {
    if (open && open.dataset.for === anchor.dataset.pickerAnchor) { close(); return; }
    close();
    const el = document.createElement('div');
    el.className = 'pop picker fade-in';
    el.dataset.for = anchor.dataset.pickerAnchor || '';
    const live = conns.filter((c) => c.on && c.status !== 'bad');
    const dead = conns.filter((c) => c.on && c.status === 'bad');
    const draw = (q = '') => {
      const ql = q.trim().toLowerCase();
      const groups = live.map((c) => {
        const p = prov(c.pid);
        const list = models(c.pid).filter((m) => !ql || m.name.toLowerCase().includes(ql) || m.id.includes(ql));
        if (!list.length) return '';
        return `<div class="pk-g"><div class="pk-gh">${markOf(p, 'sm')}${esc(p.name)}</div>${list.map((m) => {
          const v = `${c.pid}:${m.id}`;
          return `<button class="pk-row ${v === value ? 'on' : ''}" data-v="${v}">
            <span class="pk-n"><b>${esc(m.name)}</b>${m.tag === 'write' ? '<span class="chip acc">适合写卡</span>' : m.tag === 'cheap' ? '<span class="chip ok">便宜快</span>' : ''}${m.so === false ? '<span class="chip warn">写卡可能不稳</span>' : ''}</span>
            <span class="pk-f">${ctx(m.ctx)} 上下文 · 输入 ${price(m.inp)} / 输出 ${price(m.out)} 每百万</span>
            ${v === value ? `<span class="pk-ck">${icon('check')}</span>` : ''}
          </button>`;
        }).join('')}</div>`;
      }).join('');
      el.querySelector('.pk-list').innerHTML = (follow ? `<button class="pk-row pk-follow ${!value ? 'on' : ''}" data-v=""><span class="pk-n"><b>${esc(followLabel)}</b></span><span class="pk-f">默认模型换了，这里跟着换</span>${!value ? `<span class="pk-ck">${icon('check')}</span>` : ''}</button>` : '')
        + (groups || `<p class="pk-empty">${live.length ? `没有找到「${esc(q)}」` : '还没有能用的连接'}</p>`)
        + (dead.length ? `<p class="pk-dead">${icon('alert')}${dead.map((c) => esc(prov(c.pid).name)).join('、')} 暂时连不上，它的模型先不列出</p>` : '');
    };
    el.innerHTML = `<label class="pk-search">${icon('search')}<input placeholder="搜索模型" /></label><div class="pk-list"></div>`;
    document.body.appendChild(el);
    draw();
    const r = anchor.getBoundingClientRect();
    const w = Math.max(r.width, 340);
    el.style.width = `${Math.min(w, innerWidth - 24)}px`;
    el.style.left = `${Math.max(12, Math.min(r.left, innerWidth - w - 12))}px`;
    const below = innerHeight - r.bottom;
    if (below < 320 && r.top > below) { el.style.bottom = `${innerHeight - r.top + 6}px`; el.style.maxHeight = `${Math.min(420, r.top - 18)}px`; }
    else { el.style.top = `${r.bottom + 6}px`; el.style.maxHeight = `${Math.min(420, below - 18)}px`; }
    el.querySelector('input').oninput = (e) => draw(e.target.value);
    el.onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { close(); onPick(b.dataset.v); } };
    open = el;
    setTimeout(() => document.addEventListener('mousedown', outside, true));
    if (matchMedia('(hover:hover)').matches) el.querySelector('input').focus();
  }
  /** 「服务商:模型」→ 显示用的对象 */
  function resolve(v) {
    if (!v) return null;
    const [pid, ...rest] = v.split(':');
    const id = rest.join(':');
    const m = models(pid).find((x) => x.id === id);
    return m ? { ...m, p: prov(pid) } : null;
  }
  Object.assign(window.M, { picker, closePicker: close, resolve });
})();

// 模拟「检查 Key 并拉取模型」：含 bad / 太短 → Key 不对；含 nomoney → 余额不足；否则通过。
window.M.check = (pid, key) => new Promise((res) => {
  const k = String(key || '').trim();
  setTimeout(() => {
    if (k.length < 12 || /bad/i.test(k)) res({ ok: false, code: 'invalid_key', title: 'Key 不对', tip: '检查是否复制完整、是不是这家服务商的 Key。' });
    else if (/nomoney/i.test(k)) res({ ok: false, code: 'balance', title: '账户余额不足', tip: '到服务商控制台充值后再检查一次。' });
    else res({ ok: true, ms: 280 + Math.round(Math.random() * 300), n: window.M.models(pid).length });
  }, 1100);
});
/** 「均衡 / 省钱 / 效果优先」三套预设：从当前能用的连接里挑。 */
window.M.preset = (kind, conns) => {
  const { models } = window.M;
  const live = conns.filter((c) => c.on && c.status === 'ok');
  const all = live.flatMap((c) => models(c.pid).map((m) => ({ ...m, v: `${c.pid}:${m.id}` })));
  if (!all.length) return null;
  const cheap = [...all].filter((m) => m.so !== false).sort((a, b) => (a.inp + a.out) - (b.inp + b.out))[0];
  const order = ['anthropic', 'openai', 'deepseek', 'moonshot', 'qwen', 'zhipu', 'openrouter'];
  const writers = all.filter((m) => m.tag === 'write').sort((a, b) => order.indexOf(a.pid) - order.indexOf(b.pid));
  const best = writers[0] || cheap;
  if (kind === 'save') return { def: cheap.v, div: {} };
  if (kind === 'best') return { def: best.v, div: {} };
  return { def: cheap.v, div: best.v === cheap.v ? {} : { write: best.v, learn: best.v } };
};
window.M.presetOf = (st) => {
  for (const k of ['balanced', 'save', 'best']) {
    const p = window.M.preset(k, st.conns);
    if (!p) return '';
    const same = p.def === st.def && window.M.TASKS.every((t) => (p.div[t.key] || '') === (st.div[t.key] || ''));
    if (same) return k;
  }
  return 'custom';
};
