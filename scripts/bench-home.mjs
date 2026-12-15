// Local guest + demo benchmark. Usage: PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs node scripts/bench-home.mjs 30
// Requires Chrome. Measures product styles without overriding animations.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { loadConfig, ROOT } from '../server/config.js';
import { createServer } from '../server/index.js';
import { openDb } from '../server/db.js';
import { seedSources } from '../server/pipeline/run.js';

const rounds = Number(process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 30);
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 200) throw Error('Use 1–200 rounds');
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root = mkdtempSync(join(tmpdir(), 'nian-perf-'));
const config = loadConfig({
  root, dataDir: root, webDir: join(ROOT, 'web'), webWatch: false,
  scheduler: false, catalogRefresh: false, llm: { provider: 'none' }, trustProxy: false,
});
const db = openDb(':memory:');
seedSources(db);
const server = createServer({ db, config });
const samples = [];
let browser;

// Runs before the page's modules. Times are browser-relative milliseconds.
// rAF samples computed styles before paint, not physical display latency.
function observeCard() {
  const result = window.bench = {};
  const selector = '.deck-slide.is-current .today-face-body';
  let start = 0;
  const demo = location.search === '?demo=1';
  document.addEventListener('click', e => {
    if (e.target.closest('.today-face-btn')) {
      start = e.timeStamp;
      result.dispatch = performance.now() - start;
    }
  }, true);
  function check() {
    const key = start ? 'switch' : 'home';
    if (result[key + 'Dom'] !== undefined) return;
    const body = document.querySelector(start && !demo ? '.guest-preview-dialog .guest-title' : selector);
    if (!body || ((!start || demo) && !body.querySelector('.today-card-title')?.textContent)) return;
    if (start && demo && !body.id.startsWith('how-')) return;
    result[key + 'Dom'] = performance.now() - start;
    const sample = () => {
      let opacity = 1;
      for (let el = body; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.visibility !== 'visible' || style.display === 'none') opacity = 0;
        opacity *= Number(style.opacity);
      }
      if (opacity > 0) result[key + 'Onset'] ??= performance.now() - start;
      if (opacity >= 0.9) result[key + '90'] = performance.now() - start;
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }
  new MutationObserver(check).observe(document, { subtree: true, childList: true });
}

// The guest guard opens a dialog. Only the demo lets the tab change card face.
async function measure(page, url, cache) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });
  await page.waitForFunction(() => window.bench.home90 !== undefined, null, { timeout: 4000 });
  const tab = page.locator('.deck-slide.is-current .today-face-btn').filter({ hasText: '怎么做' });
  await tab.click({ timeout: 4000 });
  await page.waitForFunction(() => window.bench.switch90 !== undefined, null, { timeout: 4000 });
  // 首页 `/` 已内联登录态和公开摘要，游客启动不再单独请求这两个接口。
  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    return { ttfb: nav.responseStart, ...window.bench };
  });
  samples.push({ cache, ...metrics });
}

// Two isolated substeps, deliberately excluded from end-to-end results.
async function microbench(url) {
  const loopback = [];
  for (let i = 0; i < 220; i++) {
    const begin = performance.now();
    const response = await fetch(url);
    if (!response.ok) throw Error('Failed HTML read');
    await response.arrayBuffer();
    if (i >= 20) loopback.push(performance.now() - begin);
  }
  const page = await browser.newPage();
  await page.goto(url + '?demo=1');
  await page.waitForSelector('.deck-slide.is-current .today-face-btn', { timeout: 4000 });
  const state = await page.evaluate(async () => {
    const { setCardFace } = await import('/features/today/actions.js');
    const { slices } = await import('/core/store.js');
    const id = document.querySelector('.deck-slide.is-current .today-card').dataset.cardId;
    const results = [];
    for (let i = 0; i < 220; i++) {
      await new Promise(requestAnimationFrame);
      const face = i % 2 ? 'why' : 'how';
      const t = performance.now();
      setCardFace(id, face);
      const elapsed = performance.now() - t;
      if (slices.today.peek().openSections[id] !== face) throw Error('State not updated');
      if (i >= 20) results.push(elapsed);
    }
    return results;
  });
  await page.close();
  return { loopback, state };
}

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  await (await fetch(url)).arrayBuffer(); // Warm server asset preparation, not browser cache.
  browser = await chromium.launch({ headless: true, channel: 'chrome', chromiumSandbox: true });
  if (process.argv.includes('--verify')) {
    await verify(url);
  } else if (process.argv.includes('--micro-only')) {
    console.log(JSON.stringify(await microbench(url)));
  } else {
    await benchmark(url);
  }
} finally {
  await browser?.close();
  server.close();
  db.close();
  rmSync(root, { recursive: true, force: true });
}

