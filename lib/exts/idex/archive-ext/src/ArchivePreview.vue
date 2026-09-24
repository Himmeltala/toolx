<!--
 * @Author: Himmeltala
 * @Date: 2026-12-05 23:30:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 03:10:00
 * @FilePath: \lib\exts\idex\archive-ext\src\ArchivePreview.vue
 * @Description: 归档预览：左列条目树，右侧看文本、图片或二进制提示；界面用插件自带的 Vuetify。
-->
<template>
  <div class="ar-pane">
    <aside class="ar-side">
      <div class="ar-side-head">
        <v-icon size="16" icon="mdi-archive-outline" />
        <span class="ar-name" :title="name">{{ name }}</span>
        <v-chip v-if="loaded" size="x-small" variant="tonal">{{ entries.length }}</v-chip>
        <v-btn size="x-small" variant="text" color="primary" @click="emit('source')">查看源码</v-btn>
      </div>
      <div class="ar-filter">
        <v-text-field
          v-model="query"
          density="compact"
          variant="plain"
          hide-details
          prepend-inner-icon="mdi-magnify"
          placeholder="筛选条目"
          clearable
        />
      </div>

      <div v-if="loading" class="ar-center">
        <v-progress-circular indeterminate size="22" width="2" />
        <span>正在读归档…</span>
      </div>
      <v-alert v-else-if="error" type="error" variant="tonal" density="compact" class="ar-alert">
        {{ error }}
      </v-alert>
      <div v-else class="ar-tree">
        <v-alert v-if="truncated" type="warning" variant="tonal" density="compact" class="ar-alert">
          只列出前 {{ entries.length }} 项，包更大
        </v-alert>
        <v-empty-state
          v-if="!rows.length"
          icon="mdi-filter-outline"
          title="没有匹配条目"
          text="换个词再筛一次。"
          class="ar-empty"
        />
        <v-list v-else density="compact" nav class="ar-list">
          <v-list-item
            v-for="row in rows"
            :key="row.node.path"
            :active="!row.node.dir && active === row.node.path"
            :style="{ paddingLeft: `${8 + row.depth * 14}px` }"
            @click="onRow(row.node)"
          >
            <template #prepend>
              <v-icon
                size="16"
                :icon="
                  row.node.dir
                    ? collapsed.has(row.node.path)
                      ? 'mdi-chevron-right'
                      : 'mdi-chevron-down'
                    : 'mdi-file-outline'
                "
              />
            </template>
            <v-list-item-title class="ar-title" :title="row.node.path">{{ row.node.name }}</v-list-item-title>
            <template #append>
              <span v-if="!row.node.dir" class="ar-size">{{ formatBytes(row.node.size) }}</span>
            </template>
          </v-list-item>
        </v-list>
      </div>
    </aside>

    <section class="ar-view">
      <v-empty-state
        v-if="!active"
        icon="mdi-archive-outline"
        title="从左边选一个条目"
        text="文本看内容，图片直接渲染，其余给出大小。"
        class="ar-empty"
      />
      <div v-else-if="entryLoading" class="ar-center">
        <v-progress-circular indeterminate size="22" width="2" />
        <span>正在读条目…</span>
      </div>
      <v-alert v-else-if="entryError" type="error" variant="tonal" density="compact" class="ar-alert">
        {{ entryError }}
      </v-alert>
      <template v-else-if="entry">
        <div class="ar-view-head">
          <v-icon size="16" icon="mdi-file-outline" />
          <span class="ar-name" :title="active">{{ active }}</span>
          <v-chip size="x-small" variant="tonal">{{ formatBytes(entry.size) }}</v-chip>
          <span v-if="entryMtime" class="ar-time">{{ formatTime(entryMtime) }}</span>
        </div>

        <div v-if="entry.kind === 'text'" class="ar-code">
          <div v-for="(line, index) in codeLines" :key="index" class="ar-line">
            <span class="ar-no">{{ index + 1 }}</span>
            <span class="ar-text">{{ line }}</span>
          </div>
          <p v-if="textCut" class="ar-warn">文本太长，只显示前 {{ MAX_RENDER_LINES }} 行</p>
        </div>
        <div v-else-if="entry.kind === 'image'" class="ar-image">
          <v-img :src="entry.dataUrl" :alt="active" contain class="ar-img" />
        </div>
        <v-alert
          v-else-if="entry.kind === 'too-large'"
          type="warning"
          variant="tonal"
          density="compact"
          class="ar-alert"
        >
          条目有 {{ formatBytes(entry.size) }}，超过 {{ formatBytes(entry.limit) }} 的预览上限。
        </v-alert>
        <v-alert v-else type="info" variant="tonal" density="compact" class="ar-alert">
          二进制条目，不能当文本看；有 {{ formatBytes(entry.size) }}。
        </v-alert>
      </template>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import {
  VAlert,
  VBtn,
  VChip,
  VEmptyState,
  VIcon,
  VImg,
  VList,
  VListItem,
  VListItemTitle,
  VProgressCircular,
  VTextField,
} from 'vuetify/components'
import { buildTree, flattenTree } from './archiveTree.js'

