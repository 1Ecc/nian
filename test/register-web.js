// Node 测试与浏览器共用 web/lib 的前端模块。
import { register } from 'node:module';

const lib = new URL('../web/lib/', import.meta.url).href;
const hook = `
const map = {
  preact: 'preact.mjs',
  'preact/hooks': 'preact-hooks.mjs',
  htm: 'htm.mjs',
  '@preact/signals': 'preact-signals.mjs',
  '@preact/signals-core': 'signals-core.mjs',
  'preact-render-to-string': 'preact-render-to-string.mjs',
};
let root;
export function initialize(data) { root = data.lib; }
export function resolve(specifier, context, next) {
  if (map[specifier]) return { url: new URL(map[specifier], root).href, shortCircuit: true };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`, { data: { lib } });
