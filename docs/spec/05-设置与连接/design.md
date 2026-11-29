---
id: SPEC-05-DESIGN
title: 「设置与连接」板块交互与视觉设计
type: design
status: review
version: v2.2
updated: 2026-11-28
related_adrs:
  - ADR-0003
  - ADR-0004
---

# 「设置与连接」板块交互与视觉设计 Spec

> 版本：`v2.2` · 更新日期：**2026-11-28** · 对应 PRD：[prd.md](prd.md)
> 状态：**双栏布局、组件一致化与接口状态映射已定稿**。

---

## 一、弹窗骨架（桌面端 & 移动端）

### 1. 桌面端（双栏居中弹窗，宽约 `760px`，高 `min(620px, 84vh)`）

```text
+-------------------------------------------------------------------+
|  设置                                                          ×  |
+------------------+------------------------------------------------+
|                  |                                                |
|  [常规与外观]    |  外观与主题                                    |
|   信号源         |  [ 暖白亮色 ] [ 深邃暗色 ] [ 跟随系统 ]        |
|   模型连接       |                                                |
|   推送通知       |  强调色                                        |
|   数据与隐私     |  [●琥珀金] [●曜石黑] [●远山青] [●靛蓝]         |
|                  |                                                |
|                  |  晨间开口时间                                  |
|                  |  [ 08:00 ]                                     |
|                  |  每天会在推送前 40 分钟安静完成抓取与筛选。    |
+------------------+------------------------------------------------+
```

### 2. 移动端（`< 820px` 自适应全宽抽屉/弹窗）
- 左侧导航自动切换为顶部可横向滚动的 Tab 条（5 项单行不折行）；
- 表单双列栅格退化为单列堆叠，按钮触控高度不低于 `36px`。

---

## 二、视觉与交互细节

1. **统一关闭规范**：
   - 仅保留弹窗右上角圆形 `×` 关闭按钮，移除底栏重复的「完成」按钮；外观、推送时间改动即时保存，连接/推送通道表单提交时落盘并给轻提示。
2. **强调色圆点**：
   - 4 颗按钮内左侧渲染 `10px × 10px` 实心圆点，颜色与 `--accent` 主题标严格一致：`amber (#B8862D)`、`ink (#18181B)`、`teal (#0F766E)`、`indigo (#4338CA)`。
3. **只写不读凭据交互**：
   - 模型 API Key、Server酱 SendKey、企业微信 Webhook 均不在列表或输入框明文回填；未修改时不传或传空表示保留，提供独立的「清空」或「覆盖保存」动作。
4. **模型连接用途表单**：
   - 将 `translateModel`（写卡）、`siftModel`（归并）、`refineModel`（改一改）、`learnModel`（归纳）收在同一表单的 2×2 网格内，后三者提示「留空则跟随写卡模型」。
   - 本机订阅适配器下拉选项仅列 `claude-cli` 与 `codex-cli`，不渲染自定义 CLI 路径输入框。

---

## 三、前后端数据与接口映射

| Tab | 读取来源 | 写入 / 动作接口 | 关键字段映射 |
|---|---|---|---|
| **常规与外观** | `state.settings` / `GET /api/settings` | `PUT /api/settings` | `theme`, `accent`, `pushTime` |
| **信号源** | `state.signals.sources` | `POST /api/sources`, `POST /api/sources/:id/toggle`, `DELETE /api/sources/:id` | `name`, `kind`, `on`, `scanned`, `picked`, `ratio`, `error` |
| **模型连接** | `GET /api/model-config` | `PUT /api/model-config/connections`, `PUT /api/model-config/active`, `DELETE /api/model-config/connections/:id`, `POST /api/model-config/test` | `mode`, `providerId`, `translateModel`, `siftModel`, `refineModel`, `learnModel`, `hasKey` |
| **推送通知** | `state.settings.pushChannels` & `pushLogs` | `PUT /api/settings`（保存渠道）, `POST /api/push/test` | `serverchanConfigured`, `serverchanMask`, `wecomConfigured`, `pushLogs[]` |
| **数据与隐私** | 静态说明 + 本地统计 | `GET /api/settings/export` | 触发浏览器下载 `nian-data-YYYY-MM-DD.json` |
