// 主题与强调色：写到 <html data-theme / data-accent>，「跟随系统」时随系统切换。
import { effect } from '@preact/signals';
import { slices } from './store.js';

const darkQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');

export function applyTheme(settings = slices.server.peek().settings || {}) {
  const theme = settings.theme || 'light';
  const resolved = theme === 'system' ? (darkQuery()?.matches ? 'dark' : 'light') : theme;
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-accent', settings.accent || 'amber');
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
