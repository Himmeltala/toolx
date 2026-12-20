<!--
 * @Author: Himmeltala
 * @Date: 2026-11-21 20:04:21
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-25 09:19:47
 * @FilePath: \idex\web\src\features\editor\components\CodeMirrorEditor.vue
 * @Description: 基于 CodeMirror 6 的代码编辑器：补全、格式化、悬停、诊断与 Git 行级标记。
-->
<template>
  <div class="cm-shell">
    <div ref="host" class="cm-host" />
    <EditorFindBar :controller="findCtl" />
    <!-- 插件卡片的浮层：位置由宿主定，内容组件由插件给。 -->
    <Teleport to="body">
      <div
        v-if="extHoverState.visible"
        ref="hoverBox"
        class="cm-ext-hover"
        :style="{ left: extHoverState.left + 'px', top: extHoverState.top + 'px' }"
        @mouseenter="holdExtHover"
        @mouseleave="releaseExtHover"
      >
        <component :is="extHoverState.component" v-bind="extHoverState.props" />
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { editorSetup } from '../core/setup.js'
import { foldEffect, unfoldEffect } from '@codemirror/language'
import { Compartment, EditorState, Prec, StateEffect } from '@codemirror/state'
import { EditorView, GutterMarker, gutter, keymap } from '@codemirror/view'
import { indentWithTab, redo, selectAll, undo } from '@codemirror/commands'
import { indentUnit } from '@codemirror/language'
import { autocompletion, startCompletion } from '@codemirror/autocomplete'
import { lintGutter } from '@codemirror/lint'
import { search } from '@codemirror/search'
import { copyText } from '@toolx/web-shared'
import { handlerOf } from '../core/handlers/registry.js'
import { registerEditorCommands } from '../core/commandBridge.js'
import { languageExtension } from '../core/languageExtension.js'
import { hintSymbolAt, jumpHintExtension } from '../core/jumpHint.js'
import {
  extDecorationExtension,
  extGutterExtension,
  extHoverState,
  holdExtHover,
  pushExtGutterDecorations,
  pushExtLineDecorations,
  releaseExtHover,
} from '../core/extDecorations.js'
import { editorThemeExtensions, minimapHighlight } from '../core/themes.js'
import { useUiThemeStore } from '../../../stores/uiTheme'
import {
  completionAnchor,
  completionOptions,
  latestRequests,
} from '../core/completion.js'
import {
  SEARCH_PHRASES,
  formatChanges,
  locateInView,
  minimapExtension,
  positionOfDoc,
  pushDiagnostics as pushMarkers,
  resetViewScroll,
} from '../core/editorBase.js'
import { useShortcutBindings } from '../../settings/composables/useSettings'
import { toCmKey } from '../../settings/lib/shortcuts'
import { useEditorFind } from '../composables/useEditorFind.js'
import EditorFindBar from './EditorFindBar.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  path: { type: String, default: '' },
  markers: { type: Object, default: () => ({}) },
  complete: { type: Function, default: null },
  format: { type: Function, default: null },
  capabilities: { type: [Function, Object], default: () => ({}) },
  notice: { type: Function, default: null },
  // 右侧代码地图；设置里开关，切换时重配置。
  minimap: { type: Boolean, default: false },
  // 代码地图占的宽度，像素；设置里可调。
  minimapWidth: { type: Number, default: 72 },
  // 代码地图文字透明度，百分比；行高与语法着色同样来自设置。
  minimapTextOpacity: { type: Number, default: 100 },
  minimapRow: { type: Number, default: 3 },
  minimapSyntax: { type: Boolean, default: true },
  // 需要折叠的行区间（1 起、含两端），用来只显示差异附近。
  collapsedRanges: { type: Array, default: () => [] },
  // 当前文件的 Git 行级标记：{ marks: { 行号: { kind, hunk } }, hunks: [] }。
  diff: { type: Object, default: null },
  // 不在当前页签时不挂缩略图，省掉隐藏编辑器的画布与缓存。
  active: { type: Boolean, default: true },
  // 按住 Ctrl 悬浮符号时问有没有定义，有才画下划线。
  canDefine: { type: Function, default: null },
  // 插件装饰：收 (path, text) 回 { lines, marks, gutter }，输入停下再问。
  decorate: { type: Function, default: null },
})

const emit = defineEmits([
  'update:modelValue',
  'symbol',
  'menu',
  'rename',
  'caret',
  'edit',
  'hover',
  'hover-end',
  'diffhunk',
])

