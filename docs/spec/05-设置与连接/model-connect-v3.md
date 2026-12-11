---
id: SPEC-05-MODEL-CONNECT-V3
title: 模型连接 v3（B「一页说清」）前后端契约
type: design
status: review
version: v3.0
updated: 2026-12-11
related_adrs:
  - ADR-0003
  - ADR-0012
---

# 模型连接 v3：一页说清

> 效果图：[`prototype/models/`](../../../prototype/models/index.html)，ecc 于 2026-12-11 选定 **B 一页说清**。
> 决策：[ADR-0012](../ADR/0012-byok-only-and-cross-provider-routing.md)（删除本机订阅，只留自带 Key；模型按工作跨服务商选择）。

## 一、页面结构（自上而下）

1. **状态横幅**：小念是否正常工作、写卡 / 其余各用什么模型、近 7 天调用次数与花费（7 根小柱）；连不上的连接在横幅里给原因 + 「重新检查」。
2. **模型连接**：每家服务商一张卡（标识、状态、Key 打码、上次检查时间、⋯ 菜单：重新检查 / 换一把 Key / 打开控制台 / 暂停·恢复 / 断开）；最后一张是「添加连接」。
3. **添加连接（粘贴即连）**：一个大输入框粘 Key；按前缀自动认出服务商（`sk-ant-` Anthropic、`sk-or-` OpenRouter、`sk-proj-` OpenAI、智谱 `id.secret`），认不准的让用户点服务商小卡；粘完自动开始：认出服务商 → 验证 Key → 拉取模型，三步打勾；失败给人话原因和下一步。可展开改接口地址；「自定义接口」必须填地址。连上后若还没有默认模型，自动按「均衡」分好；已有默认则问「要让 X 负责写卡吗？每月约 $Y」。
4. **用哪个模型**：默认模型（富选择器：按服务商分组，显示上下文、单价、「适合写卡 / 便宜快 / 写卡可能不稳」）；三张预设卡「省钱 / 均衡（推荐）/ 效果优先」带每月花费估算；「按工作分开选」展开四行（写卡 / 归并 / 先聊两句 / 归纳），每行可「跟随默认模型」。
5. 脚注：Key 存放与计费说明。

每月花费估算：按每月约 1,000 次调用、每次约 3K 输入 + 0.8K 输出，乘以各工作的占比（写卡 0.55 / 归并 0.25 / 先聊两句 0.12 / 归纳 0.08），前端计算，界面注明以账单为准。

## 二、数据模型（`.secrets/…/llm-connections.json`，`version: 3`）

```jsonc
{
  "version": 3,
  "connections": [{
    "id": "uuid", "providerId": "deepseek", "name": "DeepSeek",
    "baseUrl": "https://api.deepseek.com/v1",   // 规范化后的地址
    "enabled": true,
    "models": ["deepseek-v4-pro", "..."],          // 上次拉取到的模型 id（≤500）；拉不到时为空，展示用目录
    "check": { "at": "ISO", "ok": true, "code": "", "message": "", "ms": 312, "count": 4 },
    "updatedAt": "ISO"
  }],
  "routing": {                                     // 每项为 { connectionId, model } 或 null
    "default": { "connectionId": "uuid", "model": "deepseek-flash" },
    "write": null, "sift": null, "refine": null, "learn": null
  },
  "credentials": { "<connectionId>": { "apiKey": "..." } }
}
```

- 每个 `providerId` 最多一条连接（`custom` 也一条）。同一家再连 = 换 Key（覆盖）。
- 运行时解析：工作 `w` 用 `routing[w]`；若为空、或其连接不存在 / `enabled=false` / `check.ok=false`，回退 `routing.default`；默认也不可用 → 该工作 `LlmPending`（等同没接模型）。
- 工作 ↔ 流水线步骤：`write`=translate/write/profile-draft/test 等默认步骤；`sift`=sift、rank；`refine`=refine、me-dialog；`learn`=learn、portrait。

**迁移（v2 → v3，读时在内存迁移，首次写入落盘）**：只取 `mode=byok` 的连接，同一服务商保留正在使用的那条，否则最新的；`enabled=true`；`models=[]`；`check` 沿用旧 `test`（没有则 null）。原正在使用的连接：`routing.default = 它的写卡模型`，归并 / 先聊两句 / 归纳与写卡不同时写进对应项。订阅连接丢弃。更早的 `llm.json` / 环境变量迁移保持原逻辑，但只产出 byok。

