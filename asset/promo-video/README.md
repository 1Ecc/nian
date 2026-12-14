# 小念 Nian · 宣传片

「vibe 鉴赏」式竖屏短片：画面用 [Remotion](https://www.remotion.dev/)（React）逐帧生成，配乐和音效用零依赖 Node 脚本合成。每支片子的画面和声音共用一张节拍表（`src/vN/timeline.js`），所以每个切点、重击都踩在拍子上。发布到抖音、小红书、B 站。

| 片子 | 成片与发布物 | 一句话 |
|---|---|---|
| 第一支《别刷了》 | [release/v1/](release/v1/)：成片、三平台封面、[分镜](release/v1/分镜.md)、[发布文案](release/v1/发布文案.md) | 信息流洪流 → 只留 3 张卡 → 盖章 → 叫醒 → 蓝图 → 交给 AI 开工 |

## 怎么跑

```bash
npm install                 # 装 Remotion（首次渲染还会下载一个无头 Chrome）
npm run audio:v1            # 合成配乐、校验节拍对齐与响度，拷到 public/v1.wav
npm run studio              # 在浏览器里逐帧预览、拖时间轴
npm run render:v1           # 渲染高码率母版 → out/v1.mp4
npm run covers:v1           # 三个平台的封面 → release/v1/cover-*.png
node scripts/sheet.mjs v1 名字 0,120,240,480 4 0.36   # 指定帧拼成联系表 → out/名字.png，复核画面用
```

`release/` 里的成片是母版再用 CRF 20 压过一遍的版本（体积约为母版的 40%，平台还会再转码，肉眼无差别）。

Remotion 对个人和 3 人以内的公司免费；团队变大后商用需要买它的公司授权。

## 结构

| 路径 | 内容 | 谁写的 |
|---|---|---|
| `src/shared/` | 品牌色与字体、拱门标志与 Nian 字标（路径取自 `web/brand/`）、动画与胶片颗粒等效果、信息流卡片、纸墨活页卡与朱文印 | Claude |
| `src/v1/` | 第一支：节拍表、文案、12 个镜头、封面 | Claude |
| `src/Sheet.jsx`、`scripts/` | 联系表与封面渲染脚本 | Claude |
| `audio/v1/` | 第一支的配乐合成器、分轨、校验脚本（派单见 `audio/v1/TASK-codex.md`） | Codex（gpt-6.3-astra · high） |
| `data/feed.json`、`terminal.json` | 96 条虚构信息流标题、终端开工输出（派单见 `data/TASK-codex.md`） | Codex（gpt-6.3-astra · high） |

`audio/v1/out/stems/` 生成后有鼓、贝斯、音乐、音效四条分轨，想在剪映里重新调平衡可以直接用。

## 改片子

- 改字：`src/vN/copy.js`。
- 改节奏：`src/vN/timeline.js` 的 `SECTIONS` / `CUES`，然后重新跑 `npm run audio:vN`；画面按段落自动对齐。
- 改音色：`audio/vN/voices.mjs`（音色、包络）、`audio/vN/mix.mjs`（空间、侧链、母带）。
- 要做 16:9 横版：在 `src/index.jsx` 另注册一个 1920×1080 的合成，各镜头坐标需要重新排版（目前按 1080×1920 写死）。
