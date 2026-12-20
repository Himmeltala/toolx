/*
 * @Author: Himmeltala
 * @Date: 2026-11-25 11:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-25 11:00:00
 * @FilePath: \idex\web\src\features\editor\core\editorBase.js
 * @Description: 单栏与合并差异编辑器共用的位置、诊断、minimap、定位与格式化小工具。
 */
import { EditorState } from '@codemirror/state'
import { EditorView, ViewPlugin } from '@codemirror/view'
import { Language, ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { setDiagnostics } from '@codemirror/lint'
import { highlightTree } from '@lezer/highlight'
import { offsetAt } from './positions.js'

export const SEARCH_PHRASES = EditorState.phrases.of({
  Find: '查找',
  Replace: '替换',
  next: '下一个',
  previous: '上一个',
  all: '全部',
  'match case': '区分大小写',
  regexp: '正则表达式',
  'by word': '整词',
  replace: '替换',
  'replace all': '全部替换',
  close: '关闭',
})

// 偏移量到 0 起行列，不复制整份文档。
export function positionOfDoc(doc, offset) {
  const safe = Math.max(0, Math.min(Number(offset) || 0, doc.length))
  const line = doc.lineAt(safe)
  return { line: line.number - 1, character: safe - line.from, offset: safe }
}

// 代码地图左侧的改动色条：新增、改动、删除与 VS Code 的取色接近。
const DIFF_COLORS = { add: '#3fb950', modify: '#58a6ff', delete: '#f85149' }
const MINIMAP_WIDTH = 72

export function diffGutters(marks) {
  const map = {}
  for (const [line, mark] of Object.entries(marks || {})) {
    const color = DIFF_COLORS[mark && mark.kind]
    const number = Number(line)
    if (color && Number.isInteger(number) && number > 0) map[number] = color
  }
  return Object.keys(map).length ? [map] : []
}

// 缩略图右侧整栏按 100 列缩放，超出的部分裁掉。
const MINIMAP_COLUMNS = 100
// 一行压成多高：短文件按固定行高只占顶部一段，长文件才整体压缩到栏高。
const MINIMAP_ROW = 3
// 超过这个长度不再解析语法树，按单色画，避免大文件拖慢重画。
const MINIMAP_COLOR_LIMIT = 200 * 1024
// 语法解析每次放进空闲时间的预算，超过就等下一轮继续。
const SYNTAX_IDLE_BUDGET = 4
const SYNTAX_IDLE_STEPS = 160

// 从编辑器正在用的 HighlightStyle 直接建标签到颜色的映射，规则与编辑器完全同源。
function highlighterOf(style) {
  const specs = style && Array.isArray(style.specs) ? style.specs : null
  if (!specs) return null
  const map = new Map()
  specs.forEach((spec, order) => {
    if (typeof spec.color !== 'string' || !spec.tag) return
    for (const tag of Array.isArray(spec.tag) ? spec.tag : [spec.tag]) {
      if (tag) map.set(tag.id, { color: spec.color, order })
    }
  })
  if (!map.size) return null
  return {
    // 与 HighlightStyle 的层叠顺序一致：靠后的规则覆盖靠前的。
    style(tagList) {
      let best = null
      for (const tag of tagList) {
        for (const sub of tag.set) {
          const hit = map.get(sub.id)
          if (hit && (!best || hit.order > best.order)) best = hit
        }
      }
      return best ? best.color : ''
    },
  }
}

function requestIdle(callback) {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    return { kind: 'idle', id: window.requestIdleCallback(callback, { timeout: 200 }) }
  }
  return { kind: 'timer', id: window.setTimeout(callback, 24) }
}

function cancelIdle(handle) {
  if (!handle) return
  if (handle.kind === 'idle') window.cancelIdleCallback(handle.id)
  else window.clearTimeout(handle.id)
}

// 在按行起点偏移上二分查行下标，供语法着色把 token 偏移换成行号。
function lineIndexOf(starts, count, offset) {
  let low = 0
  let high = count - 1
  while (low < high) {
    const mid = (low + high + 1) >> 1
    if (starts[mid] <= offset) low = mid
    else high = mid - 1
  }
  return low
}

