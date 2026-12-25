<!--
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\shared\modals\SessionsDeleteDialog.vue
 * @Description: 
-->

<template>
  <FloatingDialog
    :model-value="modelValue"
    auto-height
    :initial-width="560"
    :initial-height="420"
    :min-width="440"
    :min-height="300"
    storage-key="sessions-delete"
    storage="llmx.dialog-layouts"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>移进回收目录</template>

    <p>
      将移走 <strong>{{ rows.length }}</strong> 个{{ what }}、共
      <strong>{{ formatBytes(size) }}</strong>：
    </p>
    <v-chip-group column>
      <v-chip v-for="name in projects" :key="name" size="small" variant="tonal">{{ name }}</v-chip>
    </v-chip-group>
    <p v-if="note" class="hint">{{ note }}</p>
    <p v-else class="hint">
      文件会移到 <code>{{ garbage }}</code>，账本里的用量记录不动，历史统计不会变小。
      回收目录要腾空间时自己清。
    </p>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="close">取消</v-btn>
      <v-btn color="error" variant="flat" :loading="busy" @click="submit">移进回收目录</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { watch, computed, ref } from 'vue'
import { toast } from '../../../../composables/notice'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { formatBytes } from '@toolx/web-shared/format'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  rows: { type: Array, default: () => [] },
  garbage: { type: String, default: '' },
  submit: { type: Function, required: true },
  // 移走的是哪种文件；note 会替换默认的账本说明。
  what: { type: String, default: '会话' },
  note: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

const error = ref('')
watch(error, (text) => text && toast(text, 'error'))
const busy = ref(false)

const size = computed(() => props.rows.reduce((sum, row) => sum + (row.size || 0), 0))
const projects = computed(() => [...new Set(props.rows.map((row) => row.project).filter(Boolean))])

function close() {
  error.value = ''
  emit('update:modelValue', false)
}

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await props.submit(props.rows.map((row) => row.id))
    close()
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}
</script>
