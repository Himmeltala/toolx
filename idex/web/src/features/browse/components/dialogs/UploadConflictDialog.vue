<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\UploadConflictDialog.vue
 * @Description: 上传撞上同名文件时：跳过、覆盖或取消其余。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="420"
    :initial-height="250"
    :min-width="340"
    :min-height="200"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>同名文件已存在</template>
    <p class="up-conflict">{{ name }}</p>
    <p class="ask-hint">覆盖会替换目录里现有的同名文件。</p>
    <template #actions>
      <v-btn variant="text" @click="emit('decide', 'skip')">跳过</v-btn>
      <v-btn variant="text" @click="emit('decide', 'cancel')">取消其余</v-btn>
      <v-spacer />
      <v-btn color="error" variant="flat" @click="emit('decide', 'overwrite')">覆盖</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

defineProps({
  modelValue: { type: Boolean, default: false },
  name: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'decide'])
</script>