const shortcuts = useShortcutBindings()
const uiTheme = useUiThemeStore()
const host = ref(null)
const hoverBox = ref(null)
const language = new Compartment()
const appearance = new Compartment()
const minimapConf = new Compartment()
const keymapConf = new Compartment()
// 插件没给 gutter 标记时不挂那条 gutter，免得白占一列。
const extGutterConf = new Compartment()
let extGutterOn = false
let decorTimer = 0
let decorSeq = 0
let lastGutter = null
let lastGutterDoc = null
let lastGutterCount = 0
let languageSeq = 0
// 上一次求装饰时光标所在行；只给行内提示类提供者参考。
let decorLine = 0
const requests = latestRequests()
let completeAbort = null
let view = null
let foldedRanges = []
let debounceTimer = 0
let pendingResolve = null
let hoverTimer = 0
let hoverKey = ''


function positionOf(offset) {
  return view
    ? positionOfDoc(view.state.doc, offset)
    : { line: 0, character: 0, offset: 0 }
}

function endHover() {
  clearTimeout(hoverTimer)
  if (hoverKey) {
    hoverKey = ''
    emit('hover-end')
  }
}

// 只取光标所在行，不复制整份文档。
function symbolAtOffset(doc, offset) {
  const found = hintSymbolAt(doc, offset)
  return found ? { word: found.word, line: found.line, character: found.character } : null
}

function hoverAt(event, editor) {
  if (event.buttons || event.ctrlKey || event.metaKey) {
    endHover()
    return
  }
  const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY })
  if (pos == null) {
    endHover()
    return
  }
  const symbol = symbolAtOffset(editor.state.doc, pos)
  if (!symbol) {
    endHover()
    return
  }
  const key = `${symbol.line}:${symbol.character}`
  if (key === hoverKey) return
  clearTimeout(hoverTimer)
  if (hoverKey) {
    hoverKey = ''
    emit('hover-end')
  }
  const x = event.clientX
  const y = event.clientY
  hoverTimer = setTimeout(() => {
    hoverKey = key
    emit('hover', { ...symbol, x, y })
  }, 600)
}

const domEvents = EditorView.domEventHandlers({
  mousedown(event, editor) {
    if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return false
    const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY })
    const symbol = pos == null ? null : symbolAtOffset(editor.state.doc, pos)
    if (!symbol) return false
    event.preventDefault()
    emit('symbol', symbol)
    return true
  },
  contextmenu(event, editor) {
    // 任意位置都出菜单，命中的符号一并带上。
    event.preventDefault()
    const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY })
    const symbol = pos == null ? null : symbolAtOffset(editor.state.doc, pos)
    emit('menu', {
      path: props.path,
      word: symbol ? symbol.word : '',
      line: symbol ? symbol.line : 0,
      character: symbol ? symbol.character : 0,
      x: event.clientX,
      y: event.clientY,
    })
    return true
  },
  mousemove: hoverAt,
  mouseleave() {
    endHover()
  },
})

function abortCompletion() {
  if (!completeAbort) return
  completeAbort.abort()
  completeAbort = null
}

function completeAt(args) {
  if (!props.complete) return Promise.resolve(null)
  // 一有新的输入就让在途请求作废，哪怕防抖还没到点。
  requests.cancel()
  abortCompletion()
  if (pendingResolve) {
    pendingResolve(null)
    pendingResolve = null
  }
  clearTimeout(debounceTimer)
  return new Promise((resolve) => {
    pendingResolve = resolve
    debounceTimer = setTimeout(async () => {
      pendingResolve = null
      const controller = typeof AbortController === 'function' ? new AbortController() : null
      completeAbort = controller
      try {
        const payload = controller ? { ...args, signal: controller.signal } : args
        resolve(await requests.run(() => props.complete(payload)))
      } catch (err) {
        resolve(null)
      } finally {
        if (completeAbort === controller) completeAbort = null
      }
    }, 220)
  })
}

