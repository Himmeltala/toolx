<!--
 * @Author: Himmeltala
 * @Date: 2026-11-24 16:25:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:23:03
 * @FilePath: \idex\web\src\features\editor\components\CodeEditorShell.vue
 * @Description: idex 的代码编辑器外壳：懒加载 CodeMirrorEditor，向 FilePane 注册定位方法。
-->
<template>
  <div class="code-editor-shell">
    <LoadingState v-if="loading" hint="正在准备视图…" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-file-question-outline"
      :icon-size="32"
      :title="loadError"
      hint="刷新页面再试。"
    />
    <component
      :is="Inner"
      v-else
      ref="innerRef"
      :model-value="modelValue"
      :path="path"
      :markers="markers"
      :complete="complete"
      :format="format"
      :capabilities="capabilities"
      :notice="notice"
      :minimap="minimap"
      :minimap-width="minimapWidth"
      :minimap-text-opacity="minimapTextOpacity"
      :minimap-row="minimapRow"
      :minimap-syntax="minimapSyntax"
      :collapsed-ranges="collapsedRanges"
      :diff="diff"
      :active="active"
      :can-define="canDefine"
      :decorate="decorate"
      @update:model-value="$emit('update:modelValue', $event)"
      v-on="forwarders"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { EmptyState, LoadingState } from '@toolx/web-shared/layouts'
import { editorForwarders } from '../core/forwardEvents.js'

const props = defineProps({
  modelValue: { type: String, default: '' },
  path: { type: String, default: '' },
  markers: { type: Object, default: () => ({}) },
  complete: { type: Function, default: null },
  format: { type: Function, default: null },
  capabilities: { type: [Function, Object], default: () => ({}) },
  notice: { type: Function, default: null },
  minimap: { type: Boolean, default: false },
  minimapWidth: { type: Number, default: 72 },
  minimapTextOpacity: { type: Number, default: 100 },
  minimapRow: { type: Number, default: 3 },
  minimapSyntax: { type: Boolean, default: true },
  collapsedRanges: { type: Array, default: () => [] },
  diff: { type: Object, default: null },
  active: { type: Boolean, default: true },
  canDefine: { type: Function, default: null },
  decorate: { type: Function, default: null },
  // FilePane 给的注册回调：内部编辑器就绪后交 locate/resetScroll，卸载时交 null。
  register: { type: Function, default: null },
})

const emit = defineEmits([
  'update:modelValue',
  'definition',
  'menu',
  'rename',
  'caret',
  'edit',
  'hover',
  'hover-end',
  'diffhunk',
])

const Inner = shallowRef(null)
const innerRef = ref(null)
const loading = ref(true)
const loadError = ref('')
let pendingLine = 0
let pendingColumn = 0
const forwarders = computed(() => editorForwarders(emit, props.path))

function flushPending() {
  if (!pendingLine || !innerRef.value) return
  const line = pendingLine
  const column = pendingColumn
  pendingLine = 0
  pendingColumn = 0
  innerRef.value.locate(line, column)
}

function locate(line, column = 0) {
  if (!innerRef.value) {
    pendingLine = line
    pendingColumn = column
    return
  }
  innerRef.value.locate(line, column)
}

// 内层组件真正挂上之后再补发跳行，避免注册时 innerRef 还是空。
watch(innerRef, (el) => {
  if (el) flushPending()
}, { flush: 'post' })

function resetScroll() {
  innerRef.value?.resetScroll()
}

function getViewState() {
  return innerRef.value?.getViewState?.() || null
}

function restoreViewState(state) {
  innerRef.value?.restoreViewState?.(state)
}

function selection() {
  return innerRef.value?.selection?.() || null
}

function applyEdit(range, text) {
  return innerRef.value ? innerRef.value.applyEdit(range, text) : false
}

function getText() {
  return innerRef.value?.getText?.() ?? null
}

function getDoc() {
  return innerRef.value?.getDoc?.() ?? null
}

function setText(text) {
  return innerRef.value?.setText?.(text) ?? false
}

function setCollapsedRanges(ranges) {
  innerRef.value?.setCollapsedRanges(ranges)
}

onMounted(async () => {
  try {
    const mod = await import('./CodeMirrorEditor.vue')
    Inner.value = mod.default
    // 先关掉加载态，内层才会渲染出 innerRef，再等一帧后注册定位方法。
    loading.value = false
    await nextTick()
  } catch (error) {
    loadError.value = '代码视图加载失败'
    loading.value = false
    return
  }
  flushPending()
  if (props.register) {
    props.register({
      locate,
      resetScroll,
      getViewState,
      restoreViewState,
      selection,
      applyEdit,
      getText,
      getDoc,
      setText,
    })
  }
})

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

onBeforeUnmount(() => {
  if (props.register) props.register(null)
})
</script>

<style scoped>
.code-editor-shell {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
