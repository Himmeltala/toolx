<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\GotoLineDialog.vue
 * @Description: 跳到行：输入从 1 开始的行号，回车或点按钮提交。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="360"
    :initial-height="220"
    :min-width="300"
    :min-height="180"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>跳到行</template>
    <v-text-field
      v-model="value"
      type="number"
      density="compact"
      variant="outlined"
      hide-details
      autofocus
      label="行号"
      @keyup.enter="submit"
    />
    <p v-if="error" class="ask-error">{{ error }}</p>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="emit('update:modelValue', false)">取消</v-btn>
      <v-btn color="primary" variant="flat" @click="submit">跳过去</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  initial: { type: Number, default: 1 },
})
const emit = defineEmits(['update:modelValue', 'submit'])

const value = ref('')
const error = ref('')

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    value.value = String(props.initial || 1)
    error.value = ''
  },
  { immediate: true },
)

function submit() {
  const line = Number.parseInt(String(value.value).trim(), 10)
  if (!Number.isFinite(line) || line < 1) {
    error.value = '给一个从 1 开始的行号'
    return
  }
  emit('submit', line)
}
</script>
