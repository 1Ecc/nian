# web/lib：固定版本的第三方 ESM

依据 ADR-0009，前端保持零构建：第三方库的 ES Module 构建产物直接放在这里，由 `index.html` 的 import map 映射裸模块名，不依赖 CDN。升级时用 `npm pack <包>@<版本>` 取出 `dist/*.mjs` 替换，并同步下表。

| 文件 | 包 | 版本 | 许可 |
|---|---|---|---|
| `preact.mjs` | preact | 11.2.0 | MIT |
| `preact-hooks.mjs` | preact/hooks | 11.2.0 | MIT |
| `htm.mjs` | htm | 3.1.1 | Apache-2.0 |
| `preact-signals.mjs` | @preact/signals | 2.11.4 | MIT |
| `signals-core.mjs` | @preact/signals-core | 1.14.5 | MIT |
| `preact-render-to-string.mjs` | preact-render-to-string | 6.8.3 | MIT（仅测试用，不进 import map） |
