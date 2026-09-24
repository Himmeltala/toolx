<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 04:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 04:00:00
 * @FilePath: \idex\web\src\features\browse\components\dialogs\RenameDialog.vue
 * @Description: 符号重命名：先输新名字，再预览要改的文件，确认后执行。
-->
<template>
  <FloatingDialog
    :model-value="modelValue"
    :initial-width="540"
    :initial-height="420"
    :min-width="380"
    :min-height="260"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #title>重命名「{{ word }}」</template>
    <template v-if="step === 'input'">
      <v-text-field
        :model-value="value"
        label="新名字"
        density="compact"
        variant="outlined"
        hide-details
        autofocus
        @update:model-value="emit('update:value', $event)"
        @keyup.enter="emit('preview')"
      />
      <p class="ask-hint">改的是这个标识符在所有文件里的出现位置，先预览要改哪些文件。</p>
    </template>
    <template v-else>
      <p class="ask-hint">
        要改 {{ total }} 处，分布在 {{ files.length }} 个文件：
      </p>
      <div class="def-list">
        <div v-for="item in files" :key="item.path" class="def-item">
          <v-icon size="16">mdi-file-outline</v-icon>
          <span class="mono def-path">{{ item.path }}</span>
          <span class="mono def-line">{{ item.edits }} 处</span>
        </div>
      </div>
    </template>
    <p v-if="error" class="ask-error">{{ error }}</p>
    <template #actions>
      <v-btn variant="text" :disabled="busy" @click="emit('update:modelValue', false)">取消</v-btn>
      <v-spacer />
      <v-btn
        v-if="step === 'preview'"
        variant="text"
        :disabled="busy"
        @click="emit('back')"
      >
        返回
      </v-btn>
      <v-btn
        v-if="step === 'input'"
        color="primary"
        variant="flat"
        :loading="busy"
        @click="emit('preview')"
      >
        预览
      </v-btn>
      <v-btn v-else color="primary" variant="flat" :loading="busy" @click="emit('apply')">
        重命名
      </v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { FloatingDialog } from '@toolx/web-shared/feedbacks'

defineProps({
  modelValue: { type: Boolean, default: false },
  word: { type: String, default: '' },
  step: { type: String, default: 'input' },
  value: { type: String, default: '' },
  files: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  error: { type: String, default: '' },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'update:value', 'preview', 'apply', 'back'])
</script>
