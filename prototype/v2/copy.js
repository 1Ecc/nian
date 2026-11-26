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
    { id: 'me', label: '目标（我）', hash: '#/me' },
  ],
  ambitionLabel: {
    altitude: '高度 · 跨界',
    depth: '深度 · 单人破壁',
    breadth: '广度 · 跨界组合',
    wildcard: '破圈野卡',
    avoid: '避坑 · 敢说不',
  },
  decisionLabel: {
    try: '试一下',
    wait: '再等等',
    pass: '不做',
  },
  passReasons: ['本周精力顾不上', '方向不对路', '门槛还是太高'],
  passComfort: '记下了，清醒的拒绝也是资产。一个月后回头看这步放得对不对。',
  stopComfort: '及时止损，省下的时间留给更值得的念头。这次踩坑已写入战绩簿。',
  winCongrats: '成了！这张蓝图金卡已收入作品陈列柜。要不要顺手把新能力写入「你的筹码」？',
  refineCapsules: [
    { key: 'cut_4h', label: '砍到周末 4 小时能做完' },
    { key: 'shift_angle', label: '换个更刁钻的切口' },
    { key: 'critique', label: '模拟挑剔用户泼冷水' },
    { key: 'retool', label: '按我手头的工具重配配方' },
  ],
  dimensions: [
    { id: 'side_project', name: '个人作品 / 副业', hint: '单人可闭环、能带来真实正反馈的作品或收入探索' },
    { id: 'career', name: '职场破局 / 组织创新', hint: '用 AI 重构既有工作流或拿出能服众的产品样板' },
    { id: 'dream', name: '远方梦想（北极星）', hint: '当下还做不了、但值得长期攒积木的长期愿景' },
    { id: 'skill', name: '想突破的新能力', hint: '跨过门槛就能放大其它所有目标的硬核杠杆技能' },
    { id: 'custom', name: '其他念头轨道', hint: '不设限，只要够具体、有真实时间预算' },
  ],
  dropGuide: '刷到一条线索，或心里刚冒出个念头？丢给我。可以选择下次日批帮你评估，或直接种进「在等」替你守着。',
  emptyToday: (scanned) => `今天替你看了 ${scanned} 条，没有够格打扰你的事，所以早上没叫你。去信号页看看过程？`,
  closingBanner: (count, durationText) => `今天的 ${count} 个念头都落定了，用时 ${durationText}。今天不用再刷了，去创造吧。`,
  morningMessage: (scanned, count, due, awakened) => {
    if (count > 0) return `早，今天替你看了 ${scanned} 条，值得你出手的念头有 ${count} 个。`;
    return `今天没有新的机会卡，但有 ${due} 件试做到期、${awakened} 个念头等到了契机。`;
  },
  launchTargets: [
    { id: 'claude-code', name: 'Claude Code', tag: 'CLI · CLAUDE.md + prompt.md' },
    { id: 'codex', name: 'Codex', tag: 'CLI · AGENTS 规格包' },
    { id: 'cursor', name: 'Cursor', tag: 'Rules + 分步任务指令' },
    { id: 'muse', name: 'Muse / 豆包 / 通用', tag: '高密度单段开工简报' },
    { id: 'bundle', name: '蓝图分享长图', tag: 'Canvas 高清长图导出' },
  ],
};