// 自己画的代码地图：整份文档只在文档变化时压成一张画布，滚动只挪视口框。
// 第三方包每帧重画全文，还按 token 反复量样式，大文件滚动会掉到个位数帧。
const minimapTheme = EditorView.theme({
  '.cm-lite-minimap': {
    position: 'sticky',
    top: '0',
    right: '0',
    zIndex: '5',
    flexShrink: '0',
    alignSelf: 'flex-start',
    height: '100%',
    overflow: 'hidden',
    cursor: 'pointer',
    borderLeft: '1px solid rgba(127, 127, 127, 0.18)',
  },
  '.cm-lite-minimap canvas': {
    display: 'block',
    width: '100%',
    height: '100%',
  },
  '.cm-lite-minimap-view': {
    position: 'absolute',
    left: '0',
    right: '0',
    top: '0',
    pointerEvents: 'none',
    backgroundColor: 'rgba(127, 127, 127, 0.12)',
    border: '1px solid rgba(127, 127, 127, 0.35)',
    borderRadius: '2px',
    boxSizing: 'border-box',
  },
})

class MinimapView {
  constructor(view, options) {
    this.view = view
    // 行标记可以是现算的函数：差异比创建编辑器晚到时也能按最新内容取。
    this.marksOf = typeof options.marks === 'function' ? options.marks : () => options.marks || {}
    this.highlighter = options.syntax === false ? null : highlighterOf(options.highlight)
    this.row = Number(options.row) > 0 ? Number(options.row) : MINIMAP_ROW
    this.textAlpha = Math.max(0, Math.min(1, Number(options.textOpacity ?? 100) / 100))
    this.drag = false
    this.frame = 0
    this.timer = 0
    this.resizeTimer = 0
    this.scaleFrame = 0
    this.boxFrame = 0
    this.renderWidth = 0
    this.renderHeight = 0
    this.paintedWidth = 0
    this.paintedHeight = 0
    this.hasContent = false
    this.contentDoc = null
    this.docInfoDoc = null
    this.docInfo = null
    this.syntaxDoc = null
    this.syntaxRuns = null
    this.parsedDoc = null
    this.parsedTree = null
    this.parseHandle = null
    this.parseSteps = 0
    this.dom = document.createElement('div')
    this.dom.className = 'cm-lite-minimap'
    this.dom.style.width = `${options.width || 72}px`
    this.canvas = document.createElement('canvas')
    this.offscreen = document.createElement('canvas')
    this.box = document.createElement('div')
    this.box.className = 'cm-lite-minimap-view'
    this.dom.append(this.canvas, this.box)
    this.ctx = this.canvas.getContext('2d')
    this.offscreenCtx = this.offscreen.getContext('2d')
    view.scrollDOM.insertBefore(this.dom, view.contentDOM.nextSibling)
    this.onScroll = () => this.scheduleBox()
    this.onDown = (event) => {
      this.drag = true
      this.jump(event)
      event.preventDefault()
    }
    this.onMove = (event) => {
      if (this.drag) this.jump(event)
    }
    this.onUp = () => {
      this.drag = false
    }
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true })
    this.dom.addEventListener('mousedown', this.onDown)
    window.addEventListener('mousemove', this.onMove)
    window.addEventListener('mouseup', this.onUp)
    this.observer = new ResizeObserver(() => this.handleResize())
    this.observer.observe(view.scrollDOM)
    this.draw()
  }

  update(update) {
    if (update.docChanged) {
      this.cancelSyntaxParse()
      this.parseSteps = 0
      this.parsedDoc = null
      this.parsedTree = null
      this.syntaxDoc = null
      this.syntaxRuns = null
      this.docInfoDoc = null
      this.docInfo = null
      this.schedule(120)
    }
  }

  // 打字时按最后一次改动重画，滚动不触发重画。
  schedule(delay) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = 0
      if (this.frame) return
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        this.draw()
      })
    }, delay)
  }

  // 画布尺寸没变就不动它，免得每帧重建位图。
  resizeCanvas(canvas, width, height) {
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
  }

  // 文档没变时只量出每行缩进与行起点，重画和改尺寸时不再逐行扫文本。
  docInfoOf(doc) {
    if (this.docInfoDoc === doc) return this.docInfo
    const textLines = []
    const textStarts = []
    const textEnds = []
    const lineStarts = []
    const lineLengths = []
    let offset = 0
    let number = 0
    for (const text of doc.iterLines()) {
      lineStarts.push(offset)
      lineLengths.push(text.length)
      let start = 0
      let end = text.length
      while (start < end && (text[start] === ' ' || text[start] === '\t')) start += 1
      while (end > start && text[end - 1] === ' ') end -= 1
      if (end > start) {
        textLines.push(number)
        textStarts.push(start)
        textEnds.push(end)
      }
      offset += text.length + 1
      number += 1
    }
    this.docInfo = {
      textLines,
      textStarts,
      textEnds,
      lineStarts,
      lineLengths,
      lineCount: number,
    }
    this.docInfoDoc = doc
    return this.docInfo
  }

  // 语法着色按文档缓存成行内区间；换文档才重新收集，解析交给空闲时间分段推进。
  syntaxRunsOf(doc, info) {
    if (this.syntaxDoc === doc) return this.syntaxRuns
    const tree = this.parsedDoc === doc && this.parsedTree
      ? this.parsedTree
      : syntaxTree(this.view.state)
    const lines = []
    const starts = []
    const ends = []
    const colors = []
    if (tree && tree.length) {
      highlightTree(tree, this.highlighter, (from, to, color) => {
        if (!color || to <= from) return
        const startIdx = lineIndexOf(info.lineStarts, info.lineCount, from)
        const endIdx = lineIndexOf(info.lineStarts, info.lineCount, Math.max(from, to - 1))
        for (let number = startIdx; number <= endIdx; number += 1) {
          const lineStart = info.lineStarts[number]
          const lineLength = info.lineLengths[number]
          const s = number === startIdx ? Math.max(0, from - lineStart) : 0
          const e = number === endIdx ? Math.min(lineLength, to - lineStart) : lineLength
          if (e > s) {
            lines.push(number)
            starts.push(s)
            ends.push(e)
            colors.push(color)
          }
        }
      })
    }
    this.syntaxRuns = { lines, starts, ends, colors, count: lines.length }
    this.syntaxDoc = doc
    return this.syntaxRuns
  }

  // 已解析的语法树不够覆盖全文时，在空闲时间逐段推进，解析完再重画一次。
  scheduleSyntaxParse(doc) {
    if (!this.highlighter || this.parseHandle) return
    if (this.parsedDoc === doc && this.parsedTree) return
    if (!this.view.state.field(Language.state, false)) return
    if (this.parseSteps >= SYNTAX_IDLE_STEPS) return
    const step = () => {
      this.parseHandle = null
      if (!this.view || !this.dom.isConnected) return
      const state = this.view.state
      const current = state.doc
      if (current !== doc) return
      this.parseSteps += 1
      const tree = ensureSyntaxTree(state, current.length, SYNTAX_IDLE_BUDGET)
      if (tree) {
        this.parsedDoc = current
        this.parsedTree = tree
        this.syntaxDoc = null
        this.syntaxRuns = null
        this.schedule(0)
        return
      }
      if (this.parseSteps < SYNTAX_IDLE_STEPS) this.parseHandle = requestIdle(step)
    }
    this.parseHandle = requestIdle(step)
  }

  cancelSyntaxParse() {
    if (!this.parseHandle) return
    cancelIdle(this.parseHandle)
    this.parseHandle = null
  }

  // 缩放过程中先用旧位图拉伸顶住，等尺寸停稳再按新尺寸整幅重画。
  handleResize() {
    if (!this.dom.isConnected) return
    const width = this.dom.clientWidth || MINIMAP_WIDTH
    const height = this.dom.clientHeight
    if (!height) return
    if (width === this.paintedWidth && height === this.paintedHeight) return
    if (!this.hasContent || this.contentDoc !== this.view.state.doc) {
      this.schedule(0)
      return
    }
    if (!this.scaleFrame) {
      this.scaleFrame = requestAnimationFrame(() => {
        this.scaleFrame = 0
        this.paintScaled()
      })
    }
    clearTimeout(this.resizeTimer)
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = 0
      this.schedule(0)
    }, 150)
  }

  paintScaled() {
    if (!this.ctx || !this.dom.isConnected || !this.hasContent) return
    const width = this.dom.clientWidth || MINIMAP_WIDTH
    const height = this.dom.clientHeight
    if (!height) return
    const ratio = window.devicePixelRatio || 1
    this.resizeCanvas(this.canvas, Math.round(width * ratio), Math.round(height * ratio))
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.drawImage(this.offscreen, 0, 0, this.canvas.width, this.canvas.height)
    this.paintedWidth = width
    this.paintedHeight = height
    this.contentHeight = Math.min(this.row * this.view.state.doc.lines, height)
    this.updateBox()
  }

  blit() {
    if (!this.ctx) return
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.drawImage(this.offscreen, 0, 0, this.canvas.width, this.canvas.height)
  }

  draw() {
    if (!this.ctx || !this.dom.isConnected) return
    clearTimeout(this.resizeTimer)
    this.resizeTimer = 0
    const width = this.dom.clientWidth || MINIMAP_WIDTH
    const height = this.dom.clientHeight
    if (!height) return
    const ratio = window.devicePixelRatio || 1
    const pixelWidth = Math.round(width * ratio)
    const pixelHeight = Math.round(height * ratio)
    this.resizeCanvas(this.canvas, pixelWidth, pixelHeight)
    const doc = this.view.state.doc
    const info = this.docInfoOf(doc)
    const rowHeight = Math.min(this.row, height / doc.lines)
    // 缩略图内容实际占的高度；短文件不到栏高，下面的空白不画。
    this.contentHeight = doc.lines * rowHeight
    const colWidth = width / MINIMAP_COLUMNS
    const ctx = this.offscreenCtx
    if (!ctx) return
    this.resizeCanvas(this.offscreen, pixelWidth, pixelHeight)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = getComputedStyle(this.view.contentDOM).color || '#888'
    ctx.globalAlpha = 0.55 * this.textAlpha
    ctx.beginPath()
    const barHeight = Math.max(0.6, rowHeight - 0.3)
    for (let i = 0; i < info.textLines.length; i += 1) {
      const start = info.textStarts[i]
      const end = info.textEnds[i]
      const x = Math.min(width, start * colWidth)
      const w = Math.max(1, Math.min(width - x, (end - start) * colWidth))
      ctx.rect(x, info.textLines[i] * rowHeight, w, barHeight)
    }
    ctx.fill()
    ctx.globalAlpha = 1
    if (this.highlighter && doc.length <= MINIMAP_COLOR_LIMIT) {
      this.drawSyntax(ctx, doc, info, rowHeight, colWidth, barHeight)
    }
    const colors = diffGutters(this.marksOf())[0] || {}
    for (const [line, color] of Object.entries(colors)) {
      const number = Number(line)
      if (number > doc.lines) continue
      ctx.fillStyle = color
      ctx.fillRect(0, (number - 1) * rowHeight, 2, Math.max(1, rowHeight))
    }
    ctx.globalAlpha = 1
    this.blit()
    this.contentDoc = doc
    this.hasContent = true
    this.renderWidth = width
    this.renderHeight = height
    this.paintedWidth = width
    this.paintedHeight = height
    this.updateBox()
    if (this.highlighter && doc.length <= MINIMAP_COLOR_LIMIT) {
      this.scheduleSyntaxParse(doc)
    }
  }

  // 按语法树给每段文字上对应主题色；不支持的语言树为空，就保持单色。
  drawSyntax(ctx, doc, info, rowHeight, colWidth, barHeight) {
    const runs = this.syntaxRunsOf(doc, info)
    if (!runs || !runs.count) return
    ctx.globalAlpha = this.textAlpha
    const groups = new Map()
    for (let i = 0; i < runs.count; i += 1) {
      let rects = groups.get(runs.colors[i])
      if (!rects) {
        rects = []
        groups.set(runs.colors[i], rects)
      }
      rects.push(
        runs.starts[i] * colWidth,
        runs.lines[i] * rowHeight,
        Math.max(1, (runs.ends[i] - runs.starts[i]) * colWidth),
        barHeight,
      )
    }
    for (const [color, rects] of groups) {
      ctx.fillStyle = color
      ctx.beginPath()
      for (let i = 0; i < rects.length; i += 4) {
        ctx.rect(rects[i], rects[i + 1], rects[i + 2], rects[i + 3])
      }
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  scheduleBox() {
    if (this.boxFrame) return
    this.boxFrame = requestAnimationFrame(() => {
      this.boxFrame = 0
      this.updateBox()
    })
  }

  updateBox() {
    const scroller = this.view.scrollDOM
    const content = this.contentHeight || this.dom.clientHeight
    const total = scroller.scrollHeight
    if (!content || !total) {
      this.box.style.display = 'none'
      return
    }
    this.box.style.display = 'block'
    const top = Math.max(0, Math.min(content, (scroller.scrollTop / total) * content))
    const size = Math.min(content, Math.max(8, (scroller.clientHeight / total) * content))
    this.box.style.top = `${Math.min(top, content - size)}px`
    this.box.style.height = `${size}px`
  }

  jump(event) {
    const rect = this.dom.getBoundingClientRect()
    const content = this.contentHeight || rect.height || 1
    const ratio = Math.max(0, Math.min(1, (event.clientY - rect.top) / content))
    const scroller = this.view.scrollDOM
    scroller.scrollTop = ratio * (scroller.scrollHeight - scroller.clientHeight)
  }

  destroy() {
    clearTimeout(this.timer)
    clearTimeout(this.resizeTimer)
    this.cancelSyntaxParse()
    if (this.frame) cancelAnimationFrame(this.frame)
    if (this.scaleFrame) cancelAnimationFrame(this.scaleFrame)
    if (this.boxFrame) cancelAnimationFrame(this.boxFrame)
    this.observer.disconnect()
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll)
    this.dom.removeEventListener('mousedown', this.onDown)
    window.removeEventListener('mousemove', this.onMove)
    window.removeEventListener('mouseup', this.onUp)
    this.dom.remove()
  }
}

