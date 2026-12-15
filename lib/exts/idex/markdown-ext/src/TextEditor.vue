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
import { computed, ref } from 'vue'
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
const highlighted = computed(() => highlightCode(text.value, props.language))
const lineCount = computed(() => props.modelValue.split('\n').length)

defineExpose({
  resetScroll: () => paneRef.value?.resetScroll(),
  locate: (line) => paneRef.value?.locate(line),
  getViewState: () => paneRef.value?.getViewState?.() || null,
  restoreViewState: (state) => paneRef.value?.restoreViewState?.(state),
})
</script>