async function completionSource(context) {
  // 插件补全不依赖语言服务器，只要有语言处理就算候选。
  if (!view || !handlerOf(props.path).cmLanguage(props.path)) return null
  const doc = view.state.doc
  const line = doc.lineAt(context.pos)
  const local = completionAnchor(line.text, context.pos - line.from)
  const anchor = { ...local, from: line.from + local.from }
  if (!context.explicit && (!anchor || (anchor.empty && !anchor.trigger))) return null
  const text = doc.toString()
  const at = positionOf(context.pos)
  const data = await completeAt({
    path: props.path,
    text,
    line: at.line,
    character: at.character,
    trigger: anchor.triggerChar,
  })
  if (!data || !Array.isArray(data.items) || !data.items.length) return null
  return {
    from: anchor.from,
    options: completionOptions(data.items, { text, doc }),
    validFor: /[\p{L}\p{N}_$@.-]*/u,
  }
}

function notify(text) {
  if (props.notice) props.notice(text)
}

async function formatDocument() {
  if (!view) return
  if (!props.format) {
    notify('当前文件没有可用的格式化工具')
    return
  }
  const doc = view.state.doc
  const text = doc.toString()
  let data = null
  try {
    data = await props.format({ path: props.path, text })
  } catch (err) {
    notify(`格式化失败：${err && err.message ? err.message : '服务端没有响应'}`)
    return
  }
  if (view.state.doc !== doc && !view.state.doc.eq(doc)) return
  if (!data) return
  // 插件（Prettier）直接给整篇文本；语言服务器给区间改动。
  if (typeof data.text === 'string') {
    if (data.text !== text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: data.text } })
    }
    return
  }
  if (!Array.isArray(data.edits) || !data.edits.length) return
  const changes = formatChanges(text, data.edits)
  try {
    view.dispatch({ changes })
  } catch (err) {
    // 服务器给的改动区间重叠时不落盘，保持原文。
  }
}

async function writeClipboard(text) {
  if (await copyText(text)) return true
  notify('浏览器不允许写剪贴板')
  return false
}

// 右键菜单发来的编辑命令。
async function runCommand(id) {
  if (!view) return false
  const { from, to } = view.state.selection.main
  if (id === 'undo') return undo(view)
  if (id === 'redo') return redo(view)
  if (id === 'selectAll') return selectAll(view)
  if (id === 'copy') {
    const text = view.state.sliceDoc(from, to)
    if (!text) return true
    return writeClipboard(text)
  }
  if (id === 'cut') {
    const text = view.state.sliceDoc(from, to)
    if (!text) return true
    if (!(await writeClipboard(text))) return false
    view.dispatch({ changes: { from, to, insert: '' } })
    return true
  }
  if (id === 'paste') {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch (err) {
      notify('浏览器不允许读取剪贴板')
      return false
    }
    if (text) view.dispatch(view.state.replaceSelection(text))
    return true
  }
  if (id === 'format') {
    await formatDocument()
    return true
  }
  return false
}

// 编辑器查找：设置里的组合与 Esc 优先于 CodeMirror 自带的查找面板。
const findCtl = useEditorFind(() => view)

function findKeys() {
  const keys = []
  const open = toCmKey(shortcuts.value.editorFind)
  if (open) {
    keys.push({
      key: open,
      run() {
        findCtl.open()
        return true
      },
    })
  }
  keys.push({
    key: 'Escape',
    run() {
      if (!findCtl.find.open) return false
      findCtl.close()
      return true
    },
  })
  return keys
}

// 绑定从设置里读；改完设置重配置，旧的组合不再拦截。
function editorKeys() {
  const keys = shortcuts.value
  const bindings = [indentWithTab]
  const complete = toCmKey(keys.complete)
  if (complete) bindings.push({ key: complete, run: startCompletion })
  const format = toCmKey(keys.format)
  if (format) {
    bindings.push({
      key: format,
      run() {
        formatDocument()
        return true
      },
    })
  }
  const rename = toCmKey(keys.rename)
  if (rename) {
    bindings.push({
      key: rename,
      run(editor) {
        const symbol = symbolAtOffset(editor.state.doc, editor.state.selection.main.head)
        if (!symbol) return false
        emit('rename', symbol)
        return true
      },
    })
  }
  return bindings
}

const updateListener = EditorView.updateListener.of((update) => {
  if (update.docChanged) {
    emit('edit')
    scheduleDecorations(500)
  }
  if (update.docChanged || update.selectionSet) {
    const at = positionOf(update.state.selection.main.head)
    emit('caret', { line: at.line + 1, column: at.character + 1 })
    // 行内装饰（比如 blame）只认光标这一行，换行就重新问一次。
    if (at.line + 1 !== decorLine) scheduleDecorations(120)
  }
})

class DiffMarker extends GutterMarker {
  constructor(kind) {
    super()
    this.kind = kind
  }

