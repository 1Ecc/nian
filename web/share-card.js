// 纯前端统一开工指令（xxx.md）生成、本地下载与 4 类 Canvas 2x 分享长图绘制

export function slugifyFilename(title, serial) {
  const cleanTitle = String(title || '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  if (cleanTitle) return `${cleanTitle}.md`;
  const cleanSerial = String(serial || '').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
  return `${cleanSerial || 'nian-plan'}.md`;
}

export function buildPromptMarkdown(card) {
  const bp = card.blueprint || {};
  const coreBet = bp.coreBet || card.yours || card.title;
  const tools = bp.recipe || card.recipe?.tools || [];
  const steps = bp.steps || card.test?.steps || [];
  const passLine = bp.passLine || card.test?.pass || '';
  const stopLine = bp.stopLine || card.test?.stop || '';
  const nonGoals = bp.nonGoals || ['不超出预设验证工时与止损线', '不做未写进步骤的额外后台功能'];

  const stepsMd = steps.length ? steps.map((s, i) => `${i + 1}. ${s}`).join('\n') : '1. 跑通最小可验证样本';
  const toolsMd = tools.length ? tools.map((t) => `- **${t.name}**：${t.role}`).join('\n') : '- 按实际顺手工具推进';
  const nonGoalsMd = nonGoals.map((s) => `- ${s}`).join('\n');

  return `# ${card.title}\n\n`
    + `## 目标与你的版本\n`
    + (card.goal ? `- 所属方向：${card.goal}\n` : '')
    + `- 核心做法：${coreBet}\n\n`
    + `## 分步动作\n${stepsMd}\n\n`
    + `## 用到的东西\n${toolsMd}\n\n`
    + `## 成立标准与止损线\n`
    + `- **成立标准**：${passLine || '取得可观察的真实反馈'}\n`
    + `- **止损线**：${stopLine || '超过预计投入仍卡死即停手'}\n\n`
    + `## 明确不做\n${nonGoalsMd}\n`;
}

// 保留兼容导出，统一指向通用模板
export function buildLaunchArtifacts(card) {
  const markdown = buildPromptMarkdown(card);
  return {
    filename: slugifyFilename(card.title, card.serial),
    previewLabel: '通用开工指令（适配任意 AI 工具）',
    command: markdown,
    files: { 'prompt.md': markdown },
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

function createCanvasPalette(isDark) {
  return {
    bgTop: isDark ? '#1A1916' : '#FDFCF9',
    bgBot: isDark ? '#12110F' : '#F4EFE4',
    accent: isDark ? '#E0B45A' : '#9A6B16',
    ink: isDark ? '#F3F2EE' : '#161618',
    ink2: isDark ? '#A8ABB3' : '#52545A',
    ink3: isDark ? '#70747D' : '#868991',
    box: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.82)',
    line: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(22,22,24,0.10)',
    border: isDark ? 'rgba(224,180,90,0.38)' : 'rgba(184,134,45,0.36)',
  };
}

function initPosterCanvas(w, h, pal) {
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(1, pal.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  return { canvas, ctx };
}

function drawPosterFooter(ctx, w, h, pad, pal) {
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, h - 62);
  ctx.lineTo(w - pad, h - 62);
  ctx.stroke();

  const markScale = 20 / 48;
  ctx.save();
  ctx.translate(pad, h - 50);
  ctx.scale(markScale, markScale);
  ctx.fillStyle = pal.ink;
  ctx.fill(new Path2D('M6 36 V24 A18 18 0 0 1 42 24 V36 H34 V24 A10 10 0 0 0 14 24 V36 Z'));
  ctx.fillStyle = '#E5B65A';
  ctx.beginPath();
  ctx.arc(24, 32, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = pal.ink3;
  ctx.font = '400 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('小念 Nian · 接住你心里一闪而过的念头，平时替你养着，时机到了叫醒你', pad + 26, h - 35);
}

export function renderShareCardDataUrl({ kind = 'plan', data, isDark = false }) {
  const pal = createCanvasPalette(isDark);
  const w = 720;
  const pad = 44;
  const innerW = w - pad * 2;
  const probe = document.createElement('canvas').getContext('2d');

  if (kind === 'work') {
    const work = data || {};
    probe.font = '700 28px "Songti SC", "Noto Serif SC", serif';
    const titleLines = wrapText(probe, work.title || '个人作品', innerW);
    probe.font = '400 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    const impactLines = wrapText(probe, work.impact || '完成最小验证并收口成真实作品', innerW - 28);
    const h = 360 + titleLines.length * 40 + impactLines.length * 28;
    const { canvas, ctx } = initPosterCanvas(w, h, pal);

    let y = 60;
    ctx.fillStyle = pal.accent;
    ctx.font = '600 14px "SF Mono", ui-monospace, monospace';
    ctx.fillText(`NIAN WORK  ${work.serial || '#01'}`, pad, y);
    ctx.textAlign = 'right';
    ctx.fillText(work.date || '近期做成', w - pad, y);
    ctx.textAlign = 'left';

    y += 46;
    ctx.fillStyle = pal.ink;
    ctx.font = '700 28px "Songti SC", "Noto Serif SC", serif';
    for (const line of titleLines) {
      ctx.fillText(line, pad, y);
      y += 40;
    }

    y += 16;
    const boxH = 54 + impactLines.length * 28;
    ctx.fillStyle = pal.box;
    ctx.fillRect(pad, y, innerW, boxH);
    ctx.fillStyle = pal.accent;
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('真实产出', pad + 16, y + 26);
    ctx.fillStyle = pal.ink;
    ctx.font = '400 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    let iy = y + 54;
    for (const line of impactLines) {
      ctx.fillText(line, pad + 16, iy);
      iy += 28;
    }
    y += boxH + 26;

    if (work.badge) {
      ctx.fillStyle = pal.ink2;
      ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(`标签：${work.badge}`, pad, y);
    }

    drawPosterFooter(ctx, w, h, pad, pal);
    return canvas.toDataURL('image/png');
  }

  if (kind === 'badge') {
    const b = data || {};
    probe.font = '400 17px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    const descLines = wrapText(probe, b.desc || '', innerW - 32);
    const srcLines = b.sourceTitle ? wrapText(probe, `点亮项目：${b.sourceTitle}`, innerW - 32) : [];
    const h = 380 + descLines.length * 26 + srcLines.length * 26;
    const { canvas, ctx } = initPosterCanvas(w, h, pal);

    let y = 60;
    ctx.fillStyle = pal.accent;
    ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(`小念成就勋章 · ${b.family || '出手'}线`, pad, y);
    ctx.textAlign = 'right';
    ctx.fillText(`${b.rarity || '常规'} · ${b.unlockedAt || '已点亮'}`, w - pad, y);
    ctx.textAlign = 'left';

    y += 56;
    ctx.fillStyle = pal.ink;
    ctx.font = '700 34px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText(b.name || '勋章', pad, y);

    y += 38;
    const boxH = 44 + (descLines.length + srcLines.length) * 26 + (srcLines.length ? 10 : 0);
    ctx.fillStyle = pal.box;
    ctx.fillRect(pad, y, innerW, boxH);
    ctx.fillStyle = pal.ink;
    ctx.font = '400 17px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    let by = y + 34;
    for (const line of descLines) {
      ctx.fillText(line, pad + 16, by);
      by += 26;
    }
    if (srcLines.length) {
      by += 8;
      ctx.fillStyle = pal.accent;
      for (const line of srcLines) {
        ctx.fillText(line, pad + 16, by);
        by += 26;
      }
    }

    drawPosterFooter(ctx, w, h, pad, pal);
    return canvas.toDataURL('image/png');
  }

  if (kind === 'summary') {
    const { stats = {}, works = [], badges = [] } = data || {};
    const unlockedCount = badges.filter((b) => b.unlocked).length;
    const showWorks = works.slice(0, 3);
    const h = 440 + showWorks.length * 36;
    const { canvas, ctx } = initPosterCanvas(w, h, pal);

    let y = 60;
    ctx.fillStyle = pal.accent;
    ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('小念 Nian · 个人创造战绩', pad, y);
    ctx.textAlign = 'right';
    ctx.fillText(`勋章 ${unlockedCount} / ${badges.length || 14}`, w - pad, y);
    ctx.textAlign = 'left';

    y += 58;
    ctx.fillStyle = pal.ink;
    ctx.font = '700 38px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText(`做成作品 ${works.length} 件`, pad, y);

    y += 34;
    const tileW = (innerW - 24) / 3;
    const metrics = [
      ['认真拍板', `${stats.decidedCount || 0} 次`],
      ['过滤噪音', `${stats.filteredNoise || 0} 条`],
      ['避坑省时', `约 ${stats.savedHours || 0}h`],
    ];
    metrics.forEach(([label, val], idx) => {
      const x = pad + idx * (tileW + 12);
      ctx.fillStyle = pal.box;
      ctx.fillRect(x, y, tileW, 82);
      ctx.fillStyle = pal.ink3;
      ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(label, x + 14, y + 28);
      ctx.fillStyle = pal.ink;
      ctx.font = '700 22px "SF Mono", ui-monospace, monospace';
      ctx.fillText(val, x + 14, y + 60);
    });

    y += 116;
    ctx.fillStyle = pal.accent;
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('代表作品收藏', pad, y);
    y += 28;
    ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    for (const wk of showWorks) {
      ctx.fillStyle = pal.ink;
      ctx.fillText(`${wk.serial || ''}  ${wk.title}`, pad, y);
      y += 34;
    }

    drawPosterFooter(ctx, w, h, pad, pal);
    return canvas.toDataURL('image/png');
  }

  // kind === 'plan'
  const card = data || {};
  const bp = card.blueprint || {
    coreBet: card.yours || card.title,
    recipe: card.recipe?.tools || [],
    steps: card.test?.steps || [],
    passLine: card.test?.pass || '',
    stopLine: card.test?.stop || '',
  };
  probe.font = '700 27px "Songti SC", "Noto Serif SC", serif';
  const titleLines = wrapText(probe, card.title || '行动方案', innerW);
  probe.font = '400 17px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  const betLines = wrapText(probe, bp.coreBet, innerW - 28);
  const stepLinesCount = (bp.steps || []).slice(0, 4).reduce((acc, s) => acc + wrapText(probe, `• ${s}`, innerW - 24).length, 0);
  const passLines = wrapText(probe, `成立标准：${bp.passLine}`, innerW - 28);
  const stopLines = wrapText(probe, `止损红线：${bp.stopLine}`, innerW - 28);

  const h = 320 + titleLines.length * 38 + betLines.length * 26 + Math.max(1, bp.recipe?.length || 0) * 28 + stepLinesCount * 25 + (passLines.length + stopLines.length) * 25;
  const { canvas, ctx } = initPosterCanvas(w, h, pal);

  let y = 58;
  ctx.fillStyle = pal.accent;
  ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('小念 Nian · 行动卡片', pad, y);
  ctx.textAlign = 'right';
  ctx.fillText(card.goal || '个人创造', w - pad, y);
  ctx.textAlign = 'left';

  y += 42;
  ctx.fillStyle = pal.ink;
  ctx.font = '700 27px "Songti SC", "Noto Serif SC", serif';
  for (const line of titleLines) {
    ctx.fillText(line, pad, y);
    y += 38;
  }

  y += 10;
  const betBoxH = 38 + betLines.length * 26;
  ctx.fillStyle = pal.box;
  ctx.fillRect(pad, y, innerW, betBoxH);
  ctx.fillStyle = pal.accent;
  ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('你的版本', pad + 14, y + 22);
  ctx.fillStyle = pal.ink;
  ctx.font = '400 17px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  let by = y + 48;
  for (const line of betLines) {
    ctx.fillText(line, pad + 14, by);
    by += 26;
  }
  y += betBoxH + 18;

  if (bp.recipe?.length) {
    ctx.fillStyle = pal.accent;
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('用到的东西', pad, y);
    y += 24;
    ctx.font = '400 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    for (const tool of bp.recipe) {
      ctx.fillStyle = pal.ink;
      ctx.fillText(`▪ ${tool.name} — `, pad, y);
      const nw = ctx.measureText(`▪ ${tool.name} — `).width;
      ctx.fillStyle = pal.ink2;
      ctx.fillText(tool.role, pad + nw, y);
      y += 27;
    }
    y += 8;
  }

  ctx.fillStyle = pal.accent;
  ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText('最小验证步骤', pad, y);
  y += 24;
  ctx.fillStyle = pal.ink;
  ctx.font = '400 15.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  for (const step of (bp.steps || []).slice(0, 4)) {
    for (const line of wrapText(ctx, `• ${step}`, innerW - 14)) {
      ctx.fillText(line, pad, y);
      y += 25;
    }
  }

  y += 10;
  const lineBoxH = 26 + (passLines.length + stopLines.length) * 25;
  ctx.fillStyle = pal.box;
  ctx.fillRect(pad, y, innerW, lineBoxH);
  let ly = y + 28;
  ctx.fillStyle = pal.ink;
  ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  for (const line of passLines) {
    ctx.fillText(line, pad + 14, ly);
    ly += 25;
  }
  ctx.fillStyle = pal.ink2;
  for (const line of stopLines) {
    ctx.fillText(line, pad + 14, ly);
    ly += 25;
  }

  drawPosterFooter(ctx, w, h, pad, pal);
  return canvas.toDataURL('image/png');
}

export function renderBlueprintShareDataUrl(card, _ambitionText, isDark = false) {
  return renderShareCardDataUrl({ kind: 'plan', data: card, isDark });
}
