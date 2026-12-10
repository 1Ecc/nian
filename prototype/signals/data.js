/* 信号页效果图数据：取自你账号 12-10 这一天的真实结果（332 条 / 25 个变化 / 4 张卡 / 6 条预告），配方补齐到能看出效果。由 data.raw.json 生成。 */
window.SIG_RAW = {
"shifts": [
{
"id": "s1",
"kind": "工具",
"title": "Nano Banana 3 分层可控图像编辑全球开放",
"shift": "以前图像模型只能整图生成、改一处毁全图；现在可拆分图层、单元素重着色/擦除、HEX色控与最高8K导出，且免费向普通用户开放",
"who": "设计师、电商美工、普通创作者",
"n": 4,
"fate": "card",
"why": "",
"card": "c1",
"ev": [
{
"src": "Latent Space",
"by": "",
"t": "Google DeepMind 发布 Nano Banana 3，主打分层编辑与精确控制",
"url": "https://latent.space/p/ainews-nano-banana-3-editability-is-all-you-need/",
"at": "12-09 12:07"
},
{
"src": "X",
"by": "@GeminiApp",
"t": "Nano Banana 3 图像编辑功能在 Gemini 免费开放",
"url": "https://x.com/GeminiApp/status/2130728393855398019",
"at": "12-09 18:16"
},
{
"src": "X",
"by": "@GeminiApp",
"t": "Google Gemini 整理 Nano Banana 3 用户创作精选串并开放免费试用",
"url": "https://x.com/GeminiApp/status/2130767693049643369",
"at": "12-09 20:53"
},
{
"src": "X",
"by": "@ArtificialAnlys",
"t": "Google 发布 Nano Banana 3 图像模型",
"url": "https://x.com/ArtificialAnlys/status/2130782301030424605",
"at": "12-09 21:51"
}
],
"recipe": {
"tools": [
{
"n": "Gemini App",
"r": "上传原图、圈选要改的那一层"
},
{
"n": "Nano Banana 3",
"r": "只重绘选中的元素，其余像素不动"
},
{
"n": "HEX 色值",
"r": "把颜色锁成同一套"
}
],
"effort": "两小时",
"cost": "¥0 · 免费额度"
},
"day": "12-10"
},
{
"id": "s2",
"kind": "工具",
"title": "Gemini智能体全球开放并可调用竞品模型",
"shift": "以前企业智能体只能用谷歌模型且限地区，现在全球可用并可按任务自动选OpenAI、Anthropic模型",
"who": "企业AI应用开发者与IT管理者",
"n": 4,
"fate": "card",
"why": "",
"card": "c2",
"ev": [
{
"src": "IT之家·人工智能",
"by": "",
"t": "谷歌企业版 Gemini 智能体全球上线，支持调用 OpenAI、Anthropic 模型",
"url": "https://www.ithome.com/1/039/527.htm",
"at": "12-09 14:08"
},
{
"src": "TechCrunch",
"by": "",
"t": "Google 发布 Workspace 智能助手 Minis，分个人版和团队版",
"url": "https://techcrunch.com/2026/12/09/google-launches-gemini-minis-cute-assistants-like-dots-and-muse-meant-to-help-you-with-work/",
"at": "12-09 14:30"
},
{
"src": "IT之家·人工智能",
"by": "",
"t": "谷歌推出个人 AI 助手 Gemini Minis",
"url": "https://www.ithome.com/1/039/541.htm",
"at": "12-09 15:01"
},
{
"src": "X",
"by": "@Google",
"t": "Google 宣布 Gemini agent 全球开放，覆盖 Workspace 与企业工具",
"url": "https://x.com/Google/status/2130720360748220839",
"at": "12-09 17:44"
}
],
"recipe": {
"tools": [
{
"n": "Gemini agent for business",
"r": "统一入口，接 Workspace"
},
{
"n": "模型路由",
"r": "按任务自动挑 Gemini / Claude / GPT"
}
],
"effort": "企业开通即用",
"cost": "按席位计费"
},
"day": "12-10"
},
{
"id": "s3",
"kind": "能力",
"title": "企业级通用智能体全球上线并可选多模型",
"shift": "以前企业要在多个AI工具间切换、模型绑定单一厂商；现在一个工作智能体接入Gmail/Docs/Slack等，可按任务自动选择Gemini、Claude乃至OpenAI模型",
"who": "企业知识工作者、IT管理员",
"n": 3,
"fate": "card",
"why": "",
"card": "c3",
"ev": [
{
"src": "The Verge",
"by": "",
"t": "Google 全球分阶段推出面向工作的 Gemini agent，并预告可定制 Minis 智能体",
"url": "https://www.theverge.com/tech/1052532/google-gemini-ai-agent-work-minis",
"at": "12-09 14:30"
},
{
"src": "X",
"by": "@sundarpichai",
"t": "Google 宣布 Gemini agent for business 今日起全球推出",
"url": "https://x.com/sundarpichai/status/2130707563381694577",
"at": "12-09 16:54"
},
{
"src": "The Decoder",
"by": "",
"t": "Google 向全球企业开放 Gemini Agent，可选用 Anthropic 模型并推出 Minis AI 协作助手",
"url": "https://the-decoder.com/google-brings-rival-ai-models-into-its-gemini-business-agent-while-launching-minis-as-ai-teammates/",
"at": "12-09 17:59"
}
],
"recipe": {
"tools": [
{
"n": "Gemini agent",
"r": "Web、移动端、命令行同一个智能体"
},
{
"n": "Minis",
"r": "可定制的小助手，分个人版和团队版"
},
{
"n": "Gmail / Docs / Sheets",
"r": "直接读写，不用复制粘贴"
}
],
"effort": "一个周末",
"cost": "约 ¥0 · 试用"
},
"day": "12-10"
},
{
"id": "s4",
"kind": "规则",
"title": "单次查询用电耗水首次可核查披露",
"shift": "以前算力环境成本是黑箱；现在中位数查询用电0.33瓦时、用水0.002毫升，并公布3至7月每查询用电降27%",
"who": "企业采购、ESG评估者",
"n": 2,
"fate": "card",
"why": "",
"card": "c4",
"ev": [
{
"src": "OpenAI 官网动态",
"by": "",
"t": "OpenAI 发布 ChatGPT 与 Codex 单次查询水电消耗研究报告",
"url": "https://openai.com/index/how-much-water-and-electricity-does-ai-use",
"at": "12-09 09:00"
},
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "OpenAI 发布技术报告披露单次 ChatGPT 查询的用电与耗水量",
"url": "https://x.com/rohanpaul_ai/status/2130773828712464472",
"at": "12-09 21:17"
}
],
"recipe": {
"tools": [
{
"n": "OpenAI 能耗报告",
"r": "0.33 瓦时 / 0.002 毫升的出处"
},
{
"n": "谷歌公开数据集",
"r": "可交叉核对的第二来源"
}
],
"effort": "读完一份报告",
"cost": "¥0"
},
"day": "12-10"
},
{
"id": "s5",
"kind": "渠道",
"title": "AI Ultra订阅可直连七款第三方编码Agent",
"shift": "以前用第三方Agent要自配Gemini API密钥，现在AI Ultra订阅自带独立月度额度直接接入",
"who": "编码Agent用户与订阅者",
"n": 6,
"fate": "skipped",
"why": "要AI Ultra订阅，预算为零",
"card": null,
"ev": [
{
"src": "Google Blog",
"by": "",
"t": "Google AI Ultra 订阅者可在 Amp、OpenCode 等第三方编码 Agent 中使用 Gemini 4",
"url": "https://blog.google/innovation-and-ai/technology/developers-tools/google-ai-ultra-eligible-coding-agents/",
"at": "12-09 22:30"
},
{
"src": "X",
"by": "@OfficialLoganK",
"t": "Google AI Ultra 订阅接入第三方工具",
"url": "https://x.com/OfficialLoganK/status/2130793015321215148",
"at": "12-09 22:33"
},
{
"src": "X",
"by": "@_philschmid",
"t": "Google AI Ultra 可试用 Gemini 4 Neon",
"url": "https://x.com/_philschmid/status/2130793413155131898",
"at": "12-09 22:35"
},
{
"src": "X",
"by": "@indigox",
"t": "Google AI Ultra 试点接入七款第三方 Harness",
"url": "https://x.com/indigox/status/2130810992020078683",
"at": "12-09 23:45"
},
{
"src": "X",
"by": "@_philschmid",
"t": "Gemini 4 Neon 运行渠道介绍",
"url": "https://x.com/_philschmid/status/2130824722493722870",
"at": "12-10 00:39"
},
{
"src": "IT之家·人工智能",
"by": "",
"t": "谷歌 AI Ultra 开放 OpenClaw 等第三方智能体接入试点",
"url": "https://www.ithome.com/1/039/883.htm",
"at": "12-10 07:17"
}
],
"recipe": {
"tools": [
{
"n": "Google AI Ultra",
"r": "订阅自带独立月度额度"
},
{
"n": "OpenCode / Amp 等 7 款",
"r": "直接用 Gemini 4，不填 API 密钥"
}
],
"effort": "登录即用",
"cost": "需 Ultra 订阅"
},
"day": "12-10"
},
{
"id": "s6",
"kind": "工具",
"title": "Midjourney V9 边打字边出图并支持4K",
"shift": "以前提示词写完等待出图、改长提示易失真；现在输入时实时预览、thinking mode 自检重生成、4K放大，老用户可免费25张试用",
"who": "插画师、视觉创作者、订阅用户",
"n": 3,
"fate": "skipped",
"why": "还要练画风，不如先把现有产线跑顺",
"card": null,
"ev": [
{
"src": "X",
"by": "@midjourney",
"t": "Midjourney 发布 V9 图像模型，新增 4K 放大、实时预览与 thinking mode",
"url": "https://x.com/midjourney/status/2130759354194518145",
"at": "12-09 20:19"
},
{
"src": "X",
"by": "@midjourney",
"t": "Midjourney 向往期订阅用户发放 25 张免费图片额度以体验 V9 模型",
"url": "https://x.com/midjourney/status/2130785527070949681",
"at": "12-09 22:03"
},
{
"src": "IT之家·人工智能",
"by": "",
"t": "Midjourney V9 图像模型发布：边输入边出图、能思考，还有 4K 放大工具",
"url": "https://www.ithome.com/1/039/679.htm",
"at": "12-10 03:32"
}
],
"recipe": {
"tools": [
{
"n": "Midjourney V9",
"r": "边打字边预览，thinking mode 自检"
},
{
"n": "4K 放大器",
"r": "成图直接放大到 4K"
}
],
"effort": "一个晚上",
"cost": "老用户免费 25 张"
},
"day": "12-10"
},
{
"id": "s7",
"kind": "规则",
"title": "Nvidia承认出口违规罚款或重大",
"shift": "以前出口合规只是风险提示；现在10-Q承认与未具名客户相关的出口违规合理可能，罚款可能达重大程度，风险因素由3项增至11项",
"who": "芯片供应链投资者、合规负责人",
"n": 3,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "TechCrunch",
"by": "",
"t": "英伟达延迟提交10-Q，风险因素增至11项",
"url": "https://techcrunch.com/2026/12/09/nvidia-just-issued-a-slew-of-new-warnings-about-problems-with-its-business/",
"at": "12-10 00:38"
},
{
"src": "X",
"by": "@indigox",
"t": "Nvidia补交10-Q披露SEC、DOJ等多方调查，承认出口违规合理可能，或面临重大罚款",
"url": "https://x.com/indigox/status/2130839729851756794",
"at": "12-10 01:39"
},
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "Nvidia 延迟提交的季报将更新风险因素从 3 项增至 11 项",
"url": "https://x.com/rohanpaul_ai/status/2130860063015465419",
"at": "12-10 03:00"
}
],
"recipe": null,
"day": "12-10"
},
{
"id": "s8",
"kind": "渠道",
"title": "Claude工件商店可发现并一键二创他人工具",
"shift": "以前每个人从零造仪表盘计算器，现在可浏览Explore拿别人工件复制修改",
"who": "Claude账户用户与企业团队",
"n": 3,
"fate": "skipped",
"why": "和已有Artifacts尝试重复，无新增动作",
"card": null,
"ev": [
{
"src": "Claude",
"by": "",
"t": "Anthropic 发布 Claude artifacts 应用商店 Explore",
"url": "https://claude.com/resources/articles/explore-artifacts",
"at": "12-08 16:00"
},
{
"src": "X",
"by": "@howie_serious",
"t": "Claude Artifacts 是 Agent 时代的 App Store",
"url": "https://x.com/howie_serious/status/2130824584043942310",
"at": "12-10 00:39"
},
{
"src": "IT之家·人工智能",
"by": "",
"t": "Anthropic 推出 Explore 页面，可一键二创他人 Claude 工具",
"url": "https://www.ithome.com/1/039/621.htm",
"at": "12-10 01:45"
}
],
"recipe": {
"tools": [
{
"n": "Claude Explore",
"r": "浏览别人公开的工件"
},
{
"n": "一键复制",
"r": "生成私有副本后再改"
}
],
"effort": "十分钟",
"cost": "¥0"
},
"day": "12-10"
},
{
"id": "s9",
"kind": "能力",
"title": "AI 队友多人协作并互相审查",
"shift": "以前一个 AI 助手单打独斗；现在多个 Teammates 同聊天共享上下文、交接任务并互审，Max 与企业版当日开放。",
"who": "Perplexity Max 与企业版用户",
"n": 3,
"fate": "skipped",
"why": "找不到一个你这周就能动手的版本",
"card": null,
"ev": [
{
"src": "X",
"by": "@perplexity_ai",
"t": "Perplexity 为 Teammates 推出多人协作功能",
"url": "https://x.com/perplexity_ai/status/2130710782535249963",
"at": "12-09 17:06"
},
{
"src": "X",
"by": "@AravSrinivas",
"t": "Perplexity 推出 Teammates，可像添加同事一样为 AI 智能体分配角色协作",
"url": "https://x.com/AravSrinivas/status/2130712905083679121",
"at": "12-09 17:15"
},
{
"src": "X",
"by": "@AravSrinivas",
"t": "Perplexity Multiplayer Teammates 向 Max 及企业版用户开放",
"url": "https://x.com/AravSrinivas/status/2130713258982281375",
"at": "12-09 17:16"
}
],
"recipe": {
"tools": [
{
"n": "Perplexity Teammates",
"r": "多个 AI 队友同聊天、分角色"
},
{
"n": "互审",
"r": "一个写、一个挑错"
}
],
"effort": "半小时上手",
"cost": "Max 订阅"
},
"day": "12-10"
},
{
"id": "s10",
"kind": "能力",
"title": "Claude Code 可定时或由告警自动触发",
"shift": "以前跑代码任务要人守着本地机器；现在云端会话可按计划、GitHub事件或POST告警自动克隆仓库排查并回传链接",
"who": "开发者、运维与值班工程师",
"n": 2,
"fate": "skipped",
"why": "要代码仓库场景，你还没这类需求",
"card": null,
"ev": [
{
"src": "X",
"by": "@adocomplete",
"t": "Anthropic 推出 Claude Code 云端定时任务，支持定时、GitHub 事件和 /fire API 触发",
"url": "https://x.com/adocomplete/status/2130721797083664851",
"at": "12-09 17:50"
},
{
"src": "X",
"by": "@adocomplete",
"t": "Advent of Claude 第9天：Claude Code 支持 API 触发任务",
"url": "https://x.com/adocomplete/status/2130721795418554859",
"at": "12-09 17:50"
}
],
"recipe": {
"tools": [
{
"n": "Claude Code 云端会话",
"r": "定时或收到告警时自动开工"
},
{
"n": "GitHub 事件 / POST",
"r": "触发器"
},
{
"n": "回传链接",
"r": "结果发回聊天"
}
],
"effort": "半天",
"cost": "按用量"
},
"day": "12-10"
},
{
"id": "s11",
"kind": "工具",
"title": "自定义模型免GPU训练并一键上线为API",
"shift": "以前要导出权重、自管GPU部署，现在同平台从训练直达生产API按token付费",
"who": "有自研模型的开发者与团队",
"n": 2,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "Fireworks AI",
"by": "",
"t": "Fireworks 推出 Specialized Model Inference 与 Serverless Training API，免 GPU 训练部署模型",
"url": "https://fireworks.ai/blog/no-gpu-train-and-serve-your-own-models/",
"at": "12-08 19:07"
},
{
"src": "Thinking Machines Lab",
"by": "",
"t": "Thinking Machines Lab 推出 Tinker Serving 公测",
"url": "https://thinkingmachines.ai/news/tinker-serving/",
"at": "12-09 07:00"
}
],
"recipe": null,
"day": "12-10"
},
{
"id": "s12",
"kind": "工具",
"title": "购物智能体对话内完成收款",
"shift": "以前智能体只能导购，现在统一API接Stripe、PayPal、Amazon Pay在聊天窗结账",
"who": "电商商家与智能体开发者",
"n": 2,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "AWS Machine Learning Blog",
"by": "",
"t": "AWS AgentCore payments 扩展购物智能体结账能力，上线 Stripe、PayPal 和 Amazon Pay",
"url": "https://aws.amazon.com/blogs/machine-learning/agentcore-payments-now-supports-agentic-commerce-with-stripe-paypal-and-amazon-pay/",
"at": "12-09 17:59"
},
{
"src": "AWS Machine Learning Blog",
"by": "",
"t": "Amazon Bedrock AgentCore payments 正式发布，让购物智能体在对话内完成收款",
"url": "https://aws.amazon.com/blogs/machine-learning/enable-safe-agentic-payments-through-your-agent-with-agentcore-payments/",
"at": "12-09 17:59"
}
],
"recipe": null,
"day": "12-10"
},
{
"id": "s13",
"kind": "渠道",
"title": "ChatGPT接入化验结果并可直接预约就医",
"shift": "以前查指标、找医生要另开多个网站，现在对话内看化验趋势并跳转Zocdoc和实验室预约",
"who": "美国ChatGPT用户",
"n": 2,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "X",
"by": "@ChatGPT",
"t": "ChatGPT 健康功能接入 Labcorp 与 Quest Diagnostics 检测结果",
"url": "https://x.com/ChatGPT/status/2130773889240440918",
"at": "12-09 21:17"
},
{
"src": "X",
"by": "@ChatGPT",
"t": "ChatGPT 面向美国用户推出预约医生与检查的提示词功能",
"url": "https://x.com/ChatGPT/status/2130773891585122470",
"at": "12-09 21:17"
}
],
"recipe": null,
"day": "12-10"
},
{
"id": "s14",
"kind": "渠道",
"title": "团队共享 AI 作品可直接复用再改",
"shift": "以前每人从零写提示词做 artifact；现在可浏览同事共享的作品，点一下生成私有副本再改，无需写代码。",
"who": "使用 Claude 的团队",
"n": 2,
"fate": "skipped",
"why": "和S9重叠，团队场景你暂时没有",
"card": null,
"ev": [
{
"src": "Claude",
"by": "",
"t": "Claude 推出 Explore 页面，可查找并基于同事共享的 Artifacts 再创作",
"url": "https://claude.com/blog/explore-artifacts",
"at": "12-09 00:00"
},
{
"src": "X",
"by": "@indigox",
"t": "Claude 上线 Explore 功能",
"url": "https://x.com/indigox/status/2130783795909742661",
"at": "12-09 21:56"
}
],
"recipe": {
"tools": [
{
"n": "Claude Explore",
"r": ""
}
],
"effort": "",
"cost": ""
},
"day": "12-10"
},
{
"id": "s15",
"kind": "能力",
"title": "用 AI 筛查法规文本批量精简监管",
"shift": "以前审 1800 万字法规靠人工通读；现在用 AI 标记可改项再由机构专家复核，纽约州一次提出 516 项修改。",
"who": "政府监管部门",
"n": 2,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "The Verge",
"by": "",
"t": "纽约州长 Hochul 称借助 AI 推出超 500 项监管改革",
"url": "https://www.theverge.com/ai-artificial-intelligence/1052708/new-york-governor-kathy-hochul-ai-reforms",
"at": "12-09 12:00"
},
{
"src": "IT之家·人工智能",
"by": "",
"t": "纽约州州长霍楚尔宣布借AI推进516项监管改革",
"url": "https://www.ithome.com/1/039/590.htm",
"at": "12-09 23:54"
}
],
"recipe": null,
"day": "12-10"
},
{
"id": "s16",
"kind": "规则",
"title": "ChatGPT 单次查询能耗水耗公开可核",
"shift": "以前 AI 查询的环境代价只能猜；现在官方给出中位数查询 0.33 瓦时、0.002 毫升水、0.15 克二氧化碳当量。",
"who": "企业采购与可持续评估者",
"n": 2,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "X",
"by": "@OpenAI",
"t": "OpenAI 发布 ChatGPT 单次查询能耗与用水量技术报告",
"url": "https://x.com/OpenAI/status/2130769873542205743",
"at": "12-09 21:01"
},
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "OpenAI 公布 ChatGPT 单次查询的水电与碳排放数据",
"url": "https://x.com/rohanpaul_ai/status/2130775175088202143",
"at": "12-09 21:22"
}
],
"recipe": null,
"day": "12-10"
},
{
"id": "s17",
"kind": "作品",
"title": "两模型开源：图像分层编辑与TTS后训练",
"shift": "以往图层拆分与AR/NAR统一TTS需闭源商用方案，现在权重开源可自建",
"who": "图像编辑与语音合成开发者",
"n": 2,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "美团 LongCat",
"by": "",
"t": "美团开源 LongCat-AudioDiT2：统一 AR 与 NAR 扩散 TTS 后训练",
"url": "https://huggingface.co/meituan-longcat/LongCat-AudioDiT2-AR-2.5B",
"at": "12-09 12:11"
},
{
"src": "X",
"by": "@AntLingAGI",
"t": "蚂蚁百灵演示 Ming-Image-0.2-Design-Layer 图层拆分效果并与 Nano Banana 3 对比",
"url": "https://x.com/AntLingAGI/status/2130663761598108089",
"at": "12-09 14:00"
}
],
"recipe": {
"tools": [
{
"n": "Ming-Image-0.2-Design-Layer",
"r": "开源的图层拆分"
},
{
"n": "LongCat-AudioDiT2",
"r": "开源 TTS 后训练"
}
],
"effort": "一到两天自建",
"cost": "¥0 · 自备显卡"
},
"day": "12-10"
},
{
"id": "s18",
"kind": "作品",
"title": "直接以神经网络权重训练基础模型",
"shift": "以前基础模型多从文本数据训练，现在 Theta 尝试直接以神经网络权重为训练对象",
"who": "模型研究与权重生成方向的研究者",
"n": 2,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "GitHub",
"by": "",
"t": "weightspacelabs/theta",
"url": "https://github.com/weightspacelabs/theta",
"at": "12-08 11:59"
},
{
"src": "Hacker News",
"by": "",
"t": "Theta – A foundation model trained on neural network weights directly",
"url": "https://weightspacelabs.ai/theta/",
"at": "12-09 14:59"
}
],
"recipe": {
"tools": [
{
"n": "Theta",
"r": ""
}
],
"effort": "",
"cost": ""
},
"day": "12-10"
},
{
"id": "s19",
"kind": "工具",
"title": "开源安全审计技能盲测找到七成漏洞",
"shift": "以前代码安全审计依赖专用安全模型或人工，贵且慢；现在代码harness编排、普通模型即可跑，10个已知漏洞找到7个，单次约15至100美元且两次一致率约90%",
"who": "开发团队、安全工程师",
"n": 1,
"fate": "skipped",
"why": "收费且偏安全领域，副业用不上",
"card": null,
"ev": [
{
"src": "Cloudflare AI 博客",
"by": "",
"t": "Cloudflare 开源新版 security-audit-skill：10 个已知漏洞盲测找到 7 个",
"url": "https://blog.cloudflare.com/new-security-audit-skill/",
"at": "12-09 20:27"
}
],
"recipe": {
"tools": [
{
"n": "security-audit-skill",
"r": "开源的审计编排"
},
{
"n": "普通大模型",
"r": "不用专门的安全模型"
}
],
"effort": "每次 1 小时",
"cost": "约 $15–100 / 次"
},
"day": "12-10"
},
{
"id": "s20",
"kind": "能力",
"title": "Claude 可编辑电子表格并逐步可撤销",
"shift": "以前AI只能给表格建议、公式不可追溯；现在公式留在单元格、改动高亮可单独撤销，支持250+函数与Excel/CSV/Sheets导入",
"who": "财务、运营、数据分析人员",
"n": 1,
"fate": "skipped",
"why": "和视频内容、产品方向都不搭",
"card": null,
"ev": [
{
"src": "X",
"by": "@adocomplete",
"t": "Anthropic 推出 Claude 电子表格编辑 Beta 功能，支持 250+ 函数",
"url": "https://x.com/adocomplete/status/2130825320840434089",
"at": "12-10 00:41"
}
],
"recipe": {
"tools": [
{
"n": "Claude 电子表格编辑 Beta",
"r": ""
}
],
"effort": "",
"cost": ""
},
"day": "12-10"
},
{
"id": "s21",
"kind": "工具",
"title": "单请求合成带声视频且跨镜头一致",
"shift": "以前参考图生视频需分镜拼接且人物漂移；现在一次请求组合图片、视频片段和音频生成带声音视频，保持角色与产品一致",
"who": "短视频创作者、广告制作方",
"n": 1,
"fate": "skipped",
"why": "依据只有1条，且免费额度不明，难验证",
"card": null,
"ev": [
{
"src": "Black Forest Labs",
"by": "",
"t": "Black Forest Labs 发布 FLUX 3.1 Video 参考图生视频模型",
"url": "https://bfl.ai/blog/flux-3-1-video",
"at": "12-08 16:00"
}
],
"recipe": {
"tools": [
{
"n": "FLUX 3.1 Video",
"r": "一次请求合图、片段和音频"
},
{
"n": "参考图",
"r": "锁住角色和产品外观"
}
],
"effort": "一个下午",
"cost": "免费额度不明"
},
"day": "12-10"
},
{
"id": "s22",
"kind": "能力",
"title": "智能体不再等提问，可由定时和告警唤醒",
"shift": "以前智能体只在对话里被动应答；现在可由CRON定时、42种webhook、轮询唤醒，并把结果发回Discord/Slack/Telegram等",
"who": "自动化开发者、团队运营",
"n": 1,
"fate": "skipped",
"why": "偏运维自动化，离视频和产品方向较远",
"card": null,
"ev": [
{
"src": "Hugging Face 社区博客",
"by": "",
"t": "IBM 讲解 CUGA 智能体如何主动唤醒并在 Discord 汇报结果",
"url": "https://huggingface.co/blog/ibm-research/cuga-agents-that-wake-up",
"at": "12-09 17:04"
}
],
"recipe": null,
"day": "12-10"
},
{
"id": "s23",
"kind": "工具",
"title": "托管智能体平台内置记忆与定时调度",
"shift": "以前自建持久化智能体要自己搭记忆、调度和认证；现在打包Deep Agents与Agent Server，自然语言原型化后可导出Python/TS代码",
"who": "AI应用开发者",
"n": 1,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "LangChain",
"by": "",
"t": "LangChain 推出 LangSmith Managed Agents，用于构建持久化智能体",
"url": "https://www.langchain.com/blog/langsmith-managed-agents",
"at": "12-10 04:45"
}
],
"recipe": {
"tools": [
{
"n": "LangSmith Managed Agents",
"r": "托管记忆和定时"
},
{
"n": "Studio",
"r": "自然语言搭原型，导出 Python / TS"
}
],
"effort": "一天",
"cost": "按用量"
},
"day": "12-10"
},
{
"id": "s24",
"kind": "工具",
"title": "在原客户端内调度多个AI智能体协同",
"shift": "以前跨Claude、GPT、Gemini要反复切窗口复制粘贴；现在在原客户端里直接调用其他Agent协同，MIT协议开源",
"who": "多模型重度用户、开发者",
"n": 1,
"fate": "skipped",
"why": "偏多模型重度用户，当前用不到",
"card": null,
"ev": [
{
"src": "X",
"by": "@Khazix0918",
"t": "卡兹克开源 Agent Cast Skill，让 Claude、GPT 和 Gemini 在原客户端内协同",
"url": "https://x.com/Khazix0918/status/2130869392066126206",
"at": "12-10 03:37"
}
],
"recipe": {
"tools": [
{
"n": "Agent Cast Skill",
"r": "在原客户端里叫别的 Agent"
},
{
"n": "MIT 开源",
"r": "可自己改"
}
],
"effort": "半小时",
"cost": "¥0"
},
"day": "12-10"
},
{
"id": "s25",
"kind": "作品",
"title": "Gemini 4 智能体机器校验证明开放猜想",
"shift": "以前开放数学猜想靠人多年攻坚；现在AI智能体给出17.8亿行Lean机器校验证明，解决开放21年的问题及一族猜想",
"who": "数学研究者、形式化验证团队",
"n": 1,
"fate": "skipped",
"why": "今天排在第 6 名之后，没轮上",
"card": null,
"ev": [
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "Gemini 4 智能体证明开放数学猜想",
"url": "https://x.com/rohanpaul_ai/status/2130803324287062311",
"at": "12-09 23:14"
}
],
"recipe": {
"tools": [
{
"n": "Gemini 4 智能体",
"r": ""
},
{
"n": "Lean",
"r": ""
}
],
"effort": "",
"cost": ""
},
"day": "12-10"
}
],
"cards": [
{
"id": "c1",
"shift": "s1",
"slot": "main",
"goal": "副业 · 内容",
"title": "用分层编辑重做你频道的封面",
"hook": "Nano Banana 3 今天起在 Gemini 免费开放，能选中画面里的单个元素重新着色、缩放或擦除，其余部分保持不变，支持精确 HEX 色值和最高 8K 导出。",
"cost": "两小时，¥0",
"suggest": "try",
"suggestWhy": "封面统一是最省力的一次性改动，免费且当场能出图。",
"yours": "打开 Gemini，把最近三条视频的封面截图传进去，用分层编辑只改标题色块，统一成同一个 HEX，导出 8K 存成一个可复用的封面模板。",
"cheaper": "只用一小时：只改一条封面的主色，其余不动。"
},
{
"id": "c2",
"shift": "s2",
"slot": "main",
"goal": "本职 · AI 产品方向",
"title": "把多模型自动选型讲成一页提案",
"hook": "谷歌企业版 Gemini 智能体今天全球上线，除自家模型外还能调用 OpenAI 和 Anthropic 的 Claude 模型，并可按任务自动选择模型；OpenAI 模型下周起以预览形式提供。",
"cost": "三个晚上，约 ¥0",
"suggest": "try",
"suggestWhy": "厂商开始把“不绑定模型”当卖点，这套说法能直接搬进你的提案。",
"yours": "写一页纸：左列是智能体的入口、路由、执行三层，每层配一句今天的事实来源；右列把它换成联想多品牌设备的场景，同样写三层。写完找一位同事听 10 分钟。",
"cheaper": "只花 40 分钟：先把“按任务自动选模型”这一条类比写成三行，发给一个同事看反应。"
},
{
"id": "c3",
"shift": "s3",
"slot": "main",
"goal": "本职 · AI 产品方向",
"title": "在三个入口上跑通同一件事",
"hook": "谷歌的工作型智能体今天起全球分阶段推出，能在 Web、移动端、命令行和 Workspace 里调用，已接入 Gmail、Docs、Sheets 等应用，并可按任务在 Gemini、Claude 等模型间路由。",
"cost": "一个周末，约 ¥0",
"suggest": "try",
"suggestWhy": "多入口切换会丢什么，是你最能在内部讲清楚的一手观察。",
"yours": "不用等企业账号：拿你手上的 Claude Code，在命令行里整理一份设备规格表并存成文件，再换到网页端接着改同一件事，把“换入口时丢掉的上下文”逐条记下来。",
"cheaper": "只花 30 分钟：不比两个入口，只把公布的入口清单和你熟悉的设备入口列在同一张表上。"
},
{
"id": "c4",
"shift": "s4",
"slot": "wild",
"goal": "副业 · 内容",
"title": "用一次查询的电耗做条对比短片",
"hook": "OpenAI 发布报告：ChatGPT 和 Codex 的一次典型查询用电 0.33 瓦时、数据中心用水 0.002 毫升；3 到 7 月平均每次查询用电降了 27%、用水降了 49%。",
"cost": "一个下午，¥0",
"suggest": "try",
"suggestWhy": "一个具体到小数点的数字，比任何观点都好开场。",
"yours": "把 0.33 瓦时和 0.002 毫升换算成一个日常对照物（一次搜索、一次充电、一杯水），做一条 30 秒视频，全片只讲一个数字和一个对比。",
"cheaper": "先做一条 15 秒、只有一个数字和一个对照的版本。"
}
],
"emerging": [
{
"id": "e1",
"kind": "能力",
"title": "本地大模型可替代云端编码助手",
"shift": "以前编码助手依赖云端付费模型，现在Qwen4 35B A3B本地部署在规划阶段已能匹敌甚至更快",
"missing": "需补一条可核实的完整任务对比结果（同一任务端到端成败、总耗时与内存占用）",
"days": 1,
"clues": [
{
"t": "Qwen4 35B A3B 本地实测能否替代 Copilot 云端模型",
"url": "https://blog.klabbet.com/2026/12/07/local-llm-development-is-here/"
}
]
},
{
"id": "e2",
"kind": "能力",
"title": "单提示词直出45秒多镜头视频",
"shift": "以前需把多个8秒片段拼接成故事线，现在一次提示词可生成多镜头、同故事线的45秒长视频",
"missing": "需一段公开可复现的完整45秒成片及多人独立评测，验证镜头连贯性",
"days": 1,
"clues": [
{
"t": "HappyWan 展示一次生成 45 秒电影感多镜头视频",
"url": "https://x.com/HappyWanAI/status/2130203838049362236"
}
]
},
{
"id": "e3",
"kind": "作品",
"title": "用Codex协同处置严重漏洞",
"shift": "以前漏洞处置靠人工分析排查，现在Codex配合Daybreak模型可协同完成漏洞处置",
"missing": "需公布处置的漏洞数量、发现到修复时长等可核实数据",
"days": 1,
"clues": [
{
"t": "OpenAI 用 Codex 协同处置 .NET 漏洞 NemesIIS",
"url": "https://openai.com/index/vulnerability-response-with-ai"
}
]
},
{
"id": "e4",
"kind": "规则",
"title": "Gemini App筹备对话内广告变现",
"shift": "以前Gemini App无广告，现在招工程总监开发从多轮对话捕捉购买意向并匹配广告，要求付费内容可辨",
"missing": "需谷歌官方确认广告上线范围与形态，招聘信息本身尚不构成落地",
"days": 1,
"clues": [
{
"t": "谷歌招聘信息显示 Gemini App 正筹备接入对话广告",
"url": "https://www.ithome.com/1/038/408.htm"
}
]
},
{
"id": "e5",
"kind": "工具",
"title": "智能体从云端延伸到本地设备",
"shift": "以前Agent推理集中在云端，现在Perplexity Computer把Agent扩展到本地设备并运行NVIDIA Nemotron开源模型",
"missing": "需公布本地运行的具体硬件要求、可用时间与实测性能",
"days": 1,
"clues": [
{
"t": "NVIDIA 携手 Perplexity Computer，用 NVIDIA 加速计算提升企业生产力",
"url": "https://blogs.nvidia.com/blog/perplexity-computer-accelerated-computing-productivity/"
}
]
},
{
"id": "e6",
"kind": "渠道",
"title": "AI点餐平台获融资加速落地",
"shift": "以前AI原生点餐多为概念，现在Bites获600万美元种子轮由GV领投，进入商业化推进",
"missing": "需披露合作餐厅数量与订单转化数据，验证模式跑通",
"days": 1,
"clues": [
{
"t": "Grubhub 联合创始人参与的 AI 点餐初创 Bites 完成 600 万美元种子轮融资",
"url": "https://techcrunch.com/2026/12/08/grubhub-co-founders-ai-native-food-ordering-startup-bites-raises-6-million/"
}
]
}
],
"items": [
{
"src": "IT之家·人工智能",
"by": "",
"t": "谷歌 AI Ultra 开放 OpenClaw 等第三方智能体接入试点",
"sum": "谷歌为 Google AI Ultra 订阅用户开放官方渠道，可在 OpenClaw、Amp、OpenCode 等 7 款第三方智能体工具中直接调用 Gemini 4 系列模型，无需配置 Gemini API 密钥。",
"url": "https://www.ithome.com/1/039/883.htm",
"at": "12-10 07:17",
"fate": "shift",
"why": "",
"shift": "s5"
},
{
"src": "IT之家·人工智能",
"by": "",
"t": "美泰：安全仍是首要任务，目前无在售或在研 AI 儿童玩具",
"sum": "美泰向 NBC 新闻提供声明称，儿童安全是其首要任务，目前没有在售或在研的 AI 儿童玩具。该公司此前曾计划在 2025 年内推出 AI 赋能玩具产品，但并未如期兑现，目前仅在企业内部使用人工智能改进运营效率。美国各州正逐步收紧对 AI 儿童玩具的管制，沃尔玛仅允许获得多方认证的儿童玩具销售，梅西百货也已从网站移除 AI 玩具。",
"url": "https://www.ithome.com/1/039/876.htm",
"at": "12-10 07:10",
"fate": "weak",
"why": "今天排在第 220 条之后，没轮上细看"
},
{
"src": "Hacker News",
"by": "",
"t": "A bill to provide for federal oversight of frontier AI [pdf]",
"sum": "HN 357 分，257 条评论。",
"url": "https://sarajacobs.house.gov/imo/media/doc/safe_ai_act.pdf",
"at": "12-10 04:24",
"fate": "offtopic",
"why": "与个人行动无关的HN/政策新闻"
},
{
"src": "你丢的",
"by": "",
"t": "Qwen4 35B A3B 本地实测：能不能替掉 Copilot 云端模型",
"sum": "一篇本地编码实测：35B A3B 在规划阶段已能匹敌云端模型，速度更快；但缺端到端任务对比。你 12-09 晚上丢进来的。",
"url": "https://blog.klabbet.com/2026/12/07/local-llm-development-is-here/",
"at": "12-09 22:10",
"fate": "weak",
"why": "只有这一条在说，先放进预告观察",
"drop": true
},
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "Nvidia 延迟提交的季报将更新风险因素从 3 项增至 11 项",
"sum": "Nvidia 延迟提交的季度文件将更新风险因素从 3 项增至 11 项。其中一项涉及 neocloud GPU 租赁伙伴，Nvidia 已承诺买下其无法外售的产能，该承诺与 11 月披露的最高 1180 亿美元担保并列，其中 1050 亿美元覆盖俄亥俄州一个与 OpenAI 关联园区的租约，Nvidia 称至今未付款。",
"url": "https://x.com/rohanpaul_ai/status/2130860063015465419",
"at": "12-10 03:00",
"fate": "shift",
"why": "",
"shift": "s7"
},
{
"src": "TechCrunch",
"by": "",
"t": "Nothing CEO Carl Pei 谈 AI 可穿戴：Ear (note) 与公司 AI 转型",
"sum": "Nothing CEO Carl Pei 接受 TechCrunch 采访，介绍 199 美元的 Ear (note) 录音耳机，并称公司已推出 Essential 应用和 MCP server，本月还与 Granola 达成合作。他表示 Nothing 在智能手机和音频业务上接近稳定与盈利，但公司 AI 采用速度仍不够快，正以旧金山小团队试点 AI 原生工作流。",
"url": "https://techcrunch.com/2026/12/09/nothing-plans-to-be-more-than-a-challenger-in-ai-wearables-says-carl-pei/",
"at": "12-10 02:00",
"fate": "offtopic",
"why": "宏观商业、股价与融资传闻"
},
{
"src": "IT之家·人工智能",
"by": "",
"t": "Anthropic 推出 Explore 页面，可一键二创他人 Claude 工具",
"sum": "Anthropic 推出 Explore 页面，用户可发现他人借助 Claude 创作的工具，点击“Make your own”生成私有副本并按需调整。团队版和企业版客户拥有专属页面，管理员可置顶常用工具；公开页面无需登录即可浏览，二创则需 Claude 账户。该功能仍处测试阶段，已在网页端和桌面端上线，公开页面暂未向欧盟和英国开放。",
"url": "https://www.ithome.com/1/039/621.htm",
"at": "12-10 01:45",
"fate": "shift",
"why": "",
"shift": "s8"
},
{
"src": "X",
"by": "@Google",
"t": "在第三方 Agent 中使用 Gemini 的步骤",
"sum": "在第三方 Agent 中使用 Gemini 编程的三个步骤： 1. 在符合条件的应用中关联 Google AI Ultra 套餐 2. 选择模型 3. 开始构建 每月额度不会占用你在 @GeminiApp、@Antigravity 或 @GoogleAIStudio 中的限额。",
"url": "https://x.com/Google/status/2130825740744868242",
"at": "12-10 00:43",
"fate": "weak",
"why": "今天排在第 220 条之后，没轮上细看"
},
{
"src": "X",
"by": "@howie_serious",
"t": "Claude Artifacts 是 Agent 时代的 App Store",
"sum": "作者认为 Claude Artifacts 的本质是 Agent 时代的新型 App，新上线的分享分发页面就是新范式的 App Store。Claude App 可安装为本地桌面应用，能连接 MCP 和 API、运行本地脚本、调用 agy 与 Claude Code 等 CLI、使用 Claude 的 AI 能力、调用 Mac 系统权限，并以 Claude 托管的 database 作为后端存储。",
"url": "https://x.com/howie_serious/status/2130824584043942310",
"at": "12-10 00:39",
"fate": "shift",
"why": "",
"shift": "s8"
},
{
"src": "TechCrunch",
"by": "",
"t": "英伟达延迟提交10-Q，风险因素增至11项",
"sum": "英伟达向美国证券交易委员会提交延迟的季度10-Q报告，风险因素从上季度的3项增至11项，部分措辞从潜在问题转为承认现存问题。报告披露财务内控不可再依赖、出口合规罚款可能重大、1180亿美元担保、H200对华业务计提4亿美元亏损、非上市证券约18亿美元减值，并首次警告129.3亿美元收购Hugging Face的交易可能受反开源游说影响。",
"url": "https://techcrunch.com/2026/12/09/nvidia-just-issued-a-slew-of-new-warnings-about-problems-with-its-business/",
"at": "12-10 00:38",
"fate": "shift",
"why": "",
"shift": "s7"
},
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "AISI 测试：Kimi K3.1 Pro 网络入侵能力追平 Claude Mythos 5",
"sum": "英国 AI 安全研究所（AISI）的模拟测试显示，月之暗面开放权重模型 Kimi K3.1 Pro 在 10 次运行中有 3 次完成全部 23 步企业网络入侵，Anthropic 的 Claude Mythos 5 为 2 次。",
"url": "https://x.com/rohanpaul_ai/status/2130822302120190244",
"at": "12-10 00:30",
"fate": "offtopic",
"why": "和个人能做的事关系不大"
},
{
"src": "Tripo（官方 X）",
"by": "",
"t": "Tripo Studio MCP 工作流开放",
"sum": "制作这个苹果所用的同一套 MCP 工作流现已向所有人开放。 可在此试用 Tripo Studio MCP → https://studio.tripo3d.ai/mcp",
"url": "https://x.com/tripoai/status/2130813329413419156",
"at": "12-09 23:54",
"fate": "weak",
"why": "今天排在第 220 条之后，没轮上细看"
},
{
"src": "X",
"by": "@indigox",
"t": "Google AI Ultra 试点接入七款第三方 Harness",
"sum": "Google 宣布面向 AI Ultra 订阅用户启动 30 天试点，可在 opencode、AmpCode、NousResearch Hermes、Vercel fx 等七款第三方 Harness 中使用 Gemini 4 Neon、Carbon、Hydrogen 和 3.5 Flash-Lite。",
"url": "https://x.com/indigox/status/2130810992020078683",
"at": "12-09 23:45",
"fate": "shift",
"why": "",
"shift": "s5"
},
{
"src": "MarkTechPost",
"by": "",
"t": "Cohere 发布 Transcribe 2.0 与 450M Nano 语音识别模型",
"sum": "Cohere 发布 2B 参数开源语音识别模型 Transcribe 2.0，并同步推出 450M 参数的 Nano 版本，两者均采用 Apache 2.0 许可、覆盖 14 种语言。",
"url": "https://www.marktechpost.com/2026/12/09/cohere-transcribe-2-0-open-speech-recognition-model/",
"at": "12-09 23:43",
"fate": "offtopic",
"why": "模型发布与榜单，未构成可操作的新能力入口"
},
{
"src": "X",
"by": "@openclaw",
"t": "OpenClaw 启动 Gemini 4 Neon 试点",
"sum": "这项为期 30 天的初步试点开放 Gemini 4 Neon 等模型，使用独立的合并月度额度，不会占用你的 Gemini app、AI Studio 或 Antigravity 限额。",
"url": "https://x.com/openclaw/status/2130793314727399711",
"at": "12-09 22:34",
"fate": "weak",
"why": "来源打分 43，没过 45 分线"
},
{
"src": "英伟达证券申报",
"by": "",
"t": "英伟达申报披露黄仁勋年度基本薪资降至1美元",
"sum": "英伟达12月9日提交的申报披露，黄仁勋复任首席执行官后，年度基本薪资降至1美元，直至2028财年末不参加现金激励计划，也不会在预计于2027年3月进行的2028财年高管薪酬流程中获得新股权奖励。四位高管各获目标价值1,500万美元的限制性股票单位。Colette Kress因代理首席执行官另获25万美元现金津贴及目标价值2,000万美元的限制性股票单位。",
"url": "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000100/nvda-20261207.htm",
"at": "12-09 21:39",
"fate": "offtopic",
"why": "诉讼、人事与资本市场个案，与个人行动无关"
},
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "OpenAI 公布 ChatGPT 单次查询的水电与碳排放数据",
"sum": "OpenAI 公布了典型 ChatGPT 查询的能耗数据：2026 年 7 月，中位数查询耗电 0.33 瓦时、数据中心现场用水 0.002 毫升，美国电网下排放 0.15 克二氧化碳当量；平均查询耗电 2.9 瓦时，约为中位数的 9 倍。作者补充对比，美国人日均家庭用水约 310 升，相当于 1.55 亿次中位数 ChatGPT 查询的数据中心用水。3 月至 7 月间，平均每查询耗电下降 27%、现场用水下降 49%，主要来自软件改进",
"url": "https://x.com/rohanpaul_ai/status/2130775175088202143",
"at": "12-09 21:22",
"fate": "shift",
"why": "",
"shift": "s16"
},
{
"src": "Ars Technica",
"by": "",
"t": "美国首次起诉英伟达芯片走私案，解封短信显示 Alice Huang 疑似充当中间人",
"sum": "美国司法部首次起诉三名男子，指控他们通过空壳公司和假服务器将约 25 亿美元的 Supermicro 服务器（含 Nvidia B200 和 H200 GPU）未经许可走私到中国，供 Megaspeed 等买家使用。解封短信显示，Alice Huang 疑似在交易中充当中间人，加快交付流程，但她未被列为被告。",
"url": "https://arstechnica.com/tech-policy/2026/12/unsealed-texts-show-alice-huangs-alleged-role-in-smuggling-nvidia-chips-to-china/",
"at": "12-09 21:15",
"fate": "offtopic",
"why": "和个人能做的事关系不大"
},
{
"src": "Hacker News",
"by": "",
"t": "Backblaze customer found a tracking pixel that sent user file names to LinkedIn",
"sum": "HN 292 分，66 条评论。",
"url": "https://arstechnica.com/information-technology/2026/12/backblaze-customer-found-a-tracking-pixel-that-sent-user-file-names-to-linkedin/",
"at": "12-09 21:12",
"fate": "offtopic",
"why": "与个人行动无关的HN/政策新闻"
},
{
"src": "Hacker News",
"by": "",
"t": ".NET Framework flaw lets unauthenticated attackers run code",
"sum": "HN 261 分，102 条评论。",
"url": "https://radar.cloudflare.com/zero-wire/dotnet-framework-aspnet-iis-rce",
"at": "12-09 21:03",
"fate": "offtopic",
"why": "与个人行动无关的HN/政策新闻"
},
{
"src": "X",
"by": "@GeminiApp",
"t": "Google Gemini 整理 Nano Banana 3 用户创作精选串并开放免费试用",
"sum": "Google Gemini 发布 running thread，汇总其看中的 Nano Banana 3 用户创作图像。Nano Banana 3 现可在 Gemini 中免费使用，作者邀请用户在图像中 @ 官方账号分享作品。",
"url": "https://x.com/GeminiApp/status/2130767693049643369",
"at": "12-09 20:53",
"fate": "shift",
"why": "",
"shift": "s1"
},
{
"src": "X",
"by": "@ClaudeDevs",
"t": "Claude Managed Agents 异步工具公测",
"sum": "Claude Managed Agents 的异步工具已进入公开测试。 创建会话时启用 `async_tools`，智能体就能在内置工具、MCP 和自定义工具运行的同时回复你的消息。 文档：https://platform.claude.com/docs/en/managed-agents/async-tools",
"url": "https://x.com/ClaudeDevs/status/2130763926438822031",
"at": "12-09 20:38",
"fate": "weak",
"why": "今天排在第 220 条之后，没轮上细看"
},
{
"src": "Cloudflare AI 博客",
"by": "",
"t": "Cloudflare 开源新版 security-audit-skill：10 个已知漏洞盲测找到 7 个",
"sum": "Cloudflare 开源新版 security-audit-skill，把审计编排从提示词改为代码 harness，无需专用安全模型即可运行。盲测 10 个自家已修复漏洞找到 7 个，每次全量审计成本约 $15 到 $100，同代码两次运行一致率约 90%，高于所测开源工具的约 50%。",
"url": "https://blog.cloudflare.com/new-security-audit-skill/",
"at": "12-09 20:27",
"fate": "shift",
"why": "",
"shift": "s19"
},
{
"src": "X",
"by": "@build",
"t": "Cursor：智能体主导请求耗时更长",
"sum": "自主工作正在扩展：智能体主导的请求超过 30 分钟的可能性几乎是人类主导请求的两倍（2.7% vs. 1.4%），而云端智能体达到 100+ 次工具调用的可能性是有人参与请求的 3.0 倍。",
"url": "https://x.com/build/status/2130758574171398562",
"at": "12-09 20:16",
"fate": "weak",
"why": "来源打分 42，没过 45 分线"
},
{
"src": "X",
"by": "",
"t": "Thinking Machines 推出 Tinker Serving 公测，支持生产级推理服务",
"sum": "Tinker 推出 Tinker Serving 公测，用户可直接在 Tinker 上对自己训练的 checkpoint 运行生产级推理。Mira Murati 表示已有客户用 Tinker 训练出可投产的 SOTA 模型，现在这些模型可直接从 Tinker 以生产规模提供推理服务。详情见 https://thinkingmachines.ai/news/tinker-serving/",
"url": "https://x.com/miramurati/status/2130752483853222338",
"at": "12-09 19:52",
"fate": "dup",
"why": "和《Thinking Machines Lab 推出 Tink…》讲的是同一件事"
},
{
"src": "X",
"by": "@rohanpaul_ai",
"t": "Google DeepMind 联合创始人 Shane Legg 将 2028 年前实现 minimal AGI 的概率上调至 70%",
"sum": "Google DeepMind 联合创始人 Shane Legg 在 X 上表示，他将 2028 年前出现 minimal AGI 的概率上调至 70%，此前自 2009 年以来他公开维持 50% 的估计。按他的定义，minimal AGI 指能处理人们日常认知任务的 AI 智能体，full AGI 还要能做出新科学理论等成就。",
"url": "https://x.com/rohanpaul_ai/status/2130752244643766606",
"at": "12-09 19:51",
"fate": "weak",
"why": "今天排在第 220 条之后，没轮上细看"
},
{
"src": "X",
"by": "@janleike",
"t": "SB 27 减缓 RSI 的两大机制",
"sum": "SB 27 有两个减缓 RSI 的主要机制：限制 AI 研发所用的算力（实验室最多只能使用其总算力的 X%），以及部署延迟（新模型训练完成后，需要等待多久才能用于 AI 研发）。",
"url": "https://x.com/janleike/status/2130744963730411819",
"at": "12-09 19:22",
"fate": "weak",
"why": "来源打分 43，没过 45 分线"
},
{
"src": "X",
"by": "@AravSrinivas",
"t": "Perplexity 推出 Teammates，可像添加同事一样为 AI 智能体分配角色协作",
"sum": "Perplexity CEO Aravind Srinivas 介绍 Perplexity Teammates 功能，用户可像在现有 SaaS 应用中添加成员一样创建 AI 智能体队友，为其设定精确的角色和指令。这些 Teammates 之间可协同分工，并通过持续更新的文档来推进工作。",
"url": "https://x.com/AravSrinivas/status/2130712905083679121",
"at": "12-09 17:15",
"fate": "shift",
"why": "",
"shift": "s9"
},
{
"src": "X",
"by": "@AravSrinivas",
"t": "Perplexity 推出多人协作智能体 Teammates",
"sum": "在一个智能体未来中，多人和多个 AI 能够异步协作的工作空间会是什么样子？我们问了自己这个问题，并为自己打造了解决方案：Multiplayer Teammates。一个共享频道，人类和智能体在其中共享上下文、分配角色并完成工作。https://x.com/perplexity_ai/status/2130710782535249963/video/1",
"url": "https://x.com/AravSrinivas/status/2130712408322896268",
"at": "12-09 17:13",
"fate": "dup",
"why": "和《Perplexity 为 Teammates 推出多人协作…》讲的是同一件事"
},
{
"src": "Hacker News",
"by": "",
"t": "Anthropic tries to block Claude from being used to crack security systems",
"sum": "HN 230 分，199 条评论。",
"url": "https://www.bbc.com/news/articles/cmg46px4gee7o",
"at": "12-09 17:06",
"fate": "dup",
"why": "和《Anthropic 加强 Claude 网络安全防线，防止…》说的是同一件事"
},
{
"src": "X",
"by": "@GoogleDeepMind",
"t": "Gemini API 和 Flow 中的 Nano Banana 3 支持 SVG 分层矢量输出",
"sum": "Google DeepMind 介绍 Gemini API 和 Flow 中的 Nano Banana 3 新增 SVG 输出，返回分层矢量文件而非平面图像。可在原位改写文字、让标签贴合曲面，物体移动时光照和阴影会随之变化，教程见 https://goo.gle/4jsjexo。",
"url": "https://x.com/GoogleDeepMind/status/2130701692882534741",
"at": "12-09 16:30",
"fate": "offtopic",
"why": "模型发布与榜单，未构成可操作的新能力入口"
},
{
"src": "Sierra",
"by": "",
"t": "Sierra 与 Harvey 发布联合报告：全栈 AI 如何构建和评估智能体产品",
"sum": "Sierra 与 Harvey 发布联合报告 Full-Stack AI: Building and Evaluating Agentic Products，提出让 AI 可靠需改进模型、工具、信息与评估等每一层。",
"url": "https://sierra.ai/blog/full-stack-ai",
"at": "12-09 16:00",
"fate": "offtopic",
"why": "和个人能做的事关系不大"
},
{
"src": "Qwen 官方博客",
"by": "",
"t": "Qwen 发布 Qwen-SVG：用纯代码统一视觉、语言与音频生成",
"sum": "Qwen 团队发布 Qwen-SVG，用一份 SVG 代码统一生成图像、视频、文字与音频：CodeImage 用 <path> 与 <linearGradient> 画图。",
"url": "https://qwen.ai/blog?id=qwen-svg",
"at": "12-09 16:00",
"fate": "dup",
"why": "和《Qwen 发布 Qwen-SVG：用纯代码统一生成视觉、语…》讲的是同一件事"
},
{
"src": "Hacker News",
"by": "",
"t": "Anthropic 诉讼答辩证实 Amodei 曾批准从 LibGen 下载约 500 万册图书用于训练",
"sum": "在加州北区地方法院审理的 Concord Music Group 诉 Anthropic 案中，Amodei 与联合创始人 Benjamin Mann 在 11 月答辩中证实，Amodei 曾于 2021 年 6 月批准从 LibGen 下载约 500 万册图书。",
"url": "https://twitter.com/i/trending/2130681329087906197",
"at": "12-09 15:09",
"fate": "offtopic",
"why": "诉讼、人事与资本市场个案，与个人行动无关"
},
{
"src": "TechCrunch",
"by": "",
"t": "Google 发布 Workspace 智能助手 Minis，分个人版和团队版",
"sum": "Google 周三宣布更新企业版 Gemini，推出可与用户协作的子智能体 Minis，风格类似 Meta 的 Muse 和 OpenAI 的 Dots。Minis 以用户既有凭据运行，拥有独立的邮箱和 Google Drive 账户，可在 Workspace 各应用中通过提示词委派任务，分个人版和团队版。",
"url": "https://techcrunch.com/2026/12/09/google-launches-gemini-minis-cute-assistants-like-dots-and-muse-meant-to-help-you-with-work/",
"at": "12-09 14:30",
"fate": "shift",
"why": "",
"shift": "s2"
},
{
"src": "GitHub",
"by": "",
"t": "tiann/iDroid",
"sum": "Open an app. You're in iOS. · 3429 星 · C++ · 创建于 2026-12-09",
"url": "https://github.com/tiann/iDroid",
"at": "12-09 12:52",
"fate": "dup",
"why": "和《Run iOS 27 as an App on Andro…》说的是同一件事"
},
{
"src": "Latent Space",
"by": "",
"t": "Google DeepMind 发布 Nano Banana 3，主打分层编辑与精确控制",
"sum": "Google DeepMind 发布图像模型 Nano Banana 3，定位为编辑与精确控制模型，支持物体隔离、场景分层、透明背景、精确 HEX 颜色控制和最高 8K 导出，当天覆盖 Gemini 应用、Search、Adobe、Figma 等产品。",
"url": "https://latent.space/p/ainews-nano-banana-3-editability-is-all-you-need/",
"at": "12-09 12:07",
"fate": "shift",
"why": "",
"shift": "s1"
},
{
"src": "MarkTechPost",
"by": "",
"t": "Google DeepMind 发布 Gemini 4 Live 与 Live Translate，语音首响延迟 0.39 秒",
"sum": "Google DeepMind 发布实时语音模型 Gemini 4 Live 和语音翻译模型 Gemini 4 Live Translate。",
"url": "https://www.marktechpost.com/2026/12/09/google-gemini-4-live-and-live-translate-release/",
"at": "12-09 11:34",
"fate": "offtopic",
"why": "宏大叙事或单点技术调查，无落地动作"
},
{
"src": "GitHub",
"by": "",
"t": "facebookresearch/universal-brain",
"sum": "Universal Brain Model: a single foundation model for EEG, MEG, iEEG, fMRI and fNIRS · 870 星 · Jupyter Notebook · 创建于 2026-12-09",
"url": "https://github.com/facebookresearch/universal-brain",
"at": "12-09 09:17",
"fate": "dup",
"why": "和《Meta's Universal Brain Model:…》说的是同一件事"
},
{
"src": "Fireworks AI",
"by": "",
"t": "Fireworks 推出 Specialized Model Inference 与 Serverless Training API，免 GPU 训练部署模型",
"sum": "Fireworks 宣布 Specialized Model Inference 正式可用，配合 Serverless Training API，用户无需管理 GPU 即可训练、评估并按 token 付费提供自有模型服务。",
"url": "https://fireworks.ai/blog/no-gpu-train-and-serve-your-own-models/",
"at": "12-08 19:07",
"fate": "shift",
"why": "",
"shift": "s11"
},
{
"src": "Claude",
"by": "",
"t": "Anthropic 发布 Claude artifacts 应用商店 Explore",
"sum": "Anthropic 推出 Claude artifacts 应用商店 Explore，同事用 Claude 做的仪表盘、计算器等工件可在 Explore 页面使用或通过 Make your own 复制修改，无需写代码。",
"url": "https://claude.com/resources/articles/explore-artifacts",
"at": "12-08 16:00",
"fate": "shift",
"why": "",
"shift": "s8"
}
],
"week": [
{
"id": "w1",
"day": "12-09",
"kind": "作品",
"title": "有人用小模型一晚做出离线会议纪要",
"shift": "以前离线纪要要买专用硬件；现在 4B 小模型加 Whisper，在笔记本上一晚就能拼出来",
"who": "独立开发者",
"n": 5,
"fate": "card",
"why": "",
"card": "c-w1",
"recipe": {
"tools": [
{
"n": "Whisper",
"r": "转写"
},
{
"n": "qwen3 4B",
"r": "摘要与待办"
},
{
"n": "Ollama",
"r": "本机运行"
}
],
"effort": "一个晚上",
"cost": "¥0"
},
"ev": []
},
{
"id": "w2",
"day": "12-09",
"kind": "能力",
"title": "端侧小模型的中文工具调用过了九成",
"shift": "以前 4B 级别模型调用工具错误多；现在中文工具调用正确率测到 9/10，断网可用",
"who": "端侧 Agent 开发者",
"n": 3,
"fate": "card",
"why": "",
"card": "c-w2",
"recipe": {
"tools": [
{
"n": "qwen3 4B",
"r": "工具调用"
},
{
"n": "MiniCPM",
"r": "对照组"
}
],
"effort": "两个晚上",
"cost": "¥0"
},
"ev": []
},
{
"id": "w3",
"day": "12-08",
"kind": "渠道",
"title": "播客平台开放 AI 切片自动分发到短视频",
"shift": "以前切片要自己剪了再搬；现在长播客可一键切成竖屏，同步到三个短视频平台",
"who": "播客主与内容创作者",
"n": 4,
"fate": "card",
"why": "",
"card": "c-w3",
"recipe": {
"tools": [
{
"n": "播客后台",
"r": "一键切片"
},
{
"n": "剪映模板",
"r": "竖屏字幕"
}
],
"effort": "一周",
"cost": "¥0"
},
"ev": []
},
{
"id": "w4",
"day": "12-08",
"kind": "规则",
"title": "平台要求 AI 生成视频必须打标",
"shift": "以前 AI 视频标不标随意；现在不打标会被限流，打标的不受影响",
"who": "短视频创作者",
"n": 3,
"fate": "skipped",
"why": "你的视频本来就标了，没有新动作",
"card": null,
"recipe": null,
"ev": []
}
],
"funnel": {
"today": {
"label": "今天",
"scanned": 332,
"dup": 17,
"weak": 95,
"off": 164,
"in": 56,
"shifts": 25,
"cards": 4,
"emerging": 6,
"pool": 21,
"byKind": {
"作品": 3,
"能力": 6,
"工具": 9,
"渠道": 4,
"规则": 3
}
},
"week": {
"label": "近 7 天",
"scanned": 1437,
"dup": 57,
"weak": 500,
"off": 615,
"in": 265,
"shifts": 100,
"cards": 11,
"emerging": 6,
"pool": 89,
"byKind": {
"作品": 15,
"能力": 21,
"工具": 41,
"渠道": 12,
"规则": 11
}
}
},
"sources": [
{
"n": "AIHOT 聚合",
"k": "X、官网与中文科技媒体",
"c": 289,
"ok": true
},
{
"n": "Hacker News",
"k": "前页与高分讨论",
"c": 20,
"ok": true
},
{
"n": "GitHub",
"k": "新晋热门仓库",
"c": 18,
"ok": true
},
{
"n": "Product Hunt",
"k": "每日新品",
"c": 5,
"ok": false,
"err": "昨晚 23:40 起抓取超时，已自动重试 3 次"
}
]
};
