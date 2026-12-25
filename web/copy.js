export const COPY = {
  brand: {
    name: '小念',
    en: 'Nian',
    slogan: '接住你心里一闪而过的念头，平时替你养着，时机到了叫醒你。',
  },
  nav: [
    { id: 'today', label: '今日', hash: '#/today' },
    { id: 'follow', label: '跟进', hash: '#/follow' },
    { id: 'signals', label: '信号', hash: '#/signals' },
    { id: 'me', label: '我', hash: '#/me' },
  ],
  decisionLabel: {
    try: '试一下',
    wait: '再等等',
    pass: '不做',
  },
  decisionMark: {
    try: '试',
    wait: '等',
    pass: '放',
  },
  decisionReasons: {
    try: ['投入小，试了再说', '和我的方向对得上', '正好现在想做'],
    wait: ['证据还不够', '这周时间紧', '想看别人先跑通'],
    pass: ['本周精力顾不上', '方向不对路', '门槛还是太高'],
  },
  passReasons: ['本周精力顾不上', '方向不对路', '门槛还是太高'],
  stopComfort: '及时止损，省下的时间留给更值得的念头。',
  winCongrats: '成了！已放进「战绩 → 作品卡册」。要不要顺手把新能力记入「我的条件」？',
  refineCapsules: [
    { key: 'cut_4h', label: '砍到周末 4 小时' },
    { key: 'shift_angle', label: '换个切口' },
    { key: 'critique', label: '泼泼冷水' },
    { key: 'retool', label: '按我手头的工具重配' },
  ],
  dimensions: [
    {
      id: 'career',
      name: '职业',
      icon: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
      openingPrompt: '我们先定个大概方向吧，这样我才知道平时在职业上替你盯什么机会。你现在更像哪种状态？',
      initialOptions: [
        '本职工作里想做出能服众的 AI 突破 / 创新项目',
        '想往更高岗位、转岗或拓宽职业天花板',
        '还没想具体，先聊聊我现在的工作状态',
      ],
    },
    {
      id: 'interest',
      name: '兴趣',
      icon: '<path d="M12 3a9 9 0 1 0 9 9c0-.9-.7-1.5-1.5-1.5h-1.8a1.7 1.7 0 0 1-1.6-2.2l.4-1.2A4 4 0 0 0 12 3Z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="14.5" cy="8.5" r="1"/>',
      openingPrompt: '聊聊你真正着迷的事吧——兴趣往往藏着最持久的创造欲。你现在更接近哪一种？',
      initialOptions: [
        '心里有个一直眼馋想做出来的作品 / 小产品',
        '想把某个兴趣往副业或内容影响力上试探',
        '还没想具体，先聊聊我平时真正着迷的事',
      ],
    },
    {
      id: 'efficiency',
      name: '效率提升',
      icon: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
      openingPrompt: '效率提升最怕泛泛装工具，我们先找准最卡你的那个环节。你更想先动哪一块？',
      initialOptions: [
        '想用 AI 重构我每天最烦的重复工作流',
        '想搭一套趁手的个人知识 / 创作 / 协作工具链',
        '还没想具体，先聊聊我现在最耗精力的事',
      ],
    },
    {
      id: 'finance',
      name: '金融',
      icon: '<circle cx="12" cy="12" r="9"/><path d="M14.8 9a3 3 0 0 0-5.3-1.2c-.8 1-.3 2.5 1.2 3l2.6.8c1.5.5 2 2 1.2 3a3 3 0 0 1-5.3-1.2M12 6v12"/>',
      openingPrompt: '聊钱和机会最讲究坦诚和风险边界。你目前在金融与收入上更看重哪件事？',
      initialOptions: [
        '想找一个靠个人杠杆、低成本试错的新收入来源',
        '想盯住 AI 带来的新商业红利或资产机会',
        '还没想具体，先聊聊我目前的财务期待和风险偏好',
      ],
    },
    {
      id: 'health',
      name: '健康',
      icon: '<path d="M12 20s-7-4.5-9-9a5.2 5.2 0 0 1 9-3.6A5.2 5.2 0 0 1 21 11c-2 4.5-9 9-9 9Z"/>',
      openingPrompt: '所有长期创造都建立在好精力上。聊到健康，你最近最先想改善哪方面？',
      initialOptions: [
        '想改善作息、睡眠或日常精力续航',
        '想建立能长期坚持的运动或饮食习惯',
        '还没想具体，先聊聊我现在身体和精力的状态',
      ],
    },
    {
      id: 'growth',
      name: '成长',
      icon: '<path d="M12 20V9"/><path d="M12 13c-4 0-6-3-6-7 4 0 6 3 6 7Z"/><path d="M12 11c0-4 2-7 6-7 0 4-2 7-6 7Z"/>',
      openingPrompt: '这几年很多以前需要学半年的能力，借助 AI 门槛突然塌了一半。你更想在哪块跃迁？',
      initialOptions: [
        '想借 AI 跨过一项以前觉得门槛很高的硬技能',
        '想系统拓宽认知视野，打破信息茧房',
        '还没想具体，先聊聊我最近最想补齐的地方',
      ],
    },
    {
      id: 'other',
      name: '其他',
      icon: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
      openingPrompt: '不设框架也没关系，很多好方向一开始都说不清属于哪一栏。你想从哪聊起？',
      initialOptions: [
        '心里刚冒出一个说不清归类的新念头',
        '有一件拖了很久、但总惦记着的事',
        '还没想具体，先随便聊聊我最近的想法',
      ],
    },
  ],
  conditionMeta: [
    { key: 'invest', label: '能投入的', hint: '每周能腾出的时间与每月预算上限' },
    { key: 'have', label: '你有的', hint: '已有技能、工具栈、资源与做成的作品' },
    { key: 'wont', label: '不做的', hint: '明确排斥的方向，推卡时硬过滤' },
    { key: 'limits', label: '限制的', hint: '现实节奏与客观环境约束' },
  ],
  dropGuide: '刷到一条线索，或心里刚冒出个念头？丢给我。可以选择明天早上自动筛选时优先评估，或直接放进「在等」替你守着。',
  dropGuideNoModel: '刷到一条线索，或心里刚冒出个念头？丢给我，先替你记下。接上你自己的模型后，小念会在写卡时优先评估它，或替你守着「在等」的条件。',
  /** 五类行动杠杆：一个小几何符号 + 一句人话（悬停时显示）。 */
  signalKinds: [
    { id: '作品', label: '作品', en: 'WORKS', tooltip: '别人已经拼出来、跑通了，配方可以直接照着抄。', sub: '有人已经做出来了', glyph: '<rect x="1.5" y="1.5" width="9" height="9" rx="1.6"/>' },
    { id: '能力', label: '能力', en: 'ABILITY', tooltip: '模型解锁了以前做不到的事，一堵墙变薄了。', sub: '模型会了新本事', glyph: '<circle cx="6" cy="6" r="4.8"/>' },
    { id: '工具', label: '工具', en: 'TOOLS', tooltip: '多了趁手的新积木，或者关键一环变便宜、变快了。', sub: '多了顺手的积木', glyph: '<path d="M6 1 11 10.5H1z"/>' },
    { id: '渠道', label: '渠道', en: 'CHANNEL', tooltip: '多了一个能被人看见、能收到钱的新入口。', sub: '多了被看见的地方', glyph: '<path d="M6 .8 11.2 6 6 11.2.8 6z"/>' },
    { id: '规则', label: '规则', en: 'RULES', tooltip: '平台或厂商改了规矩：一扇门开了，或者正在关上。', sub: '规矩变了', glyph: '<path d="M1.5 11V5.5a4.5 4.5 0 0 1 9 0V11z"/>' },
  ],
  /** 条目去向：一枚小方印 + 名字 + 悬停解释。 */
  fateMeta: {
    shift: { label: '归进变化', short: '归进变化', seal: '入', tip: '和别的几条说的是同一件“以前不行、现在行了”的事，合并成了一个变化' },
    offtopic: { label: '和你无关', short: '和你无关', seal: '略', tip: '看过了，判断它不会改变你能做的事' },
    weak: { label: '分量不够', short: '分量不够', seal: '浅', tip: '分数没过线，或今天没轮上细看。可以捞回来' },
    dup: { label: '别处说过', short: '别处说过', seal: '重', tip: '同一件事已经有更完整的一条，这条就不重复算了' },
  },
  closingBanner: (count, durationText) => `今天的 ${count} 件事拍完了，用时 ${durationText}。`,
};

