// 地址栏 hash → 路由。登录前只认 #/login 与 #/register；登录后其余未知地址都回到今日。
// #/devices?code=XXXX-XXXX 不是页面：在当前页上打开「允许电脑接入」弹窗（只查看，允许要用户点）。
import { AUTH_HASHES, hashName, isRoute, replaceHash, setRoute } from '../../core/router.js';
import { patch, slices } from '../../core/store.js';
import { openDeviceAuth } from '../settings/index.js';

export const DEVICE_HASH = 'devices';

function deviceCodeFromHash(hash = location.hash) {
  const query = String(hash).split('?')[1] || '';
  return new URLSearchParams(query).get('code') || '';
}

export function syncRouteFromHash() {
  const { checked, authenticated } = slices.session.peek();
  if (!checked) return;
  const h = hashName();
  if (!authenticated) {
    patch('session', { mode: h === 'register' ? 'register' : 'login' });
    return;
  }
  if (AUTH_HASHES.includes(location.hash)) replaceHash('#/today');
  if (h === DEVICE_HASH) {
    openDeviceAuth(deviceCodeFromHash());
    return;
  }
  setRoute(isRoute(h) ? h : 'today');
}

/** 没登录时记下想去的页面，地址栏换成 #/login（或 #/register）。 */
export function rememberIntendedHash() {
  const hash = location.hash;
  if (hash && !AUTH_HASHES.includes(hash)) patch('session', { intendedHash: hash });
  patch('session', { mode: hash === '#/register' ? 'register' : 'login' });
  if (!AUTH_HASHES.includes(hash)) replaceHash('#/login');
}