  toDOM() {
    const el = document.createElement('span')
    el.className = `cm-diff-mark ${this.kind}`
    return el
  }
}

const DIFF_MARKERS = {
  add: new DiffMarker('add'),
  modify: new DiffMarker('modify'),
  delete: new DiffMarker('delete'),
}

function diffEntry() {
  return props.diff || null
}

function minimapMarks() {
  const entry = diffEntry()
  return (entry && entry.marks) || {}
}

function minimapOptions() {
  return {
    marks: minimapMarks(),
    highlight: minimapHighlight(uiTheme.editor),
    width: props.minimapWidth,
    textOpacity: props.minimapTextOpacity,
    row: props.minimapRow,
    syntax: props.minimapSyntax,
  }
}

function diffGutter() {
  return gutter({
    class: 'cm-diff-gutter',
    lineMarker(editor, block) {
      const entry = diffEntry()
      if (!entry || !entry.marks) return null
      const number = editor.state.doc.lineAt(block.from).number
      const mark = entry.marks[number]
      return mark ? DIFF_MARKERS[mark.kind] || null : null
    },
    domEventHandlers: {
      mousedown(editor, block, event) {
        const entry = diffEntry()
        if (!entry || !entry.marks) return false
        const number = editor.state.doc.lineAt(block.from).number
        const mark = entry.marks[number]
        if (!mark) return false
        event.preventDefault()
        emit('diffhunk', {
          line: number,
          hunk: (entry.hunks || [])[mark.hunk] || null,
          x: event.clientX,
          y: event.clientY,
        })
        return true
      },
    },
  })
}

// 补上文件路径，交给业务层去问定义。
function hintResolver() {
  if (!props.canDefine) return null
  return (symbol) => props.canDefine({ ...symbol, path: props.path })
}

// 插件装饰：输入停下再问一次，序号对不上就丢掉回来晚的结果。
function scheduleDecorations(delay = 0) {
  if (typeof props.decorate !== 'function') return
  clearTimeout(decorTimer)
  decorTimer = setTimeout(runDecorations, delay)
}

async function runDecorations() {
  if (!view || typeof props.decorate !== 'function') return
  const seq = ++decorSeq
  const path = props.path
  const doc = view.state.doc
  const line = doc.lineAt(view.state.selection.main.head).number
  decorLine = line
  let spec = null
  try {
    spec = await props.decorate({
      path,
      textLength: doc.length,
      line,
      getText: () => doc.toString(),
    })
  } catch (err) {
    console.warn('[idex] 插件装饰出错', err)
    return
  }
  if (seq !== decorSeq || !view || props.path !== path) return
  applyDecorations(spec)
}

function applyDecorations(spec) {
  if (!view) return
  const next = spec || { lines: [], marks: [], gutter: [] }
  const gutter = Array.isArray(next.gutter) ? next.gutter : []
  const needGutter = gutter.length > 0
  let reconfigured = false
  if (needGutter !== extGutterOn) {
    extGutterOn = needGutter
    reconfigured = true
    view.dispatch({
      effects: extGutterConf.reconfigure(needGutter ? extGutterExtension : []),
    })
  }
  pushExtLineDecorations(view, next)
  const countChanged = gutter.length !== lastGutterCount
  const docChanged = lastGutterDoc !== view.state.doc
  const listChanged = gutter !== lastGutter && (gutter.length > 0 || lastGutterCount > 0)
  if (reconfigured || countChanged || docChanged || listChanged) {
    pushExtGutterDecorations(view, gutter)
    lastGutter = gutter
    lastGutterDoc = view.state.doc
    lastGutterCount = gutter.length
  }
}

function minimapEnabled() {
  return props.minimap && props.active
}

async function applyLanguage(path = props.path) {
  const seq = ++languageSeq
  const extension = await languageExtension(handlerOf(path), path)
  if (seq !== languageSeq || !view || props.path !== path) return
  view.dispatch({ effects: language.reconfigure(extension) })
}

function buildExtensions() {
  return [
    editorSetup,
    search(),
    appearance.of(editorThemeExtensions(uiTheme.editor)),
    minimapConf.of(minimapExtension(minimapEnabled(), minimapOptions())),
    indentUnit.of('    '),
    keymapConf.of([Prec.high(keymap.of(findKeys())), keymap.of(editorKeys())]),
    lintGutter(),
    diffGutter(),
    extDecorationExtension,
    extGutterConf.of([]),
    language.of([]),
    autocompletion({ override: [completionSource], activateOnTyping: true }),
    domEvents,
    updateListener,
    jumpHintExtension(hintResolver()),
    SEARCH_PHRASES,
  ]
}

