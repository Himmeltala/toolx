<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\DefinitionDialog.vue
 * @Description: 定义、引用等位置列表：点一条跳到那个位置。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="560"
    :initial-height="400"
    :min-width="380"
    :min-height="240"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>「{{ word }}」的{{ title }}</template>
    <p class="ask-hint">找到 {{ list.length }} 处，选一个跳过去。</p>
    <div class="def-list">
      <button
        v-for="loc in list"
        :key="`${loc.path}:${loc.line}:${loc.character}`"
        type="button"
        class="def-item"
        @click="emit('pick', loc)"
      >
        <v-icon size="16">mdi-file-outline</v-icon>
        <span class="mono def-path">{{ loc.path }}</span>
        <span class="mono def-line">{{ loc.line + 1 }}</span>
      </button>
    </div>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="emit('update:modelValue', false)">取消</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

defineProps({
  modelValue: { type: Boolean, default: false },
  word: { type: String, default: '' },
  title: { type: String, default: '定义' },
  list: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'pick'])
</script>
