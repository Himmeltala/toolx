<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:10:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \lib\exts\idex\markdown-ext\src\MarkdownEditor.vue
 * @Description: Markdown 源码视图：插件自带的文本编辑框，按 markdown 着色。
-->
<template>
  <TextEditor
    ref="editorRef"
    :model-value="modelValue"
    language="markdown"
    :markers="markers"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import TextEditor from './TextEditor.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  path: { type: String, default: '' },
  // 文件视图给的诊断标记与编辑器上下文，源码视图只用到标记。
  markers: { type: Object, default: () => ({}) },
  editor: { type: Object, default: () => ({}) },
  // 把定位与回顶交给文件视图，换文件、搜索命中都走这里。
  register: { type: Function, default: null },
})

defineEmits(['update:modelValue'])

const editorRef = ref(null)
const api = {
  resetScroll: () => editorRef.value?.resetScroll(),
  locate: (line) => editorRef.value?.locate(line),
  getViewState: () => editorRef.value?.getViewState?.() || null,
  restoreViewState: (state) => editorRef.value?.restoreViewState?.(state),
}

onMounted(() => {
  if (props.register) props.register(api)
})

onBeforeUnmount(() => {
  if (props.register) props.register(null)
})

defineExpose(api)
</script>
