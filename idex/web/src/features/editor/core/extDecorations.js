/*
 * @Author: Himmeltala
 * @Date: 2026-12-06 12:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 12:00:00
 * @FilePath: \idex\web\src\features\editor\core\extDecorations.js
 * @Description: 插件给的编辑器装饰：行样式、行尾文字、区间下划线与 gutter 标记。
 */

import { shallowReactive } from 'vue'
import { RangeSet, StateEffect, StateField } from '@codemirror/state'
import { lazyComponentOf } from '../../extensions/lib/lazyComponent.js'
import { Decoration, EditorView, GutterMarker, WidgetType, gutter } from '@codemirror/view'

const setExtLineDecorations = StateEffect.define()
const setExtGutterDecorations = StateEffect.define()

function lineAt(doc, number) {
  const value = Math.min(Math.max(Number(number) || 1, 1), doc.lines)
  return doc.line(value)
}

function styleText(style) {
  return typeof style === 'string' ? style : ''
}

function classNames(base, extra) {
  return extra ? `${base} ${extra}` : base
}

// 悬停卡片的插槽状态：宿主只管定位与挂载，卡片 UI 由插件自己的组件画。
export const extHoverState = shallowReactive({
  visible: false,
  left: 0,
  top: 0,
  rectTop: 0,
  rectBottom: 0,
  component: null,
  props: {},
})

let hoverTimer = 0
let hideTimer = 0

// 鼠标从标记移到卡片要穿过一点空隙，先留一小段时间再收。
function scheduleHideExtHover() {
  clearTimeout(hideTimer)
  hideTimer = window.setTimeout(() => {
    extHoverState.visible = false
  }, 240)
}

// 指针进了卡片就别收，出了再按上面的宽限收。
export function holdExtHover() {
  clearTimeout(hoverTimer)
  clearTimeout(hideTimer)
}

export function releaseExtHover() {
  scheduleHideExtHover()
}

function showExtHover(target, payload) {
  clearTimeout(hoverTimer)
  hoverTimer = window.setTimeout(() => {
    const rect = target.getBoundingClientRect()
    const component = lazyComponentOf(payload.load)
    if (!component) return
    extHoverState.left = Math.max(rect.left, 8)
    extHoverState.top = rect.bottom + 6
    extHoverState.rectTop = rect.top
    extHoverState.rectBottom = rect.bottom
    extHoverState.component = component
    extHoverState.props = payload.props || {}
    extHoverState.visible = true
  }, 180)
}

// 行尾文字与 gutter 标记共用：元素自己挂进出事件，重绘后自动跟着新的 DOM。
function bindExtHover(el, payload) {
  el.addEventListener('mouseenter', () => {
    holdExtHover()
    showExtHover(el, payload)
  })
  el.addEventListener('mouseleave', scheduleHideExtHover)
}

// 行尾的一段文字：Git blame、行内提示之类都从这里画。
class ExtTextWidget extends WidgetType {
  constructor(spec) {
    super()
    this.text = String(spec.text || '')
    this.className = classNames('cm-ext-widget', spec.class || '')
    this.title = String(spec.title || '')
    this.hover = spec.hover || null
    this.style = styleText(spec.style)
  }

  eq(other) {
    return other.text === this.text
      && other.className === this.className
      && other.title === this.title
      && other.style === this.style
  }

  toDOM() {
    // 外层锚点留在文本位置且不占宽，光标坐标按它算；文字放在内层。
    // 插件把内层浮到行尾或右缘时，空行上的光标才不会跟着文字跑。
    const anchor = document.createElement('span')
    anchor.className = 'cm-ext-widget-anchor'
    const span = document.createElement('span')
    span.className = this.className
    span.textContent = this.text
    // 有结构化卡片就不再用原生 title，免得两个提示叠着。
    if (this.hover) {
      bindExtHover(span, this.hover)
    } else if (this.title) {
      span.title = this.title
    }
    if (this.style) span.setAttribute('style', this.style)
    anchor.appendChild(span)
    return anchor
  }
}

class ExtGutterMark extends GutterMarker {
  constructor(spec) {
    super()
    this.text = String(spec.text || '')
    this.className = classNames('cm-ext-gutter-mark', spec.class || '')
    this.title = String(spec.title || '')
    this.hover = spec.hover || null
    this.style = styleText(spec.style)
  }

  eq(other) {
    return other.text === this.text
      && other.className === this.className
      && other.title === this.title
      && other.style === this.style
  }

  toDOM() {
    const span = document.createElement('span')
    span.className = this.className
    span.textContent = this.text
    if (this.hover) {
      bindExtHover(span, this.hover)
    } else if (this.title) {
      span.title = this.title
    }
    if (this.style) span.setAttribute('style', this.style)
    return span
  }
}

