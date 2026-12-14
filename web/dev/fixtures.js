// 演示数据（?demo=1 与前端冒烟测试共用）。
// 内容取自 prototype/v2/seed.js；文件末尾的 createDemoFixtures() 把它改写成
// 当前 GET /api/state、/api/model-config、/api/signals/* 等接口返回的形状。

function createSeedState() {
  const now = Date.now();
  return {
    brand: 'nian',
    today: {
      day: '2026-11-27',
      scannedCount: 284,
      qualifiedCount: 3,
      status: 'ready',
      seenAt: now - 32000,
      finishedAt: null,
      dueTrials: [],
      awakenedWaits: [],
      cards: [
        {
          id: 'card-awaken-3d',
          slot: 'awaken',
          waitId: 'wait-3d-short',
          waitedDays: 28,
          waitFor: '单人做 3D 短片的角色一致性问题被解决',
          fromWait: {
            id: 'wait-3d-short',
            origin: 'wish',
            title: '一个人做出 3 分钟 3D 风格短片',
            waitFor: '单人做 3D 短片的角色一致性问题被解决',
            sinceDays: 28,
            lastChecked: '今天 07:20',
            readyItems: ['分镜脚本框架与配音管线'],
            missingItems: ['开源角色一致性生成插件'],
          },
          shiftId: '',
          shiftTitle: '',
          goal: '兴趣 · 远方 3D 作品线',
          flag: '',
          ambitionType: 'depth',
          tier: 'raw',
          serial: null,
          title: '趁角色一致性插件上线，周末试做 30 秒 3D 样片',
          hook: 'Seedance 2.5 与开源角色一致性插件今日上线，单人分镜到成片耗时降至 6 小时内。',
          cost: '1 个周末（约 4h）· 约 ¥50',
          weeklyHours: 4.0,
          suggest: 'try',
          suggestWhy: '你等了 28 天的关键拼图刚好补齐，先用 1 个周末试做 30 秒样片最划算。',
          signals: [
            { src: 'GitHub', title: '开源角色一致性锁定插件发布 v1.0，支持多镜头锚定', when: '今天', url: 'https://github.com/trending' },
            { src: 'X', title: '单人作者 5 小时跑通 30 秒 3D 角色连贯镜头实录', when: '昨天', url: 'https://x.com/' },
          ],
          recipe: {
            tools: [
              { name: 'Seedance 2.5', role: '生成基础 3D 风格动态镜头' },
              { name: '开源角色锁定插件', role: '跨镜头固定角色三视图与服饰细节' },
              { name: '剪映 / 配音', role: '30 秒粗剪、配音与节奏压实' },
            ],
            effort: '1 人 · 1 个周末（约 4 小时）',
            cost: '约 ¥50（按 30 秒渲染算力计）',
            references: [
              { title: '开源角色一致性插件发布说明', url: 'https://github.com/trending' },
              { title: '5 小时跑通 30 秒样片复盘', url: 'https://x.com/' },
            ],
          },
          shift: '过去单人做 3D 动画最大的卡点是换个镜头角色就变脸；现在开源一致性插件把关键帧锚定成本压到了普通创作者周末可承受的范围。',
          yoursTitle: '你的版本',
          yours: '不直接做 3 分钟长片，只挑一个已有故事片段里的 1 位主角，用 1 个周末做出 30 秒能完整讲清一个悬念的 3D 样片。',
          fitTitle: '为什么是你',
          fit: [
            '这是你 28 天前亲手写下想试的长期念头，如今缺失的那块积木刚好补齐',
            '先压成 30 秒最小样片，既不打乱本周节奏又能验证真实观感',
          ],
          test: {
            days: 7,
            steps: [
              '拉通刚上线的角色一致性插件跑出主角三视图基准',
              '生成 4~5 个连贯短镜头并剪成 30 秒带配音样片',
              '发给 3 位爱看动画的朋友看是否能看懂情节',
            ],
            pass: '1 个周末内出 30 秒可用样片，且朋友看懂故事没有觉得角色穿帮',
            stop: '连续调校 2 小时人物还是明显走样，就停手改回二维风格分镜',
          },
          cheaper: '先只做 15 秒单角色转身加两句旁白的测试片，用免费试算额度跑通，¥0 成本验证流程。',
          against: [
            '30 秒样片不代表长片全流程稳定，遇到大动作打戏仍需手动抽卡',
          ],
          decision: null,
          reason: '',
          openSection: null,
          refineMessages: [],
          draftPatch: null,
          blueprint: null,
        },
        {
          id: 'card-device-proto',
          slot: 'main',
          shiftId: 'sh-1',
          shiftTitle: 'AI 结合局域网探测即可零接线逆向并重构私有设备控制界面',
          goal: '职业 · 组织内 AI 创新',
          flag: '',
          ambitionType: 'altitude',
          tier: 'raw',
          serial: null,
          title: '用一晚做个『一句话控两台设备』录屏 Demo',
          hook: '有研究员用 AI 不接线直连逆向自家电视并改写了 UI；本周 Codex 与 MCP 又出现了局域网设备嗅探脚本，把单点黑客玩法抬高成通用产品原型。',
          cost: '1 个晚上（约 3.5h）· ¥0',
          weeklyHours: 3.5,
          suggest: 'try',
          suggestWhy: '把“修一台电视”抬高为“通用自然语言接入层”演示，1 晚可出可录屏样板，且你当前还有 4.5h 余量。',
          signals: [
            { src: 'Decrypt', title: '研究员零接线用 AI 逆向智能电视并重绘界面', when: '3 天前', url: 'https://decrypt.co/381456/vibe-coding-ads-out-smart-tvs-heres-how' },
            { src: 'GitHub', title: '开源局域网 UPnP/mDNS 自动探测 MCP Server 破千星', when: '昨天', url: 'https://github.com/trending' },
            { src: '你丢的', title: '租房自带智能家居接入自建控制面板讨论帖', when: '前天', url: 'https://news.ycombinator.com/' },
          ],
          recipe: {
            tools: [
              { name: 'Opus 5.5', role: '抓包推理私有字段与协议状态机' },
              { name: 'mDNS MCP', role: '自动探测局域网在线设备端点' },
              { name: 'Python / WebSocket', role: '生成极简本地开关与语音意图映射' },
            ],
            effort: '1 人 · 1 个晚上（约 3~4 小时）',
            cost: '¥0（仅用本地网络与现有订阅）',
            references: [
              { title: 'Decrypt 案例拆解报道', url: 'https://decrypt.co/381456/vibe-coding-ads-out-smart-tvs-heres-how' },
              { title: 'HN 逆向协议边界讨论', url: 'https://news.ycombinator.com/' },
            ],
          },
          shift: '过去不同厂商设备的私有协议需要工程团队花数周对接；现在 AI 结合局域网探测能在一晚内读懂单台设备并生成统一控制语义层。',
          yoursTitle: '你的版本',
          yours: '不要停留在折腾自家电视，选公司展厅或家里 2 台不同品牌设备，做一个「说一句话同时编排两台异构设备」的 2 分钟录屏 Demo，用来支撑下季度内部 AI 创新立项。',
          fitTitle: '为什么是你',
          fit: [
            '契合你在组织内推动 AI 产品创新的视角，讲得出“新物种协议层”的故事',
            '这周在试的还剩 1 个空位（4.5h），3.5h 刚好能放进一个晚上验证',
            '注意边界：近期已有大厂限制针对商业设备的逆向用途，严禁碰公共产品线外设备',
          ],
          test: {
            days: 3,
            steps: [
              '确认 2 台属于自己的本地局域网测试设备',
              '用 mDNS MCP 跑通设备发现并提取可控端点',
              '让模型生成统一自然语言指令路由并跑通 1 条联动',
              '录 2 分钟可演示视频发给 2 位产品/技术同事看反应',
            ],
            pass: '2 小时内不查厂商文档完成两台设备联动并拿到同事“这能立项”反馈',
            stop: '若当晚 3 小时仍卡在加密握手或权限签名，立刻停手并沉淀为技术调研结论',
          },
          cheaper: '只拿家里 1 台电视或智能灯跑通 mDNS 发现 + 1 条语音开关指令，省掉多设备编排，2 小时收工。',
          against: [
            '演示成立不等于商业合规可行，正式立项必须切入开放协议/厂商授权',
            'Claude 与 Codex 近期均在收紧硬件逆向指令审查，纯用于自有设备本地联调',
          ],
          waitFor: '出现标准化开放家居大模型控制协议 SDK',
          decision: null,
          reason: '',
          openSection: null,
          refineMessages: [],
          draftPatch: null,
          blueprint: null,
        },
        {
          id: 'card-prompt-pack',
          slot: 'main',
          shiftId: '',
          shiftTitle: '',
          goal: '副业 · 数字产品',
          flag: '',
          ambitionType: 'breadth',
          tier: 'raw',
          serial: null,
          title: '花一个周末，把常用的 5 个 Prompt 做成模板包试卖',
          hook: '本周 GitHub 与 Gumroad 上轻量垂直工作流模板包跑通了“¥29~¥69 免后端直购”模式，个人创作者用现成沉淀周末就能上架。',
          cost: '1 个周末（约 4h）· ¥0',
          weeklyHours: 4.0,
          suggest: 'try',
          suggestWhy: '直接复用你平时写文档和排错的现成指令，零研发成本就能测试真实付费意愿。',
          signals: [
            { src: 'Product Hunt', title: '单人整理的产品经理日常 AI 工作流包周末获得 400+ 付费订阅', when: '2 天前', url: 'https://www.producthunt.com/' },
            { src: 'GitHub', title: '开源零后端数字商品说明书模板仓库本周星标破 2k', when: '昨天', url: 'https://github.com/trending' },
          ],
          recipe: {
            tools: [
              { name: 'Markdown / Notion', role: '整理 5 套可直接复制的工作流说明与踩坑对照' },
              { name: 'Loom / 录屏', role: '3 分钟实战演示每套指令的实际效果' },
              { name: '面包多 / Gumroad', role: '免开发接通收款与自动发货下载' },
            ],
            effort: '1 人 · 1 个周末（约 4 小时）',
            cost: '¥0（按成交抽成，无固定月费）',
            references: [
              { title: 'Product Hunt 轻量模板包复盘', url: 'https://www.producthunt.com/' },
              { title: '开源数字商品说明书模板', url: 'https://github.com/trending' },
            ],
          },
          shift: '过去卖数字产品需要搭网站和支付体系；现在用现成数字小店加上清晰的使用演示，一个周末就能测试真实陌生人愿不愿意掏钱。',
          yoursTitle: '你的版本',
          yours: '从你平时每周都在用的工作流里挑出最稳的 5 个（比如需求拆解、技术方案挑刺、周报提炼），配齐真实输入输出截图和 3 分钟录屏，标价 ¥39 挂出去看 7 天有没有真实下单。',
          fitTitle: '为什么是你',
          fit: [
            '你手里本来就有长期打磨的实战指令，不用从零编内容',
            '全流程不需要写后端代码，一个周末 4 小时就能跑完闭环',
          ],
          test: {
            days: 7,
            steps: [
              '挑出最常用且效果稳定的 5 个场景工作流并脱敏案例',
              '为每个场景补齐前后对比图与 1 段 3 分钟总览录屏',
              '上架轻量收款页并只在朋友圈和 1 个垂直群发一次试水',
            ],
            pass: '7 天内收到至少 3 份陌生人付费订单，或有 5 人以上主动追问其他场景',
            stop: '整理排版超过 4 小时还没写完就直接按现有草稿发布，7 天零成交即撤',
          },
          cheaper: '先不搭收款页，挑 2 个样例发一条朋友圈或即刻动态，看有没有超过 5 个人私信问怎么拿再决定要不要整理成包。',
          against: [
            '纯文本模板容易被转发复制，真正让人愿意付钱的是你附带的判断边界与失败案例',
          ],
          waitFor: '出现内置交互试跑沙箱且自带防搬运水印的分发平台',
          decision: null,
          reason: '',
          openSection: null,
          refineMessages: [],
          draftPatch: null,
          blueprint: null,
        },
        {
          id: 'card-steam-avoid',
          slot: 'main',
          shiftId: 'sh-3',
          shiftTitle: '普通玩家借助多模型在数月内独立做出 Steam 高好评商业游戏',
          goal: '兴趣 · 防 FOMO 避坑',
          flag: '大家都在聊',
          ambitionType: 'avoid',
          tier: 'raw',
          serial: null,
          title: '先别跟风做 Steam 游戏，把梦留在『在等』',
          hook: '全网刷屏“零基础 1 人 3 个月做出 Steam 97% 好评《群侠传：幸存者》”，但媒体热炒掩盖了它背后 1,300+ 次提交与全职级时间投入。',
          cost: '参照投入：全职约 3 个月',
          weeklyHours: 12,
          suggest: 'pass',
          suggestWhy: '按你当前每周 10 小时预算硬上完整商业游戏，相当于拉长到 11 个月无正反馈；把游戏梦留在「在等」继续盯着，当下先放过。',
          signals: [
            { src: 'Steam', title: '《群侠传：幸存者》2,130 篇评测 97% 好评', when: '本周', url: 'https://store.steampowered.com/app/4957110/' },
            { src: '公众号', title: '多篇十万加转述“普通人都能做 Steam 爆款”', when: '昨天', url: 'https://news.ycombinator.com/' },
          ],
          recipe: {
            tools: [
              { name: 'AI 编程助手', role: '核心战斗循环与数值表格脚本' },
              { name: 'AI 美术 / 音效', role: '立绘、UI 图标与 BGM 素材' },
            ],
            effort: '1 人 · 约 3 个月（全职密度）',
            cost: '¥1,500 以内（工具订阅 + Steam 上架费）',
            references: [
              { title: 'Steam 商店页与作者复盘', url: 'https://store.steampowered.com/app/4957110/' },
            ],
          },
          shift: '单个开发者借助多模型确实跨过了全职小团队的技术门槛，但“工程总量”与“持续调优心流时间”依然存在。',
          yoursTitle: '冷静算账',
          yours: '不要被“3 个月”误导。你已把独立游戏梦种在「在等」里，现在更该先用短片试水世界观与玩家反馈，而不是现在裸辞开大坑。',
          fitTitle: '为什么现在建议不做',
          fit: [
            '时间账不平：每周 10 小时难以支撑长周期数值与测试打磨',
            '你已在「在等」里守候更轻的 3D/引擎工作流突破，不必硬扛',
          ],
          test: {
            days: 7,
            steps: ['若仍手痒，仅做一个 5 分钟能玩完的单房间机制验证'],
            pass: '5 位朋友里有 3 位玩完并主动问下一关',
            stop: '超出 1 个周末未跑出可操作白盒即停',
          },
          cheaper: '周末花 3 小时用现成机制模板拼一个 3 分钟可玩白盒，只发给 3 位朋友试玩，不上架商店。',
          against: ['放过的代价几乎为零：这扇门只会越来越宽，等积木再便宜一半再进场'],
          waitFor: '出现 2 周内可完成可玩商业 Demo 的端到端引擎 Agent',
          decision: null,
          reason: '',
          openSection: null,
          refineMessages: [],
          draftPatch: null,
          blueprint: null,
        },
        {
          id: 'card-shanhai-visual',
          slot: 'wild',
          shiftId: 'sh-2',
          shiftTitle: '高低配多模型分镜工作流把单集长叙事短片成本压到百元内',
          goal: '兴趣 · 个人作品与独立游戏梦',
          flag: '',
          ambitionType: 'wildcard',
          tier: 'raw',
          serial: null,
          title: '做一支 90 秒《山海经》异兽竖屏短片',
          hook: '原本半年才能跑通的 AI 叙事长片，这周靠“强模型定角色资产、低价模型铺分镜场景”的新配方把单集成本压到百元内——恰好能给你的远方独立游戏梦攒美术与叙事积木。',
          cost: '1 个周末（约 5h）· 约 ¥80',
          weeklyHours: 5.0,
          suggest: 'wait',
          suggestWhy: '方向极搭你的“短片 → 独立游戏”路径，但本周时间偏紧，可以点「改一改」砍成 60 秒版本，或先「再等等」。',
          signals: [
            { src: 'X', title: '单人创作者用多模型分层拍出《指环王》三部曲解说短片，播放破 200 万', when: '2 天前', url: 'https://x.com/' },
            { src: 'GitHub', title: '开源分镜提示词模板与人物 LoRA 锚定工作流更新', when: '昨天', url: 'https://github.com/trending' },
          ],
          recipe: {
            tools: [
              { name: 'Opus 5.5', role: '3 分钟结构化分镜脚本与镜头语言' },
              { name: 'Haiku 5.5', role: '批量展开 24 个场景环境描述词' },
              { name: 'Seedance', role: '角色一致性生成与关键镜头动效' },
            ],
            effort: '1 人 · 1 个周末',
            cost: '约 ¥80（主要在视频渲染）',
            references: [
              { title: '多模型分层视频分镜复盘', url: 'https://www.producthunt.com/' },
            ],
          },
          shift: '视频创作正从“单模型抽卡”变成“工业化高低配多模型管线”，个人创作者也能低成本维持角色与世界观连贯。',
          yoursTitle: '你的版本',
          yours: '只挑《山海经》里 1 个有强烈视觉记忆的异兽故事，做成 60~90 秒竖屏短片，同时把生成的角色三视图存为将来独立游戏的原型美术资产。',
          fitTitle: '为什么是你',
          fit: [
            '一次动手同时喂饱“当前兴趣创作”与“远方 3D 独立游戏”两条脉络',
            '直接做 90 秒版本耗时偏高，点「改一改」压成 60 秒最小样片更稳',
          ],
          test: {
            days: 5,
            steps: [
              '锁定 1 个 60 秒内能讲完的冲突场景',
              '用高低配模型跑出 6 张一致角色与场景分镜',
              '配音剪辑发布 B 站 / 小红书测试自然完播',
            ],
            pass: '完播率 ≥ 35%，或评论区出现主动催更/问世界观设定',
            stop: '抽卡超 2 小时角色仍严重崩坏即停，转回文字脚本验证',
          },
          cheaper: '只做 1 只异兽的 30 秒静态分镜配音卡点视频，成本压到 ¥15 以内，一晚上就能发出去测完播率。',
          against: [
            '同质化 AI 古风视频正在变多，真正拉开差距的是分镜节奏与文案留白',
          ],
          waitFor: '出现一键导出多角度游戏角色贴图的开源工作流',
          decision: null,
          reason: '',
          openSection: null,
          refineMessages: [],
          draftPatch: null,
          blueprint: null,
        },
      ],
      backlogCards: [
        {
          id: 'card-backlog-1',
          day: '2026-11-25',
          goal: '成长 · 新能力突破',
          title: '用本地 Whisper + Claude 自动提取播客里的反常识金句做素材库',
          hook: '前天留存未拍，还剩 1 天过期。',
          decision: null,
        },
      ],
    },

    follow: {
      slots: {
        maxSlots: 3,
        weeklyBudgetHours: 10,
      },
      trials: [
        {
          id: 'trial-mcp-bridge',
          goal: '职业 · 组织内 AI 创新',
          title: '桌面文件与会议纪要语义索引本地 MCP 工具',
          tier: 'blueprint',
          serial: '#NIAN-013',
          weeklyHours: 3.5,
          day: 4,
          total: 7,
          steps: [
            { t: '用工具搭好本地 Markdown 监听与向量索引', done: true },
            { t: '接入公司周报模板跑通 10 份历史纪要召回', done: true },
            { t: '让 2 位同事试用自然语言提问找出上周遗留风险', done: false },
            { t: '整理耗时对比与准确率录屏汇报', done: false },
          ],
          pass: '2 位同事均能 30 秒内找回跨月决策依据，无需手动翻目录',
          stop: '第 6 天准确率仍低于 70% 或配置超 10 分钟即止损',
          notes: [
            { at: '11-24', kind: 'progress', text: '一次生成了 SQLite FTS5 + 向量混合检索脚本，比预期省 2 小时。' },
            { at: '11-25', kind: 'blocker', text: 'PDF 扫描件解析偏慢，已限制只处理 Markdown 与纯文本会议纪要。' },
          ],
          blueprint: {
            coreBet: '不建云端知识库，用本地单进程 MCP 把散落会议纪要变成随问随答上下文',
            mvpScope: ['仅支持 Markdown 目录', '只做关键词 + 语义双路召回'],
            nonGoals: ['不做 PDF OCR', '不做团队权限同步'],
            recipe: [
              { name: 'SQLite FTS5 + 本地向量', role: '双路混合检索，零云端依赖' },
              { name: 'MCP Server', role: '暴露统一语义查询工具给任意对话助手' },
            ],
            steps: ['搭好本地目录监听与双路索引', '用 10 份历史周报做召回基准', '找 2 位同事盲测 30 秒找旧结论', '录 2 分钟对比演示'],
            passLine: '2 位同事均能 30 秒内命中跨月决策依据',
            stopLine: '第 6 天准确率 < 70% 即止损',
          },
          cardSnapshot: {
            goal: '职业 · 组织内 AI 创新',
            title: '用本地 MCP 把散落的会议纪要变成随问随答上下文',
            hook: '本周多个本地 RAG MCP 方案开源，无需搭向量数据库和云端同步即可直连本地文件夹。',
            cost: '1 周内约 3.5h · ¥0',
            yours: '不建云端知识库，选自己近 3 个月的 Markdown 周报与会议纪要目录，做一个本地随问随答的检索入口，用来给产品团队演示“零泄露个人工作台”。',
            cheaper: '先只用 5 份脱敏周报和 SQLite FTS5 跑通关键词召回，暂不接向量模型。',
            recipe: {
              tools: [
                { name: 'SQLite FTS5', role: '毫秒级本地全文检索底座' },
                { name: 'MCP Server', role: '封装检索接口并接入对话端' },
              ],
              effort: '1 人 · 2 个晚上',
              cost: '¥0（纯本地运行）',
              references: [
                { title: 'MCP 本地知识检索参考仓库', url: 'https://github.com/trending' },
              ],
            },
            signals: [
              { src: 'GitHub', title: 'local-notes-mcp：零外部服务的本地 Markdown 检索协议服务', when: '4 天前', url: 'https://github.com/trending' },
              { src: 'Hacker News', title: 'Why SQLite FTS5 beats heavy vector stacks for personal docs', when: '5 天前', url: 'https://news.ycombinator.com/' },
            ],
            shift: '个人文档检索不再需要重型向量库和云服务，一个单文件索引进程就能让本地 AI 助手直接读懂历史决策。',
            fit: [
              '你手头刚好有连续沉淀的 Markdown 会议纪要与产品文档',
              '符合你在组织内推动安全合规 AI 效率工具的方向',
            ],
            against: [
              '团队共享还缺权限隔离，先定位成个人或小范围演示样板',
            ],
          },
          result: null,
        },
        {
          id: 'trial-podcast',
          goal: '副业 · 内容实验',
          title: '把长播客切成 AI 短视频',
          tier: 'raw',
          serial: null,
          weeklyHours: 2.0,
          day: 7,
          total: 7,
          steps: [
            { t: '用 Whisper 提取长播客高光片段与逐字稿', done: true },
            { t: '生成 3 条带动态字幕的 60 秒竖屏切片', done: true },
            { t: '发布测试 7 天自然完播与播放量', done: false },
          ],
          pass: '7 天内有一条播放过 5,000',
          stop: '三条都不到 500，就停',
          notes: [
            { at: '11-23', kind: 'progress', text: '3 条切片已发完，前两天平均播放 420 左右，待今天复盘 7 天结果。' },
          ],
          blueprint: null,
          cardSnapshot: {
            goal: '副业 · 内容实验',
            title: '把长播客切成 AI 短视频',
            hook: '本地语音转写和自动高光切片已成熟，周末即可把 1 期深度播客拆成 3 条带金句字幕的短视频。',
            cost: '1 个晚上（约 2h）· ¥0',
            yours: '只选自己常听的 1 期硬核科技播客，剪出 3 个反常识观点切片发在视频号和小红书，看自然流量有没有跑过 5,000。',
            cheaper: '先剪 1 条发即刻和朋友圈测反馈。',
            recipe: {
              tools: [
                { name: 'Whisper 本地模型', role: '高精度中文时间戳转写' },
                { name: '剪映脚本', role: '自动卡点与双语金句字幕' },
              ],
              effort: '1 人 · 2 小时',
              cost: '¥0',
              references: [{ title: '本地播客切片流水线参考', url: 'https://github.com/trending' }],
            },
            signals: [{ src: 'GitHub', title: 'podcast-clip-local：本地自动高光切片脚本', when: '1 周前', url: 'https://github.com/trending' }],
            shift: '音视频转写和画面自动对齐已免费化，测试内容分发不再需要先买剪辑外包。',
            fit: ['你平时每周本就会听深度播客，顺手试水不增加输入负担'],
            against: ['纯搬运容易同质化，若无个人观点补充很难突破冷启动'],
          },
          result: null,
        },
      ],
      waits: [
        {
          id: 'wait-game-dream',
          origin: 'wish',
          title: '一个人做一款 3D 叙事独立游戏 Demo',
          waitFor: '单人可控的 3D 动作绑定与轻量化关卡生成管线成熟',
          sinceDays: 42,
          lastChecked: '今天 07:20',
          readyItems: ['AI 剧情脚本与数值表格', '核心游戏逻辑编程方式', 'AI 配乐与环境音效'],
          missingItems: ['低门槛 3D 角色绑定与连贯动作生成', '单人周末级关卡组装工作流'],
          cardSnapshot: null,
          awakened: false,
        },
        {
          id: 'wait-smb-bot',
          origin: 'card',
          title: '给小商家做免写代码的多渠道 AI 客服模板',
          waitFor: '微信生态内出现官方低成本合规客服连接器',
          sinceDays: 14,
          lastChecked: '今天 07:20',
          readyItems: ['商品知识库一键向量化', '多轮意图兜底回复模板'],
          missingItems: ['微信官方轻接入免审核通道'],
          cardSnapshot: {
            goal: '副业 · 轻量工具服务',
            title: '帮本地生活小商家搭一套 10 分钟上线的售后问答模板',
            hook: '多款开源知识库客服模板已经把响应准确率做到 90%+，但个人直接挂载微信个人号仍有封号风险。',
            cost: '1 个周末 · 约 ¥50',
            yours: '先留着整套问答模板，等官方或合规服务号开放低门槛接入通道再出手推给身边开店的熟人。',
            cheaper: '只做一个网页扫码打开的自助 FAQ 小页贴在门店柜台，先不接聊天软件。',
            recipe: {
              tools: [
                { name: '开源客服模板', role: '商品问答与意图兜底流' },
                { name: '向量知识库', role: '导入门店价目与售后规则' },
              ],
              effort: '1 人 · 1 天',
              cost: '¥50 以内',
              references: [
                { title: '开源轻量客服方案对比', url: 'https://github.com/trending' },
              ],
            },
            signals: [
              { src: 'Product Hunt', title: 'SmallBiz-FAQ：面向实体小店的 5 分钟问答页生成器', when: '2 周前', url: 'https://www.producthunt.com/' },
            ],
            shift: '问答引擎本身已经零门槛，唯一卡住普通人做这套副业的是官方合规消息通道成本。',
            fit: ['你之前选了「再等等」，先盯住渠道规则松动再动手'],
            against: ['非官方协议挂号存在封号连带风险，切忌绕过平台规则'],
          },
          awakened: false,
        },
      ],
      ledger: {
        stats: {
          worksCount: 3,
          decidedCount: 36,
          filteredNoise: 1420,
          savedHours: 35,
        },
        // 作品卡册：svgIcon 预留字段，原型先配定制极简几何简图，后期可调用本地模型按作品自动生成专属小 SVG / Logo 简图
        wins: [
          {
            id: 'win-1',
            serial: '#03',
            title: '团队周报自动拆解出跨部门卡点雷达',
            date: '11-18',
            badge: '做成作品',
            impact: '节省团队每周 2h 同步，获得产品线点赞',
            svgIcon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 12l5.5-4.5"/><circle cx="17.5" cy="7.5" r="1.3" fill="currentColor"/>',
            cardSnapshot: {
              goal: '职业 · 效率与协同',
              title: '把各组分散周报自动聚成一页跨部门卡点清单',
              hook: '团队每周例会前要人工翻 6 份文档对齐卡点，用结构化抽取规则半小时即可自动汇总。',
              cost: '1 个晚上 · ¥0',
              yours: '写一个只读本周 6 份 Markdown 周报、只提炼「谁卡在谁手里」的 1 页脚本，在周会上直接投屏试用。',
              cheaper: '手动复制粘贴进提示词模板先跑两周验证同事是不是真看。',
              recipe: {
                tools: [
                  { name: '结构化抽取提示词', role: '识别依赖方、堵点与超期天数' },
                  { name: '单页 HTML 简报', role: '例会直接投屏阅读' },
                ],
                effort: '1 人 · 1 晚（3h）',
                cost: '¥0',
                references: [{ title: '周报信息降噪方法论讨论', url: 'https://news.ycombinator.com/' }],
              },
              signals: [{ src: 'Hacker News', title: 'Stop writing status updates, extract blockers automatically', when: '11-15', url: 'https://news.ycombinator.com/' }],
              shift: '团队周报的价值不在复述工作量，而在提炼互相阻塞的接口与决策点。',
              fit: ['直接解决你自己每周最烦的跨组对齐耗时问题'],
              against: ['不要做成全员打卡监控工具，只聚焦堵点本身'],
            },
          },
          {
            id: 'win-2',
            serial: '#02',
            title: '60 秒《山海经》异兽动画实验短片',
            date: '11-09',
            badge: '48 小时闪电原型',
            impact: 'B 站完播 41%，跑通分镜+配音流水线',
            svgIcon: '<polygon points="6,4 20,12 6,20"/><path d="M3 8v8M21 9v6"/>',
            cardSnapshot: {
              goal: '兴趣 · 个人作品与叙事',
              title: '先做一支 60 秒带旁白的异兽实验短片测完播率',
              hook: '用现成图像微调加配音工具，一个周末就能完成 60 秒有故事感的实验片。',
              cost: '1 个周末 · 约 ¥30',
              yours: '选《山海经》里反差最大的 1 个短片段，配 8 张统一画风分镜和低沉旁白，发出去测自然流量。',
              cheaper: '用 4 张图配文字节奏做 30 秒竖屏测试版。',
              recipe: [
                { name: '分镜提示词', role: '锁定色调与构图比例' },
                { name: '剪映 + 旁白', role: '卡点转场与字幕渲染' },
              ].reduce((acc, cur) => ({ ...acc, tools: [...acc.tools, cur] }), { tools: [], effort: '1 个周末', cost: '¥30', references: [] }),
              signals: [{ src: 'X', title: '单人创作者用 8 张分镜测试叙事钩子获高完播', when: '11-05', url: 'https://x.com/' }],
              shift: '不用等到全流程 3D 动画成熟，单人用静态动态结合也能先验证叙事吸引力。',
              fit: ['既是你喜欢的东方奇幻题材，也能替远方的游戏梦试水观众口味'],
              against: ['注意旁白留白，别做成密密麻麻的百科朗读'],
            },
          },
          {
            id: 'win-3',
            serial: '#01',
            title: '桌面剪贴板与零碎灵感自动归档脚本',
            date: '10-28',
            badge: '第一个作品',
            impact: '自己每天在用，日均省下 20 分钟翻找',
            svgIcon: '<rect x="5" y="4" width="14" height="5" rx="1.5"/><rect x="5" y="11" width="14" height="4" rx="1.5"/><path d="M7 18h10"/>',
            cardSnapshot: {
              goal: '效率 · 个人工具',
              title: '做一个自动把零碎复制链接按主题归档的本地小脚本',
              hook: '每天顺手复制的几十条链接散落各处，用本地规则加分类一句搞定归档。',
              cost: '半天 · ¥0',
              yours: '只监听剪贴板里的网页链接和短句，晚上自动写进一个按日期分的 Markdown 文件。',
              cheaper: '先做一个快捷键触发的命令行归档脚本。',
              recipe: {
                tools: [{ name: 'Node 脚本', role: '解析标题并写入本地 Markdown' }],
                effort: '半天',
                cost: '¥0',
                references: [],
              },
              signals: [{ src: 'GitHub', title: 'clip-md: Tiny clipboard to markdown archiver', when: '10-25', url: 'https://github.com/trending' }],
              shift: '收集灵感最怕建大库，纯文本每日自动落盘最容易长期用下去。',
              fit: ['写完当天自己就能天天用上'],
              against: ['不要存敏感密码类剪贴板内容，只记录公开链接和显式触发'],
            },
          },
        ],
        goodPasses: [
          {
            id: 'gp-1',
            title: '纯 Prompt 包装的 AI 周报生成器（套壳产品）',
            when: '1 个月前不做',
            reason: '同类产品 3 周后大量同质化下架，避开 15h 无效消耗',
            savedHours: 15,
            evidenceUrl: 'https://www.producthunt.com/',
            cardSnapshot: null,
          },
          {
            id: 'gp-2',
            title: '盲目接入 20 个热点 RSS 做聚合站',
            when: '3 周前不做',
            reason: '无差异化分发渠道，放得漂亮，省下约 10h',
            savedHours: 10,
            evidenceUrl: 'https://news.ycombinator.com/',
            cardSnapshot: null,
          },
        ],
        missed: [
          {
            id: 'ms-1',
            title: '基于浏览器插件的个人网页片段知识图谱',
            when: '1 个月前不做',
            now: '上周该方向在 GitHub 冒出 4k 星极简新方案，接上新做法只需 1 个周末即可做出你的版本',
            evidenceUrl: 'https://github.com/trending',
            reopened: false,
            cardSnapshot: {
              goal: '效率 · 知识管理',
              title: '做一个只高亮并串联网页核心观点的极简浏览器插件',
              hook: '1 个月前做同类插件还要自建图谱渲染引擎，上周开源界出现了轻量 Canvas 自动连线库。',
              cost: '1 个周末 · ¥0',
              yours: '只保留“划线保存 + 自动找出它和上周读过哪 2 篇文章有关”，不做复杂 3D 星空图。',
              cheaper: '用书签导出加单页本地分析先跑通连线逻辑。',
              recipe: {
                tools: [
                  { name: 'Chrome Extension MV3', role: '划词捕获网页片段' },
                  { name: '轻量语义相似脚本', role: '找出相关历史摘录' },
                ],
                effort: '1 人 · 1 个周末',
                cost: '¥0',
                references: [{ title: 'GitHub 4k 星极简网页摘录插件', url: 'https://github.com/trending' }],
              },
              signals: [{ src: 'GitHub', title: 'web-thread: zero-backend browser highlight linker (4.2k stars)', when: '上周', url: 'https://github.com/trending' }],
              shift: '浏览器插件端轻推理和本地存储结合，使单人一个周末做出个人知识连线工具成为现实。',
              fit: ['正好承接你平时高频看长文与技术讨论的习惯'],
              against: ['先只在自己常用浏览器试跑，不上架商店'],
            },
          },
        ],
        stops: [
          {
            id: 'st-1',
            title: '全自动小红书图文批量起号脚本',
            when: '11-15 及时止损',
            saved: '第 2 天发现平台限流特征明显，果断停掉，省下约 10h',
            savedHours: 10,
            cardSnapshot: null,
          },
        ],
        badges: [
          // 出手线
          {
            id: 'ach-first-win',
            family: '出手',
            name: '第一炮',
            rarity: '常规',
            desc: '完成第 1 件在试并成功收口',
            icon: '<path d="M12 3l2.4 5 5.6.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.6-.8Z"/>',
            unlocked: true,
            unlockedAt: '10-28',
            progress: 3,
            target: 1,
            sourceTitle: '桌面剪贴板与零碎灵感自动归档脚本',
            sourceId: 'win-3',
          },
          {
            id: 'ach-one-night',
            family: '出手',
            name: '一晚出活',
            rarity: '进阶',
            desc: '在 3 天以内快速跑通最小验证并做成',
            icon: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
            unlocked: true,
            unlockedAt: '11-18',
            progress: 2,
            target: 1,
            sourceTitle: '团队周报自动拆解出跨部门卡点雷达',
            sourceId: 'win-1',
          },
          {
            id: 'ach-cut-4h',
            family: '出手',
            name: '手起刀落',
            rarity: '进阶',
            desc: '通过「改一改」把方案压实并开始试做',
            icon: '<path d="M4 20L20 4M9 4h11v11"/><circle cx="7" cy="17" r="2.5"/>',
            unlocked: false,
            unlockedAt: null,
            progress: 0,
            target: 1,
            sourceTitle: '',
            sourceId: '',
          },
          {
            id: 'ach-prompt-launch',
            family: '出手',
            name: '借力开工',
            rarity: '常规',
            desc: '导出开工指令交给外部工具开始试做',
            icon: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2Z"/>',
            unlocked: true,
            unlockedAt: '11-23',
            progress: 1,
            target: 1,
            sourceTitle: '桌面文件与会议纪要语义索引本地 MCP 工具',
            sourceId: 'trial-mcp-bridge',
          },
          // 清醒线
          {
            id: 'ach-good-pass',
            family: '清醒',
            name: '没被带节奏',
            rarity: '常规',
            desc: '1 个月后复查证实当时放过的事确实放对了',
            icon: '<path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3Z"/><path d="m9.5 12 2 2 3.5-4"/>',
            unlocked: true,
            unlockedAt: '11-20',
            progress: 2,
            target: 1,
            sourceTitle: '纯 Prompt 包装的 AI 周报生成器（套壳产品）',
            sourceId: 'gp-1',
          },
          {
            id: 'ach-five-pass',
            family: '清醒',
            name: '五连拒坑',
            rarity: '稀有',
            desc: '累计 5 次清醒地选择「不做」并避开消耗',
            icon: '<circle cx="12" cy="12" r="8"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
            unlocked: false,
            unlockedAt: null,
            progress: 3,
            target: 5,
            sourceTitle: '',
            sourceId: '',
          },
          {
            id: 'ach-clean-stop',
            family: '清醒',
            name: '及时收手',
            rarity: '常规',
            desc: '遇到瓶颈按止损线果断停掉，不耗沉没成本',
            icon: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 12h6"/>',
            unlocked: true,
            unlockedAt: '11-15',
            progress: 1,
            target: 1,
            sourceTitle: '全自动小红书图文批量起号脚本',
            sourceId: 'st-1',
          },
          {
            id: 'ach-reopen-pick',
            family: '清醒',
            name: '回头捡漏',
            rarity: '进阶',
            desc: '把曾经放早了的事重新捡回「在试」',
            icon: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
            unlocked: false,
            unlockedAt: null,
            progress: 0,
            target: 1,
            sourceTitle: '',
            sourceId: '',
          },
          // 守候线
          {
            id: 'ach-plant-seed',
            family: '守候',
            name: '种下种子',
            rarity: '常规',
            desc: '主动种下 1 个现在还做不了的长期念头',
            icon: '<path d="M12 20V9"/><path d="M12 13c-4 0-6-3-6-7 4 0 6 3 6 7Z"/><path d="M12 11c0-4 2-7 6-7 0 4-2 7-6 7Z"/>',
            unlocked: true,
            unlockedAt: '10-16',
            progress: 1,
            target: 1,
            sourceTitle: '一个人做一款 3D 叙事独立游戏 Demo',
            sourceId: 'wait-game-dream',
          },
          {
            id: 'ach-wait-wind',
            family: '守候',
            name: '等到风来',
            rarity: '稀有',
            desc: '守候超过 20 天后等到条件齐备并接住试做',
            icon: '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a2.5 2.5 0 1 1-2.5 2.5M3 19h8"/>',
            unlocked: false,
            unlockedAt: null,
            progress: 0,
            target: 1,
            sourceTitle: '',
            sourceId: '',
          },
          {
            id: 'ach-promote-emerging',
            family: '守候',
            name: '盯到成形',
            rarity: '进阶',
            desc: '把「信号」里的早期预告转入「在等」持续盯守',
            icon: '<circle cx="12" cy="12" r="3"/><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/>',
            unlocked: false,
            unlockedAt: null,
            progress: 0,
            target: 1,
            sourceTitle: '',
            sourceId: '',
          },
          // 破圈线
          {
            id: 'ach-cross-field',
            family: '破圈',
            name: '换个战场',
            rarity: '进阶',
            desc: '累计尝试 3 件不同方向或跨界的点子',
            icon: '<circle cx="12" cy="12" r="9"/><polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5"/>',
            unlocked: false,
            unlockedAt: null,
            progress: 2,
            target: 3,
            sourceTitle: '',
            sourceId: '',
          },
          {
            id: 'ach-wild-hunter',
            family: '破圈',
            name: '野卡猎手',
            rarity: '稀有',
            desc: '拍完主卡后仍愿意接住 1 张野卡去试一下',
            icon: '<polygon points="12,3 15,9.5 21,12 15,14.5 12,21 9,14.5 3,12 9,9.5"/>',
            unlocked: false,
            unlockedAt: null,
            progress: 0,
            target: 1,
            sourceTitle: '',
            sourceId: '',
          },
          {
            id: 'ach-dual-track',
            family: '破圈',
            name: '双线开花',
            rarity: '稀有',
            desc: '做成 2 件以上来自不同方向的个人作品',
            icon: '<circle cx="8" cy="12" r="4.5"/><circle cx="16" cy="12" r="4.5"/><path d="M12 7.5v9"/>',
            unlocked: true,
            unlockedAt: '11-18',
            progress: 3,
            target: 2,
            sourceTitle: '团队周报自动拆解出跨部门卡点雷达',
            sourceId: 'win-1',
          },
        ],
      },
    },

    signals: {
      funnelRange: 'today',
      funnel: {
        today: {
          scanned: 284,
          shifts: 5,
          cards: 3,
          emerging: 2,
          byFate: { shift: 15, offtopic: 175, weak: 64, dup: 30 },
        },
        week: {
          scanned: 1890,
          shifts: 6,
          cards: 5,
          emerging: 3,
          byFate: { shift: 17, offtopic: 1120, weak: 473, dup: 280 },
        },
      },
      shifts: [
        {
          id: 'sh-1',
          day: '2026-11-27',
          kind: '能力',
          title: 'AI 结合局域网探测，已可零接线逆向私有设备并重构控制界面',
          contrast: '以前不同厂商设备的私有协议需要工程团队花数周对接；现在单人借助局域网探测与模型推理，一晚即可读懂设备控制面并生成统一语义层。',
          who: '做智能硬件或产品原型创新的个体',
          count: 3,
          fate: 'card',
          cardId: 'card-device-proto',
          cardTitle: '用一晚做个『一句话控两台设备』录屏 Demo',
          reason: '契合你在「职业」里推动组织内 AI 产品创新的方向，且一晚可出可录屏样板。',
          prioritized: false,
          recipe: {
            tools: [
              { name: 'Opus 5.5', role: '抓包推理私有字段与协议状态机' },
              { name: 'mDNS MCP', role: '自动探测局域网在线设备端点' },
              { name: 'Python / WebSocket', role: '生成本地极简控制路由' },
            ],
            effort: '1 人 · 1 个晚上（约 3.5h）',
            cost: '¥0（使用现有订阅）',
          },
          evidence: [
            { src: 'Decrypt', title: '研究员零接线用 AI 逆向智能电视并重绘界面', when: '3 天前', url: 'https://decrypt.co/381456/vibe-coding-ads-out-smart-tvs-heres-how' },
            { src: 'GitHub', title: 'mcp-mdns-bridge：零配置局域网设备自动探测 MCP Server', when: '昨天', url: 'https://github.com/trending' },
            { src: '你丢的', title: '租房自带杂牌智能家居如何一句话接进统一控制面板', when: '前天', url: 'https://news.ycombinator.com/' },
          ],
        },
        {
          id: 'sh-2',
          day: '2026-11-27',
          kind: '作品',
          title: '高低配多模型分镜工作流把单集长叙事短片成本压到百元内',
          contrast: '过去单模型生成长叙事容易角色崩坏且成本高；现在强模型锁分镜与角色三视图、低价模型铺环境镜头，个人一个周末即可跑通成片。',
          who: '想靠视觉内容试探作品与副业的创作者',
          count: 2,
          fate: 'card',
          cardId: 'card-shanhai-visual',
          cardTitle: '做一支 90 秒《山海经》异兽竖屏短片',
          reason: '既能发短片拿真实反馈，又能替你「兴趣」里的独立游戏梦攒角色与世界观资产。',
          prioritized: false,
          recipe: {
            tools: [
              { name: 'Opus 5.5', role: '结构化分镜脚本与镜头语言' },
              { name: 'Haiku 5.5', role: '批量展开 24 个场景环境描述词' },
              { name: 'Seedance', role: '角色一致性生成与关键镜头动效' },
            ],
            effort: '1 人 · 1 个周末',
            cost: '约 ¥80',
          },
          evidence: [
            { src: 'X', title: '单人用多模型分层拍出《指环王》解说短片，播放破 200 万', when: '2 天前', url: 'https://x.com/' },
            { src: 'GitHub', title: '开源分镜提示词模板与人物 LoRA 锚定工作流更新', when: '昨天', url: 'https://github.com/trending' },
          ],
        },
        {
          id: 'sh-3',
          day: '2026-11-27',
          kind: '作品',
          title: '普通玩家借助多模型在数月内独立做出 Steam 高好评商业游戏',
          contrast: '零代码基础的个人借助 AI 编程与美术已能跨过商业游戏上架门槛，但背后仍需全职密度与上千次提交调优。',
          who: '有独立游戏梦想的个人创作者',
          count: 2,
          fate: 'card',
          cardId: 'card-steam-avoid',
          cardTitle: '先别跟风做 Steam 游戏，把梦留在『在等』',
          reason: '全网刷屏容易引发焦虑，但工时账与你当前每周 8 小时预算不平，出避坑卡建议「不做」。',
          prioritized: false,
          recipe: {
            tools: [
              { name: 'AI 编程助手', role: '核心战斗循环与数值表格脚本' },
              { name: 'AI 美术 / 音效', role: '立绘、UI 图标与 BGM 素材' },
            ],
            effort: '1 人 · 约 3 个月（全职密度）',
            cost: '¥1,500 以内',
          },
          evidence: [
            { src: 'Steam', title: '《群侠传：幸存者》2,130 篇评测 97% 好评', when: '本周', url: 'https://store.steampowered.com/app/4957110/' },
            { src: 'HN', title: '独立开发者对非专业作者 3 个月上线 Steam 的工程拆解讨论', when: '昨天', url: 'https://news.ycombinator.com/' },
          ],
        },
        {
          id: 'sh-4',
          day: '2026-11-27',
          kind: '工具',
          title: '开源代码库内置 Agent 自测试框架出现 10 倍回归提速',
          contrast: '过去前端交互与异常分支往往靠人工回归；现在 CLI Coding Agent 可直接结合无头浏览器自动生成并自愈端到端测试。',
          who: '高频写原型验证的独立开发者',
          count: 2,
          fate: 'skipped',
          cardId: null,
          cardTitle: '',
          reason: '偏纯软件工程提速，与今天更贴近产品样板与视觉作品的 3 个方向相比优先级靠后。',
          prioritized: false,
          recipe: {
            tools: [
              { name: 'Codex CLI', role: '自动扫描改动并补齐断言脚本' },
              { name: 'Playwright', role: '无头浏览器回归与截图校验' },
            ],
            effort: '半天接入',
            cost: '¥0',
          },
          evidence: [
            { src: 'GitHub', title: 'agent-e2e-runner：自动修复脆弱选择器的测试代理框架', when: '今天', url: 'https://github.com/trending' },
            { src: 'Hacker News', title: 'Show HN: Zero-flake browser regression loop for solo devs', when: '昨天', url: 'https://news.ycombinator.com/' },
          ],
        },
        {
          id: 'sh-5',
          day: '2026-11-27',
          kind: '规则',
          title: '主流编程模型开始收紧对商业家电与游戏 ROM 逆向的指令支持',
          contrast: '此前可直接让模型分析第三方商业固件和受保护设备协议；近期 Claude 与 Codex 均更新了逆向合规审查，这扇门正在变窄。',
          who: '关注硬件改造或游戏移植的开发者',
          count: 2,
          fate: 'skipped',
          cardId: null,
          cardTitle: '',
          reason: '作为安全边界提醒已折叠进《用一晚做个『一句话控两台设备』录屏 Demo》的反方意见中，不单独占卡。',
          prioritized: false,
          recipe: {
            tools: [
              { name: '自有设备本地抓包', role: '仅限个人拥有设备且不绕过加密签名' },
            ],
            effort: '合规自查',
            cost: '¥0',
          },
          evidence: [
            { src: 'Decrypt', title: 'Claude 与 Codex 收紧智能设备逆向提示词边界报道', when: '今天', url: 'https://decrypt.co/' },
            { src: 'GitHub', title: '社区整理的自有硬件协议合法测试清单', when: '2 天前', url: 'https://github.com/trending' },
          ],
        },
        {
          id: 'sh-6',
          day: '2026-11-25',
          kind: '渠道',
          title: '垂直 AI 漫剧与短片平台开放个人分账入口，无需投流预算',
          contrast: '以前个人做长视频内容必须自己投流或接商单；部分平台已允许单人将小说改成 AI 漫剧后直接吃平台自然流量分账。',
          who: '想靠叙事内容做副业的个人创作者',
          count: 1,
          fate: 'skipped',
          cardId: null,
          cardTitle: '',
          reason: '前期网文改编多为重批量流水线，不符合你不做“矩阵洗稿起号”的底线。',
          prioritized: false,
          recipe: {
            tools: [
              { name: '脚本改写模型', role: '小说章节转分镜台词' },
              { name: '即梦 / Seedance', role: '批量画面与配音合成' },
            ],
            effort: '持续连载',
            cost: '按生成量计费',
          },
          evidence: [
            { src: 'AIHOT', title: '个人创作者半年做 10 部 AI 漫剧获平台七位数分账复盘', when: '2 天前', url: 'https://news.ycombinator.com/' },
          ],
        },
      ],
      emerging: [
        {
          id: 'em-1',
          day: '2026-11-27',
          title: '浏览器端 WebGPU 本地小模型实现零后端实时语音打断对话',
          daysSeen: 3,
          evidenceCount: 2,
          summary: '最近连续看到两个开源实验把语音检测与轻推理塞进浏览器端 WebGPU，不再需要租 GPU 服务器即可跑实时语音交互。',
          missingEvidence: '中文低延迟实测耗时，以及 8GB 内存普通笔记本上的长时间稳定性报告',
          sentToWait: false,
          clues: [
            { src: 'GitHub', title: 'webgpu-voice-vad：纯前端零服务器语音打断演示仓库', when: '2 天前', url: 'https://github.com/trending' },
            { src: 'Hacker News', title: 'Running sub-200ms audio loops inside Chrome WebGPU workers', when: '今天', url: 'https://news.ycombinator.com/' },
          ],
        },
        {
          id: 'em-2',
          day: '2026-11-27',
          title: '个人开发者用极简一次性微工具替代传统 SaaS 年费浏览器插件',
          daysSeen: 2,
          evidenceCount: 1,
          summary: 'Product Hunt 与 Indie 圈出现一批“只解决一个痛点、本地存数据、买断制 $9”的小插件反超订阅制竞品。',
          missingEvidence: '第二例真实月收入过 $500 的独立作者公开复盘账单',
          sentToWait: false,
          clues: [
            { src: 'Product Hunt', title: 'ClipLocal：$9 买断的本地网页片段整理插件登顶日榜前五', when: '昨天', url: 'https://www.producthunt.com/' },
          ],
        },
        {
          id: 'em-3',
          day: '2026-11-24',
          title: '多模态生成模型直接输出可编辑矢量 UI 与交互状态机代码',
          daysSeen: 5,
          evidenceCount: 3,
          summary: '从静态截图还原代码正在演进为直接生成带交互状态流转的可运行组件树。',
          missingEvidence: '复杂多页面状态同步的真实产品可用率对比评测',
          sentToWait: false,
          clues: [
            { src: 'X', title: 'Google A2UI 1.0 开放协议与多端渲染器发布讨论', when: '3 天前', url: 'https://x.com/' },
          ],
        },
        {
          id: 'em-4',
          day: '2026-11-18',
          title: '端侧小模型自动整理手机相册并生成短视频脚本',
          daysSeen: 1,
          evidenceCount: 1,
          summary: '有人演示在手机本地按主题整理相册并直接出分镜脚本。',
          missingEvidence: '第二个能复现的开源实现',
          sentToWait: false,
          expired: true,
          expiredNote: '7 天内没等到关键证据',
          clues: [
            { src: 'X', title: '手机端相册自动剪辑演示', when: '9 天前', url: 'https://x.com/' },
          ],
        },
      ],
      items: [
        {
          id: 'it-1',
          day: '2026-11-27',
          source: 'Product Hunt',
          author: 'AutoEmail-Pro',
          when: '4 小时前',
          title: 'AutoEmail-Pro：连接邮箱后用 AI 自动帮你秒回 200 封日常商务邮件',
          origTitle: 'AutoEmail-Pro: Inbox Zero with One-Click AI Replies',
          excerpt: 'Connect Gmail or Outlook and let our agent triage newsletters, draft polite follow-ups, and clear 200 routine threads every morning.',
          url: 'https://www.producthunt.com/',
          fate: 'offtopic',
          reason: '纯日常办公邮件提速，不改变个人能创造的新事物边界',
          shiftId: null,
          shiftTitle: '',
          rescued: false,
        },
        {
          id: 'it-2',
          day: '2026-11-27',
          source: 'Hacker News',
          author: 'Decrypt',
          when: '6 小时前',
          title: '研究员不拆机、不接线，用大模型经局域网逆向自家智能电视并重绘界面',
          origTitle: 'Vibe Coding Ads Out of Smart TVs Over Local Wi-Fi',
          excerpt: 'Without opening the chassis or flashing firmware, an engineer used an LLM agent to inspect local LAN packets and replace the cluttered smart TV home screen.',
          url: 'https://decrypt.co/381456/vibe-coding-ads-out-smart-tvs-heres-how',
          fate: 'shift',
          reason: '已归并入「异构设备协议逆向与重构控制界面」变化',
          shiftId: 'sh-1',
          shiftTitle: 'AI 结合局域网探测，已可零接线逆向私有设备并重构控制界面',
          rescued: false,
        },
        {
          id: 'it-3',
          day: '2026-11-27',
          source: 'GitHub',
          author: 'mcp-mdns-bridge',
          when: '9 小时前',
          title: '开源局域网 mDNS / UPnP 设备自动探测 MCP Server，两天获千星',
          origTitle: 'mcp-mdns-bridge: zero-config LAN device inspector',
          excerpt: 'Exposes local network device discovery and controllable endpoints to MCP-compatible coding agents with zero manual IP configuration.',
          url: 'https://github.com/trending',
          fate: 'shift',
          reason: '补齐局域网设备探测的客观造物配方',
          shiftId: 'sh-1',
          shiftTitle: 'AI 结合局域网探测，已可零接线逆向私有设备并重构控制界面',
          rescued: false,
        },
        {
          id: 'it-4',
          day: '2026-11-27',
          source: '你丢的',
          author: '随手投喂',
          when: '昨天 22:14',
          title: '租房自带杂牌智能家居怎么一句话接进统一控制面板（HN 讨论帖）',
          origTitle: 'Ask HN: Unifying mismatched apartment smart devices with a single local voice hub',
          excerpt: 'Tenants share practical hacks for bridging Tuya, Xiaomi, and generic Wi-Fi plugs behind one lightweight local dashboard without replacing landlord hardware.',
          url: 'https://news.ycombinator.com/',
          fate: 'shift',
          reason: '已与今天局域网探测变化合并，写进《用一晚做个『一句话控两台设备』录屏 Demo》',
          shiftId: 'sh-1',
          shiftTitle: 'AI 结合局域网探测，已可零接线逆向私有设备并重构控制界面',
          rescued: false,
        },
        {
          id: 'it-5',
          day: '2026-11-27',
          source: 'Hacker News',
          author: 'Show HN',
          when: '5 小时前',
          title: '专为独立游戏世界观策划设计的本地优先语音灵感画布',
          origTitle: 'Show HN: Local-first voice canvas for indie game worldbuilding',
          excerpt: 'Speak lore ideas aloud and watch them auto-cluster into character relationships, faction timelines, and playable quest hooks offline.',
          url: 'https://news.ycombinator.com/',
          fate: 'offtopic',
          reason: '沾边独立游戏世界观灵感，但工具偏重文档整理、暂未突破核心制作瓶颈',
          shiftId: null,
          shiftTitle: '',
          rescued: false,
        },
        {
          id: 'it-6',
          day: '2026-11-27',
          source: 'AIHOT',
          author: '每日热榜',
          when: '8 小时前',
          title: '10 个今日最火 AI 提示词整理模板大全（含周报与朋友圈文案）',
          origTitle: 'Top 10 Viral Prompt Templates Today',
          excerpt: 'Curated list of copy-paste chat prompts for weekly summaries, social captions, and meeting notes.',
          url: 'https://news.ycombinator.com/',
          fate: 'weak',
          reason: '泛模板合集，没有新的能力边界变化或可验证做法',
          shiftId: null,
          shiftTitle: '',
          rescued: false,
        },
        {
          id: 'it-7',
          day: '2026-11-27',
          source: 'GitHub',
          author: 'repost',
          when: '11 小时前',
          title: '《指环王》单人多模型短片分镜脚本仓库二次搬运版',
          origTitle: 'lord-of-rings-ai-film-pipeline (mirror)',
          excerpt: 'Mirror repository reposting the multi-model storyboard pipeline originally shared earlier this week.',
          url: 'https://github.com/trending',
          fate: 'dup',
          reason: '与昨日多模型分镜工作流条目讲的是同一件事，自动折叠去重',
          shiftId: null,
          shiftTitle: '',
          rescued: false,
        },
        {
          id: 'it-8',
          day: '2026-11-25',
          source: 'AIHOT',
          author: '行业复盘',
          when: '2 天前',
          title: '一个人半年做十部 AI 漫剧，靠平台分账拿到七位数（红果分成案例）',
          origTitle: 'Solo creator produces 10 AI comic dramas in 6 months',
          excerpt: 'Detailed cost breakdown under ¥150k total compute budget using script adaptation models and video generation pipelines.',
          url: 'https://news.ycombinator.com/',
          fate: 'shift',
          reason: '已归并入「垂直 AI 漫剧平台开放个人分账入口」变化',
          shiftId: 'sh-6',
          shiftTitle: '垂直 AI 漫剧与短片平台开放个人分账入口，无需投流预算',
          rescued: false,
        },
      ],
      cardHistory: [
        {
          id: 'card-hist-1',
          day: '2026-11-24',
          goal: '职业 · 组织内 AI 创新',
          title: '用本地单进程 MCP 把散落会议纪要变成随问随答的上下文底座',
          shiftId: 'sh-4',
          shiftTitle: '开源代码库内置 Agent 自测试框架出现 10 倍回归提速',
          suggest: 'try',
          suggestWhy: '仅索引 Markdown 目录 1 晚可成，刚好切中团队周报痛点。',
          cost: '1 晚（约 3.5h）· ¥0',
          decision: 'try',
        },
        {
          id: 'card-hist-2',
          day: '2026-11-23',
          goal: '效率提升 · 个人工作流',
          title: '全自动小红书图文批量起号脚本',
          shiftId: 'sh-6',
          shiftTitle: '垂直 AI 漫剧与短片平台开放个人分账入口，无需投流预算',
          suggest: 'pass',
          suggestWhy: '平台限流风险高且偏重批量洗稿，不值得投整块周末。',
          cost: '参照投入：2 周末',
          decision: 'pass',
        },
      ],
      // 信源 v3：全站一个公共池（内置聚合 + 站长加的 X / 公众号 / 订阅），成员旧的私有订阅标「仅自己」。
      sources: [
        { id: 'src-aihot', name: 'AIHOT 公开聚合', kind: 'aihot', enabled: true, status: 'ok', weekFetched: 1484, weekUsed: 96, weekCards: 11, watch: 6, spark: [180, 214, 205, 230, 198, 226, 231], note: 'X、公众号、博客等数百个 AI 信源的聚合，自带评分' },
        { id: 'src-hn', name: 'Hacker News (Front + Show HN)', kind: 'hn', enabled: true, status: 'ok', weekFetched: 640, weekUsed: 31, weekCards: 4, watch: 6, spark: [88, 92, 90, 101, 85, 92, 92], note: 'Show HN 新作品与当天高分讨论' },
        { id: 'src-gh', name: 'GitHub Trending (AI / Tools)', kind: 'github', enabled: true, status: 'ok', weekFetched: 510, weekUsed: 18, weekCards: 3, watch: 5, spark: [70, 74, 69, 80, 72, 71, 74], note: '一周内新建、涨星最快的项目' },
        { id: 'src-ph', name: 'Product Hunt Daily', kind: 'producthunt', enabled: false, status: 'ok', weekFetched: 280, weekUsed: 6, weekCards: 0, watch: 3, spark: [40, 38, 12, 52, 41, 47, 50], note: '当天上线的新产品' },
        { id: 'src-x-karpathy', name: '@karpathy', kind: 'x-account', origin: 'admin', enabled: true, status: 'ok', weekFetched: 9, weekUsed: 3, weekCards: 1, watch: 6, spark: [2, 1, 0, 3, 1, 2, 0], note: 'Andrej Karpathy', funnel: { got: 19, rt: 9, reply: 1, old: 9, keep: 0, via: 'fxtwitter' } },
        { id: 'src-x-simonw', name: '@simonw', kind: 'x-account', origin: 'request', enabled: true, status: 'ok', weekFetched: 31, weekUsed: 7, weekCards: 2, watch: 4, spark: [4, 6, 5, 3, 4, 5, 4], note: 'Simon Willison · LLM 小工具实测', funnel: { got: 20, rt: 6, reply: 9, old: 1, keep: 4, via: 'fxtwitter' } },
        { id: 'src-wx-jqzx', name: '机器之心', kind: 'wechat-mp', origin: 'catalog', enabled: true, status: 'ok', weekFetched: 42, weekUsed: 9, weekCards: 1, watch: 5, spark: [6, 7, 5, 6, 6, 7, 5], note: 'Wechat2RSS 目录' },
        { id: 'src-wx-lzw', name: '量子位', kind: 'wechat-mp', origin: 'catalog', enabled: true, status: 'ok', weekFetched: 56, weekUsed: 8, weekCards: 0, watch: 5, spark: [8, 9, 7, 8, 8, 9, 7], note: 'Wechat2RSS 目录' },
        { id: 'src-rss-simon', name: "Simon Willison's Weblog", kind: 'rss', origin: 'admin', enabled: true, status: 'ok', weekFetched: 23, weekUsed: 5, weekCards: 1, watch: 4, spark: [3, 4, 3, 2, 4, 4, 3], note: 'simonwillison.net/atom/everything' },
        { id: 'src-rss-indie', name: 'IndieHackers 精华 RSS', kind: 'rss', private: true, enabled: true, status: 'error', weekFetched: 0, weekUsed: 0, weekCards: 0, spark: [0, 0, 0, 0, 0, 0, 0], note: '上游 403 限流（不影响其余来源正常筛选）' },
        { id: 'src-kw-small', name: '小模型 评测', kind: 'keyword', origin: 'admin', enabled: true, status: 'ok', weekFetched: 17, weekUsed: 2, weekCards: 0, watch: 2, spark: [2, 3, 2, 3, 2, 3, 2], note: '在 AIHOT 和 Hacker News 里搜' },
      ],
      drops: [
        { id: 'dr-1', text: '租房自带的杂牌智能家居怎么一句话接进统一面板？ https://news.ycombinator.com/', when: '前天 22:14', status: '已入《用一晚做个『一句话控两台设备』录屏 Demo》依据' },
        { id: 'dr-2', text: '把公司每周繁琐的客户原声整理改成小念式的客观拆解', when: '昨天 14:30', status: '已排入明天早上筛选优先评估' },
      ],
    },

    // 「我」（ADR-0018 记忆 + ADR-0019 三块式）：目标、关于你的事实都在 memory 里；conditions 只是给旧读者的投影，wont 带每条挡掉的次数。
    me: {
      confirmed: true,
      memory: {
        intents: [
          {
            id: 'i1', text: '用可运行原型在公司里推出 2 个 AI 新物种样板', mode: 'pursue', priority: 1, completed: false, state: 'active', stage: '做验证',
            audience: '公司产品线负责人', blocker: '第二个样板还没找到合适的业务切口', success: '本季度有 2 个样板被产品线接走继续做', waitingFor: null,
            tags: ['career'], sourceType: 'said', updatedAt: new Date(now - 2 * 3600 * 1000).toISOString(),
            lenses: [{ text: '内部工具里能当场演示的交互变化', weight: 1 }, { text: '同行公司公开的 AI 原型案例', weight: 0.8 }],
            progress: { kind: 'result', text: '周报卡点雷达 #NIAN-009 获产品线认可', day: new Date(now - 6 * 86400 * 1000).toISOString().slice(0, 10) },
          },
          {
            id: 'i2', text: '靠 AI 视觉短片做出能拿到真实口碑的个人作品', mode: 'pursue', priority: 0, completed: false, state: 'active', stage: '找切口',
            audience: '独立游戏和叙事短片爱好者', blocker: null, success: null, waitingFor: null,
            tags: ['works'], sourceType: 'said', updatedAt: new Date(now - 3600 * 1000).toISOString(), lenses: [], progress: null,
          },
          {
            id: 'i3', text: '一个人用 AI 做 3D 叙事游戏的完整流程', mode: 'watch', priority: 0, completed: false, state: 'active', stage: '在等',
            audience: null, blocker: null, success: null, waitingFor: '角色动作和镜头能用 AI 稳定生成、成本可控',
            tags: ['works'], sourceType: 'said', updatedAt: new Date(now - 4 * 86400 * 1000).toISOString(), lenses: [], progress: null,
          },
          {
            id: 'i4', text: '把客户原声整理变成一句话就能出的客观拆解', mode: 'watch', priority: 0, completed: false, state: 'active', stage: null,
            audience: null, blocker: null, success: null, waitingFor: null,
            tags: ['tools'], sourceType: 'picked', updatedAt: new Date(now - 86400 * 1000).toISOString(), lenses: [], progress: null,
          },
        ],
        facts: [
          { id: 'f1', kind: 'background', text: '做了 8 年互联网产品，现在负责核心产品与创新探索', strength: 'desc', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f2', kind: 'background', text: '痴迷独立游戏与 AI 叙事短片，偏爱一个周末就能见真章的小切口', strength: 'desc', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f3', kind: 'card', text: '熟练用 Claude Code / Codex 搭可运行原型', strength: 'desc', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f4', kind: 'card', text: '8 年互联网产品与技术架构判断力', strength: 'desc', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f5', kind: 'resource', text: '2 台可联调的局域网智能硬件', strength: 'desc', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f6', kind: 'bottom_line', text: '纯信息差搬运 / 矩阵洗稿起号', strength: 'hard', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f7', kind: 'bottom_line', text: '只做 Prompt 套壳、无差异化壁垒的小工具', strength: 'hard', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f8', kind: 'preference', text: '需全职投入 2 个月以上才见第一轮反馈的重项目', strength: 'soft', intentId: null, validUntil: null, sourceType: 'inferred', state: 'active' },
          { id: 'f9', kind: 'stage_limit', text: '工作日晚上精力有限，主要靠周末整块时间', strength: 'hard', intentId: null, validUntil: null, sourceType: 'said', state: 'active' },
          { id: 'f10', kind: 'stage_limit', text: '年底冲刺，这个月只有周日有空', strength: 'hard', intentId: null, validUntil: new Date(now + 20 * 86400 * 1000).toISOString().slice(0, 10), sourceType: 'said', state: 'active' },
          { id: 'f11', kind: 'bottom_line', text: '不拿公司真实客户数据做演示', strength: 'hard', intentId: 'i1', validUntil: null, sourceType: 'said', state: 'active' },
        ],
        directions: [],
        know: {
          known: ['你最想推进「用可运行原型在公司里推出 2 个 AI 新物种样板」', '每周大概 10 小时，周末为主', '不碰信息差搬运和套壳小工具'],
          gap: { key: 'success', intentId: 'i2', question: '「靠 AI 视觉短片做出个人作品」做到什么程度算成？' },
        },
        revisions: [
          { id: 'r3', summary: '把「需全职投入 2 个月以上的重项目」从「绝不」改成「尽量不」', sourceType: 'said', createdAt: new Date(now - 2 * 3600 * 1000).toISOString(), undoable: true },
          { id: 'r2', summary: '记下「把客户原声整理变成一句话就能出的客观拆解」', sourceType: 'picked', createdAt: new Date(now - 86400 * 1000).toISOString(), undoable: true },
          { id: 'r1', summary: '和小念聊了「作品与副业」，记下 2 条', sourceType: 'said', createdAt: new Date(now - 4 * 86400 * 1000).toISOString(), undoable: false },
        ],
      },
      conditions: {
        invest: {
          hoursPerWeek: 10,
          budgetPerMonth: 500,
        },
        have: [
          { text: '熟练用 Claude Code / Codex 搭可运行原型' },
          { text: '8 年互联网产品与技术架构判断力' },
          { text: '2 台可联调的局域网智能硬件' },
        ],
        wont: [
          { text: '纯信息差搬运 / 矩阵洗稿起号', blocked: 12 },
          { text: '只做 Prompt 套壳、无差异化壁垒的小工具', blocked: 7 },
        ],
        limits: [
          { text: '工作日晚上精力有限，主要靠周末整块时间' },
          { text: '年底冲刺，这个月只有周日有空' },
        ],
      },
      portrait: {
        headline: '一个想用 AI 亲手把念头做出来的产品人。',
        tags: ['原型派', '独立游戏迷', '周末创作者'],
        id: 'p1',
        lines: [
          { text: '你有 8 年产品底子，比起画 PPT，更信能当场跑起来的 Demo。', ref: 'f1' },
          { text: '眼下最想做成的，是用可运行原型在公司里推出两个 AI 样板，第二个还在找切口。', ref: 'i1' },
          { text: '业余时间，你对独立游戏和 AI 叙事短片着迷，偏爱一个周末就能见真章的小切口。', ref: 'f2' },
          { text: '你手里有 Claude Code / Codex 和两台能联调的智能硬件。', ref: 'f3' },
          { text: '工作日晚上精力有限，主要靠周末整块时间，每周大概 10 小时。', ref: 'f9' },
          { text: '你不碰信息差搬运和矩阵洗稿，也不做只套一层 Prompt 的小工具。', ref: 'f6' },
        ],
        writtenAt: new Date(now - 3 * 3600 * 1000).toISOString(),
        stale: false,
      },
      stats: { since: new Date(now - 21 * 86400 * 1000).toISOString(), talks: 4, decisions: 31, blockedWeek: 22 },
      pendingDiscoveries: [
        {
          id: 'disc-1',
          targetType: 'condition',
          condKey: 'wont',
          addText: '纯自动化办公提速 / 批量发邮件类杂活',
          text: '小念有个新发现：你过去两周连续 3 次放过了纯办公提速工具，要顺手记进「不做的」吗？',
          evidence: '基于 3 次「不做」选择与 2 次把方案定下来归纳',
          status: 'pending',
        },
        {
          id: 'disc-2',
          targetType: 'dimension',
          dimId: 'career',
          appendAbout: '偏好改变交互协议层的轻巧架构，不愿把时间耗在传统后台 CRUD 上',
          text: '小念从你定稿的 #NIAN-013 看出，你明显偏爱协议层的小巧创新而非传统后台，要记进「小念记下的你」吗？',
          evidence: '基于 #NIAN-013 定稿边界归纳',
          status: 'pending',
        },
      ],
    },

    settings: {
      autoDaily: true,
      dailyTime: '06:30',
      publicAt: '06:00',
      activeTab: 'general',
      theme: 'light',
      accent: 'amber',
      pushTime: '08:00',
      language: 'zh-CN',
      defaultLaunchTarget: 'claude-code',
      pushChannels: {
        serverchanConfigured: true,
        serverchanMask: 'SCT29****8K',
        wecomConfigured: false,
        wecomMask: '',
        webPushEnabled: false,
        notifyUrls: [{ id: 'ntfy-3fa9c1', kind: 'ntfy', mask: 'ntfy://nian****me' }],
      },
      pushLogs: [
        { day: '11-27 08:00', status: 'pushed', detail: '已推微信（Server酱）：284 条 → 3 张新卡 + 1 到期 + 1 叫醒' },
        { day: '11-26 08:00', status: 'skipped', detail: '未推送：昨日 310 条无够格事项且无到期/叫醒（已免打扰）' },
        { day: '11-25 08:00', status: 'pushed', detail: '已推微信（Server酱）：265 条 → 2 张新卡' },
      ],
    },
  };
}

/* ---------- 改写成当前接口形状 ---------- */

/** 凑够两页条目，演示「加载更多」。都是被略过的普通条目。 */
function fillerItems(day) {
  const pool = [
    ['Hacker News', '一份给独立开发者的定价页 A/B 测试清单', 'offtopic', '偏运营技巧，不改变个人能做出的新东西'],
    ['GitHub', 'awesome-llm-apps：又一个 Prompt 合集仓库', 'dup', '与前几天已归并的同类合集重复'],
    ['Product Hunt', 'TaskPilot：给团队用的 AI 待办看板', 'weak', '功能与现有工具高度重叠，未见明显差异'],
    ['AIHOT 公开聚合', '某云厂商宣布下调通用模型 API 价格 10%', 'weak', '降幅有限，对个人验证成本影响很小'],
    ['Hacker News', 'Show HN：把 PDF 变成可检索笔记的命令行工具', 'dup', '与已归并的「本地检索」变化重复'],
    ['GitHub', 'prompt-library：整理了 300 条常用提示词', 'offtopic', '提示词合集，无新的能力解锁'],
  ];
  return Array.from({ length: 44 }, (_, i) => {
    const [source, title, fate, reason] = pool[i % pool.length];
    return {
      id: `it-fill-${i + 1}`, day, source, sourceName: source, from: '', at: `${(i % 11) + 1} 小时前`,
      title: `${title}（${i + 1}）`, summary: '', url: 'https://news.ycombinator.com/', fate, reason,
      shiftId: null, shiftTitle: '', rescued: false,
    };
  });
}

const ev = (list = []) => list.map((e) => ({ source: e.src || e.source || '来源', title: e.title, url: e.url, at: e.when || e.at || '' }));

function funnelOf(f, day) {
  const byFate = { shift: 0, offtopic: 0, weak: 0, dup: 0, new: 0, ...(f.byFate || {}) };
  return {
    from: day, to: day, scanned: f.scanned || 0,
    dup: byFate.dup, weak: byFate.weak, offtopic: byFate.offtopic, pending: byFate.new, relevant: byFate.shift,
    shifts: f.shifts || 0, formed: f.shifts || 0, emerging: f.emerging || 0, byFate, cards: f.cards || 0,
  };
}

function sourcesOf(seedSources) {
  return seedSources.map((s, i) => ({
    id: s.id,
    kind: s.kind,
    name: s.name,
    desc: s.note || '',
    on: s.enabled !== false,
    builtin: !s.private,
    public: !s.private,
    origin: s.private ? 'private' : s.origin || 'system',
    removable: s.private || Boolean(s.origin),
    watch: s.private ? 1 : s.watch || 1,
    spark: s.spark || null,
    funnel: s.funnel ? { ...s.funnel, at: new Date(Date.now() - 3 * 3600 * 1000).toISOString() } : null,
    runnable: true,
    scanned: s.weekFetched || 0,
    used: s.weekUsed || 0,
    cards: s.weekCards || 0,
    picked: s.weekCards || 0,
    ratio: s.weekFetched ? +((s.weekCards || 0) / s.weekFetched * 100).toFixed(1) : null,
    // 演示用的相对时间：正常的源几小时内更新过，出错的源已连续失败几次
    lastSuccessAt: s.status === 'disabled' ? null : new Date(Date.now() - (s.status === 'ok' ? (i + 1) * 47 : 3 * 86400) * 60000).toISOString(),
    lastErrorAt: s.status === 'error' || s.status === 'warn' ? new Date(Date.now() - 20 * 60000).toISOString() : null,
    consecutiveFailures: s.status === 'error' ? 3 : s.status === 'warn' ? 1 : 0,
    error: s.status === 'error' || s.status === 'warn' ? (s.note || '最近一次抓取失败') : null,
    websiteUrl: '',
  }));
}

const DEMO_DAY = '2026-11-27';
const shiftDemoDay = (day, n) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** 周历翻回去能看到的已结算试做（与战绩里的成了 / 停掉对应）。 */
const DEMO_HISTORY = [
  { id: 'trial-weekly-radar', title: '团队周报自动拆解出跨部门卡点雷达', startDay: '2026-11-11', endDay: '2026-11-18', result: 'go' },
  { id: 'trial-xhs-bot', title: '全自动小红书图文批量起号脚本', startDay: '2026-11-13', endDay: '2026-11-15', result: 'stop' },
];
/** 印谱：最近 35 天每天拍了哪几块板，按固定规律生成，演示稳定。 */
const DEMO_SEALS = Array.from({ length: 35 }, (_, i) => {
  const day = shiftDemoDay(DEMO_DAY, i - 34);
  const pattern = ['', 'try', 'wait,pass', '', 'pass', 'try,wait', 'wait', '', 'try,pass,wait'][i % 9];
  return { day, verdicts: pattern ? pattern.split(',') : [] };
}).filter((d) => d.verdicts.length);

/** 未登录预览用真实的今天：把演示跟进数据里的日子整体平移到 day，周历和印谱才对得上。 */
export function rebaseDemoFollow(follow, day) {
  const delta = Math.round((new Date(`${day}T00:00:00Z`) - new Date(`${DEMO_DAY}T00:00:00Z`)) / 864e5);
  if (!delta || Number.isNaN(delta)) return follow;
  const move = (d) => (d ? shiftDemoDay(d, delta) : d);
  return {
    ...follow,
    trials: follow.trials.map((t) => ({ ...t, startDay: move(t.startDay) })),
    history: follow.history.map((h) => ({ ...h, startDay: move(h.startDay), endDay: move(h.endDay) })),
    seals: follow.seals.map((x) => ({ ...x, day: move(x.day) })),
  };
}

function followOf(f, drops = []) {
  const L = f.ledger;
  const works = L.wins.map((w) => ({ id: w.id, ledgerId: w.id, cardId: '', serial: w.serial, title: w.title, date: w.date, impact: w.impact, svgIcon: w.svgIcon || '' }));
  const records = [
    ...L.wins.map((w) => ({ id: w.id, cardId: '', kind: 'win', title: w.title, date: w.date, outcome: w.impact, tag: '试过，成了', evidenceUrl: '', canReopen: false, reopened: false })),
    ...L.stops.map((s) => ({ id: s.id, cardId: '', kind: 'stop', title: s.title, date: s.when, outcome: s.saved, tag: '试过，停了', evidenceUrl: '', canReopen: false, reopened: false })),
    ...L.goodPasses.map((p) => ({ id: p.id, cardId: '', kind: 'pass', title: p.title, date: p.when, outcome: p.reason, tag: '放过了', evidenceUrl: p.evidenceUrl || '', canReopen: false, reopened: false })),
    ...L.missed.map((m) => ({ id: m.id, cardId: '', kind: 'pass', title: m.title, date: m.when, outcome: m.now, tag: '放过了', evidenceUrl: m.evidenceUrl || '', canReopen: true, reopened: Boolean(m.reopened) })),
  ];
  const usedWeeklyHours = f.trials.reduce((sum, t) => sum + (t.weeklyHours || 0), 0);
  return {
    slots: {
      maxSlots: f.slots.maxSlots, usedSlots: f.trials.length, weeklyBudgetHours: f.slots.weeklyBudgetHours,
      usedWeeklyHours, remainingWeeklyHours: Math.max(0, f.slots.weeklyBudgetHours - usedWeeklyHours),
    },
    trials: f.trials.map(({ blueprint, cardSnapshot, result, notes, ...t }) => ({
      ...t, startDay: shiftDemoDay(DEMO_DAY, 1 - t.day), notes: [...(notes || [])].reverse(), cardId: '', due: t.day >= t.total,
    })),
    history: DEMO_HISTORY,
    seals: DEMO_SEALS,
    waits: f.waits.map(({ cardSnapshot, awakened, ...w }) => ({ ...w, cardId: '', status: awakened ? 'awakened' : 'waiting', hit: Boolean(awakened) })),
    drops: drops.map((d) => ({ id: d.id, text: d.text, status: d.status.startsWith('已排入') ? 'new' : d.status, createdAt: d.when })),
    stats: L.stats,
    achievements: L.badges.map(({ icon, sourceId, ...b }) => b),
    works,
    records,
  };
}

const DEMO_USER = { id: 'demo-owner', username: 'demo', displayName: '演示用户', role: 'owner' };

/** 演示用的服务商资料和模型单价节选自后端目录快照。 */
const DEMO_PROVIDERS = [
  {"id":"openai","name":"OpenAI","mark":"O","baseUrl":"https://api.openai.com/v1","keyUrl":"https://platform.openai.com/api-keys","keyPrefix":"sk-proj-","blurb":"通用推理与写作","recommended":false,"picks":{"write":"gpt-6.2-sol","cheap":"gpt-6-luna"}},
  {"id":"anthropic","name":"Anthropic","mark":"A","baseUrl":"https://api.anthropic.com","keyUrl":"https://console.anthropic.com/settings/keys","keyPrefix":"sk-ant-","blurb":"擅长长文与写作","recommended":false,"picks":{"write":"claude-sonnet-5-5","cheap":"claude-haiku-5-5"}},
  {"id":"deepseek","name":"DeepSeek","mark":"D","baseUrl":"https://api.deepseek.com/v1","keyUrl":"https://platform.deepseek.com/api_keys","keyPrefix":"sk-","blurb":"国内直连 · 价格低","recommended":false,"picks":{"write":"deepseek-v4-pro","cheap":"deepseek-flash"}},
  {"id":"qwen","name":"通义千问","mark":"千","baseUrl":"https://dashscope.aliyuncs.com/compatible-mode/v1","keyUrl":"https://bailian.console.aliyun.com/","keyPrefix":"sk-","blurb":"阿里云百炼 · 国内直连","recommended":false,"picks":{"write":"qwen4-max","cheap":"qwen4-35b-a3b"}},
  {"id":"moonshot","name":"Kimi","mark":"K","baseUrl":"https://api.moonshot.cn/v1","keyUrl":"https://platform.moonshot.cn/console/api-keys","keyPrefix":"sk-","blurb":"长上下文 · 国内直连","recommended":false,"picks":{"write":"kimi-k3.1-pro","cheap":"kimi-k3"}},
  {"id":"zhipu","name":"智谱","mark":"智","baseUrl":"https://open.bigmodel.cn/api/paas/v4","keyUrl":"https://open.bigmodel.cn/usercenter/apikeys","keyPrefix":"id.secret","blurb":"国内直连 · 有免费模型","recommended":false,"picks":{"write":"glm-5.4","cheap":"glm-5.3-flash"}},
  {"id":"openrouter","name":"OpenRouter","mark":"R","baseUrl":"https://openrouter.ai/api/v1","keyUrl":"https://openrouter.ai/keys","keyPrefix":"sk-or-","blurb":"一个 Key 用几百个模型","recommended":true,"picks":{"write":"openai/gpt-6.2-sol","cheap":"qwen/qwen4-35b-a3b"}},
  {"id":"custom","name":"自定义接口","mark":"＋","baseUrl":"","keyUrl":"","keyPrefix":"","blurb":"OpenAI 兼容接口","recommended":false,"picks":{"write":"","cheap":""}}
];
export const DEMO_MODELS = {
  openai: [
    {"id":"gpt-6.2-sol","name":"GPT-6.2 Sol","contextWindow":1050000,"inputCostPerM":2,"outputCostPerM":10,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-11-17","inCatalog":true},
    {"id":"gpt-6-luna","name":"GPT-6 Luna","contextWindow":1050000,"inputCostPerM":0.1,"outputCostPerM":0.5,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-09-22","inCatalog":true},
    {"id":"gpt-6.2-astra","name":"GPT-6.2 Astra","contextWindow":1050000,"inputCostPerM":8,"outputCostPerM":40,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-11-17","inCatalog":true}
  ],
  anthropic: [
    {"id":"claude-sonnet-5-5","name":"Claude Sonnet 5.5","contextWindow":1000000,"inputCostPerM":2,"outputCostPerM":10,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-09-28","inCatalog":true},
    {"id":"claude-haiku-5-5","name":"Claude Haiku 5.5","contextWindow":1000000,"inputCostPerM":0.1,"outputCostPerM":0.5,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-10-07","inCatalog":true},
    {"id":"claude-fable-5-2","name":"Claude Fable 5.2","contextWindow":1000000,"inputCostPerM":8,"outputCostPerM":40,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-11-09","inCatalog":true}
  ],
  deepseek: [
    {"id":"deepseek-v4-pro","name":"DeepSeek V4 Pro","contextWindow":1048576,"inputCostPerM":0.66,"outputCostPerM":1.98,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-08-13","inCatalog":true},
    {"id":"deepseek-flash","name":"DeepSeek V4.1 Flash 1017","contextWindow":1048576,"inputCostPerM":0.15,"outputCostPerM":0.6,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-10-17","inCatalog":true},
    {"id":"deepseek-v4-flash","name":"DeepSeek V4 Flash","contextWindow":1048576,"inputCostPerM":0.15,"outputCostPerM":0.6,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-10-17","inCatalog":true}
  ],
  qwen: [
    {"id":"qwen4-max","name":"Qwen4 Max","contextWindow":1000000,"inputCostPerM":1.497163,"outputCostPerM":4.491489,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-11-16","inCatalog":true},
    {"id":"qwen4-35b-a3b","name":"Qwen4 35B-A3B","contextWindow":1000000,"inputCostPerM":0.059939,"outputCostPerM":0.359633,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-12-04","inCatalog":true}
  ],
  moonshot: [
    {"id":"kimi-k3.1-pro","name":"Kimi K3.1 Pro","contextWindow":1048576,"inputCostPerM":1.9437,"outputCostPerM":10.1671,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-10-23","inCatalog":true},
    {"id":"kimi-k3","name":"Kimi K3","contextWindow":1048576,"inputCostPerM":2.9879,"outputCostPerM":14.9395,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-07-16","inCatalog":true},
    {"id":"kimi-k3.1-pro-highspeed","name":"Kimi K3.1 Pro Highspeed","contextWindow":1048576,"inputCostPerM":3.8874,"outputCostPerM":20.3342,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-10-23","inCatalog":true}
  ],
  zhipu: [
    {"id":"glm-5.4","name":"GLM-5.4","contextWindow":1000000,"inputCostPerM":1.19516,"outputCostPerM":4.18306,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-11-23","inCatalog":true},
    {"id":"glm-5.3-flash","name":"GLM-5.3-Flash","contextWindow":1000000,"inputCostPerM":0.11952,"outputCostPerM":0.41831,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-08-26","inCatalog":true},
    {"id":"glm-5.3-flashx","name":"GLM-5.3-FlashX","contextWindow":1000000,"inputCostPerM":0.29879,"outputCostPerM":1.04577,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-09-18","inCatalog":true}
  ],
  openrouter: [
    {"id":"openai/gpt-6.2-sol","name":"GPT-6.2 Sol","contextWindow":1050000,"inputCostPerM":2,"outputCostPerM":10,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-11-17","inCatalog":true},
    {"id":"qwen/qwen4-35b-a3b","name":"Qwen4 35B-A3B","contextWindow":1048576,"inputCostPerM":0.06,"outputCostPerM":0.36,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-12-04","inCatalog":true},
    {"id":"z-ai/glm-5.4","name":"GLM-5.4","contextWindow":1048576,"inputCostPerM":1.4,"outputCostPerM":4.4,"structuredOutput":true,"toolCall":true,"releaseDate":"2026-11-23","inCatalog":true}
  ],
  custom: [

  ]
};

export function createDemoFixtures() {
  const seed = createSeedState();
  const day = seed.today.day;
  const sources = sourcesOf(seed.signals.sources);
  const funnel = { today: funnelOf(seed.signals.funnel.today, day), week: funnelOf(seed.signals.funnel.week, day) };
  const { activeTab, defaultLaunchTarget, ...settings } = seed.settings;
  settings.pushLogs = settings.pushLogs.map((l) => ({ ...l, ok: l.status !== 'failed', channel: 'serverchan' }));

  const state = {
    brand: 'nian',
    bootstrapped: true,
    day,
    maxCards: 3,
    llm: { provider: 'deepseek', live: true },
    profile: { hours: 8, budget: 300, pushTime: settings.pushTime, confirmed: true },
    profileReady: true,
    profileMissing: [],
    run: { stage: 'done', note: '', error: null, scanned: seed.today.scannedCount, startedAt: `${day}T07:20:00+08:00`, finishedAt: `${day}T07:38:00+08:00` },
    seenAt: seed.today.seenAt,
    finishedAt: null,
    today: { ...seed.today, statusReason: '', emptyNote: '' },
    follow: followOf(seed.follow, seed.signals.drops),
    sources,
    signals: { funnel, shifts: funnel.today.formed, emerging: funnel.today.emerging, sources, drops: seed.signals.drops.map(({ id, text, status }) => ({ id, text, status })) },
    // 信源 v3：「丢给小念」弹窗底部的「最近丢的」。站长贴的链接读到全文后标题、字数随投递存下。
    drops: [
      { id: 'dr-0', text: 'https://mp.weixin.qq.com/s/agent-memory', title: 'Agent 记忆的三种做法，以及我们踩过的坑', quality: 'full', chars: 5956, dest: 'daily', status: 'new', at: new Date(Date.now() - 40 * 60000).toISOString() },
      ...seed.signals.drops.map(({ id, text, status }, i) => ({ id, text, status, title: null, quality: null, chars: null, dest: 'daily', at: new Date(Date.now() - (2 - i) * 86400000).toISOString() })),
    ],
    me: seed.me,
    settings,
  };

  const shifts = seed.signals.shifts.map(({ evidence, who, ...s }) => ({ ...s, stage: 'formed', evidence: ev(evidence) }));
  const emerging = seed.signals.emerging.map(({ clues, sentToWait, ...e }) => ({ ...e, stage: 'emerging', sentToWaitId: sentToWait ? 'wait-demo' : null, evidence: ev(clues) }));
  const items = [
    ...seed.signals.items.map(({ source, author, when, excerpt, ...it }) => ({ ...it, source, sourceName: source, from: author, at: when, summary: excerpt })),
    ...fillerItems(day),
  ];
  const cards = seed.signals.cardHistory.map(({ decision, ...c }) => ({ ...c, decision: decision ? { v: decision, reason: '', at: `${c.day}T09:00:00+08:00` } : null }));

  const connections = ['deepseek', 'anthropic'].map(id => {
    const p = DEMO_PROVIDERS.find(p => p.id === id);
    const at = day + 'T07:10:00+08:00';
    const models = structuredClone(DEMO_MODELS[id]);
    return { id: 'conn-' + id, name: p.name, providerId: id, baseUrl: p.baseUrl, enabled: true,
      keyHint: id === 'anthropic' ? 'sk-ant-••••a3f9' : 'sk-••••d7e2', models, updatedAt: at,
      check: { at, ok: true, code: '', message: '', ms: 312, count: models.length } };
  });
  const cheap = { connectionId: 'conn-deepseek', model: 'deepseek-flash' };
  const write = { connectionId: 'conn-anthropic', model: 'claude-sonnet-5-5' };
  const modelConfig = {
    version: 3, catalogSyncedAt: '2026-12-07T13:29:33.614Z', providers: structuredClone(DEMO_PROVIDERS), connections,
    routing: { default: cheap, write, sift: null, refine: null, learn: write },
    effective: { write, sift: cheap, refine: cheap, learn: write }, live: true,
  };
  const days = [24, 28, 31, 27, 35, 32, 37].map((calls, i) => ({
    day: new Date(Date.parse(day) - (6 - i) * 864e5).toISOString().slice(0, 10), calls, cost: calls * 0.002,
  }));

  const f = seed.follow;
  const snapshots = {};
  for (const t of f.trials) snapshots[`trial:${t.id}`] = t.cardSnapshot || null;
  for (const w of f.waits) snapshots[`wait:${w.id}`] = w.cardSnapshot || null;
  for (const r of [...f.ledger.wins, ...f.ledger.stops, ...f.ledger.goodPasses, ...f.ledger.missed]) snapshots[`ledger:${r.id}`] = r.cardSnapshot || null;

  const now = Date.now();
  return {
    user: DEMO_USER,
    state,
    snapshots,
    signals: { shifts, emerging, items, cards },
    modelConfig,
    modelUsage: { days, calls: days.reduce((sum, d) => sum + d.calls, 0), cost: days.reduce((sum, d) => sum + d.cost, 0), partial: false },
    sessions: [
      { id: 'sess-current', current: true, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Chrome/140.0 Safari/537.36', ip: '127.0.0.1', createdAt: new Date(now - 3 * 3600e3).toISOString(), lastSeenAt: new Date(now - 60e3).toISOString() },
      { id: 'sess-phone', current: false, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile Safari/604.1', ip: '192.168.1.23', createdAt: new Date(now - 2 * 864e5).toISOString(), lastSeenAt: new Date(now - 5 * 3600e3).toISOString() },
    ],
    users: [
      { ...DEMO_USER, disabled: false, lastLoginAt: new Date(now - 3 * 3600e3).toISOString() },
      { id: 'demo-friend', username: 'xiaoming', displayName: '小明', role: 'user', disabled: false, lastLoginAt: new Date(now - 4 * 864e5).toISOString() },
    ],
    feedback: [
      { id: 'fb-3', kind: 'bug', text: '手机上「在等」便签往左滑删除时，偶尔会把旁边那张也带走，刷新一下又回来了。', contact: '', page: '跟进', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile Safari/604.1', createdAt: new Date(now - 2 * 3600e3).toISOString(), user: { username: 'xiaoming', displayName: '小明' } },
      { id: 'fb-2', kind: 'idea', text: '希望信号能按我关心的话题再分一下组，比如 AI 工具、投资分开看。另外能不能每周日给我一封总结？', contact: '', page: '信号', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Chrome/140.0', createdAt: new Date(now - 5 * 3600e3).toISOString(), user: { username: 'xiaoming', displayName: '小明' } },
      { id: 'fb-1', kind: 'other', text: '整体很喜欢这个纸墨的感觉，加油！', contact: '微信 sky_2049', page: '今日', ua: 'Mozilla/5.0 (Linux; Android 15) MicroMessenger/8.0', createdAt: new Date(now - 26 * 3600e3).toISOString(), user: null },
    ],
    feedbackUnseen: 2,
  };
}