async function benchmark(url) {
  for (let i = 0; i < rounds; i++) {
    const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(String(r.status())); });
    await page.addInitScript(observeCard);
    for (const cache of ['cold', 'warm']) await measure(page, url, cache);
    await measure(page, url + '?demo=1', 'demo');
    if (errors.length) throw Error(errors.join(', '));
    await context.close();
  }
  const summary = {};
  for (const group of ['cold', 'warm', 'demo']) {
    const rows = samples.filter(s => s.cache === group);
    summary[group] = {};
    for (const field of Object.keys(rows[0]).slice(1)) {
      const sorted = rows.map(r => r[field]).sort((a, b) => a - b);
      summary[group][field] = [0.5, 0.95].map(q => +sorted[Math.ceil(rows.length * q) - 1].toFixed(2));
    }
  }
  console.log(JSON.stringify({ chrome: browser.version(), rounds, quantiles: ['p50', 'p95'], summary, samples }));
}

// Deliberately hold responses open: the UI assertions must pass before release.
async function verify(url) {
  const errors = [];
  const newPage = async options => {
    const page = await browser.newPage(options);
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    return page;
  };
  // 首页 `/` 内联登录态与首屏数据：游客启动不再请求登录态和摘要。
  const inline = await newPage({ viewport: { width: 1360, height: 900 } });
  const bootCalls = [];
  inline.on('request', r => { if (/\/api\/(auth\/status|state|public\/signals\/summary)$/.test(new URL(r.url()).pathname)) bootCalls.push(r.url()); });
  await inline.goto(url);
  await inline.locator('.deck-slide.is-current .today-card-title').waitFor();
  assert.deepEqual(bootCalls, []);
  assert.equal(await inline.locator('#nian-boot').count(), 0);
  // 离线外壳（无内联数据）+ 上次是游客：登录态未返回前先显示示例预览。
  const held = Promise.withResolvers();
  await inline.route('**/api/auth/status', async route => { await held.promise; await route.continue(); });
  await inline.goto(url + 'index.html');
  await inline.locator('.deck-slide.is-current .today-card-title').waitFor();
  held.resolve();
  await inline.waitForFunction(async () => (await import('/core/store.js')).slices.session.peek().checked);
  await inline.close();
  console.log('PASS inline boot data, optimistic guest shell');

  // 以下用不含内联数据的外壳，验证网络失败与慢摘要。
  const page = await newPage({ viewport: { width: 1360, height: 900 } });
  await page.route('**/api/auth/status', route => route.abort(), { times: 1 });
  await page.goto(url + 'index.html');
  await page.getByRole('alert').waitFor();
  assert.equal(await page.locator('.today-card').count(), 0);
  const summary = Promise.withResolvers();
  await page.route('**/api/public/signals/summary', async route => {
    await summary.promise;
    await route.fulfill({ json: { day: '2026-12-15', funnel: { today: { scanned: 0 } } } });
  });
  await page.getByRole('button', { name: '重新打开' }).click();
  await page.locator('.deck-slide.is-current .today-card-title').waitFor();
  assert.doesNotMatch(await page.locator('.today-eyebrow').innerText(), /替你看了/);
  await page.locator('.deck-slide.is-current .today-face-btn').first().press('Enter');
  await page.locator('.guest-preview-dialog[open]').waitFor();
  summary.resolve();
  await page.getByText('替你看了 0 条', { exact: false }).first().waitFor();
  assert.ok(await page.locator('.guest-preview-dialog[open]').isVisible());
  await page.keyboard.press('Escape');
  await page.locator('.guest-preview-dialog[open]').waitFor({ state: 'hidden' });
  console.log('PASS startup error, retry, slow guest summary, keyboard dialog');
  await page.close();

  // Use real authentication and cookies against the in-memory database only.
  const member = await newPage();
  const registration = await member.request.post(url + 'api/auth/register', {
    data: { username: 'homebench', password: crypto.randomUUID() },
  });
  assert.equal(registration.status(), 200);
  const ready = () => member.waitForFunction(async () => {
    const { slices } = await import('/core/store.js');
    return slices.session.peek().checked && slices.session.peek().authenticated && slices.server.peek().bootstrapped;
  });
  const memberCalls = [];
  member.on('request', r => { if (/\/api\/(auth\/status|state)$/.test(new URL(r.url()).pathname)) memberCalls.push(r.url()); });
  await member.goto(url);
  await ready();
  assert.deepEqual(memberCalls, []);
  assert.equal(await member.locator('.guest-preview-guard').count(), 0);
  // 外壳启动、上次是已登录：登录态与工作台并行请求。工作台读取失败时显示错误，不当作游客。
  await member.route('**/api/state', route => route.abort(), { times: 2 });
  await member.goto(url + 'index.html');
  await member.getByRole('alert').waitFor();
  assert.equal(await member.locator('.guest-preview-guard').count(), 0);
  await member.getByRole('button', { name: '重新打开' }).click();
  await ready();
  const logout = await member.request.post(url + 'api/auth/logout', { data: {} });
  assert.equal(logout.status(), 200);
  await member.evaluate(async () => {
    const { client } = await import('/core/api.js');
    await client.getState().catch(error => { if (error.status !== 401) throw error; });
  });
  await member.locator('.guest-preview-guard').first().waitFor();
  assert.equal(await member.evaluate(async () => (await import('/core/store.js')).slices.session.peek().user), null);
  await member.close();
  console.log('PASS isolated registration, private state error, retry and 401 logout');

  for (const mobile of [false, true]) {
    const p = await newPage(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' } : { viewport: { width: 1360, height: 900 } });
    await p.goto(url + '?demo=1');
    const foot = p.locator(mobile ? '.deck-dock' : '.deck-slide.is-current .today-card-foot');
    const btn = foot.locator('.today-verdict-btn').first();
    await btn.waitFor();
    await p.evaluate(async () => {
      const { client } = await import('/core/api.js');
      const original = client.decideCard;
      window.calls = 0;
      client.decideCard = (...args) => {
        window.calls++;
        return new Promise((resolve, reject) => {
          window.release = ok => ok ? resolve(original(...args)) : reject(Object.assign(new Error('测试拒绝'), { status: 409 }));
        });
      };
    });
    const click = () => mobile ? btn.tap() : btn.click();
    await click();
    await foot.getByText('提交中…').waitFor();
    assert.equal(await foot.locator('.today-verdict-btn:disabled').count(), 3);
    assert.equal(await p.locator('.deck-slide.is-current .stamp').count(), 0);
    await btn.evaluate(el => el.click());
    assert.equal(await p.evaluate(() => window.calls), 1);
    await p.evaluate(() => window.release(false));
    await p.waitForFunction(() => document.querySelector('.today-verdict-btn:not(:disabled)'));
    assert.equal(await p.locator('.deck-slide.is-current .stamp').count(), 0);
    await click();
    await foot.getByText('提交中…').waitFor();
    await p.evaluate(() => window.release(true));
    await p.locator('.deck-slide.is-current .stamp').waitFor();
    assert.equal(await p.evaluate(() => window.calls), 2);
    console.log('PASS pending, duplicate, failure and confirmed stamp', mobile ? 'touch' : 'desktop');
    await p.close();
  }
  assert.deepEqual(errors, []);
}
