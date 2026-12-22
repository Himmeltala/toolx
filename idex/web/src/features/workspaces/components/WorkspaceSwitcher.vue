<!--
 * @Author: Himmeltala
 * @Date: 2026-12-22 20:56:49
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:20:50
 * @FilePath: \idex\web\src\features\workspaces\components\WorkspaceSwitcher.vue
 * @Description: 工作副本快速切换面板：按最近打开顺序列出，键盘或鼠标切换，支持移除最近记录。
-->
<template>
  <PaletteShell
    ref="shellRef"
    :model-value="modelValue"
    label="切换工作副本"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #head>
      <v-icon size="18" class="palette-icon">mdi-swap-horizontal</v-icon>
      <span class="palette-title">切换工作副本</span>
    </template>
    <EmptyState
      v-if="!items.length"
      icon="mdi-folder-open-outline"
      :icon-size="32"
      hint="没有最近打开的工作副本。"
    />
    <div v-else ref="listRef" class="switcher-list" role="listbox">
      <div
        v-for="(item, index) in items"
        :key="item.id"
        class="switcher-row"
        :class="{ active: index === active }"
        role="option"
        :aria-selected="index === active"
        @mouseenter="active = index"
        @click="pick(index)"
      >
        <v-icon size="18" class="row-icon" :title="item.vcsLabel">{{ item.icon }}</v-icon>
        <span class="row-main">
          <span class="row-top">
            <span class="row-name">{{ item.name }}</span>
            <span v-if="item.id === current" class="row-current">当前</span>
          </span>
          <span class="row-path" :title="item.root">{{ item.root }}</span>
        </span>
        <button
          type="button"
          class="row-remove"
          title="从最近列表移除"
          @click.stop="drop(item)"
        >
          <v-icon size="15">mdi-close</v-icon>
        </button>
      </div>
    </div>
    <template #foot>
      <span><b>↑↓</b> 选择</span>
      <span><b>Enter</b> 切换</span>
      <span><b>Esc</b> 关闭</span>
      <button
        v-if="items.length > 1"
        type="button"
        class="foot-clear"
        @click="emit('clear')"
      >
        清空最近记录
      </button>
    </template>
  </PaletteShell>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { EmptyState } from '@toolx/web-shared/layouts'
import PaletteShell from '../../shell/components/PaletteShell.vue'
import { initialActive, recentItems, stepActive } from '../lib/switcher'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  workspaces: { type: Array, default: () => [] },
  ids: { type: Array, default: () => [] },
  current: { type: String, default: '' },
  switchSeq: { type: Number, default: 0 },
})

const emit = defineEmits(['update:modelValue', 'select', 'drop', 'clear'])

const active = ref(0)
const shellRef = ref(null)
const listRef = ref(null)
const items = computed(() => recentItems(props.workspaces, props.ids))

function close() {
  emit('update:modelValue', false)
}

function move(step) {
  active.value = stepActive(active.value, items.value.length, step)
  nextTick(scrollActiveIntoView)
}

function scrollActiveIntoView() {
  const list = listRef.value
  if (!list) return
  const row = list.children[active.value]
  if (row) row.scrollIntoView({ block: 'nearest' })
}

function pick(index) {
  const item = items.value[index]
  if (!item) return
  emit('select', item.id)
  close()
}

function drop(item) {
  if (!item) return
  emit('drop', item.id)
}

function onKey(event) {
  if (!props.modelValue) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.ctrlKey || event.altKey || event.metaKey) return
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
    pick(active.value)
  }
}

watch(
  () => props.modelValue,
  (on) => {
    if (!on) {
      window.removeEventListener('keydown', onKey, true)
      return
    }
    active.value = initialActive(items.value, props.current)
    window.addEventListener('keydown', onKey, true)
    nextTick(() => {
      shellRef.value?.focus()
      scrollActiveIntoView()
    })
  },
)

watch(
  () => props.switchSeq,
  () => {
    if (props.modelValue) move(1)
  },
)

watch(
  () => items.value.map((item) => item.id).join('\u0000'),
  () => {
    if (!props.modelValue) return
    const count = items.value.length
    if (active.value >= count) active.value = count ? count - 1 : 0
    nextTick(scrollActiveIntoView)
  },
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<style scoped>
.switcher-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.switcher-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.switcher-row.active {
  background: rgba(var(--v-theme-primary), 0.14);
}
.row-icon {
  flex: 0 0 auto;
  opacity: 0.7;
}
.switcher-row.active .row-icon {
  opacity: 1;
  color: rgb(var(--v-theme-primary));
}
.row-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  gap: 2px;
}
.row-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.row-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.84rem;
  font-weight: 500;
}
.row-current {
  flex: 0 0 auto;
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary), 0.16);
  color: rgb(var(--v-theme-primary));
  font-size: 0.7rem;
  line-height: 1.5;
}
.row-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
  font-size: 0.74rem;
  opacity: 0.55;
}
.row-remove {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  opacity: 0.45;
  cursor: pointer;
}
.switcher-row:hover .row-remove,
.switcher-row.active .row-remove {
  opacity: 0.85;
}
.row-remove:hover {
  background: rgba(var(--v-theme-on-surface), 0.1);
  opacity: 1;
}
.foot-clear {
  margin-left: auto;
  padding: 2px 6px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.foot-clear:hover {
  background: rgba(var(--v-theme-on-surface), 0.1);
}
</style>
