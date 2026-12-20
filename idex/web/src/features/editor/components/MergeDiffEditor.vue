<!--
 * @Author: Himmeltala
 * @Date: 2026-11-25 10:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-25 10:00:00
 * @FilePath: \idex\web\src\features\editor\components\MergeDiffEditor.vue
 * @Description: VS Code 式差异编辑器：左原始版本只读，右工作副本可编辑，支持并排与内联。
-->
<template>
  <div class="merge-diff">
    <div ref="host" class="merge-host" />
    <EditorFindBar :controller="findCtl" :replaceable="writable" />
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { editorSetup } from '../core/setup.js'
import { indentWithTab } from '@codemirror/commands'
import { indentUnit } from '@codemirror/language'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { autocompletion, startCompletion } from '@codemirror/autocomplete'
import { lintGutter } from '@codemirror/lint'
import { search } from '@codemirror/search'
import { MergeView, unifiedMergeView } from '@codemirror/merge'
import { handlerOf } from '../core/handlers/registry.js'
import { useShortcutBindings } from '../../settings/composables/useSettings'
import { toCmKey } from '../../settings/lib/shortcuts'
import { useEditorFind } from '../composables/useEditorFind.js'
import EditorFindBar from './EditorFindBar.vue'
import { languageExtension } from '../core/languageExtension.js'
import { hintSymbolAt, jumpHintExtension } from '../core/jumpHint.js'
import { editorThemeExtensions, minimapHighlight } from '../core/themes.js'
import { useUiThemeStore } from '../../../stores/uiTheme'
import { mergeViewOptions, unifiedOptions } from '../core/mergeDiff.js'
import { textDiffMarks } from '../core/diffLines.js'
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
  pushDiagnostics,
  resetViewScroll,
} from '../core/editorBase.js'

const props = defineProps({
  original: { type: String, default: '' },
  modelValue: { type: String, default: '' },
  path: { type: String, default: '' },
  writable: { type: Boolean, default: false },
  inline: { type: Boolean, default: false },
  collapse: { type: Boolean, default: false },
  minimap: { type: Boolean, default: false },
  // 代码地图占的宽度，像素；设置里可调。
  minimapWidth: { type: Number, default: 72 },
  minimapTextOpacity: { type: Number, default: 100 },
  minimapRow: { type: Number, default: 3 },
  minimapSyntax: { type: Boolean, default: true },
  // 只看历史版本时不需要补全、格式化与定义跳转。
  lsp: { type: Boolean, default: true },
  markers: { type: Object, default: () => ({}) },
  complete: { type: Function, default: null },
  format: { type: Function, default: null },
  capabilities: { type: [Function, Object], default: () => ({}) },
  notice: { type: Function, default: null },
  // 悬浮符号时问一句有没有定义，有才画可跳转的下划线。
  canDefine: { type: Function, default: null },
})

const emit = defineEmits([
  'update:modelValue',
  'edit',
  'definition',
  'hover',
  'hover-end',
])

const host = ref(null)
const merge = shallowRef(null)
const single = shallowRef(null)
const requests = latestRequests()
let completeAbort = null
let debounceTimer = 0
let pendingResolve = null
let hoverTimer = 0
let hoverKey = ''
const shortcuts = useShortcutBindings()
const uiTheme = useUiThemeStore()
const appearance = new Compartment()
const minimapConf = new Compartment()
const keymapConf = new Compartment()
const language = new Compartment()
let languageSeq = 0
let buildQueued = false
let builtPath = ''
let builtOriginal = ''

function activeView() {
  return merge.value ? merge.value.b : single.value
}

const findCtl = useEditorFind(() => activeView())

function capabilitiesOf() {
  const value = props.capabilities
  const caps = typeof value === 'function' ? value(props.path) : value
  return caps || {}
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
  const symbol = pos == null ? null : symbolAtOffset(editor.state.doc, pos)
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
    emit('definition', symbol)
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
  if (!capabilitiesOf().completion || !handlerOf(props.path).cmLanguage(props.path)) return null
  const view = activeView()
  if (!view) return null
  const doc = view.state.doc
  const line = doc.lineAt(context.pos)
  const local = completionAnchor(line.text, context.pos - line.from)
  const anchor = { ...local, from: line.from + local.from }
  if (!context.explicit && (!anchor || (anchor.empty && !anchor.trigger))) return null
  const text = doc.toString()
  const at = positionOfDoc(doc, context.pos)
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
  const view = activeView()
  if (!view || !props.writable) return
  if (!capabilitiesOf().formatting) {
    notify('当前语言服务器不支持格式化')
    return
  }
  if (!props.format) return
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
  if (!data || !Array.isArray(data.edits) || !data.edits.length) return
  const changes = formatChanges(text, data.edits)
  try {
    view.dispatch({ changes })
  } catch (err) {
    // 区间重叠时保持原文。
  }
}