const props = defineProps({
  url: { type: String, required: true },
  name: { type: String, default: '' },
  path: { type: String, default: '' },
  size: { type: Number, default: 0 },
  settings: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['source'])

const API = '/__idex/api'
const MAX_RENDER_LINES = 20000

const loading = ref(true)
const error = ref('')
const truncated = ref(false)
const entries = ref([])
const query = ref('')
const collapsed = ref(new Set())
const active = ref('')
const entry = ref(null)
const entryMtime = ref(0)
const entryLoading = ref(false)
const entryError = ref('')
const cache = new Map()

function setting(key, fallback) {
  const value = props.settings && typeof props.settings.get === 'function'
    ? props.settings.get(key)
    : undefined
  return value === undefined || value === null ? fallback : value
}

const maxEntries = computed(() => Number(setting('maxEntries', 5000)) || 5000)
const maxTextKB = computed(() => Number(setting('maxTextKB', 512)) || 512)
const wsId = computed(() => {
  try {
    return new URL(props.url, window.location.href).searchParams.get('ws') || ''
  } catch {
    return ''
  }
})

// 筛选只影响列出来的条目；选中项与右侧内容保持不动。
const visibleEntries = computed(() => {
  const text = query.value.trim().toLowerCase()
  if (!text) return entries.value
  return entries.value.filter((item) => String(item.name).toLowerCase().includes(text))
})
const tree = computed(() => buildTree(visibleEntries.value))
const rows = computed(() => flattenTree(tree.value, collapsed.value))
const loaded = computed(() => !loading.value && !error.value)
const codeLines = computed(() => {
  if (!entry.value || entry.value.kind !== 'text') return []
  return String(entry.value.text).split('\n').slice(0, MAX_RENDER_LINES)
})
const textCut = computed(() => {
  if (!entry.value || entry.value.kind !== 'text') return false
  return String(entry.value.text).split('\n').length > MAX_RENDER_LINES
})

function archiveUrl(route, extra) {
  const params = new URLSearchParams({ ws: wsId.value, path: props.path, ...extra })
  return `${API}/${route}?${params.toString()}`
}

async function loadList() {
  loading.value = true
  error.value = ''
  try {
    const response = await fetch(archiveUrl('archive/list', { max: String(maxEntries.value) }))
    const data = await response.json()
    if (data.error) {
      error.value = data.error
      entries.value = []
      return
    }
    entries.value = Array.isArray(data.entries) ? data.entries : []
    truncated.value = !!data.truncated
    // 选中的条目被新的上限截掉时回到空视图。
    if (active.value && !entries.value.some((item) => item.name === active.value)) {
      active.value = ''
      entry.value = null
    }
  } catch (err) {
    error.value = `读归档失败：${err.message}`
  } finally {
    loading.value = false
  }
}

function onRow(node) {
  if (node.dir) {
    const next = new Set(collapsed.value)
    if (next.has(node.path)) next.delete(node.path)
    else next.add(node.path)
    collapsed.value = next
    return
  }
  openEntry(node)
}

async function openEntry(node) {
  active.value = node.path
  entryMtime.value = node.mtime || 0
  entryError.value = ''
  const key = `${node.path}\u0000${maxTextKB.value}`
  if (cache.has(key)) {
    entry.value = cache.get(key)
    return
  }
  entryLoading.value = true
  entry.value = null
  try {
    const response = await fetch(
      archiveUrl('archive/entry', { entry: node.path, text: String(maxTextKB.value) }),
    )
    const data = await response.json()
    if (data.error) {
      entryError.value = data.error
      return
    }
    cache.set(key, data)
    entry.value = data
  } catch (err) {
    entryError.value = `读条目失败：${err.message}`
  } finally {
    entryLoading.value = false
  }
}

function formatBytes(size) {
  const value = Number(size) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

function formatTime(seconds) {
  if (!seconds) return ''
  return new Date(seconds * 1000).toLocaleString()
}

function findNode(nodes, path) {
  for (const node of nodes) {
    if (node.path === path) return node
    const hit = findNode(node.children, path)
    if (hit) return hit
  }
  return null
}

onMounted(loadList)
watch(maxEntries, loadList)
// 文本上限变了，缓存的条目作废，正在看的那个重新取一次。
watch(maxTextKB, () => {
  cache.clear()
  const node = active.value ? findNode(tree.value, active.value) : null
  if (node && !node.dir) openEntry(node)
})
</script>

<style scoped>
.ar-pane {
  height: 100%;
  min-height: 0;
  display: flex;
}
.ar-side {
  flex: 0 0 320px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.ar-side-head,
.ar-view-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.ar-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.8rem;
}
.ar-filter {
  flex: 0 0 auto;
  padding: 2px 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
.ar-tree {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}
.ar-list {
  background: none;
}
.ar-list :deep(.v-list-item) {
  min-height: 26px;
  border-radius: 4px;
}
.ar-title {
  font-size: 0.78rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ar-size,
.ar-time {
  flex: 0 0 auto;
  font-size: 0.7rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.ar-view {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
.ar-center {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 16px;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.ar-alert {
  margin: 8px;
}
.ar-code {
  flex: 1 1 auto;
  min-height: 0;
  padding: 6px 0;
  overflow: auto;
  font-family: var(--idex-editor-font, var(--bash-font-mono, monospace));
  font-size: 0.78rem;
  line-height: 1.25;
}
.ar-line {
  display: flex;
  gap: 10px;
  padding: 0 12px 0 0;
  white-space: pre;
}
.ar-line:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}
.ar-no {
  flex: 0 0 48px;
  padding-right: 10px;
  text-align: right;
  color: rgba(var(--v-theme-on-surface), 0.35);
  user-select: none;
}
.ar-text {
  flex: 1 1 auto;
  min-width: 0;
}
.ar-image {
  flex: 1 1 auto;
  min-height: 0;
  padding: 12px;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  overflow: auto;
}
.ar-img {
  max-width: 100%;
  max-height: 100%;
}
.ar-warn {
  margin: 6px 12px;
  font-size: 0.72rem;
  color: rgb(var(--v-theme-warning));
}
.ar-empty {
  padding: 24px;
}
</style>
