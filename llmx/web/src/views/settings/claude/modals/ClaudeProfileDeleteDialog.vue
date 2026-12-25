<!--
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\claude\modals\ClaudeProfileDeleteDialog.vue
 * @Description: 
-->

<template>
  <FloatingDialog
    :model-value="modelValue"
    auto-height
    :initial-width="460"
    :initial-height="280"
    :min-width="380"
    :min-height="220"
    storage-key="profile-delete"
    storage="llmx.dialog-layouts"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>移进回收目录</template>

    <p>确定移走配置档 <strong>{{ name }}</strong>？</p>
    <p class="hint">
      只移动这份配置档文件，<code>settings.json</code> 不动；正在生效的配置移走后只是不再标记。
      回收站里可以撤回。
    </p>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="close">取消</v-btn>
      <v-btn color="error" variant="flat" :loading="busy" @click="submit">移进回收目录</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { watch, ref } from 'vue'
import { toast } from '../../../../composables/notice'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  name: { type: String, default: '' },
  submit: { type: Function, required: true },
})
const emit = defineEmits(['update:modelValue'])

const error = ref('')
watch(error, (text) => text && toast(text, 'error'))
const busy = ref(false)

function close() {
  error.value = ''
  emit('update:modelValue', false)
}

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await props.submit()
    close()
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}
</script>
