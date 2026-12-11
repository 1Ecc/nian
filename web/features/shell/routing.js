// 地址栏 hash → 路由。未登录默认进入工作台并落在今日；#/login、#/register 唤起登录弹窗。
import { AUTH_HASHES, hashName, isRoute, replaceHash, setRoute } from '../../core/router.js';
import { patch, slices } from '../../core/store.js';

export function syncRouteFromHash() {
  const { checked, authenticated } = slices.session.peek();
  if (!checked) return;
  const h = hashName();
  if (!authenticated) {
    if (h === 'login' || h === 'register') {
      patch('session', { authDialogOpen: true, mode: h === 'register' ? 'register' : 'login', error: '' });
      setRoute(slices.shell.peek().route || 'today');
      return;
    }
    setRoute(isRoute(h) ? h : 'today');
    return;
  }
  if (AUTH_HASHES.includes(location.hash)) replaceHash('#/today');
  setRoute(isRoute(h) ? h : 'today');
}

/** 没登录时记下想去的页面，并唤起登录弹窗。 */
export function rememberIntendedHash() {
  const hash = location.hash;
  if (hash && !AUTH_HASHES.includes(hash)) patch('session', { intendedHash: hash });
  patch('session', { mode: hash === '#/register' ? 'register' : 'login', authDialogOpen: true });
}
