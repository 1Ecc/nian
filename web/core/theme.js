// 主题与强调色：写到 <html data-theme / data-accent>，「跟随系统」时随系统切换。
import { effect } from '@preact/signals';
import { slices } from './store.js';

const GUEST_APPEARANCE_KEY = 'nian.guest.appearance';
const VALID_THEMES = new Set(['light', 'dark', 'system']);
const VALID_ACCENTS = new Set(['amber', 'ink', 'teal', 'indigo']);
const darkQuery = () => globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)');

export function readGuestAppearance() {
  try {
    const raw = globalThis.localStorage?.getItem(GUEST_APPEARANCE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return {
      ...(VALID_THEMES.has(parsed?.theme) ? { theme: parsed.theme } : {}),
      ...(VALID_ACCENTS.has(parsed?.accent) ? { accent: parsed.accent } : {}),
    };
  } catch {
    return {};
  }
}

export function writeGuestAppearance(partial = {}) {
  const next = {
    ...readGuestAppearance(),
    ...(VALID_THEMES.has(partial.theme) ? { theme: partial.theme } : {}),
    ...(VALID_ACCENTS.has(partial.accent) ? { accent: partial.accent } : {}),
  };
  try {
    globalThis.localStorage?.setItem(GUEST_APPEARANCE_KEY, JSON.stringify(next));
  } catch { /* 隐私模式或无存储环境忽略 */ }
  return next;
}

export function applyTheme(settings = slices.server.peek().settings || {}) {
  const theme = settings.theme || 'light';
  const resolved = theme === 'system' ? (darkQuery()?.matches ? 'dark' : 'light') : theme;
  globalThis.document?.documentElement?.setAttribute('data-theme', resolved);
  globalThis.document?.documentElement?.setAttribute('data-accent', settings.accent || 'amber');
}

/** 设置一变就重新应用；返回停止函数。 */
export function startThemeSync() {
  const stop = effect(() => applyTheme(slices.server.value.settings || {}));
  const mq = darkQuery();
  const onSystemChange = () => {
    if (slices.server.peek().settings?.theme === 'system') applyTheme();
  };
  mq?.addEventListener('change', onSystemChange);
  return () => { stop(); mq?.removeEventListener('change', onSystemChange); };
}