export function minimapExtension(enabled, options = {}) {
  if (!enabled) return []
  return [
    minimapTheme,
    ViewPlugin.fromClass(
      class extends MinimapView {
        constructor(view) {
          super(view, options)
        }
      }
    ),
  ]
}

export function pushDiagnostics(view, markers) {
  if (!view) return
  const items = []
  for (const [key, marker] of Object.entries(markers || {})) {
    const number = Number(key)
    if (!Number.isInteger(number) || number < 1 || number > view.state.doc.lines) continue
    const line = view.state.doc.line(number)
    const level = marker && marker.level
    items.push({
      from: line.from,
      to: line.to,
      severity: level === 'error' ? 'error' : level === 'warning' ? 'warning' : 'info',
      message: marker && marker.message ? String(marker.message) : '',
    })
  }
  view.dispatch(setDiagnostics(view.state, items))
}

// 带列号时把光标放回那一列（列从 1 起），不带列号就整行选中。
export function locateInView(view, line, column) {
  if (!view) return
  const number = Math.min(Math.max(Number(line) || 1, 1), view.state.doc.lines)
  const target = view.state.doc.line(number)
  view.focus()
  if (Number.isInteger(column) && column > 0) {
    const pos = Math.min(target.from + column - 1, target.to)
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'nearest' }),
    })
    return
  }
  view.dispatch({
    selection: { anchor: target.from, head: target.to },
    effects: EditorView.scrollIntoView(target.from, { y: 'start' }),
  })
}

export function resetViewScroll(view) {
  if (!view) return
  view.scrollDOM.scrollTop = 0
  view.scrollDOM.scrollLeft = 0
}

export function formatChanges(text, edits) {
  return edits
    .map((edit) => ({
      from: offsetAt(text, edit.start.line, edit.start.character),
      to: offsetAt(text, edit.end.line, edit.end.character),
      insert: String(edit.newText ?? ''),
    }))
    .sort((left, right) => left.from - right.from || left.to - right.to)
}
