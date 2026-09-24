<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\PropertiesDialog.vue
 * @Description: 文件或目录的属性列表。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="540"
    :initial-height="380"
    :min-width="380"
    :min-height="240"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>属性</template>
    <LoadingState v-if="loading" hint="正在读取…" />
    <p v-else-if="error" class="ask-error">{{ error }}</p>
    <div v-else class="props-list">
      <div v-for="row in rows" :key="row.label" class="props-row">
        <span class="props-key">{{ row.label }}</span>
        <span class="props-val" :class="{ mono: row.label === '路径' || row.label === '权限' }">
          {{ row.value }}
        </span>
      </div>
    </div>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="emit('update:modelValue', false)">关闭</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { LoadingState } from '@toolx/web-shared/layouts'

defineProps({
  modelValue: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  rows: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue'])
</script>
