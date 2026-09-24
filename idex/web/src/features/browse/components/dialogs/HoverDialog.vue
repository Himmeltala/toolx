<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\HoverDialog.vue
 * @Description: 悬浮文本的完整内容，Ctrl+I 或点展开时打开。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="520"
    :initial-height="320"
    :min-width="340"
    :min-height="200"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>「{{ word }}」</template>
    <pre class="hover-text mono">{{ text }}</pre>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="emit('update:modelValue', false)">关闭</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

defineProps({
  modelValue: { type: Boolean, default: false },
  word: { type: String, default: '' },
  text: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])
</script>
