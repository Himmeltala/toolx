<!--
 * @Author: Himmeltala
 * @Date: 2026-12-04 21:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:20:50
 * @FilePath: \idex\web\src\features\extensions\components\CommandPalette.vue
 * @Description: 命令面板：按工作副本切换面板的样式列出内置与插件命令，带说明与搜索。
-->
<template>
  <PaletteShell
    ref="shellRef"
    :model-value="modelValue"
    label="命令面板"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #head>
      <v-icon size="18" class="palette-icon">mdi-console-line</v-icon>
      <input
        ref="inputRef"
        v-model="filter"
        class="palette-input"
        type="text"
        spellcheck="false"
        placeholder="输入命令名"
      />
      <span class="palette-count">{{ rows.length }} 项</span>
    </template>
    <EmptyState
      v-if="!rows.length"
      icon="mdi-console-off"
      :icon-size="32"
      hint="没有匹配的命令。"
    />
    <div v-else ref="listRef" class="cmd-list" role="listbox">
      <button
        v-for="(item, index) in rows"
        :key="item.key"
        type="button"
        class="cmd-row"
        :class="{ active: index === active }"
        role="option"
        :aria-selected="index === active"
        @mouseenter="active = index"
        @click="run(index)"
      >
        <v-icon size="18" class="cmd-icon">{{ item.icon }}</v-icon>
        <span class="cmd-main">
          <span class="cmd-label">{{ item.label }}</span>
          <span class="cmd-desc">{{ item.description || '暂无说明' }}</span>
        </span>
        <span class="cmd-source">{{ item.source }}</span>
      </button>
    </div>
    <template #foot>
      <span><b>↑↓</b> 选择</span>
      <span><b>Enter</b> 执行</span>
      <span><b>Esc</b> 关闭</span>
    </template>
  </PaletteShell>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { EmptyState } from '@toolx/web-shared/layouts'
import PaletteShell from '../../shell/components/PaletteShell.vue'
import { extensionCommands } from '../index.js'
import { useCommandsStore } from '../../../stores/commands'
import { useExtensionsStore } from '../../../stores/extensions'
import { toast } from '../../../utils/notice'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  wsId: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

const commands = useCommandsStore()
const extensions = useExtensionsStore()
const filter = ref('')
const active = ref(0)
const shellRef = ref(null)
const inputRef = ref(null)
const listRef = ref(null)

const all = computed(() => [
  ...commands.items.map((item) => ({
    key: item.id,
    id: item.id,
    label: item.label,
    description: item.description || '',
    icon: item.icon || 'mdi-console-line',
    source: '内置',
    run: item.run,
  })),
  ...extensionCommands.list(extensions.installed).map((item) => ({
    key: item.id,
    id: item.id,
    label: item.label,
    description: item.description || '',
    icon: item.icon || 'mdi-puzzle-outline',
    source: item.extensionName || item.extensionId || '插件',
    run: item.run,
  })),
])

const rows = computed(() => {
  const query = filter.value.trim().toLowerCase()
  if (!query) return all.value
  return all.value.filter((item) =>
    [item.label, item.id, item.description, item.source].join(' ').toLowerCase().includes(query),
  )
})

function close() {
  emit('update:modelValue', false)
}

function move(step) {
  const count = rows.value.length
  if (!count) return
  active.value = (active.value + step + count) % count
  nextTick(scrollActiveIntoView)
}

function scrollActiveIntoView() {
  const list = listRef.value
  if (!list) return
  const row = list.children[active.value]
  if (row) row.scrollIntoView({ block: 'nearest' })
}

function run(index) {
  const item = rows.value[index]
  if (!item) return
  close()
  try {
    const result = item.run({ wsId: props.wsId })
    if (result && typeof result.catch === 'function') {
      result.catch((err) => toast(err && err.message ? err.message : '命令执行出错', 'error'))
    }
  } catch (err) {
    toast(err && err.message ? err.message : '命令执行出错', 'error')
  }
}

function onKey(event) {
  if (!props.modelValue) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.altKey || event.metaKey || event.ctrlKey) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    event.stopPropagation()
    move(1)
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    event.stopPropagation()
    move(-1)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    event.stopPropagation()
    run(active.value)
  }
}

watch(
  () => props.modelValue,
  (on) => {
    if (!on) {
      window.removeEventListener('keydown', onKey, true)
      return
    }
    filter.value = ''
    active.value = 0
    window.addEventListener('keydown', onKey, true)
    nextTick(() => {
      shellRef.value?.focus()
      inputRef.value?.focus()
      scrollActiveIntoView()
    })
  },
)

watch(filter, () => {
  active.value = 0
  nextTick(scrollActiveIntoView)
})

watch(rows, (list) => {
  if (active.value >= list.length) active.value = list.length ? list.length - 1 : 0
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<style scoped>
.cmd-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cmd-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.cmd-row.active {
  background: rgba(var(--v-theme-primary), 0.14);
}
.cmd-icon {
  flex: 0 0 auto;
  opacity: 0.7;
}
.cmd-row.active .cmd-icon {
  opacity: 1;
  color: rgb(var(--v-theme-primary));
}
.cmd-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cmd-label {
  font-size: 0.84rem;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cmd-desc {
  font-size: 0.74rem;
  opacity: 0.55;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cmd-source {
  flex: 0 0 auto;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-size: 0.7rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
