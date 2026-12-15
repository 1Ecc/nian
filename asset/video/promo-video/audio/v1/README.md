# 小念 Nian · 30 秒配乐

在 `asset/video/promo-video` 下用 Node 24 运行 `npm run audio:v1`（即 `node audio/v1/build.mjs` 和 `node audio/v1/check.mjs`），无需安装依赖。  
成品在 `audio/v1/out/nian-promo.wav`，响度、采样峰值和各音效的起始帧及秒数见 `audio/v1/out/report.json`。  
在剪映中将 `audio/v1/out/stems/` 的四轨从零秒对齐。各轨保留侧链和空间效果，未经过母带压缩和限幅，合起来比成品轻约 1.5 LU。  
`build.mjs` 的 `arrange`、`groove`、`cue` 按只读的 `../../src/v1/timeline.js` 编排段落、律动和音效。  
在 `voices.mjs` 调音色与包络，在 `mix.mjs` 调空间、侧链和母带。`pcm.mjs` 负责 WAV、TPDF 抖动和 BS.1770 计量。
