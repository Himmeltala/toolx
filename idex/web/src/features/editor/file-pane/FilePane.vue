<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \idex\web\src\features\editor\file-pane\FilePane.vue
 * @Description: idex 的文件视图：负责草稿、保存、文件头与视图切换，显示方式由插件处理器给。
-->
<template>
  <section class="file-pane">
    <FileHead v-if="path">
      <template #actions>
        <!-- 调用方在文件头里补自己的动作，比如切回预览视图。 -->
        <slot name="head-actions" />
        <v-btn-toggle
          v-if="modes.length > 1"
          :model-value="mode"
          @update:model-value="chooseMode"
          density="default"
          variant="text"
          mandatory
          class="views"
        >
          <v-btn
            v-for="item in modes"
            :key="item.id"
            :value="item.id"
            :icon="!!item.icon"
            :title="item.icon ? item.title : undefined"
            size="x-small"
            variant="text"
            style="height: auto"
          >
            <v-icon v-if="item.icon">{{ item.icon }}</v-icon>
            <template v-else>{{ item.title }}</template>
          </v-btn>
        </v-btn-toggle>
        <div v-if="dirty && !state.loading" class="actions">
          <v-chip size="x-small" variant="flat" color="modified">未保存</v-chip>
          <v-btn
            size="small"
            variant="text"
            color="primary"
            :loading="state.saving"
            @click="save"
          >
            保存
          </v-btn>
          <v-btn size="small" variant="text" :disabled="state.saving" @click="discard">
            放弃
          </v-btn>
        </div>
      </template>
    </FileHead>

    <p v-if="state.loading" class="hint">正在读取文件…</p>
    <EmptyState
      v-else-if="state.error"
      icon="mdi-file-question-outline"
      :icon-size="28"
      :title="state.error"
      hint="换一个文件试试，或者从左侧目录里下载它。"
    />
    <div v-else-if="path" class="edit-wrap">
      <p v-if="modeError" class="hint bad edit-error">{{ modeError }}</p>
      <p v-if="state.saveError" class="hint bad edit-error">{{ state.saveError }}</p>
      <slot
        v-if="slotActive"
        name="editor"
        :value="state.draft"
        :update="updateDraft"
        :register="registerView"
        :touch="touchDraft"
        :path="path"
        :root-name="rootName"
        :size="size"
      />
      <template v-else>
        <component
          :is="modeComp"
          v-if="modeComp"
          ref="paneRef"
          v-model="state.draft"
          :path="path"
          :markers="modeContext.markers"
          :editor="modeContext"
          :services="services"
          :register="registerView"
          v-on="modeListeners"
        />
        <p v-else-if="modeLoading" class="hint">正在准备视图…</p>
      </template>
    </div>
    <EmptyState v-else icon="mdi-file-outline" hint="从左边选一个文件，右边显示它的内容。" />

    <SaveLeaveDialog :model-value="leaveAsk" :path="path" @answer="answerLeave" />
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useSlots, watch } from 'vue'
import { EmptyState } from '@toolx/web-shared/layouts'
import FileHead from './FileHead.vue'
import SaveLeaveDialog from './SaveLeaveDialog.vue'
import { useFileEditor } from './useFileEditor.js'
import { nextFileSession } from './session.js'
import {
  defaultModeOf,
  handlerOf,
  modesOf,
  resolveMode,
  usesEditorSlot,
  viewForOpen,
  viewLoadFailure,
} from './registry.js'

const props = defineProps({
  rootName: { type: String, default: '/' },
  size: { type: Number, default: undefined },
  // 取数与落盘由调用方给：打开哪个文件、存到哪里，组件不认。
  loader: { type: Function, required: true },
  saver: { type: Function, required: true },
  // 保存前改写：拿路径与草稿回一段新文本，保存与草稿都按新文本走。
  beforeSave: { type: Function, default: null },
  // 上次选过的视图；由调用方从业务层存储里取，交空就用类型默认。
  initialMode: { type: String, default: '' },
  // 插件贡献的文件处理器；没匹配的类型按源码打开。
  handlers: { type: Array, default: null },
  // 调用方给的编辑器上下文：设置、诊断标记与语言服务能力，原样交给插件视图。
  editor: { type: Object, default: () => ({}) },
  // 插件视图的服务入口，文案提示与进度走宿主统一通知。
  services: { type: Object, default: null },
})

