# asset · 品牌与宣传素材

| 目录 | 内容 |
|---|---|
| [brand/](brand/) | 品牌原始交付件：字标、图形标、横版组合标、Favicon / PWA 图标、角色形体规范、两张品牌看板。网页实际使用的是整理后落盘到 [`web/brand/`](../web/brand/) 的版本，这里只存原件。 |
| [video/](video/) | 宣传片。每支片子都放了成片、封面、发布文案和能重新渲染的工程源码，索引见 [video/README.md](video/README.md)。 |

约定：

- 新的宣传片放在 `video/<工程名>/`，工程自带 `package.json` 和 `README.md`；成片和封面放在工程的 `release/` 下并提交。
- `node_modules/`、`out/`、`.cache/` 和中间音轨等能重新生成的文件不进 Git（各工程的 `.gitignore` 已配置）。
