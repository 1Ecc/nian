# 《接住》配乐

在 `asset/video/promo-video/` 用 Node 24 依次执行 `node audio/v2/build.mjs` 和 `node audio/v2/check.mjs`。无需安装依赖。成品、四轨和报告都在 `audio/v2/out/`。

- `build.mjs` 从 `../../src/v2/timeline.js` 读取节拍、段落、和弦和音效点。改编曲看 `arrange`、`halfTime`、`band`、`melody`，改画面对应的声音看 `cue`。
- `voices.mjs` 管音乐盒、毛毡琴、Pad、贝斯和元音合成。`foley.mjs` 管鼓组、音效和过渡。`mix.mjs` 管发送、侧链、留白及母带。PCM 与响度计复用 `../v1/pcm.mjs`。
- 分轨自带效果和侧链，保留母带压缩与限幅前的动态。四轨从零点对齐，在浮点总线上相加。直接导出整数 PCM 前请将总线降低 4 dB 或开启限幅，避免重击削波。
