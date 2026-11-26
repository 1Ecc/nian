// 纯前端「装填发射」规格生成、本地文件下载与 Canvas 2x 蓝图金卡分享长图绘制

export function buildLaunchArtifacts(card, target) {
  const bp = card.blueprint || {
    serial: card.serial || '#NIAN-DRAFT',
    coreBet: card.yours,
    mvpScope: card.test?.steps?.slice(0, 2) || ['完成最小验证切片'],
    nonGoals: ['不引入多余平台依赖', '超出止损线立即停手'],
    recipe: card.recipe?.tools || [],
    steps: card.test?.steps || [],
    passLine: card.test?.pass || '',
    stopLine: card.test?.stop || '',
  };

  const recipeMd = (bp.recipe || []).map((t) => `- **${t.name}**：${t.role}`).join('\n');
  const stepsMd = (bp.steps || []).map((s, i) => `${i + 1}. ${s}`).join('\n');

  const promptMd = `# ${bp.serial} · ${card.title}\n\n` +
    `## 核心赌注\n${bp.coreBet}\n\n` +
    `## 严格 MVP 边界\n${(bp.mvpScope || []).map((s) => `- ${s}`).join('\n')}\n\n` +
    `## 明确不做\n${(bp.nonGoals || []).map((s) => `- ${s}`).join('\n')}\n\n` +
    `## 造物配方分工\n${recipeMd}\n\n` +
    `## 分步执行清单\n${stepsMd}\n\n` +
    `## 赢与停标准\n- **成立标准**：${bp.passLine}\n- **止损线**：${bp.stopLine}\n`;

  const claudeMd = `# CLAUDE.md · 任务约束（由小念 Nian ${bp.serial} 生成）\n` +
    `- 目标：只实现「${card.title}」最小可演示验证。\n` +
    `- 禁止越界：${(bp.nonGoals || []).join('；')}\n` +
    `- 验收硬指标：${bp.passLine}\n` +
    `- 止损红线：${bp.stopLine}\n`;

  const blueprintJson = JSON.stringify({ serial: bp.serial, title: card.title, goal: card.goal, ambitionType: card.ambitionType, ...bp }, null, 2);

  if (target === 'claude-code') {
    return {
      filename: `${bp.serial.replace('#', '').toLowerCase()}-claude-spec.md`,
      previewLabel: 'Claude Code 启动指令 + prompt.md / CLAUDE.md 规格',
      command: `cat <<'EOF' > prompt.md\n${promptMd}EOF\nclaude "请先阅读当前目录 CLAUDE.md 与 prompt.md，按分步执行清单完成第 1 步最小验证并汇报结果。"`,
      files: { 'prompt.md': promptMd, 'CLAUDE.md': claudeMd, 'blueprint.json': blueprintJson },
    };
  }
  if (target === 'codex') {
    return {
      filename: `${bp.serial.replace('#', '').toLowerCase()}-codex-task.md`,
      previewLabel: 'Codex CLI 任务指令 + AGENTS.md 片段',
      command: `codex exec "阅读 prompt.md 中的 ${bp.serial} 蓝图规格，严格守住 MVP 边界，仅完成第 1~2 步最小闭环并运行验证。"\n\n---\n${promptMd}`,
      files: { 'prompt.md': promptMd, 'AGENTS.md': claudeMd, 'blueprint.json': blueprintJson },
    };
  }
  if (target === 'cursor') {
    return {
      filename: `${bp.serial.replace('#', '').toLowerCase()}-cursor-rules.md`,
      previewLabel: 'Cursor Rules + 分步任务提示词',
      command: `【粘贴到 Cursor Composer】\n请严格依据以下小念蓝图 ${bp.serial} 开工，每完成一步先自检再继续：\n\n${promptMd}`,
      files: { 'prompt.md': promptMd, '.cursorrules': claudeMd, 'blueprint.json': blueprintJson },
    };
  }
  if (target === 'muse') {
    return {
      filename: `${bp.serial.replace('#', '').toLowerCase()}-brief.txt`,
      previewLabel: '高密度单段开工简报（适配对话型 Agent）',
      command: `请作为我的执行搭档，严格按这份【小念蓝图 ${bp.serial}】帮我完成「${card.title}」：\n1) 核心目标：${bp.coreBet}\n2) 造物配方：${(bp.recipe || []).map((t) => `${t.name}(${t.role})`).join(' + ')}\n3) 前两步立刻要做的事：${(bp.steps || []).slice(0, 2).join(' → ')}\n4) 成立标准：${bp.passLine}；超过止损线（${bp.stopLine}）立即提醒我收手。先给我第 1 步的可执行产出。`,
      files: { 'brief.txt': promptMd, 'blueprint.json': blueprintJson },
    };
  }
  return {
    filename: `${bp.serial.replace('#', '').toLowerCase()}-blueprint.json`,
    previewLabel: '蓝图分享长图（前端 Canvas 2x 高清渲染）',
    command: blueprintJson,
    files: { 'prompt.md': promptMd, 'CLAUDE.md': claudeMd, 'blueprint.json': blueprintJson },
  };
}

