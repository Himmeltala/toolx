<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 22:09:22
 * @FilePath: \lib\exts\idex\markdown-ext\src\MarkdownSplit.vue
 * @Description: Markdown 双栏：左边源码、右边渲染，中间用共享分隔条调宽度。
-->
<template>
  <div ref="area" class="md-split">
    <div class="md-pane source" :style="{ width: `${size}%` }">
      <MarkdownEditor
        ref="editorRef"
        :model-value="modelValue"
        :path="path"
        :markers="markers"
        @update:model-value="$emit('update:modelValue', $event)"
      />
    </div>
    <SplitHandle axis="x" :active="resizing" @start="start" @reset="reset" />
    <div class="md-pane render">
      <MarkdownView ref="viewRef" :model-value="modelValue" :path="path" :services="services" />
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useSplitPane } from '@toolx/web-shared/split'
import { SplitHandle } from '@toolx/web-shared/layouts'
import MarkdownEditor from './MarkdownEditor.vue'
import MarkdownView from './MarkdownView.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  path: { type: String, default: '' },
  markers: { type: Object, default: () => ({}) },
  editor: { type: Object, default: () => ({}) },
  register: { type: Function, default: null },
  services: { type: Object, default: null },
})

defineEmits(['update:modelValue'])

const area = ref(null)
const editorRef = ref(null)
const viewRef = ref(null)
const { size, resizing, start, reset } = useSplitPane({
  area,
  initial: 50,
  min: 20,
  max: 80,
  unit: 'pct',
  persist: 'idex.markdown-split',
})

const api = {
  resetScroll: () => {
    editorRef.value?.resetScroll()
    viewRef.value?.resetScroll()
  },
  locate: (line) => editorRef.value?.locate(line),
  getViewState: () => ({
    source: editorRef.value?.getViewState?.() || null,
    render: viewRef.value?.getViewState?.() || null,
  }),
  restoreViewState: (state) => {
    if (!state) return
    editorRef.value?.restoreViewState?.(state.source)
    viewRef.value?.restoreViewState?.(state.render)
  },
}

onMounted(() => {
  if (props.register) props.register(api)
})

onBeforeUnmount(() => {
  if (props.register) props.register(null)
})

defineExpose(api)
</script>

<style scoped>
.md-split {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  min-width: 0;
}
.md-pane {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.md-pane.source {
  flex: 0 0 auto;
  border-right: 0;
}
.md-pane.render {
  flex: 1 1 auto;
}
</style>