let stopCommands = () => {}

onMounted(() => {
  view = new EditorView({
    parent: host.value,
    state: EditorState.create({ doc: String(props.modelValue ?? ''), extensions: buildExtensions() }),
  })
  applyLanguage()
  pushMarkers(view, props.markers)
  setCollapsedRanges(props.collapsedRanges)
  scheduleDecorations()
  // 右键菜单按文件路径找执行器，菜单在面板那边渲染。
  stopCommands = registerEditorCommands(props.path, runCommand)
})

onBeforeUnmount(() => {
  stopCommands()
  clearTimeout(debounceTimer)
  clearTimeout(hoverTimer)
  clearTimeout(decorTimer)
  decorSeq += 1
  requests.cancel()
  abortCompletion()
  languageSeq += 1
  findCtl.dispose()
  if (pendingResolve) pendingResolve(null)
  view?.destroy()
  view = null
})

watch(
  () => props.modelValue,
  (value) => {
    if (!view) return
    const text = String(value ?? '')
    if (text === view.state.doc.toString()) return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
  }
)

watch(
  () => uiTheme.editor,
  () => {
    if (!view) return
    view.dispatch({
      effects: [
        appearance.reconfigure(editorThemeExtensions(uiTheme.editor)),
        minimapConf.reconfigure(minimapExtension(minimapEnabled(), minimapOptions())),
      ],
    })
  }
)

watch(
  () => props.collapsedRanges,
  (ranges) => setCollapsedRanges(ranges),
  { deep: true },
)

// 卡片尺寸要等插件组件挂出来才知道；量完再收进视口，放不下就翻到行上方。
watch(
  () => extHoverState.visible && extHoverState.component,
  async (shown) => {
    if (!shown) return
    await nextTick()
    const el = hoverBox.value
    if (!el) return
    const width = el.offsetWidth
    const height = el.offsetHeight
    extHoverState.left = Math.min(
      Math.max(extHoverState.left, 8),
      Math.max(8, window.innerWidth - width - 8),
    )
    const below = extHoverState.rectBottom + 6
    extHoverState.top = below + height <= window.innerHeight - 8
      ? below
      : Math.max(8, extHoverState.rectTop - height - 6)
  },
  { flush: 'post' },
)

// 换文件先清掉上一份装饰，再按新文件问一次。
watch(
  () => props.path,
  () => {
    clearTimeout(decorTimer)
    decorSeq += 1
    applyDecorations(null)
    scheduleDecorations()
  },
)

// 插件安装状态或宿主提供者换了，按当前文本重问一次。
watch(
  () => props.decorate,
  () => scheduleDecorations(),
)

watch(
  shortcuts,
  () => {
    if (!view) return
    view.dispatch({
      effects: keymapConf.reconfigure([Prec.high(keymap.of(findKeys())), keymap.of(editorKeys())]),
    })
  },
  { deep: true },
)

watch(
  () => [props.minimap, props.minimapWidth, props.minimapTextOpacity, props.minimapRow, props.minimapSyntax, props.active],
  () => {
    if (!view) return
    view.dispatch({
      effects: minimapConf.reconfigure(minimapExtension(minimapEnabled(), minimapOptions())),
    })
  }
)

watch(
  () => props.path,
  () => {
    if (!view) return
    applyLanguage()
    view.dispatch({
      effects: minimapConf.reconfigure(minimapExtension(minimapEnabled(), minimapOptions())),
    })
  }
)

watch(() => props.markers, () => pushMarkers(view, props.markers), { deep: true })

// 换文件或重新取到差异后，让边栏按新标记重画一次。
const refreshDiff = StateEffect.define()
watch(
  () => props.diff,
  () => {
    if (!view) return
    view.dispatch({
      effects: [
        refreshDiff.of(null),
        minimapConf.reconfigure(minimapExtension(minimapEnabled(), minimapOptions())),
      ],
    })
  }
)

function locate(line, column) {
  locateInView(view, line, column)
}

// 行号 1 起、列 0 起；与 LSP 的位置约定一致。
function offsetOfPosition(doc, position) {
  if (!position) return -1
  const line = Number(position.line)
  const character = Number(position.character)
  if (!Number.isInteger(line) || line < 1 || line > doc.lines) return -1
  const target = doc.line(line)
  const column = Number.isInteger(character) ? character : 0
  return target.from + Math.min(Math.max(column, 0), target.length)
}

