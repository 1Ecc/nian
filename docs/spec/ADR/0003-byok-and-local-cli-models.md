---
id: ADR-0003
title: 模型接入采用 BYOK 与本机订阅 CLI 隔离模式
type: adr
status: superseded
updated: 2026-12-11
superseded_by: ADR-0012
---

# ADR-0003：模型接入采用 BYOK 与本机订阅 CLI 隔离模式

> 已被 [ADR-0012](0012-byok-only-and-cross-provider-routing.md) 取代（2026-12-11）：删除本机订阅，只留自带 Key。

## 背景与决定

1. 平台本身**不提供模型额度、不转售 Token、不承担调用成本**；全部由用户在「设置 → 模型连接」自主配置 **自带密钥（BYOK）** 或 **本机订阅 CLI**（如 Claude Code / Codex CLI）。
2. 安全与隔离边界：
   - 凭据仅写入本机 `0600` 权限文件（`.secrets/`），绝不进 SQLite、日志、Git 仓库或回传前端明文；
   - 运行中测试连接或草稿推演必须完全隔离，不得影响当前活动连接。

## 后果

- 架构与安全细节见 [模型与Agent连接.md](../../global/architecture/模型与Agent连接.md) 与 [系统架构.md](../../global/architecture/系统架构.md)。
- 后续所有后端接口（含 `05-设置与连接`）均须通过无明文回传与同源写校验测试。
