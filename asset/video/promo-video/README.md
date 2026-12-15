# 小念 Nian · 宣传片

「vibe 鉴赏」式竖屏短片：画面用 [Remotion](https://www.remotion.dev/)（React）逐帧生成，配乐和音效用零依赖 Node 脚本合成。每支片子的画面和声音共用一张节拍表（`src/vN/timeline.js`），所以每个切点、重击都踩在拍子上。发布到抖音、小红书、B 站。

| 片子 | 成片与发布物 | 一句话 |
|---|---|---|
| 第一支《别刷了》 | [release/v1/](release/v1/)：成片、三平台封面、[分镜](release/v1/分镜.md)、[发布文案](release/v1/发布文案.md) | 信息流洪流 → 只留 3 张卡 → 盖章 → 叫醒 → 蓝图 → 交给 AI 开工 |
| 第二支《接住》 | [release/v2/](release/v2/)：成片、三平台封面、[分镜](release/v2/分镜.md)、[发布文案](release/v2/发布文案.md) | 3D 粒子世界一镜到底：一个念头被信息流冲没 → 这一次被接住 → 养着 → 叫醒 → 蓝图 → 做出来 → 137 个念头重新亮起 |
| 第三支《接住》60 秒版 | [release/v3/](release/v3/)：成片、三平台封面、[分镜](release/v3/分镜.md)、[发布文案](release/v3/发布文案.md) | 第二支放慢到 60 秒、每场给够读字时间，中段换成十个画面世界：信息流 → 137 点阵 → 拱门 → 信息之河 → 星轨 → 「今日」叫醒卡 → 蓝图纸 → 暖灯下的手机 → 点阵亮遍 |

## 怎么跑

```bash
npm install                 # 装 Remotion（首次渲染还会下载一个无头 Chrome）
npm run audio:v1            # 合成配乐、校验节拍对齐与响度，拷到 public/v1.wav
npm run studio              # 在浏览器里逐帧预览、拖时间轴
npm run render:v1           # 渲染高码率母版 → out/v1.mp4
npm run covers:v1           # 三个平台的封面 → release/v1/cover-*.png
node scripts/sheet.mjs v1 名字 0,120,240,480 4 0.36   # 指定帧拼成联系表 → out/名字.png，复核画面用

npm run audio:v2            # 第二支同理：audio:v2 / render:v2 / covers:v2
npm run audio:v3            # 第三支同理：audio:v3 / render:v3 / covers:v3（纯 Canvas + DOM，不需要 --gl=angle）
node scripts/frames.mjs V2 名字 0,384,1640 3 0.3       # 第二支是 WebGL，逐帧出静帧再拼表
node scripts/sheet-from-video.mjs out/v2.mp4 名字 0,600,1200 3 270   # 或从渲好的成片里抽帧拼表
```

第二支用 three.js 在无头 Chrome 里实时渲染（`--gl=angle`），M 系列 Mac 上 1800 帧整片约 20 秒；粒子位置都是「帧号 → 位置」的纯函数，所以并行乱序渲染也逐帧一致。

`release/` 里的成片是母版再压一遍的版本（第一支 CRF 20、第二支粒子多用 CRF 23，体积约为母版的 30–40%，平台还会再转码，逐像素裁切对比肉眼无差别）。

Remotion 对个人和 3 人以内的公司免费；团队变大后商用需要买它的公司授权。

## 结构

| 路径 | 内容 | 谁写的 |
|---|---|---|
| `src/shared/` | 品牌色与字体、拱门标志与 Nian 字标（路径取自 `web/brand/`）、动画与胶片颗粒等效果、信息流卡片、纸墨活页卡与朱文印 | Claude |
| `src/v1/` | 第一支：节拍表、文案、12 个镜头、封面 | Claude |
| `src/v2/world/` | 第二支的 3D 世界：一条连续机位（`camera.js`）、粒子系统（`systems.js`，风暴、星河、拱门、彗星、星系）、景深散景与 Bloom 着色器 | Claude |
| `src/v2/overlay/` | 第二支的文字与玻璃界面叠层，用同一个相机投影和 3D 对齐 | Claude |
| `audio/v2/` | 第二支配乐：音乐盒、人声切片、半速律动，36 拍 DROP（派单见 `audio/v2/TASK-codex.md`） | Codex（gpt-6.3-astra · high） |
| `src/Sheet.jsx`、`scripts/` | 联系表与封面渲染脚本（`scripts/lib/png.mjs` 是零依赖的 PNG 读写拼图） | Claude |
| `src/v3/` | 第三支：节拍表、文案、`lib.jsx`（秒制时间、发光精灵、2D 画布）、`scenes/` 每场一个文件、封面 | Claude |
| `audio/v3/` | 第三支配乐（派单见 `audio/v3/TASK-codex.md`） | Codex（gpt-6.3-astra · high） |
| `audio/v1/` | 第一支的配乐合成器、分轨、校验脚本（派单见 `audio/v1/TASK-codex.md`） | Codex（gpt-6.3-astra · high） |
| `data/feed.json`、`terminal.json` | 96 条虚构信息流标题、终端开工输出（派单见 `data/TASK-codex.md`） | Codex（gpt-6.3-astra · high） |

`audio/vN/out/stems/` 生成后有四条分轨，想在剪映里重新调平衡可以直接用（第二支的分轨直接相加前先把总线降 4 dB，见 `audio/v2/README.md`）。

第二支的画面评审也派给了 Codex（带联系表图片，从用户、产品负责人、动态设计师三个角度挑毛病），派单在 `src/v2/REVIEW-codex.md`（第一轮）、`REVIEW-codex-r2.md`（改完后复核）、`REVIEW-codex-r3.md`（结尾回扣开头四个念头、拱门与金点材质）、`REVIEW-codex-r4.md`（第三轮 blocker 复核）。

第二支的 Bloom 用的是 postprocessing 默认的 SCREEN 混合：底色超过 1 的通道会被往下拉、低的通道被往上抬，大块的 HDR 亮面会出彩色色环。金点因此平时按峰值软压到 1 以内（`materials.js` 金点着色器），新加大块亮面时也要注意。

## 改片子

- 改字：`src/vN/copy.js`。
- 改第二支的机位：`src/v2/world/camera.js` 的关键帧表 `K`（按拍写）；文字会跟着相机投影自动对位。
- 改节奏：`src/vN/timeline.js` 的 `SECTIONS` / `CUES`，然后重新跑 `npm run audio:vN`；画面按段落自动对齐。
- 改音色：`audio/vN/voices.mjs`（音色、包络）、`audio/vN/mix.mjs`（空间、侧链、母带）。
- 要做 16:9 横版：在 `src/index.jsx` 另注册一个 1920×1080 的合成，各镜头坐标需要重新排版（目前按 1080×1920 写死）。