function selection() {
  if (!view) return null
  const main = view.state.selection.main
  const start = view.state.doc.lineAt(main.from)
  const end = view.state.doc.lineAt(main.to)
  return {
    path: props.path,
    from: { line: start.number, character: main.from - start.from },
    to: { line: end.number, character: main.to - end.from },
    text: view.state.sliceDoc(main.from, main.to),
  }
}

// 用一次事务替换区间文本；撤销仍走编辑器的历史。范围越界或没有视图就不改。
function applyEdit(range, text) {
  if (!view) return false
  const from = offsetOfPosition(view.state.doc, range && range.from)
  const to = range && range.to ? offsetOfPosition(view.state.doc, range.to) : from
  if (from < 0 || to < 0 || to < from) return false
  const insert = String(text ?? '')
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
  })
  view.focus()
  return true
}

function resetScroll() {
  resetViewScroll(view)
}

// 当前滚动位置与选区：可序列化，随工作区会话保存，回来时按同一份内容还原。
function getViewState() {
  if (!view) return null
  const { scrollTop, scrollLeft } = view.scrollDOM
  const main = view.state.selection.main
  return {
    top: Math.round(scrollTop),
    left: Math.round(scrollLeft),
    anchor: main.anchor,
    head: main.head,
  }
}

function restoreViewState(state) {
  if (!view || !state) return
  const doc = view.state.doc
  const clamp = (value) => Math.max(0, Math.min(Number(value) || 0, doc.length))
  const anchor = clamp(state.anchor)
  const head = clamp(state.head)
  const main = view.state.selection.main
  if (anchor !== main.anchor || head !== main.head) {
    view.dispatch({ selection: { anchor, head } })
  }
  const top = Math.max(0, Number(state.top) || 0)
  const left = Math.max(0, Number(state.left) || 0)
  const apply = () => {
    if (!view) return
    view.scrollDOM.scrollTop = top
    view.scrollDOM.scrollLeft = left
  }
  apply()
  requestAnimationFrame(apply)
}

// 折叠一组行区间（1 起、含两端），用来只显示差异附近的代码；LSP 行号不受影响。
function setCollapsedRanges(ranges) {
  if (!view) return
  const effects = []
  for (const range of foldedRanges) effects.push(unfoldEffect.of(range))
  foldedRanges = []
  const doc = view.state.doc
  for (const [start, end] of ranges || []) {
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue
    const a = Math.max(1, Math.trunc(start))
    const b = Math.min(doc.lines, Math.trunc(end))
    if (b <= a) continue
    const range = { from: doc.line(a).from, to: doc.line(b).to }
    effects.push(foldEffect.of(range))
    foldedRanges.push(range)
  }
  view.dispatch({ effects })
}

function getText() {
  return view ? view.state.doc.toString() : String(props.modelValue ?? '')
}

function getDoc() {
  return view ? view.state.doc : null
}

function setText(value) {
  if (!view) return false
  const text = String(value ?? '')
  if (view.state.doc.toString() === text) return true
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
  return true
}

defineExpose({
  locate,
  resetScroll,
  getViewState,
  restoreViewState,
  setCollapsedRanges,
  selection,
  applyEdit,
  getText,
  getDoc,
  setText,
})
</script>

<style scoped>
.cm-shell {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
}
.cm-host {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

:deep(.cm-diff-gutter) {
  width: 7px;
  cursor: pointer;
}

:deep(.cm-diff-mark) {
  display: block;
  width: 4px;
  height: 100%;
  margin: 0 auto;
  border-radius: 1px;
}

:deep(.cm-diff-mark.add) {
  background: #2e7d32;
}

:deep(.cm-diff-mark.modify) {
  background: #1565c0;
}

:deep(.cm-diff-mark.delete) {
  background: #c62828;
}

:deep(.cm-ext-gutter) {
  padding: 0 2px;
}

:deep(.cm-ext-gutter-mark) {
  display: block;
  font-size: 0.72rem;
  line-height: 1;
  opacity: 0.75;
}

:deep(.cm-ext-widget) {
  margin-left: 8px;
  font-size: 0.76em;
  opacity: 0.55;
}

.cm-ext-hover {
  position: fixed;
  z-index: 10000;
  pointer-events: auto;
}
</style>
