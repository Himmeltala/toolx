<!--
 * @Author: Himmeltala
 * @Date: 2026-11-23 20:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-24 21:41:59
 * @FilePath: \idex\web\src\features\engines\components\NodeSettingsDialog.vue
 * @Description: Node 服务的参数与运行日志弹窗：改一个动作的命令，顺手看这次运行的输出。
 *               JVM 的弹窗契约不同（kind、module、mode、refresh），Task 11 另建 JvmSettingsDialog，不要复用这个。
-->
<template>
  <FloatingDialog
    v-if="svc"
    :model-value="modelValue"
    :initial-width="760"
    :initial-height="620"
    storage-key="node-settings"
    storage="idex.dialog-layouts"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <template #title>
      <span>{{ actionName }}-{{ svc.tag }}</span>
      <v-chip size="small" class="ml-3" variant="tonal">{{ actionName }}</v-chip>
      <v-chip v-if="logStatus" size="small" class="ml-2" variant="outlined">{{ logStatus }}</v-chip>
      <v-spacer />
      <v-btn :icon="true" variant="text" @click="$emit('update:modelValue', false)">
        <v-icon>mdi-close</v-icon>
      </v-btn>
    </template>

    <div class="where">
      <span class="label">脚本</span>
      <code>{{ svc.display || '.' }}</code>
      <span class="path" :title="svc.path">{{ svc.path }}</span>
    </div>

    <v-textarea
      v-model="args"
      label="执行命令"
      :placeholder="placeholder"
      rows="2"
      auto-grow
      density="compact"
      variant="outlined"
      class="mt-4"
      hint="整条命令按这里执行，第一个词写包管理器或程序；改完保存，下次就按这个跑"
      persistent-hint
    />

    <div class="preview">
      <span class="label">将要执行</span>
      <code>{{ preview }}</code>
    </div>

    <RunLogPanel
      :text="logText"
      :more="logMore"
      :dark="dark"
      @load-more="$emit('load-more')"
    />

    <template #actions>
      <span class="hint">{{ actionName }}的参数只存到这个动作上，不影响同一个脚本的其他动作</span>
      <v-spacer />
      <v-btn variant="text" @click="$emit('update:modelValue', false)">关闭</v-btn>
      <v-btn color="primary" variant="flat" @click="save">保存</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { RunLogPanel } from '@toolx/web-shared'

const TYPE_TEXT = {
  dev: '启动',
  build: '打包',
  install: '安装',
  script: '脚本',
}

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  svc: { type: Object, default: null },
  logText: { type: String, default: '' },
  logMore: { type: Boolean, default: false },
  logStatus: { type: String, default: '' },
  dark: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'save', 'load-more'])

const args = ref('')
const actionName = computed(() => TYPE_TEXT[props.svc && props.svc.type] || '脚本')

// 打开时按这个动作存着的参数填，改的就是它。
watch(
  () => props.svc,
  (svc) => {
    args.value = svc ? svc.args || '' : ''
  },
  { immediate: true },
)

const preview = computed(() => {
  if (!props.svc) return ''
  const dir = props.svc.path || props.svc.display || '.'
  const body = args.value.trim()
  return body ? `cd ${dir} && ${body}` : ''
})

const placeholder = computed(() => {
  const type = props.svc && props.svc.type
  if (type === 'install') return 'npm install'
  if (type === 'build') return 'npm run build'
  if (type === 'script') return 'npm run <脚本名>'
  return 'npm run dev'
})

function save() {
  emit('save', { args: args.value.trim() })
  emit('update:modelValue', false)
}
</script>

<style scoped>
.where {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.where .path {
  font-size: 0.75rem;
  color: rgb(var(--v-theme-on-surface-variant));
  word-break: break-all;
}
.label {
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.preview {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 8px 0 12px;
  flex-wrap: wrap;
}
.hint {
  font-size: 0.76rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
