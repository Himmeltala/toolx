<!--
 * @Author: Himmeltala
 * @Date: 2026-11-15 18:16:53
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \lib\web-shared\src\components\commons\FileEditor\handlers\code\CodeEditor.vue
 * @Description: 
-->

<template>
  <TextEditor
    ref="editorRef"
    :model-value="modelValue"
    :language="languageOf(path)"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>

<script setup>
import { ref } from 'vue'
import TextEditor from '../TextEditor.vue'
import { languageOf } from '../../../../../utils/commons/highlight.js'

defineProps({
  modelValue: { type: String, default: '' },
  path: { type: String, default: '' },
})

defineEmits(['update:modelValue'])

const editorRef = ref(null)

defineExpose({
  resetScroll: () => editorRef.value?.resetScroll(),
  locate: (line) => editorRef.value?.locate(line),
})
</script>
