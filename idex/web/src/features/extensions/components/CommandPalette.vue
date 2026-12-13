<!--
 * @Author: Himmeltala
 * @Date: 2026-12-04 21:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-04 21:20:00
 * @FilePath: \idex\web\src\features\extensions\components\CommandPalette.vue
 * @Description: 命令面板：列出已安装插件的命令，过滤后执行。
-->
<template>
  <FloatingDialog
    v-model="open"
    storage-key="idex-command-palette"
    :initial-width="560"
    :initial-height="420"
    :min-width="380"
    :min-height="260"
    :z-index="3300"
  >
    <template #title>命令面板</template>
    <v-text-field
      v-model="filter"
      density="compact"
      variant="outlined"
      hide-details
      autofocus
      clearable
      placeholder="输入命令名"
      prepend-inner-icon="mdi-console-line"
      class="cmd-filter"
      @keyup.enter="run(rows[0])"
    />
    <EmptyState v-if="!rows.length" icon="mdi-console-off" :icon-size="28" hint="没有匹配的命令。" />
    <div v-else class="cmd-list">
      <button v-for="item in rows" :key="item.id" type="button" class="cmd-row" @click="run(item)">
        <v-icon size="16">mdi-chevron-right</v-icon>
        <span class="cmd-label">{{ item.label }}</span>
        <span v-if="item.description" class="cmd-desc">{{ item.description }}</span>
        <span class="cmd-ext mono">{{ item.extensionId }}</span>
      </button>
    </div>
  </FloatingDialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { EmptyState } from '@toolx/web-shared/layouts'
import { extensionCommands } from '../index.js'
import { useExtensionsStore } from '../../../stores/extensions'
import { toast } from '../../../utils/notice'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  wsId: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

const extensions = useExtensionsStore()
const filter = ref('')

const open = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

const rows = computed(() => {
  const query = filter.value.trim().toLowerCase()
  const commands = extensionCommands.list(extensions.installed)
  if (!query) return commands
  return commands.filter((item) =>
    [item.label, item.id, item.description].join(' ').toLowerCase().includes(query),
  )
})

function run(item) {
  if (!item) return
  open.value = false
  try {
    item.run({ wsId: props.wsId })
  } catch (err) {
    toast(err && err.message ? err.message : '插件命令出错', 'error')
  }
}
</script>

<style scoped>
.cmd-list {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: auto;
}
.cmd-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.cmd-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.cmd-label {
  flex: 0 0 auto;
}
.cmd-desc {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  opacity: 0.6;
}
.cmd-ext {
  flex: 0 0 auto;
  font-size: 11px;
  opacity: 0.45;
}
</style>
