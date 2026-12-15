# 《接住》60 秒版配乐

在 `asset/video/promo-video/` 用 Node 24 跑 `npm run audio:v3`（即 `node audio/v3/build.mjs` 和 `node audio/v3/check.mjs`，再拷到 `public/v3.wav`）。无需安装依赖。成品、四轨和报告在 `audio/v3/out/`。

- `build.mjs` 从 `../../src/v3/timeline.js` 读节拍、段落、和弦和音效点，逐个 CUE 调对应的音色（`renderCue`）。
- `score.mjs` 是编曲：开头的音乐盒叹息动机、半速律动、80 拍 DROP 之后的主旋律与和弦进行（`arrange`、`halfTime`）。
- `voices.mjs` 是乐器：音乐盒、毛毡琴、Pad、贝斯、共振峰人声切片（`sing`）。`foley.mjs` 是鼓组与音效（刷屏声、137 声齿轮滴答、数日子、流星、盖章……），点阵滴答和数日子直接用 `timeline.js` 的 `dotBeat` / `dayBeat`，和画面逐帧一致。
- `mix.mjs` 管发送、侧链、留白（硬切、80 拍前的吸气）和母带。PCM 读写与响度计复用 `../v1/pcm.mjs`。
- 分轨保留母带压缩与限幅前的动态，四轨从零点对齐。

派单见 `TASK-codex.md`（Codex · gpt-6.3-astra · high）。
