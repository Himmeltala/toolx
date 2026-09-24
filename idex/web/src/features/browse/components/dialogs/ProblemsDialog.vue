<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\ProblemsDialog.vue
 * @Description: 当前文件的错误与警告列表，点一条跳过去。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    storage-key="idex-problems"
    :initial-width="520"
    :initial-height="420"
    :min-width="360"
    :min-height="240"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>问题</template>
    <div v-if="!loading && stats.length" class="problem-stats">
      <span v-for="level in stats" :key="level.id" class="problem-stat" :class="level.id">
        <v-icon size="14">{{ level.icon }}</v-icon>
        {{ level.label }} {{ level.count }}
      </span>
    </div>
    <LoadingState v-if="loading" hint="正在取诊断…" />
    <EmptyState
      v-else-if="!problems.length"
      icon="mdi-check-circle-outline"
      :icon-size="40"
      hint="这个文件现在没有错误或警告。"
    />
    <div v-else class="def-list">
      <button
        v-for="(item, i) in problems"
        :key="`${item.line}:${item.character}:${i}`"
        type="button"
        class="def-item"
        @click="emit('pick', item)"
      >
        <v-icon
          size="16"
          :color="item.severity === 'error' ? 'error' : item.severity === 'warning' ? 'warning' : 'info'"
        >
          {{ SEVERITY_ICONS[item.severity] || 'mdi-information' }}
        </v-icon>
        <span class="mono def-line">{{ item.line + 1 }}</span>
        <span class="def-path">{{ item.message }}</span>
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
import { SEVERITY_ICONS } from '../../../editor/core/diagnostics'

defineProps({
  modelValue: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  stats: { type: Array, default: () => [] },
  problems: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'pick'])
</script>