const emit = defineEmits([
  'saved',
  'dirty',
  'edit',
  'mode-change',
  'definition',
  'symbol',
  'menu',
  'rename',
  'caret',
  'hover',
  'hover-end',
  'diffhunk',
])
const slots = useSlots()
// 文档版本：缓存可定义、悬停这类按行列问过的结果时，编辑过就不能再命中旧答案。
const session = nextFileSession()
const revision = ref(0)

const {
  path,
  state,
  dirty,
  load,
  save: saveDraft,
  discard: discardDraft,
  reset,
} = useFileEditor({
  loader: props.loader,
  saver: props.saver,
  beforeSave: (path, text) => (
    typeof props.beforeSave === 'function' ? props.beforeSave(path, text) : text
  ),
  version: revision,
  liveDoc: () => liveViewDoc(),
  liveText: () => liveViewText(),
})
const paneRef = ref(null)
// 插槽里的编辑器自己注册实例方法；内置处理器则用 paneRef。
const viewApi = ref(null)
const slotActive = computed(() => usesEditorSlot(path.value, !!slots.editor, props.handlers))

// 插件视图拿到的上下文：只给数据与能力，不把外壳状态整份递出去。
const modeContext = computed(() => {
  const context = props.editor || {}
  return {
    settings: context.settings || {},
    viewProps: context.viewProps || {},
    markers: context.markers || {},
    canDefine: context.canDefine || null,
  }
})

// 插件视图发的事件统一补上路径，再交给浏览页；与 CodeMirror 那套事件同名同载荷。
const MODE_EVENTS = ['definition', 'symbol', 'menu', 'rename', 'caret', 'edit', 'hover', 'hover-end', 'diffhunk']
const modeListeners = Object.fromEntries(
  MODE_EVENTS.map((name) => [
    name,
    (payload) => {
      if (name === 'edit') revision.value += 1
      emit(name, { path: path.value, ...(payload || {}) })
    },
  ]),
)
watch(() => state.draft, () => {
  revision.value += 1
})

// 草稿改没改：页签栏靠这个标未保存，只在变化时报一次。
watch(dirty, (on) => emit('dirty', on))

// 文件类型处理器给出这类文件的渲染与编辑方式，具体组件按需加载。
const mode = ref('')
const modes = computed(() => modesOf(path.value, props.handlers))
const modeEntry = computed(() => modes.value.find((item) => item.id === mode.value) || null)
const modeComp = shallowRef(null)
const modeLoading = ref(false)
const modeError = ref('')
// 搜索命中要求的行号与列、要恢复的视图位置，或重置滚动：处理器组件可能还在加载，挂上之后再应用。
let pendingLocate = 0
let pendingColumn = 0
let pendingViewState = null
let pendingReset = false

function currentView() {
  return slotActive.value ? viewApi.value : paneRef.value || viewApi.value
}

// 插件可以只走 register 不暴露 ref：定位、回顶与视图状态按能力挑实例。
function viewWith(method) {
  const pane = paneRef.value
  if (pane && typeof pane[method] === 'function') return pane
  const api = viewApi.value
  return api && typeof api[method] === 'function' ? api : null
}

// 插件经宿主读写当前编辑器：选区与替换都交给最底层的编辑器实例。
function selection() {
  const view = currentView()
  if (view && typeof view.selection === 'function') return view.selection()
  const api = viewApi.value
  return api && typeof api.selection === 'function' ? api.selection() : null
}

