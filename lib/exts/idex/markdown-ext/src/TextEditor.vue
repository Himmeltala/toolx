<!--
 * @Author: Himmeltala
 * @Date: 2026-12-13 01:19:44
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 20:04:00
 * @FilePath: \lib\exts\idex\markdown-ext\src\TextEditor.vue
 * @Description: Markdown 源码编辑：按语言着色并带行号的文本编辑框。
-->
<template>
  <EditorPane
    ref="paneRef"
    :model-value="modelValue"
    :highlighted="highlighted"
    :line-count="lineCount"
    :markers="markers"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { highlightCode } from '@toolx/web-shared/highlight'
import EditorPane from './EditorPane.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  // 由各类型的处理器给：代码取后缀对应的语言，markdown 固定，纯文本为空。
  language: { type: String, default: '' },
  markers: { type: Object, default: () => ({}) },
})

defineEmits(['update:modelValue'])

const paneRef = ref(null)

// 末尾的换行只对应编辑框里多出来的空行，着色与行号按实际内容走。
const text = computed(() =>
  props.modelValue.endsWith('\n') ? props.modelValue.slice(0, -1) : props.modelValue,
)

// 小文档实时着色；大文档在停顿后着色，打字期间先显示纯文本，避免每个按键重排整篇。
const SYNC_HIGHLIGHT_LIMIT = 20 * 1024
const MAX_HIGHLIGHT_LIMIT = 200 * 1024
const HIGHLIGHT_DELAY = 180
const highlighted = shallowRef('')
let highlightTimer = 0

function scheduleHighlight() {
  clearTimeout(highlightTimer)
  highlightTimer = 0
  const value = text.value
  if (value.length <= SYNC_HIGHLIGHT_LIMIT) {
    highlighted.value = value ? highlightCode(value, props.language) : ''
    return
  }
  highlighted.value = ''
  if (value.length > MAX_HIGHLIGHT_LIMIT) return
  highlightTimer = setTimeout(() => {
    highlightTimer = 0
    highlighted.value = text.value ? highlightCode(text.value, props.language) : ''
  }, HIGHLIGHT_DELAY)
}

watch([text, () => props.language], scheduleHighlight, { immediate: true })
onBeforeUnmount(() => clearTimeout(highlightTimer))

function countLines(value) {
  const source = String(value || '')
  let count = 1
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) count += 1
  }
  return count
}

const lineCount = computed(() => countLines(props.modelValue))

defineExpose({
  resetScroll: () => paneRef.value?.resetScroll(),
  locate: (line) => paneRef.value?.locate(line),
  getViewState: () => paneRef.value?.getViewState?.() || null,
  restoreViewState: (state) => paneRef.value?.restoreViewState?.(state),
})
</script>
