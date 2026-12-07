// htm 绑定到 Preact 的 h：零构建下的 JSX 写法。
import { h } from 'preact';
import htm from 'htm';

export const html = htm.bind(h);

/** 拼接 class 名，忽略假值。 */
export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}
