// 小念 Service Worker：让再次打开不等跨境网络。
// - 只缓存两类东西：不含任何个人数据的首页外壳 /index.html，以及带内容版本号 ?v= 的静态文件。
// - 首页导航先用缓存外壳秒开，同时在后台取新外壳，下次打开生效；没有缓存时走网络（服务端会内联启动数据）。
// - 接口（/api/*）、首页 `/` 的网络响应（含本人启动数据）和其他请求一律不经缓存，原样直连。
const SHELL = '/index.html';
const CACHE = 'nian-static-v1';
const VERSIONED = /[?&]v=[\w.-]+/;

self.addEventListener('install', (event) => {
  event.waitUntil(refreshShell().catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

/** 取最新外壳存起来，并删掉新外壳已不再引用的旧版本静态文件。 */
async function refreshShell() {
  const res = await fetch(SHELL, { cache: 'no-cache', credentials: 'omit' });
  if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return;
  const text = await res.clone().text();
  if (text.includes('id="nian-boot"')) return; // 外壳里绝不能有启动数据
  const cache = await caches.open(CACHE);
  await cache.put(SHELL, res);
  const keep = new Set([...text.matchAll(/"(\/[^"\s]+\?v=[\w.-]+)"/g)].map(m => new URL(m[1], self.location.origin).href));
  for (const req of await cache.keys()) {
    if (req.url.endsWith(SHELL)) continue;
    if (!keep.has(req.url)) await cache.delete(req);
  }
}

function isShellNavigation(request, url) {
  if (request.mode !== 'navigate' || url.origin !== self.location.origin) return false;
  if (url.pathname !== '/' && url.pathname !== SHELL) return false;
  return !url.searchParams.has('demo');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (isShellNavigation(request, url)) {
    event.respondWith((async () => {
      const cached = await caches.match(SHELL);
      if (cached) {
        event.waitUntil(refreshShell().catch(() => {}));
        return cached;
      }
      event.waitUntil(refreshShell().catch(() => {}));
      return fetch(request);
    })());
    return;
  }

  if (VERSIONED.test(url.search)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok && res.type === 'basic' && !res.headers.has('set-cookie')) event.waitUntil(cache.put(request, res.clone()));
      return res;
    })());
  }
});
