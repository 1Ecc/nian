---
id: ADR-0017
title: 仓库开源为 1Ecc/nian（AGPL-3.0，清理历史后新建）
type: adr
status: accepted
updated: 2026-12-12
related_adrs:
  - ADR-0001
---

# ADR-0017 仓库开源为 1Ecc/nian（AGPL-3.0，清理历史后新建）

## 背景

代码仓库 `1Ecc/paiban` 私有，名字来自早期「拍板」概念，与正式产品名「小念 Nian」（[ADR-0001](0001-decision-driven-personal-agent.md)）不一致。ecc 希望开源，并在 About 里附上产品地址。开源前审计见 [开源准备](../../global/delivery/开源准备.md)：历史里有已吊销的 Key、旧数据库、个人档案种子、推理留档，提交作者邮箱是个人邮箱。

## 决定

ecc 于 2026-12-12 确认：

1. **新仓库名 `1Ecc/nian`，公开。** 不在原仓库上强推改名，而是在本地另一份克隆里清理历史后推到新建的空仓库。原因是 GitHub 会保留已合并 PR 的引用，强推后旧提交仍可通过提交号访问。
2. **清理历史**：用 `git filter-repo` 删除 `.secrets/`、`data/`、`node_modules/`、`reference/`、`deploy/Caddyfile.public-preview`、交流群二维码，把历史里的服务器 IP 替换成占位，删除工具自动建的检查点引用。
3. **提交邮箱改写为 GitHub noreply 地址**。
4. **许可证 AGPL-3.0-only**：允许自由使用、修改、自托管；以网络服务形式提供修改版时须公开源码。
5. **不公开**：`reference/` 里的第三方素材、交流群二维码。二维码改为运行时从服务器数据目录读取（`NIAN_GROUP_QR`，默认 `data/public/wechat-qr.png`）。
6. **About**：描述用一句定位，网址 `https://nian.eccxai.com`，topics 标明 personal agent 方向。
7. 旧私有仓库 `1Ecc/paiban` 先归档保留一段时间作为完整备份，确认新仓库无误后再由 ecc 决定是否删除。

## 后果

- 本地工作目录的 `origin` 改为新仓库；旧仓库的 PR 与 issue 记录不带过去。
- 公开后所有提交信息与文档都可见；以后不要把服务器地址、个人信息写进仓库文档，运维细节放私有的 servers 仓库。
