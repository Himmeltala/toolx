<!--
 * @Author: Himmeltala
 * @Date: 2026-12-26 01:37:42
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-26 01:37:42
 * @FilePath: \llmx\web\src\views\settings\dsh\modals\DshProfileRenameDialog.vue
 * @Description: 重命名 DeepSeek Harness 配置档。
-->

<template>
  <FloatingDialog
    :model-value="modelValue"
    auto-height
    :initial-width="460"
    :initial-height="220"
    :min-width="380"
    :min-height="200"
    storage-key="dsh-profile-rename"
    storage="llmx.dialog-layouts"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>重命名配置档</template>

    <v-form :id="formId" class="form" @submit.prevent="submit">
      <button type="submit" class="submit-proxy" tabindex="-1" aria-hidden="true" />
      <v-text-field
        v-model="name"
        label="新名称"
        density="compact"
        variant="outlined"
        maxlength="64"
        autofocus
        hide-details
      />
    </v-form>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="close">取消</v-btn>
      <v-btn
        type="submit"
        :form="formId"
        color="primary"
        variant="flat"
        :loading="busy"
        :disabled="!name || name === current"
      >
        改名
      </v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { ref, useId, watch } from 'vue'
import { toast } from '../../../../composables/notice'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  current: { type: String, default: '' },
  submit: { type: Function, required: true },
})
const emit = defineEmits(['update:modelValue'])

const name = ref('')
const error = ref('')
watch(error, (text) => text && toast(text, 'error'))
const busy = ref(false)
const formId = useId()

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    name.value = props.current
    error.value = ''
    busy.value = false
  },
)

function close() {
  emit('update:modelValue', false)
}

async function submit() {
  if (!name.value || name.value === props.current) return
  busy.value = true
  error.value = ''
  try {
    await props.submit(name.value)
    close()
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.form {
  flex: 0 0 auto;
}
.submit-proxy {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  border: 0;
  opacity: 0;
  pointer-events: none;
}
</style>
