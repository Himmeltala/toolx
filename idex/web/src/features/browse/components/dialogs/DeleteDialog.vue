<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\DeleteDialog.vue
 * @Description: 删除单个文件或目录的确认框。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="460"
    :initial-height="280"
    :min-width="360"
    :min-height="220"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>删除{{ isDir ? '目录' : '文件' }}</template>
    <p class="ask-path mono">{{ path }}</p>
    <p class="ask-hint">
      目录会连同里面的文件一起删除。已纳入版本控制的能从版本库里找回，未纳管的删了就没了。
    </p>
    <p v-if="error" class="ask-error">{{ error }}</p>
    <template #actions>
      <v-btn variant="text" @click="emit('update:modelValue', false)">取消</v-btn>
      <v-spacer />
      <v-btn color="error" variant="flat" :loading="busy" @click="emit('submit')">删除</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

defineProps({
  modelValue: { type: Boolean, default: false },
  path: { type: String, default: '' },
  isDir: { type: Boolean, default: false },
  error: { type: String, default: '' },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'submit'])
</script>
