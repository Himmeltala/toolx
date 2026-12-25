<!--
 * @Author: Himmeltala
 * @Date: 2026-12-12 21:58:32
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\claude\modals\ClaudeMessageEditDialog.vue
 * @Description: 
-->

<template>
  <FloatingDialog
    :model-value="modelValue"
    auto-height
    :initial-width="760"
    :initial-height="560"
    :min-width="480"
    :min-height="320"
    storage-key="session-message-edit"
    storage="llmx.dialog-layouts"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>修改消息正文</template>

    <v-form :id="formId" @submit.prevent="submit">
      <p class="hint">
        <span class="mono">{{ file }}</span>
        <span v-if="kind"> · {{ kind }}</span>
      </p>
      <v-progress-linear v-if="loading" indeterminate class="mb-3" />
      <v-textarea
        v-else
        v-model="text"
        variant="outlined"
        auto-grow
        :rows="14"
        :readonly="!editable"
        hide-details
        class="body"
      />
      <p v-if="reason" class="hint bad">{{ reason }}</p>
      <p v-else class="hint">只改这条记录的正文，其他记录与账本不动；保存后无法恢复。</p>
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
        :disabled="!editable || text === original"
      >
        保存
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
  id: { type: String, default: '' },
  file: { type: String, default: '' },
  entry: { type: String, default: '' },
  load: { type: Function, required: true },
  save: { type: Function, required: true },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const text = ref('')
const original = ref('')
const kind = ref('')
const editable = ref(false)
const reason = ref('')
const loading = ref(false)
const busy = ref(false)
const formId = useId()
const error = ref('')
watch(error, (value) => value && toast(value, 'error'))

function close() {
  error.value = ''
  emit('update:modelValue', false)
}

// 打开时读完整正文：列表里的 preview 截断过，不能直接拿来改。
watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return
    loading.value = true
    error.value = ''
    try {
      const data = await props.load(props.id, props.file, props.entry)
      text.value = data.text
      original.value = data.text
      kind.value = data.kind
      editable.value = data.editable
      reason.value = data.reason || ''
    } catch (err) {
      error.value = err.message
      close()
    } finally {
      loading.value = false
    }
  }
)

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await props.save(props.id, props.file, props.entry, text.value)
    toast('已修改', 'success')
    emit('saved')
    close()
  } catch (err) {
    error.value = err.message
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.hint {
  font-size: 0.8rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.hint.bad {
  color: rgb(var(--v-theme-error));
}
.mono {
  font-family: 'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
}
.body :deep(textarea) {
  font-family: 'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 0.82rem;
}
</style>