export function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wrapText(ctx, text, maxWidth) {
  const chars = Array.from(String(text || ''));
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function renderBlueprintShareDataUrl(card, ambitionText, isDark = false) {
  const bp = card.blueprint || {
    serial: card.serial || '#NIAN-DRAFT',
    coreBet: card.yours,
    recipe: card.recipe?.tools || [],
    steps: card.test?.steps || [],
    passLine: card.test?.pass || '',
    stopLine: card.test?.stop || '',
  };

  const w = 720;
  const pad = 44;
  const innerW = w - pad * 2;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = '600 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const titleLines = wrapText(probe, card.title, innerW);
  probe.font = '400 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const betLines = wrapText(probe, bp.coreBet, innerW - 28);
  const stepLinesCount = (bp.steps || []).slice(0, 4).reduce((acc, s) => acc + wrapText(probe, `• ${s}`, innerW - 28).length, 0);
  const passLines = wrapText(probe, `成立标准：${bp.passLine}`, innerW - 28);
  const stopLines = wrapText(probe, `止损红线：${bp.stopLine}`, innerW - 28);

  const h = 300 + titleLines.length * 38 + betLines.length * 26 + (bp.recipe?.length || 1) * 32 + stepLinesCount * 26 + (passLines.length + stopLines.length) * 26;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (isDark) {
    bg.addColorStop(0, '#1E1A12');
    bg.addColorStop(1, '#14130F');
  } else {
    bg.addColorStop(0, '#FFFDF7');
    bg.addColorStop(1, '#FAF2DC');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const gold = isDark ? '#E0B45A' : '#9A6B16';
  const ink = isDark ? '#F3F2EE' : '#161618';
  const ink2 = isDark ? '#B1B3BA' : '#52545A';
  const boxBg = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.78)';

  ctx.strokeStyle = isDark ? 'rgba(224,180,90,0.48)' : 'rgba(184,134,45,0.52)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  let y = 58;
  ctx.fillStyle = gold;
  ctx.font = '600 15px "SF Mono", ui-monospace, monospace';
  ctx.fillText(`NIAN BLUEPRINT  ${bp.serial}`, pad, y);
  ctx.textAlign = 'right';
  ctx.fillText(ambitionText || '高度 · 蓝图金卡', w - pad, y);
  ctx.textAlign = 'left';

  y += 42;
  ctx.fillStyle = ink;
  ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  for (const line of titleLines) {
    ctx.fillText(line, pad, y);
    y += 38;
  }

  y += 10;
  ctx.fillStyle = boxBg;
  const betBoxH = 38 + betLines.length * 26;
  ctx.fillRect(pad, y, innerW, betBoxH);
  ctx.fillStyle = gold;
  ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('核心赌注', pad + 14, y + 22);
  ctx.fillStyle = ink;
  ctx.font = '400 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  let by = y + 48;
  for (const line of betLines) {
    ctx.fillText(line, pad + 14, by);
    by += 26;
  }
  y += betBoxH + 18;

  ctx.fillStyle = gold;
  ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('造物配方', pad, y);
  y += 24;
  ctx.font = '400 16px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  for (const tool of bp.recipe || []) {
    ctx.fillStyle = ink;
    ctx.fillText(`▪ ${tool.name} — `, pad, y);
    const nw = ctx.measureText(`▪ ${tool.name} — `).width;
    ctx.fillStyle = ink2;
    ctx.fillText(tool.role, pad + nw, y);
    y += 28;
  }

  y += 12;
  ctx.fillStyle = gold;
  ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('最小验证步骤', pad, y);
  y += 24;
  ctx.fillStyle = ink;
  ctx.font = '400 16px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  for (const step of (bp.steps || []).slice(0, 4)) {
    for (const line of wrapText(ctx, `• ${step}`, innerW - 14)) {
      ctx.fillText(line, pad, y);
      y += 25;
    }
  }

  y += 12;
  ctx.fillStyle = boxBg;
  const lineBoxH = 26 + (passLines.length + stopLines.length) * 25;
  ctx.fillRect(pad, y, innerW, lineBoxH);
  let ly = y + 28;
  ctx.fillStyle = ink;
  ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  for (const line of passLines) {
    ctx.fillText(line, pad + 14, ly);
    ly += 25;
  }
  ctx.fillStyle = ink2;
  for (const line of stopLines) {
    ctx.fillText(line, pad + 14, ly);
    ly += 25;
  }

  ctx.fillStyle = ink2;
  ctx.font = '400 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('小念 Nian · 平时替你养念头，时机到了叫醒你', pad, h - 36);

  return canvas.toDataURL('image/png');
}
