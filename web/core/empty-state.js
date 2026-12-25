// 统一空状态的文案与下一步：说明为什么空、给一个动作。

/** 空状态属于哪一种：还没跑 / 正在跑 / 跑失败 / 确实没有。 */
export function emptyStateKind(state, ui = {}) {
  const run = state.run;
  if (ui.runningNow || (run && ['fetching', 'sifting', 'translating', 'reading', 'ranking', 'writing'].includes(run.stage))) return 'running';
  if (run?.stage === 'failed') return 'failed';
  if (!run || !state.llm?.live) return 'idle';
  return 'nothing';
}

/**
 * scope: 'signals' | 'follow'，只影响措辞；kind 缺省时按当前运行状态判断。
 * 返回 { kind, title, body, actions: [{ label, action, primary?, tab?, href? }] }，
 * action 取值：refresh-state / run-now / open-settings-tab / signal-tab / link。
 */
export function describeEmptyState(state, ui = {}, { scope = 'signals', kind = emptyStateKind(state, ui) } = {}) {
  const hasModel = Boolean(state.llm?.live);
  const canScan = ui.canScan !== false;
  const dailyTime = state.settings?.dailyTime || '06:30';
  const run = state.run;
  const what = scope === 'follow' ? '在试的事' : '变化';
  if (kind === 'running') {
    if (['reading', 'ranking', 'writing'].includes(run?.stage)) {
      return {
        kind,
        title: '小念正在按你的情况写今天的卡…',
        body: '一般要 1~2 分钟。不用守着，写好会自动出现在今日。',
        actions: [{ label: '去今日看进度', action: 'link', href: '#/today' }],
      };
    }
    return {
      kind,
      title: '小念正在翻今天的信源…',
      body: `抓完、归并后，${scope === 'follow' ? '值得动手的事会出现在今日卡片里' : '这里就会出现归并出的变化'}，一般要 1~2 分钟。`,
      actions: [{ label: '刷新状态', action: 'refresh-state' }],
    };
  }
  if (kind === 'failed') {
    return {
      kind,
      title: '今天这一轮没跑完。',
      body: run?.error ? `原因：${run.error}` : '抓取或整理中途出了问题。已抓到的内容还在，可以再试一次。',
      actions: [canScan
        ? { label: '重试一次', action: 'run-now', primary: true }
        : { label: '刷新状态', action: 'refresh-state' }],
    };
  }
  if (kind === 'idle' && !hasModel && scope === 'follow') {
    return {
      kind,
      title: `手头还没有${what}。`,
      body: '在今日卡片里点“试一下”，就会出现在这里。想每天都有新卡，接上你自己的模型。',
      actions: [
        { label: '去今日看看', action: 'link', href: '#/today', primary: true },
        { label: '接上我的模型', action: 'open-settings-tab', tab: 'models' },
      ],
    };
  }
  if (kind === 'idle') {
    return {
      kind,
      title: hasModel ? '今天还没开始扫描。' : '还没接上你自己的模型。',
      body: !hasModel
        ? '公共信号每天照常更新；接上模型后，小念才能按你的情况挑选、写卡。'
        : canScan
          ? `点一下“现在扫描”，小念会去翻信源并归并出${what === '变化' ? '今天的变化' : '值得动手的事'}。`
          : `每天 ${dailyTime} 小念会自动翻信源，归并出${what === '变化' ? '今天的变化' : '值得动手的事'}。`,
      actions: [!hasModel
        ? { label: '去配置模型', action: 'open-settings-tab', tab: 'models', primary: true }
        : canScan
          ? { label: '现在扫描今天', action: 'run-now', primary: true }
          : { label: '改写卡时间', action: 'open-settings-tab', tab: 'push' }],
    };
  }
  return {
    kind,
    title: scope === 'follow' ? `手头还没有${what}。` : '今天没有值得你看的变化。',
    body: scope === 'follow'
      ? '在今日卡片里点“试一下”，就会出现在这里。宁缺毋滥，没有够格的事不会硬凑。'
      : '宁缺毋滥：看过的信息里没有够格的变化，就不硬凑。想知道每条为什么被略过，可以去看漏斗里的条目。',
    actions: [scope === 'follow'
      ? { label: '去今日看看', action: 'link', href: '#/today' }
      : { label: '看看被略过的条目', action: 'signal-tab', tab: 'items' }],
  };
}
