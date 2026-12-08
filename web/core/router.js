// hash 路由：#/today #/follow #/signals #/me；登录前另有 #/login #/register。
import { computed } from '@preact/signals';
import { patch, slices } from './store.js';

export const ROUTES = ['today', 'follow', 'signals', 'me'];
export const AUTH_HASHES = ['#/login', '#/register'];

/** 当前主路由（signal）。 */
export const route = computed(() => slices.shell.value.route);

/** '#/signals?x=1' → 'signals'；空 hash 视为 today。 */
export function hashName(hash = location.hash) {
  return String(hash || '#/today').replace(/^#\/?/, '').split('?')[0];
}

export function isRoute(name) {
  return ROUTES.includes(name);
}

export function replaceHash(hash) {
  if (location.hash !== hash) history.replaceState?.(null, '', hash);
}

export function scrollToTop() {
  window.scrollTo(0, 0);
}

/** 切换主路由；真的换了页才回到顶部。返回是否换了页。 */
export function setRoute(next) {
  const prev = slices.shell.peek().route;
  if (prev === next) return false;
  patch('shell', { route: next });
  scrollToTop();
  return true;
}

export function onHashChange(fn) {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
}
