<!--
 * @Author: Himmeltala
 * @Date: 2026-11-17 00:15:49
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:57:40
 * @FilePath: \lib\web-shared\src\components\commons\FileEditor\FileEditor.vue
 * @Description: 文件内容编辑器，按扩展名切换源码与渲染视图并负责保存。
-->
<template>
  <section class="file-editor">
    <FileHead
      v-if="path"
      :root-name="rootName"
      :path="path"
      :size="size"
    >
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
          @edit="$emit('edit', { path: path })"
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
import FileHead from './widgets/FileHead.vue'
import SaveLeaveDialog from './widgets/SaveLeaveDialog.vue'
import EmptyState from '../../../layouts/commons/EmptyState.vue'
import { useFileEditor } from './useFileEditor'
import {
  defaultModeOf,
  handlerOf,
  modesOf,
  resolveMode,
  usesEditorSlot,
  viewForOpen,
  viewLoadFailure,
} from './handlers/registry.js'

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
})

const emit = defineEmits(['saved', 'dirty', 'edit', 'mode-change'])
const slots = useSlots()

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
})
const paneRef = ref(null)
// 插槽里的编辑器自己注册实例方法；内置处理器则用 paneRef。
const viewApi = ref(null)
const slotActive = computed(() => usesEditorSlot(path.value, !!slots.editor))

// 草稿改没改：页签栏靠这个标未保存，只在变化时报一次。
watch(dirty, (on) => emit('dirty', on))

// 文件类型处理器给出这类文件的渲染与编辑方式，具体组件按需加载。
const mode = ref('')
const modes = computed(() => modesOf(path.value))
const modeEntry = computed(() => modes.value.find((item) => item.id === mode.value) || null)
const modeComp = shallowRef(null)
const modeLoading = ref(false)
const modeError = ref('')
// 搜索命中要求的行号与列：处理器组件可能还在加载，挂上之后再定位。
let pendingLocate = 0
let pendingColumn = 0

function currentView() {
  return slotActive.value ? viewApi.value : paneRef.value
}

// 扩展经宿主读写当前编辑器：选区与替换都交给最底层的编辑器实例。
function selection() {
  const view = currentView()
  return view && typeof view.selection === 'function' ? view.selection() : null
}

function applyEdit(range, text) {
  const view = currentView()
  if (!view || typeof view.applyEdit !== 'function') {
    throw new Error('当前视图不支持修改文本')
  }
  return view.applyEdit(range, text)
}

function registerView(view) {
  viewApi.value = view
  if (view) locateWhenReady()
}

function updateDraft(value) {
  state.draft = value == null ? '' : String(value)
}

function locateWhenReady() {
  if (!pendingLocate) return
  const pane = currentView()
  if (!pane || typeof pane.locate !== 'function') return
  const line = pendingLocate
  const column = pendingColumn
  pendingLocate = 0
  pendingColumn = 0
  pane.locate(line, column)
}

// 换到没有这个视图的文件时回源码；同一会话里换文件不重置已选模式。
// 换文件类型时优先用上次选过的视图，没有再用类型默认（Markdown 双栏）；
// 同一种类型里换文件沿用当前视图，不来回跳。
let lastHandler = ''
watch(
  [modes, path],
  ([list]) => {
    const handler = handlerOf(path.value).id
    if (!handler) return
    if (handler !== lastHandler) {
      lastHandler = handler
      mode.value = resolveMode(props.initialMode || defaultModeOf(path.value), list)
      return
    }
    mode.value = resolveMode(mode.value || defaultModeOf(path.value), list)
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

// 插槽接管代码文件时不再加载内置代码视图。
watch(
  slotActive,
  (on) => {
    if (!on) return
    modeComp.value = null
    modeError.value = ''
    modeLoading.value = false
    locateWhenReady()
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
      locateWhenReady()
    } catch (err) {
      // 分块加载失败（旧页面、断网、产物没同步）：退回源码并说明，别让按钮停在别的视图。
      if (modeEntry.value === target) {
        const failed = viewLoadFailure(err)
        modeError.value = failed.message
        mode.value = failed.mode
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
  const data = await saveDraft()
  if (data) emit('saved', { path: target, data })
  return data
}

function discard() {
  discardDraft()
}

const leaveAsk = ref(false)
let leaveResolve = null

async function open(target, line = 0, column = 0) {
  modeError.value = ''
  // 搜索命中带行号：渲染视图定位不了那一行，先回源码，跟改动前的跳行一致。
  mode.value = viewForOpen(mode.value, line)
  pendingLocate = line
  pendingColumn = column
  if (!(await load(target))) {
    pendingLocate = 0
    pendingColumn = 0
    return false
  }
  await nextTick()
  if (!line) currentView()?.resetScroll()
  // 处理器组件可能还在加载，挂上后由 locateWhenReady 接着定位。
  locateWhenReady()
  return true
}

// 跳到某行（可带列）：文件已经读过就直接定位，不重新取内容，编辑器不会被加载态顶掉闪一下。
function locate(line, column = 0) {
  if (!line) return
  mode.value = viewForOpen(mode.value, line)
  pendingLocate = line
  pendingColumn = column
  locateWhenReady()
}

async function reload() {
  if (!path.value) return false
  if (!(await load(path.value))) return false
  await nextTick()
  currentView()?.resetScroll()
  return true
}

function close() {
  cancelLeave()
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
const text = computed(() => state.draft)
// 打开或上次保存时的磁盘内容：调用方拿它判断文件有没有在外面被改过。
const base = computed(() => state.base)
// 磁盘上的换行风格；草稿内部统一按 \n。
const newline = computed(() => state.newline)
function restore(value) {
  state.draft = value == null ? '' : String(value)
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
  restore,
  selection,
  applyEdit,
})
</script>

<style scoped src="./FileEditor.css"></style>
