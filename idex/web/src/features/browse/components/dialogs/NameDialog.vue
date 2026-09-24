<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\NameDialog.vue
 * @Description: 新建文件、新建目录与重命名共用的名字输入框。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="420"
    :initial-height="280"
    :min-width="340"
    :min-height="220"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>{{ title }}</template>
    <v-text-field
      v-model="value"
      density="compact"
      variant="outlined"
      autofocus
      hide-details
      :label="label"
      :error-messages="error ? [error] : []"
      @keyup.enter="submit"
    />
    <template #actions>
      <v-btn variant="text" @click="close">取消</v-btn>
      <v-spacer />
      <v-btn color="primary" variant="flat" :loading="busy" @click="submit">确定</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  label: { type: String, default: '' },
  initial: { type: String, default: '' },
  error: { type: String, default: '' },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'submit'])

const value = ref('')

watch(
  () => props.modelValue,
  (open) => {
    if (open) value.value = props.initial
  },
  { immediate: true },
)

function close() {
  emit('update:modelValue', false)
}

function submit() {
  emit('submit', value.value.trim())
}
</script>