## 三、接口（全部同源写校验，任何返回都不含 Key 明文）

| 方法 | 路径 | 请求 | 返回 |
|---|---|---|---|
| GET | `/api/model-config` | — | `Config`（见下） |
| POST | `/api/model-config/connect` | `{ providerId, apiKey, baseUrl? }` | 成功 `{ ok: true, connectionId, replaced, config: Config }`；失败 `{ ok: false, code, title, tip }`（HTTP 200） |
| POST | `/api/model-config/connections/:id/check` | — | `{ ok, code?, title?, tip?, config: Config }`，用已存 Key 重新拉模型并更新 `check`/`models` |
| PATCH | `/api/model-config/connections/:id` | `{ enabled?, baseUrl?, name? }` | `{ config: Config, state }` |
| DELETE | `/api/model-config/connections/:id` | — | `{ config: Config, state }`；指向它的 routing 项清空（default 也清空） |
| PUT | `/api/model-config/routing` | `{ default, write, sift, refine, learn }`（每项 `{connectionId, model}` 或 null） | `{ config: Config, state }`；连接须存在，model 为 1–160 字符无换行 |
| GET | `/api/model-config/usage` | — | `Usage`（见下） |

`connect` 流程：校验服务商、地址（多用户下须公网 HTTPS），用 Key 拉模型列表（复用 `model-list.js` 的分类与人话），成功才落盘；同服务商已有连接则替换 Key / 地址并保留 `enabled=true`。拉模型接口不支持（404 等）但 Key 未被拒时，允许用目录模型兜底并返回 `ok: true`、`check.message='服务商没给模型列表，先用目录里的常用模型'`。

错误码 → `title / tip`：`invalid_key` Key 不对 / 检查是否复制完整、是不是这家服务商的 Key；`insufficient_balance` 账户余额不足 / 到服务商控制台充值后再检查一次；`bad_endpoint` 接口地址不对，或服务暂时不可用 / 核对接口地址；`rate_limited` 请求太频繁 / 等一分钟再试；`network` 连不上这个地址 / 检查网络或换个地址；`unknown` 没能连上 / 检查 Key 和接口地址。

```jsonc
// Config
{
  "version": 3, "catalogSyncedAt": "ISO",
  "providers": [{ "id", "name", "mark", "baseUrl", "keyUrl", "keyPrefix", "blurb", "recommended": bool,
                  "picks": { "write": "model-id", "cheap": "model-id" } }],
  "connections": [{ "id", "providerId", "name", "baseUrl", "enabled", "keyHint": "sk-••••a3f9", "check": {…}|null, "updatedAt",
                    "models": [{ "id", "name", "contextWindow", "inputCostPerM", "outputCostPerM", "structuredOutput", "inCatalog" }] }],
  "routing": { "default": {…}|null, "write": …, "sift": …, "refine": …, "learn": … },
  "effective": { "write": {connectionId, model}|null, "sift": …, "refine": …, "learn": … },  // 回退后的实际值
  "live": true    // 至少一项工作有可用模型
}
// Usage：近 7 天（含今天，按用户时区日期，旧→新）
{ "days": [{ "day": "2026-12-05", "calls": 31, "cost": 0.05 }], "calls": 214, "cost": 0.38, "partial": false }
```

`cost` 用 `llm_calls` 的 input/output/cache 用量 × 目录单价（美元 / 百万 token）；查不到单价的调用不计价并置 `partial: true`。只统计当前用户（`scope` 不为 `public` 的调用）。

`keyHint`：前缀（`sk-ant-` / `sk-or-` / `sk-proj-` / `sk-` 取已知前缀，否则前 3 位）+ `••••` + 末 4 位；Key 短于 12 位时只给 `••••`。

## 四、删除项

- 本机订阅：`mode=subscription`、订阅适配器、电脑配对与授权（`/api/model-devices*`、`npm run device`、`#/devices` 授权页）、设置里的「本机订阅的电脑」。
- 旧接口：`PUT /api/model-config/connections`、`PUT /api/model-config/active`、`POST /api/model-config/test`、`POST /api/model-config/models`。
- 前端：三步添加向导（ProviderStep / SetupStep / ModelStep / ConnectionWizard）、DevicesSection、DeviceAuthDialog、DivisionSection、ConnectionList。
