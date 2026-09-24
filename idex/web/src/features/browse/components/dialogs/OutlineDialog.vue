<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\OutlineDialog.vue
 * @Description: 符号大纲：可筛选的符号列表，点一条跳过去。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    storage-key="idex-outline"
    :initial-width="520"
    :initial-height="460"
    :min-width="360"
    :min-height="300"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>符号大纲</template>
    <v-text-field
      :model-value="filter"
      density="compact"
      variant="outlined"
      hide-details
      autofocus
      placeholder="筛选符号"
      prepend-inner-icon="mdi-magnify"
      class="dialog-filter"
      @update:model-value="emit('update:filter', $event)"
    />
    <LoadingState v-if="loading" hint="正在取符号…" />
    <p v-else-if="error" class="ask-error">{{ error }}</p>
    <EmptyState
      v-else-if="!rows.length"
      icon="mdi-format-list-bulleted"
      :icon-size="40"
      :hint="filter.trim() ? '没有匹配的符号。' : '这个文件里没有可列的符号。'"
    />
    <div v-else class="def-list">
      <button
        v-for="item in rows"
        :key="`${item.line}:${item.character}:${item.name}`"
        type="button"
        class="def-item"
        :style="{ paddingLeft: `${10 + item.depth * 14}px` }"
        @click="emit('pick', item)"
      >
        <v-icon size="16">{{ SYMBOL_ICONS[item.kind] || 'mdi-symbol' }}</v-icon>
        <span class="mono def-path">{{ item.name }}</span>
        <span class="mono def-line">{{ item.line + 1 }}</span>
      </button>
    </div>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="emit('update:modelValue', false)">关闭</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { EmptyState, LoadingState } from '@toolx/web-shared/layouts'
import { SYMBOL_ICONS } from '../../../editor/core/symbols'

defineProps({
  modelValue: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  filter: { type: String, default: '' },
  rows: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'update:filter', 'pick'])
</script>
