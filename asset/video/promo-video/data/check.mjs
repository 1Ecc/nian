import { readFileSync } from 'node:fs'

const sources = ['X', 'GitHub', '公众号', '小红书', '即刻', 'B站', 'Hacker News', 'Product Hunt']
const allowEnglish = new Set(['GitHub', 'Hacker News', 'Product Hunt'])
const kinds = new Set(['cmd', 'ok', 'run', 'dim'])
const errors = []
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' })

function load(name) {
  try {
    const data = JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
    if (!Array.isArray(data)) throw new Error('顶层必须是数组')
    return data
  } catch (error) {
    errors.push(`${name} 读取失败：${error.message}`)
    return []
  }
}

function checkRow(row, location, fields) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    errors.push(`${location} 应为对象`)
    return false
  }
  // 在解析后检查所有字段，包含 JSON 转义写法。
  if (/\u5c0f\u5ff5|\u006eian/iu.test(JSON.stringify(row))) {
    errors.push(`${location} 含禁用名称`)
  }
  let valid = true
  for (const field of fields) {
    const value = row[field]
    if (typeof value !== 'string' || !value.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) {
      errors.push(`${location}.${field} 应为非空单行字符串`)
      valid = false
    }
  }
  return valid
}

// 按字素簇计宽，组合音标不额外占列，中文、全角标点和 emoji 占两列。
function displayWidth(text) {
  let width = 0
  for (const { segment } of segmenter.segment(text)) {
    if (/^[\p{Mark}\p{Cf}]+$/u.test(segment)) continue
    const wide = /[\p{Script=Han}\p{Emoji_Presentation}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\ufe10-\ufe19\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6\ufe0f]/u
    width += wide.test(segment) ? 2 : 1
  }
  return width
}

const feed = load('feed.json')
const counts = new Map(sources.map(source => [source, 0]))
let hot = 0
if (feed.length !== 96) errors.push(`feed.json 需要 96 条，实际 ${feed.length} 条`)
feed.forEach((row, i) => {
  const at = `feed.json[${i}]`
  if (!checkRow(row, at, ['src', 'title', 'meta'])) return
  if (typeof row.hot !== 'boolean') errors.push(`${at}.hot 应为布尔值`)
  if (row.hot === true) hot++
  if (!counts.has(row.src)) errors.push(`${at}.src 未知来源 ${row.src}`)
  else counts.set(row.src, counts.get(row.src) + 1)

  const title = row.title.trim()
  if (/\p{Script=Han}/u.test(title)) {
    const length = [...segmenter.segment(title)].length
    if (length < 10 || length > 24) errors.push(`${at}.title 中文标题应为 10–24 字，实际 ${length} 字`)
  } else {
    const words = title.split(/\s+/u).filter(word => /[a-z0-9]/i.test(word))
    if (!allowEnglish.has(row.src) || !/[a-z]/i.test(title) || words.length < 4 || words.length > 9) {
      errors.push(`${at}.title 仅指定来源允许英文，且应为 4–9 词`)
    }
  }
})
for (const [src, count] of counts) {
  if (count < 8) errors.push(`${src} 仅 ${count} 条，至少需要 8 条`)
}
const ratio = hot / feed.length
if (ratio < 0.25 || ratio > 0.45) errors.push(`hot 为 ${hot}/${feed.length}，应在 25%–45% 之间`)

const terminal = load('terminal.json')
if (terminal.length < 14 || terminal.length > 18) {
  errors.push(`terminal.json 需要 14–18 行，实际 ${terminal.length} 行`)
}
if (terminal[0]?.kind !== 'cmd') errors.push('terminal.json 首行应为 cmd')
let maxWidth = 0
terminal.forEach((row, i) => {
  const at = `terminal.json[${i}]`
  if (!checkRow(row, at, ['kind', 't'])) return
  if (!kinds.has(row.kind)) errors.push(`${at}.kind 未知类型 ${row.kind}`)
  const width = displayWidth(row.t)
  maxWidth = Math.max(maxWidth, width)
  if (width > 34) errors.push(`${at}.t 宽度 ${width}，超过 34 列`)
})

if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log(`通过：${feed.length} 条卡片，${counts.size} 个来源，hot ${hot} 条（${(ratio * 100).toFixed(1)}%），终端 ${terminal.length} 行，最宽 ${maxWidth} 列`)
}
