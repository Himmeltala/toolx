<!--
 * @Author: Himmeltala
 * @Date: 2026-11-18 23:19:43
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-28 10:40:00
 * @FilePath: \idex\web\src\features\settings\components\SettingsDialog.vue
 * @Description: 设置外壳：分类来自后端登记表，右侧按类型生成行，搜索、脏标记与保存都由 store 承担。
-->
<template>
  <FloatingDialog
    v-model="open"
    storage-key="idex-settings"
    :initial-width="900"
    :initial-height="640"
    :min-width="620"
    :min-height="440"
    persistent
  >
    <template #title>设置</template>

    <div class="layout">
      <nav class="nav">
        <template v-for="row in navRows" :key="row.node.key">
          <button
            v-if="row.node.group"
            type="button"
            class="nav-item"
            :class="{ active: !searching && activeGroup === row.node.key }"
            :style="{ paddingLeft: `${10 + row.depth * 12}px` }"
            @click="pickGroup(row.node)"
          >
            <v-icon size="16">{{ row.icon }}</v-icon>
            <span class="nav-text">{{ row.node.title }}</span>
            <span v-if="row.dirty" class="dot" title="这一类有未保存的修改" />
          </button>
          <button
            v-else
            type="button"
            class="area-head"
            :style="{ paddingLeft: `${4 + row.depth * 12}px` }"
            :aria-expanded="!groupCollapsed(row.node)"
            @click="toggleGroup(row.node)"
          >
            <v-icon size="14">{{ groupCollapsed(row.node) ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
            <span class="area-text">{{ row.node.title }}</span>
          </button>
        </template>
      </nav>

      <section class="pane">
        <div class="toolbar">
          <v-text-field
            v-model="query"
            density="compact"
            variant="outlined"
            hide-details
            placeholder="搜索设置（标题、说明或键名）"
            prepend-inner-icon="mdi-magnify"
            clearable
            class="search"
          />
          <v-switch
            v-model="onlyModified"
            label="只看已修改"
            color="primary"
            density="compact"
            hide-details
            inset
          />
        </div>

        <div class="list">
          <EmptyState
            v-if="!visibleGroups.length"
            icon="mdi-magnify"
            :icon-size="28"
            hint="没有匹配的设置。"
          />
          <div v-for="group in visibleGroups" :key="group.title" class="group">
            <p v-if="searching || visibleGroups.length > 1" class="group-title">{{ group.title }}</p>
            <template v-for="(item, index) in group.items" :key="item.key">
              <p
                v-if="item.section && (index === 0 || group.items[index - 1].section !== item.section)"
                class="section-title"
              >
                {{ item.section }}
              </p>
              <SettingsRow :item="item" />
            </template>
          </div>
        </div>
      </section>
    </div>

    <template #actions>
      <v-btn variant="text" :disabled="!settings.dirtyCount" @click="settings.discard()">
        撤销修改
      </v-btn>
      <v-btn variant="text" :disabled="!settings.dirtyCount" @click="resetAll">
        恢复默认
      </v-btn>
      <v-spacer />
      <v-btn variant="text" @click="open = false">关闭</v-btn>
      <v-btn
        color="primary"
        variant="flat"
        :loading="settings.saving"
        :disabled="!settings.dirtyCount"
        @click="save"
      >
        保存<span v-if="settings.dirtyCount">（{{ settings.dirtyCount }}）</span>
      </v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { FloatingDialog } from '@toolx/web-shared/feedbacks'
import { toast } from '../../../utils/notice'
import { useSettingsStore } from '../../../stores/settings'
import { groupIcon } from '../lib/sections'
import { filterSettings, groupKeyOf, groupModified, groupSettings, navTree } from '../lib/settingsView'
import { EmptyState } from '@toolx/web-shared/layouts'
import SettingsRow from './SettingsRow.vue'

const props = defineProps({ modelValue: { type: Boolean, default: false } })
const emit = defineEmits(['update:modelValue', 'saved'])

const settings = useSettingsStore()
const query = ref('')
const onlyModified = ref(false)
const activeGroup = ref('')

const open = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

// 打开时重新取一次：扩展的配色与语言服务器名单可能刚变过。
watch(open, (on) => {
  if (on) settings.load(true).catch(() => {})
})

const dirtySet = computed(() => new Set(settings.dirtyKeys))
const searching = computed(() => !!query.value.trim() || onlyModified.value)

// 导航是树：顶层只有系统与扩展，扩展下的分类层级不限。折叠状态只记在带子节点的节点上。
const tree = computed(() => navTree(settings.schema))
const leafKeys = computed(() => {
  const keys = []
  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.group) keys.push(node.key)
      else walk(node.children)
    }
  }
  walk(tree.value)
  return keys
})