// 绑定从设置里读；只看历史版本（lsp=false）时不挂补全与格式化。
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

function editorKeys() {
  if (!props.lsp) return [indentWithTab]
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
  return bindings
}

const updateListener = EditorView.updateListener.of((update) => {
  if (update.docChanged) {
    emit('edit')
  }
})

// 并排模式下滚动发生在外层 .cm-mergeView，单栏编辑器的滚动器不滚动，
// minimap 量不到可视范围，所以只在单栏内联时挂载。
function minimapOn() {
  return props.minimap && props.inline
}

let minimapMarksDoc = null
let minimapMarksOriginal = null
let minimapMarksValue = {}

// 行级差异按文档缓存，改尺寸缩放时不重新比整份文件。
function minimapMarks() {
  const view = activeView()
  if (!view) return {}
  const doc = view.state.doc
  if (minimapMarksDoc === doc && minimapMarksOriginal === props.original) {
    return minimapMarksValue
  }
  minimapMarksValue = textDiffMarks(props.original, doc.toString())
  minimapMarksDoc = doc
  minimapMarksOriginal = props.original
  return minimapMarksValue
}

function minimapOptions() {
  return {
    // 右侧工作副本与左侧原版本的行级差异，代码地图左侧画成色条。
    marks: minimapMarks,
    highlight: minimapHighlight(uiTheme.editor),
    width: props.minimapWidth,
    textOpacity: props.minimapTextOpacity,
    row: props.minimapRow,
    syntax: props.minimapSyntax,
  }
}

// 补上当前文件路径，交回给业务层去问语言服务器。
function hintResolver() {
  if (!props.lsp || !props.canDefine) return null
  return (symbol) => props.canDefine({ ...symbol, path: props.path })
}

function editorExtensions(readonly) {
  const extensions = [
    editorSetup,
    search(),
    appearance.of(editorThemeExtensions(uiTheme.editor)),
    minimapConf.of(
      minimapOn() ? minimapExtension(true, minimapOptions()) : []
    ),
    indentUnit.of('    '),
    keymapConf.of([Prec.high(keymap.of(findKeys())), keymap.of(editorKeys())]),
    lintGutter(),
    language.of([]),
    ...(props.lsp ? [autocompletion({ override: [completionSource], activateOnTyping: true })] : []),
    SEARCH_PHRASES,
  ]
  if (readonly) {
    extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false))
  } else {
    extensions.push(domEvents, updateListener, jumpHintExtension(hintResolver()))
  }
  return extensions
}

function destroy() {
  endHover()
  clearTimeout(debounceTimer)
  requests.cancel()
  abortCompletion()
  languageSeq += 1
  findCtl.dispose()
  if (pendingResolve) pendingResolve(null)
  merge.value?.destroy()
  single.value?.destroy()
  merge.value = null
  single.value = null
}

function captureState() {
  const view = activeView()
  if (!view) return null
  const selection = view.state.selection.main
  return {
    anchor: selection.anchor,
    head: selection.head,
    top: view.scrollDOM.scrollTop,
    left: view.scrollDOM.scrollLeft,
  }
}

function restoreState(state) {
  const view = activeView()
  if (!view || !state) return
  const length = view.state.doc.length
  view.dispatch({
    selection: { anchor: Math.min(state.anchor, length), head: Math.min(state.head, length) },
  })
  view.scrollDOM.scrollTop = state.top
  view.scrollDOM.scrollLeft = state.left
}

// 内联差异自带的 Accept 只抹掉当前标记，文件与 git 里的改动都还在；只留真正还原内容的按钮。
function chunkControls(type, action) {
  const button = document.createElement('button')
  button.type = 'button'
  if (type === 'accept') {
    button.hidden = true
    button.style.display = 'none'
    return button
  }
  button.textContent = '还原此块'
  button.title = '把这一块恢复成原来的内容'
  button.onmousedown = action
  return button
}

async function applyLanguage() {
  const seq = ++languageSeq
  const extension = await languageExtension(handlerOf(props.path), props.path)
  if (seq !== languageSeq) return
  reconfigure(language, extension)
}

function queueBuild() {
  if (buildQueued) return
  buildQueued = true
  nextTick(() => {
    buildQueued = false
    build()
  })
}