function applyEdit(range, text) {
  const view = currentView()
  if (view && typeof view.applyEdit === 'function') return view.applyEdit(range, text)
  const api = viewApi.value
  if (api && typeof api.applyEdit === 'function') return api.applyEdit(range, text)
  throw new Error('当前视图不支持修改文本')
}

function registerView(view) {
  viewApi.value = view
  if (view) applyPendingView()
}

function liveViewDoc() {
  const view = viewWith('getDoc')
  return view ? view.getDoc() : null
}

function liveViewText() {
  const view = viewWith('getText')
  return view ? view.getText() : null
}

// 插槽里的 CodeMirror 不再每次按键回传全文；编辑事件只递增版本，让未保存状态与缓存重算。
function touchDraft() {
  revision.value += 1
}

function updateDraft(value) {
  state.draft = value == null ? '' : String(value)
  revision.value += 1
}

function clearPendingView() {
  pendingLocate = 0
  pendingColumn = 0
  pendingViewState = null
  pendingReset = false
}

function applyPendingView() {
  if (!currentView()) return
  if (pendingLocate) {
    const pane = viewWith('locate')
    if (!pane) return
    const line = pendingLocate
    const column = pendingColumn
    pendingLocate = 0
    pendingColumn = 0
    pane.locate(line, column)
    return
  }
  if (pendingViewState) {
    const state = pendingViewState
    pendingViewState = null
    const pane = viewWith('restoreViewState')
    if (pane) pane.restoreViewState(state)
    else viewWith('resetScroll')?.resetScroll()
    return
  }
  if (pendingReset) {
    pendingReset = false
    viewWith('resetScroll')?.resetScroll()
  }
}

function getViewState() {
  if (!currentView()) return null
  const pane = viewWith('getViewState')
  return pane ? pane.getViewState() : null
}

// 换到没有这个视图的文件时回源码；同一会话里换文件不重置已选模式。
// 换文件类型时优先用上次选过的视图，没有再用类型默认；
// 同一种类型里换文件沿用当前视图，不来回跳。
let lastHandler = ''
watch(
  [modes, path],
  ([list]) => {
    const handler = handlerOf(path.value, props.handlers).id
    if (!handler) return
    if (handler !== lastHandler) {
      lastHandler = handler
      mode.value = resolveMode(props.initialMode || defaultModeOf(path.value, props.handlers), list)
      return
    }
    mode.value = resolveMode(
      mode.value || defaultModeOf(path.value, props.handlers),
      list,
    )
  },
  { immediate: true },
)

// 用户主动切视图才通知调用方记下来；程序里换文件不触发。
function chooseMode(value) {
  if (!value) return
  if (!modes.value.some((item) => item.id === value)) return
  mode.value = value
  emit('mode-change', { mode: value, path: path.value })
}

// 插槽接管内置源码视图时不再加载组件。
watch(
  slotActive,
  (on) => {
    if (!on) return
    modeComp.value = null
    modeError.value = ''
    modeLoading.value = false
    applyPendingView()
  },
  { immediate: true },
)

watch(
  modeEntry,
  async (target) => {
    if (slotActive.value) {
      modeComp.value = null
      modeLoading.value = false
      return
    }
    modeComp.value = null
    modeLoading.value = !!target
    if (!target) return
    modeError.value = ''
    try {
      const mod = await target.load()
      // 加载期间可能已经切走，别把旧组件挂上来。
      if (modeEntry.value !== target) return
      modeComp.value = mod.default
      await nextTick()
      applyPendingView()
    } catch (err) {
      // 分块加载失败（旧页面、断网、产物没同步）：退回源码并说明，别让按钮停在别的视图。
      if (modeEntry.value === target) {
        const failed = viewLoadFailure(err)
        modeError.value = failed.message
        mode.value = resolveMode(failed.mode, modes.value)
      }
    } finally {
      if (modeEntry.value === target) modeLoading.value = false
    }
  },
  { immediate: true },
)