const extDecorationField = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes)
    for (const effect of tr.effects) {
      if (effect.is(setExtLineDecorations)) next = effect.value
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

const extGutterField = StateField.define({
  create: () => new Map(),
  update(value, tr) {
    // 行列随文档变动后原来的行号不再准，等下一次推送重建。
    if (tr.docChanged) return new Map()
    for (const effect of tr.effects) {
      if (effect.is(setExtGutterDecorations)) return effect.value
    }
    return value
  },
})

// gutter 标记按插件给的规格对象缓存，重绘可见行时不必每次新建。
const gutterMarkCache = new WeakMap()

function gutterMarkOf(spec) {
  if (!spec || typeof spec !== 'object') return new ExtGutterMark(spec)
  let mark = gutterMarkCache.get(spec)
  if (!mark) {
    mark = new ExtGutterMark(spec)
    gutterMarkCache.set(spec, mark)
  }
  return mark
}

// 装饰与 gutter 都挂在两个状态字段上；gutter 由编辑器按需重配置。
export const extDecorationExtension = [extDecorationField]

export const extGutterExtension = [
  extGutterField,
  gutter({
    class: 'cm-ext-gutter',
    lineMarker(editor, block) {
      const number = editor.state.doc.lineAt(block.from).number
      const spec = editor.state.field(extGutterField).get(number)
      return spec ? gutterMarkOf(spec) : null
    },
  }),
]

// 把插件给的行样式、行尾文字与区间标记换算成 CodeMirror 的行内装饰集；行号越界时夹回文档范围。
export function buildLineDecorations(doc, spec) {
  const ranges = []

  for (const item of (spec && spec.lines) || []) {
    if (!item) continue
    const line = lineAt(doc, item.line)
    const attrs = {}
    if (item.class) attrs.class = String(item.class)
    if (item.title) attrs.title = String(item.title)
    const style = styleText(item.style)
    if (style) attrs.style = style
    if (Object.keys(attrs).length) {
      ranges.push(Decoration.line(attrs).range(line.from))
    }
    if (item.text) {
      ranges.push(
        Decoration.widget({ widget: new ExtTextWidget(item), side: 1 }).range(line.to),
      )
    }
  }

  for (const item of (spec && spec.marks) || []) {
    if (!item) continue
    const line = lineAt(doc, item.line)
    const from = Math.min(Math.max(Number(item.from) || 0, 0), line.length)
    const to = Math.min(
      Math.max(item.to === undefined ? line.length : Number(item.to) || 0, from),
      line.length,
    )
    if (to <= from) continue
    const attrs = {}
    if (item.class) attrs.class = String(item.class)
    if (item.title) attrs.title = String(item.title)
    const style = styleText(item.style)
    if (style) attrs.style = style
    ranges.push(Decoration.mark(attrs).range(line.from + from, line.from + to))
  }

  return ranges.length ? Decoration.set(ranges, true) : RangeSet.empty
}

// gutter 标记按行号收；越界行夹回文档范围。
export function buildGutterMap(doc, spec) {
  const gutterMap = new Map()
  for (const item of (spec && spec.gutter) || []) {
    if (!item) continue
    const number = lineAt(doc, item.line).number
    gutterMap.set(number, item)
  }
  return gutterMap
}

// 把插件给的 { lines, marks, gutter } 换算成 CodeMirror 的装饰集；行号越界时夹回文档范围。
export function buildDecorationSet(doc, spec) {
  return {
    decor: buildLineDecorations(doc, spec),
    gutter: buildGutterMap(doc, spec),
  }
}

// 推给编辑器：行内装饰走一个事务，gutter 数据单独走一个事务，光标换行时不用重建整列。
export function pushExtLineDecorations(view, spec) {
  if (!view) return
  const decor = buildLineDecorations(view.state.doc, spec)
  view.dispatch({ effects: setExtLineDecorations.of(decor) })
}

export function pushExtGutterDecorations(view, gutter) {
  if (!view) return
  const map = buildGutterMap(view.state.doc, { gutter: gutter || [] })
  view.dispatch({ effects: setExtGutterDecorations.of(map) })
}

// 推给编辑器：一次事务里换掉整套装饰与 gutter 数据。
export function pushExtDecorations(view, spec) {
  if (!view) return
  const built = buildDecorationSet(view.state.doc, spec)
  view.dispatch({
    effects: [
      setExtLineDecorations.of(built.decor),
      setExtGutterDecorations.of(built.gutter),
    ],
  })
}