export const BADGE_ICONS = {
  'ach-first-win': '<path d="M12 3l2.4 5 5.6.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.6-.8Z"/>',
  'ach-one-night': '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
  'ach-cut-4h': '<path d="M4 20L20 4M9 4h11v11"/><circle cx="7" cy="17" r="2.5"/>',
  'ach-prompt-launch': '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2Z"/>',
  'ach-good-pass': '<path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3Z"/><path d="m9.5 12 2 2 3.5-4"/>',
  'ach-five-pass': '<circle cx="12" cy="12" r="8"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
  'ach-clean-stop': '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 12h6"/>',
  'ach-reopen-pick': '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  'ach-plant-seed': '<path d="M12 20V9"/><path d="M12 13c-4 0-6-3-6-7 4 0 6 3 6 7Z"/><path d="M12 11c0-4 2-7 6-7 0 4-2 7-6 7Z"/>',
  'ach-wait-wind': '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a2.5 2.5 0 1 1-2.5 2.5M3 19h8"/>',
  'ach-promote-emerging': '<circle cx="12" cy="12" r="3"/><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/>',
  'ach-cross-field': '<circle cx="12" cy="12" r="9"/><polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5"/>',
  'ach-wild-hunter': '<polygon points="12,3 15,9.5 21,12 15,14.5 12,21 9,14.5 3,12 9,9.5"/>',
  'ach-dual-track': '<circle cx="8" cy="12" r="4.5"/><circle cx="16" cy="12" r="4.5"/><path d="M12 7.5v9"/>',
};