// 保存成功后把结果交给调用方：目录树里的文件大小、差异都要跟着刷新。
async function save() {
  const target = path.value
  const before = liveViewText()
  if (before !== null && before !== state.draft) state.draft = before
  const data = await saveDraft()
  if (data) {
    const current = liveViewText()
    // 保存前钩子改写了文本时，编辑器里还是旧内容，显式换上新文本。
    if (before !== null && current === before && state.draft !== before) {
      const view = viewWith('setText')
      if (view) view.setText(state.draft)
    }
    emit('saved', { path: target, data })
  }
  return data
}

function discard() {
  if (state.saving) return
  discardDraft()
  const view = viewWith('setText')
  if (view) view.setText(state.base)
  revision.value += 1
}

const leaveAsk = ref(false)
let leaveResolve = null

async function open(target, line = 0, column = 0, viewState = null) {
  modeError.value = ''
  // 搜索命中带行号：渲染视图定位不了那一行，先回源码，跟改动前的跳行一致。
  mode.value = viewForOpen(mode.value, line, modes.value)
  pendingLocate = line
  pendingColumn = column
  pendingViewState = !line && viewState ? viewState : null
  pendingReset = !line && !pendingViewState
  if (!(await load(target))) {
    clearPendingView()
    return false
  }
  await nextTick()
  // 处理器组件可能还在加载，挂上后由 applyPendingView 接着定位或还原视图位置。
  applyPendingView()
  return true
}

// 跳到某行（可带列）：文件已经读过就直接定位，不重新取内容，编辑器不会被加载态顶掉闪一下。
function locate(line, column = 0) {
  if (!line) return
  mode.value = viewForOpen(mode.value, line, modes.value)
  pendingViewState = null
  pendingReset = false
  pendingLocate = line
  pendingColumn = column
  applyPendingView()
}

async function reload() {
  if (!path.value) return false
  if (!(await load(path.value))) return false
  await nextTick()
  viewWith('resetScroll')?.resetScroll()
  return true
}

function close() {
  cancelLeave()
  clearPendingView()
  reset()
}

// 换文件前统一问一句，没改过就直接走；已经弹着对话框时不再往下走。
function confirmLeave() {
  if (!dirty.value) return Promise.resolve(true)
  if (leaveAsk.value) return Promise.resolve(false)
  leaveAsk.value = true
  return new Promise((resolve) => {
    leaveResolve = resolve
  })
}

function answerLeave(drop) {
  leaveAsk.value = false
  if (!leaveResolve) return
  const resolve = leaveResolve
  leaveResolve = null
  resolve(drop)
}

function cancelLeave() {
  answerLeave(false)
}

// 草稿原文的取出与放回：调用方换走时拿走，回来读完同一个文件再放回去。
const text = computed(() => {
  revision.value
  const live = liveViewText()
  return live === null ? state.draft : live
})
// 打开或上次保存时的磁盘内容：调用方拿它判断文件有没有在外面被改过。
const base = computed(() => state.base)
// 磁盘上的换行风格；草稿内部统一按 \n。
const newline = computed(() => state.newline)
function restore(value) {
  const next = value == null ? '' : String(value)
  state.draft = next
  const view = viewWith('setText')
  if (view) view.setText(next)
  revision.value += 1
}

onBeforeUnmount(() => answerLeave(false))

defineExpose({
  open,
  locate,
  reload,
  close,
  save,
  discard,
  confirmLeave,
  cancelLeave,
  path,
  dirty,
  text,
  base,
  newline,
  session,
  revision,
  restore,
  getViewState,
  selection,
  applyEdit,
})
</script>

<style scoped>
.file-pane {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
}
/* 压回 24px。 */
.views {
  flex: 0 0 auto;
  height: 24px !important;
  min-height: 0;
}
.views :deep(.v-btn) {
  height: 24px !important;
  min-height: 24px;
}
.edit-wrap {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.edit-error {
  margin: 8px 12px 0;
}
.hint {
  margin: 16px;
  font-size: 0.84rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.hint.bad {
  color: rgb(var(--v-theme-error));
}
</style>
