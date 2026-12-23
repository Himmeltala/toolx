/*
 * @Author: Himmeltala
 * @Date: 2026-11-30 10:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 03:50:00
 * @FilePath: \idex\web\src\features\log\lib\commitImage.js
 * @Description: 把选中的提交说明与改动文件清单画成一张 PNG。
 */

// 画图不读页面 DOM：字体、颜色由调用方给，尺寸固定，导出结果与窗口大小无关。
const SANS = '"Roboto", "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", sans-serif'
const MONO = '"JetBrains Mono", "Cascadia Mono", "Consolas", "Noto Sans Mono CJK SC", monospace'

const CARD_PAD = 18
const LINE = 21

export function rgba(color, alpha) {
  const hex = String(color || '').replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return color
  const value = parseInt(hex, 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

export function palette(colors = {}) {
  return {
    background: colors.background || '#ffffff',
    surface: colors.surface || '#ffffff',
    text: colors['on-surface'] || '#1d2129',
    muted: colors['on-surface-variant'] || '#6b7280',
    primary: colors.primary || '#2563eb',
    modified: colors.modified || '#b45309',
    added: colors.added || '#15803d',
    deleted: colors.deleted || '#b91c1c',
    unversioned: colors.unversioned || '#6b7280',
  }
}

// 逐字断行：提交说明里有中文、长路径，按宽度断比按空格断省事。
export function wrapText(text, maxWidth, measure) {
  const lines = []
  for (const raw of String(text == null ? '' : text).split('\n')) {
    let line = ''
    for (const char of raw) {
      if (line && measure(line + char) > maxWidth) {
        lines.push(line)
        line = char === ' ' ? '' : char
      } else {
        line += char
      }
    }
    lines.push(line)
  }
  return lines
}

export function clipText(text, maxWidth, measure) {
  const value = String(text == null ? '' : text)
  if (measure(value) <= maxWidth) return value
  let out = ''
  for (const char of value) {
    if (measure(out + char + '…') > maxWidth) break
    out += char
  }
  return out + '…'
}

function extraText(card) {
  const parts = []
  if (card.detailRefs && card.detailRefs.length) parts.push(card.detailRefs.join('  '))
  if (card.parents && card.parents.length) {
    parts.push(`父提交 ${card.parents.map((sha) => String(sha).slice(0, 7)).join(' ')}`)
  }
  return parts.join('   ')
}

// 先量一遍再定画布高度；正文行数只跟宽度和字体有关，量完就能复用。
function layoutCard(ctx, card, width) {
  const contentWidth = width - CARD_PAD * 2
  ctx.font = `13.5px ${SANS}`
  const messageLines = wrapText(card.message, contentWidth, (text) => ctx.measureText(text).width)
  const chips = [...(card.labels || []), ...(card.state ? [card.state] : [])]
  const extra = extraText(card)
  const files = Array.isArray(card.files) ? card.files : []
  const height =
    CARD_PAD
    + 22
    + 24
    + 8
    + messageLines.length * LINE
    + (extra ? 6 + 17 : 0)
    + 12
    + 1
    + 12
    + 24
    + Math.max(1, files.length) * LINE
    + CARD_PAD
  return { card, messageLines, chips, extra, files, height }
}

const CHIP_STYLES = {
  head: { bg: 'primary', border: '', fg: 'primary' },
  tag: { bg: '', border: 'modified', fg: 'modified' },
  upstream: { bg: 'text', border: '', fg: 'muted' },
  pending: { bg: 'modified', border: '', fg: 'modified' },
  local: { bg: '', border: 'text', fg: 'muted' },
}

function paintChip(ctx, chip, x, mid, maxRight, theme) {
  ctx.font = `600 10.5px ${SANS}`
  const label = clipText(chip.text, maxRight - x - 14, (text) => ctx.measureText(text).width)
  if (!label) return 0
  const width = ctx.measureText(label).width + 14
  if (x + width > maxRight) return 0
  const style = CHIP_STYLES[chip.kind] || { bg: 'text', border: '', fg: 'muted' }
  ctx.beginPath()
  ctx.roundRect(x, mid - 9, width, 18, 5)
  if (style.bg) {
    ctx.fillStyle = rgba(theme[style.bg], style.bg === 'text' ? 0.08 : 0.12)
    ctx.fill()
  }
  if (style.border) {
    ctx.strokeStyle = rgba(theme[style.border], style.border === 'text' ? 0.22 : 0.45)
    ctx.lineWidth = 1
    ctx.stroke()
  }
  ctx.fillStyle = theme[style.fg]
  ctx.textAlign = 'left'
  ctx.fillText(label, x + 7, mid)
  return width + 6
}

function paintFileRow(ctx, row, left, right, mid, theme) {
  const indent = left + (row.depth || 0) * 14
  if (row.kind === 'dir') {
    ctx.font = `12px ${SANS}`
    ctx.fillStyle = theme.muted
    ctx.fillText('▾', indent, mid)
    ctx.font = `600 12px ${SANS}`
    ctx.fillStyle = theme.primary
    const label = clipText(row.label, right - indent - 44, (text) => ctx.measureText(text).width)
    ctx.fillText(label, indent + 14, mid)
    if (row.count) {
      ctx.font = `11px ${SANS}`
      ctx.fillStyle = theme.muted
      ctx.textAlign = 'right'
      ctx.fillText(String(row.count), right, mid)
      ctx.textAlign = 'left'
    }
    return
  }
  const color =
    { A: theme.added, D: theme.deleted, R: theme.primary, M: theme.modified }[row.action] ||
    theme.unversioned
  ctx.font = `600 12px ${MONO}`
  ctx.fillStyle = color
  ctx.fillText(row.action || 'M', indent, mid)
  ctx.font = `12px ${MONO}`
  ctx.fillStyle = theme.text
  const label = clipText(row.label, right - indent - 20, (text) => ctx.measureText(text).width)
  ctx.fillText(label, indent + 18, mid)
}

function paintCard(ctx, layout, x, y, width, theme) {
  const { card } = layout
  const left = x + CARD_PAD
  const right = x + width - CARD_PAD
  const contentWidth = right - left

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  let mid = y + CARD_PAD + 11

  ctx.font = `600 15px ${MONO}`
  ctx.fillStyle = theme.primary
  ctx.fillText(card.revision || '', left, mid)

  ctx.font = `12px ${SANS}`
  ctx.fillStyle = theme.muted
  ctx.textAlign = 'right'
  ctx.fillText(
    clipText(card.date, contentWidth * 0.5, (text) => ctx.measureText(text).width),
    right,
    mid,
  )
  ctx.textAlign = 'left'

  mid += 24
  ctx.font = `12px ${SANS}`
  ctx.fillStyle = theme.text
  const author = clipText(card.author, contentWidth * 0.6, (text) => ctx.measureText(text).width)
  ctx.fillText(author, left, mid)
  let chipX = left + ctx.measureText(author).width + 12
  for (const chip of layout.chips) {
    const advance = paintChip(ctx, chip, chipX, mid, right, theme)
    if (!advance) break
    chipX += advance
  }

  mid = y + CARD_PAD + 22 + 24 + 8 + LINE / 2
  ctx.font = `13.5px ${SANS}`
  ctx.fillStyle = theme.text
  for (const line of layout.messageLines) {
    ctx.fillText(line, left, mid)
    mid += LINE
  }

  if (layout.extra) {
    mid += 6 + 8.5
    ctx.font = `11.5px ${MONO}`
    ctx.fillStyle = theme.muted
    ctx.fillText(
      clipText(layout.extra, contentWidth, (text) => ctx.measureText(text).width),
      left,
      mid,
    )
    mid += 17
  }

  mid += 12
  ctx.strokeStyle = rgba(theme.text, 0.1)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(left, mid)
  ctx.lineTo(right, mid)
  ctx.stroke()
  mid += 1 + 12

  mid += 12
  ctx.font = `600 12px ${SANS}`
  ctx.fillStyle = theme.muted
  ctx.fillText('改动的文件', left, mid)
  const titleWidth = ctx.measureText('改动的文件').width
  ctx.font = `600 11px ${SANS}`
  const countText = String(layout.files.length)
  const countWidth = ctx.measureText(countText).width + 12
  ctx.beginPath()
  ctx.roundRect(left + titleWidth + 8, mid - 8, countWidth, 16, 8)
  ctx.fillStyle = rgba(theme.text, 0.08)
  ctx.fill()
  ctx.fillStyle = theme.muted
  ctx.textAlign = 'center'
  ctx.fillText(countText, left + titleWidth + 8 + countWidth / 2, mid)
  ctx.textAlign = 'left'

  mid += 12
  if (!layout.files.length) {
    mid += LINE / 2
    ctx.font = `12px ${SANS}`
    ctx.fillStyle = theme.muted
    ctx.fillText('这次提交没有列出变更路径', left, mid)
    return
  }
  for (const row of layout.files) {
    mid += LINE / 2
    paintFileRow(ctx, row, left, right, mid, theme)
    mid += LINE / 2
  }
}

const SLICE_MS = 8

function now() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

function nextFrame() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function' && !(typeof document !== 'undefined' && document.hidden)) {
      requestAnimationFrame(() => resolve())
    } else {
      setTimeout(resolve, 0)
    }
  })
}

