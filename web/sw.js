// 只缓存无个人数据的外壳和构建快照中明确列出的版本化静态资源。
const SHELL = '/index.html';
const CACHE = 'nian-static-v2';
const STATIC = /* NIAN_STATIC_MANIFEST */ {};
const MIME = {
  js: 'text/javascript', mjs: 'text/javascript', css: 'text/css',
  svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json',
};

self.addEventListener('install', event => {
  event.waitUntil(refreshShell().catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('nian-static-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

function directives(response) {
  return new Set((response.headers.get('cache-control') || '').toLowerCase().split(',').map(v => v.trim().split('=')[0]));
}
function mime(response) {
  return (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
}
async function refreshShell() {
  const res = await fetch(SHELL, { cache: 'no-cache', credentials: 'omit' });
  if (res.status !== 200 || res.redirected || res.type !== 'basic' || mime(res) !== 'text/html' || directives(res).has('no-store')) return;
  const text = await res.clone().text();
  if (text.includes('id="nian-boot"')) return;
  const cache = await caches.open(CACHE);
  try { await cache.put(SHELL, res); } catch { return; }
  for (const req of await cache.keys()) {
    const url = new URL(req.url);
    if (url.pathname !== SHELL && !isStatic(url)) await cache.delete(req);
  }
}
function isStatic(url) {
  if (url.origin !== self.location.origin || !Object.hasOwn(STATIC, url.pathname)) return false;
  return url.search === '?v=' + STATIC[url.pathname];
}
function isShellNavigation(request, url) {
  return request.mode === 'navigate' && url.origin === self.location.origin &&
    (url.pathname === '/' || url.pathname === SHELL) && !url.searchParams.has('demo');
}
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isShellNavigation(request, url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(SHELL);
      event.waitUntil(refreshShell().catch(() => {}));
      return cached || fetch(request);
    })());
  } else if (isStatic(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      const controls = directives(res);
      const extension = url.pathname.split('.').pop();
      if (res.status === 200 && !res.redirected && res.type === 'basic' && controls.has('public') && controls.has('immutable') &&
          !controls.has('no-store') && !controls.has('no-cache') && !controls.has('private') && mime(res) === MIME[extension]) {
        event.waitUntil(cache.put(request, res.clone()).catch(() => {}));
      }
      return res;
    })());
  }
});