function build() {
  const state = captureState()
  const previous = activeView()
  // 切换并排、内联或只读时保留正在编辑的文档，别用父组件还没收到的那份正文重建。
  const liveText = previous
    && props.path === builtPath
    && props.original === builtOriginal
    ? previous.state.doc.toString()
    : null
  destroy()
  if (!host.value) return
  const original = String(props.original ?? '')
  const modified = liveText !== null ? liveText : String(props.modelValue ?? '')
  if (props.inline) {
    single.value = new EditorView({
      parent: host.value,
      state: EditorState.create({
        doc: modified,
        extensions: [
          ...editorExtensions(!props.writable),
          unifiedMergeView({
            original,
            ...unifiedOptions(props),
            ...(props.writable ? { mergeControls: chunkControls } : {}),
          }),
        ],
      }),
    })
  } else {
    const options = mergeViewOptions(props)
    merge.value = new MergeView({
      a: {
        doc: original,
        extensions: editorExtensions(true),
      },
      b: {
        doc: modified,
        extensions: editorExtensions(!props.writable),
      },
      parent: host.value,
          ...options,
    })
  }
  builtPath = props.path
  builtOriginal = props.original
  applyLanguage()
  pushDiagnostics()
  if (state) requestAnimationFrame(() => restoreState(state))
}

onMounted(() => build())
onBeforeUnmount(destroy)

watch(
  () => [props.inline, props.writable, props.path],
  () => queueBuild(),
)
watch(
  () => props.collapse,
  () => {
    if (merge.value) {
      merge.value.reconfigure({ collapseUnchanged: props.collapse ? { margin: 3 } : undefined })
    } else {
      queueBuild()
    }
  },
)
watch(
  () => props.original,
  () => queueBuild(),
)
watch(
  () => props.modelValue,
  (value) => {
    const view = activeView()
    if (!view) return
    const text = String(value ?? '')
    if (text === view.state.doc.toString()) return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
    pushDiagnostics()
  },
)
watch(() => props.markers, pushDiagnostics)

function reconfigure(compartment, extension) {
  for (const view of merge.value ? [merge.value.a, merge.value.b] : single.value ? [single.value] : []) {
    view.dispatch({ effects: compartment.reconfigure(extension) })
  }
}

watch(
  () => uiTheme.editor,
  () => {
    reconfigure(appearance, editorThemeExtensions(uiTheme.editor))
    const views = merge.value ? [merge.value.b] : single.value ? [single.value] : []
    for (const view of views) {
      view.dispatch({
        effects: minimapConf.reconfigure(
          minimapExtension(minimapOn(), minimapOptions())
        ),
      })
    }
  },
)
watch(
  shortcuts,
  () => {
    const views = merge.value ? [merge.value.a, merge.value.b] : single.value ? [single.value] : []
    for (const view of views) {
      view.dispatch({
        effects: keymapConf.reconfigure([Prec.high(keymap.of(findKeys())), keymap.of(editorKeys())]),
      })
    }
  },
  { deep: true },
)

watch(
  () => [props.minimap, props.minimapWidth, props.minimapTextOpacity, props.minimapRow, props.minimapSyntax],
  () => {
    const views = merge.value ? [merge.value.b] : single.value ? [single.value] : []
    for (const view of views) {
      view.dispatch({
        effects: minimapConf.reconfigure(
          minimapExtension(minimapOn(), minimapOptions())
        ),
      })
    }
  },
)

function locate(line) {
  locateInView(activeView(), line)
}

function resetScroll() {
  resetViewScroll(activeView())
}

function getText() {
  const view = activeView()
  return view ? view.state.doc.toString() : String(props.modelValue ?? '')
}

function getDoc() {
  const view = activeView()
  return view ? view.state.doc : null
}

function setText(value) {
  const view = activeView()
  if (!view) return false
  const text = String(value ?? '')
  if (view.state.doc.toString() === text) return true
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
  pushDiagnostics()
  return true
}

defineExpose({ locate, resetScroll, getText, getDoc, setText })
</script>

<style scoped>
.merge-diff {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.merge-host {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.merge-host > :deep(.cm-editor) {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
}
.merge-diff :deep(.cm-mergeView) {
  flex: 1 1 auto;
  height: 100%;
  overflow: auto;
}
.merge-diff :deep(.cm-mergeViewEditors) {
  flex: 1 1 auto;
}
.merge-diff :deep(.cm-editor) {
  height: 100%;
}
</style>