watch(
  leafKeys,
  (keys) => {
    if (!activeGroup.value && keys.length) activeGroup.value = keys[0]
    if (activeGroup.value && !keys.includes(activeGroup.value)) {
      activeGroup.value = keys[0] || ''
    }
  },
  { immediate: true },
)

function flattenTree(nodes, collapsed, depth = 0, out = []) {
  for (const node of nodes) {
    out.push({ node, depth })
    if (node.children.length && !collapsed.has(node.key)) {
      flattenTree(node.children, collapsed, depth + 1, out)
    }
  }
  return out
}

// 搜索时一律展开，免得结果藏在收起的分组里。
const navRows = computed(() => {
  const collapsed = searching.value ? new Set() : collapsedGroups.value
  return flattenTree(tree.value, collapsed).map(({ node, depth }) => ({
    node,
    depth,
    icon: node.group ? node.group.items[0]?.icon || groupIcon(node.title) : '',
    dirty: node.group ? groupModified(node.group, dirtySet.value) : false,
  }))
})

const COLLAPSED_KEY = 'idex.settings.collapsedGroups'
const collapsedGroups = ref(readCollapsedGroups())

function readCollapsedGroups() {
  try {
    const raw = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]')
    return new Set(Array.isArray(raw) ? raw.filter((item) => typeof item === 'string') : [])
  } catch {
    return new Set()
  }
}

function saveCollapsed(next) {
  collapsedGroups.value = next
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]))
  } catch {
    // 存储满了也不影响这次会话里的展开状态。
  }
}

function groupCollapsed(node) {
  return !searching.value && collapsedGroups.value.has(node.key)
}

function toggleGroup(node) {
  if (searching.value) return
  const next = new Set(collapsedGroups.value)
  if (next.has(node.key)) next.delete(node.key)
  else next.add(node.key)
  saveCollapsed(next)
}

// 搜索或「只看已修改」时跨分类平铺；否则只显示当前分类。
const visibleGroups = computed(() => {
  const list = filterSettings(settings.schema, query.value, {
    dirty: dirtySet.value,
    onlyModified: onlyModified.value,
  })
  const groups = groupSettings(list)
  if (searching.value) return groups
  return groups.filter((group) => group.key === activeGroup.value)
})

function pickGroup(node) {
  activeGroup.value = node.key
  if (searching.value) {
    query.value = ''
    onlyModified.value = false
  }
  // 搜索结果里的分类可能落在收起的分组下，把它到根的整条路径都展开。
  const next = new Set(collapsedGroups.value)
  for (let end = 1; end <= node.path.length; end++) {
    next.delete(groupKeyOf(node.path.slice(0, end)))
  }
  if (next.size !== collapsedGroups.value.size) saveCollapsed(next)
}

function resetAll() {
  for (const item of settings.schema) {
    if (JSON.stringify(settings.get(item.key)) !== JSON.stringify(item.default)) {
      settings.resetToDefault(item.key)
    }
  }
}

async function save() {
  try {
    await settings.save()
    toast('设置已保存', 'success')
    emit('saved')
    open.value = false
  } catch (err) {
    toast(`保存失败：${err.message}`, 'error')
  }
}
</script>

<style scoped>
.layout {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}
.nav {
  flex: 0 0 228px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px 8px 4px 0;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font-size: 0.82rem;
  text-align: left;
  cursor: pointer;
}
.area-head {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 8px 8px 2px 0;
  padding: 0;
  border: 0;
  background: none;
  color: rgba(var(--v-theme-on-surface), 0.45);
  font-size: 0.7rem;
  letter-spacing: 0.04em;
  text-align: left;
  cursor: pointer;
}
.area-head:hover {
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.area-text {
  flex: 1 1 auto;
}
.nav-item:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.nav-item.active {
  color: rgb(var(--v-theme-primary));
  background: rgba(var(--v-theme-primary), 0.12);
}
.nav-text {
  flex: 1 1 auto;
}
.dot {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
}
.pane {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0 4px 0 16px;
}
.toolbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 2px 4px 8px 0;
}
.search {
  flex: 1 1 auto;
  max-width: 380px;
}
.list {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding-right: 4px;
}
.group {
  min-width: 0;
}
.group + .group {
  margin-top: 4px;
}
.group-title {
  margin: 8px 0 2px;
  font-size: 0.78rem;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface-variant));
}
.section-title {
  margin: 12px 0 0;
  padding-left: 8px;
  font-size: 0.74rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: rgb(var(--v-theme-on-surface-variant));
}
</style>
