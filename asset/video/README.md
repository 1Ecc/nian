# 宣传片索引

都是竖屏（1080×1920、60fps），除了第三支是 60 秒，其余 30 秒，画面和配乐全部由代码生成，改片子在对应工程里改源码后重新渲染。

| 片子 | 成片 | 封面与发布文案 | 工程 | 技术 |
|---|---|---|---|---|
| 第一支《别刷了》 | [nian-v1-别刷了-9x16.mp4](promo-video/release/v1/nian-v1-别刷了-9x16.mp4) | [release/v1/](promo-video/release/v1/) | [promo-video/](promo-video/) | Remotion 2D 卡片 + Node 合成配乐 |
| 第二支《接住》 | [nian-v2-接住-9x16.mp4](promo-video/release/v2/nian-v2-接住-9x16.mp4) | [release/v2/](promo-video/release/v2/) | [promo-video/](promo-video/) | Remotion + three.js 粒子一镜到底 |
| 第三支《接住》60 秒版 | [nian-v3-接住60s-9x16.mp4](promo-video/release/v3/nian-v3-接住60s-9x16.mp4) | [release/v3/](promo-video/release/v3/) | [promo-video/](promo-video/) | Remotion + Canvas 十场画面，60 秒 |
| 《第一游》 | [nian-first-swim.mp4](whale-film/release/nian-first-swim.mp4) | [release/](whale-film/release/)，文案见工程 README | [whale-film/](whale-film/) | Canvas + Playwright 逐帧渲染 |

- `promo-video/`：第一、二、三支共用一个 Remotion 工程（`src/vN`、`audio/vN`、`release/vN`），运行方法见 [promo-video/README.md](promo-video/README.md)。
- `whale-film/`：独立工程，运行方法见 [whale-film/README.md](whale-film/README.md)。

本地还留着几样不进 Git、但重新生成要花时间的文件：`promo-video/out/v1.mp4`、`out/v2.mp4`、`out/v3.mp4`（CRF 16 高码率母版）、`promo-video/audio/v*/out/stems/`（四条分轨，可以拿去剪映重新混音）和 `promo-video/public/v*.wav`（渲染用的配乐）。