export async function renderCommitSheet({ commits = [], colors = {}, width = 940, scale = 2 } = {}) {
  await nextFrame()
  const theme = palette(colors)
  const list = Array.isArray(commits) ? commits : []
  // 量尺寸用一张临时画布，字体设好才量得准；正式画布按算出的高度再建。
  const probe = document.createElement('canvas').getContext('2d')
  const layouts = []
  let slice = now()
  for (const card of list) {
    layouts.push(layoutCard(probe, card, width))
    if (now() - slice >= SLICE_MS) {
      await nextFrame()
      slice = now()
    }
  }
  const height = layouts.reduce((sum, item) => sum + item.height, 0)

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(Math.max(height, 1) * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.fillStyle = theme.surface
  ctx.fillRect(0, 0, width, height)

  let y = 0
  slice = now()
  for (let index = 0; index < layouts.length; index += 1) {
    const layout = layouts[index]
    paintCard(ctx, layout, 0, y, width, theme)
    y += layout.height
    if (index < layouts.length - 1) {
      ctx.strokeStyle = rgba(theme.text, 0.12)
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }
    if (now() - slice >= SLICE_MS) {
      await nextFrame()
      slice = now()
    }
  }
  return canvas
}

export function downloadCanvas(canvas, filename) {
  canvas.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, 'image/png')
}
