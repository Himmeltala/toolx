<!--
 * @Author: Himmeltala
 * @Date: 2026-12-05 02:20:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 02:20:00
 * @FilePath: \lib\exts\idex\todo-ext\src\TodoView.vue
 * @Description: 待办视图：列出工作区里的 TODO 一类注释，点一条跳到对应文件。
-->
<template>
  <div class="todo-pane">
    <div class="todo-head">
      <span class="todo-title">待办</span>
      <span class="todo-count">{{ files.length }} 条</span>
      <span v-if="truncated" class="todo-warn">已截断</span>
      <span class="todo-spacer" />
      <button type="button" class="todo-act" :disabled="loading" @click="load">
        {{ loading ? '扫描中…' : '重新扫描' }}
      </button>
    </div>
    <p v-if="error" class="todo-tip bad">{{ error }}</p>
    <p v-else-if="loading && !files.length" class="todo-tip">正在扫描工作区…</p>
    <p v-else-if="!files.length" class="todo-tip">没有找到 TODO / FIXME / HACK / XXX。</p>
    <div v-else class="todo-list">
      <button
        v-for="item in files"
        :key="item.path + ':' + item.line"
        type="button"
        class="todo-row"
        :title="item.text"
        @click="open(item)"
      >
        <span class="todo-kind" :class="item.kind.toLowerCase()">{{ item.kind }}</span>
        <span class="todo-text">{{ item.text }}</span>
        <span class="todo-path mono">{{ item.path }}:{{ item.line }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'

const props = defineProps({
  wsId: { type: String, default: '' },
  // Dock 宿主传下来的 idex 能力：openFile 用来跳到对应文件。
  services: { type: Object, default: () => ({}) },
  // 本插件的设置入口，值来自设置弹窗的「待办」分类。
  settings: { type: Object, default: () => ({}) },
})

const files = ref([])
const truncated = ref(false)
const loading = ref(false)
const error = ref('')
let loadedAt = 0

function setting(key, fallback) {
  const value = props.settings && typeof props.settings.get === 'function'
    ? props.settings.get(key)
    : undefined
  return value === undefined || value === null ? fallback : value
}

const markers = computed(() => String(setting('markers', 'TODO,FIXME,HACK,XXX')))
const skipDirs = computed(() => String(setting('skipDirs', 'node_modules,dist,build,target,vendor')))
const maxResults = computed(() => Number(setting('maxResults', 500)) || 500)

async function load() {
  if (!props.wsId || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const params = new URLSearchParams({
      ws: props.wsId,
      markers: markers.value,
      skip: skipDirs.value,
      max: String(maxResults.value),
    })
    const res = await fetch(`/__idex/api/todo/scan?${params}`)
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || `扫描失败：HTTP ${res.status}`)
    if (data.error) throw new Error(data.error)
    files.value = data.files || []
    truncated.value = !!data.truncated
    loadedAt = Date.now()
  } catch (err) {
    error.value = err && err.message ? err.message : '扫描失败'
  } finally {
    loading.value = false
  }
}

function open(item) {
  if (!props.services || typeof props.services.openFile !== 'function') return
  props.services.openFile(item.path, item.line)
}

onMounted(() => {
  // 半分钟内重复打开沿用上次结果。
  if (Date.now() - loadedAt < 30000 && files.value.length) return
  load()
})

// 设置里改了标记词、跳过目录或条数，面板开着就按新值重扫一遍。
watch([markers, skipDirs, maxResults], () => {
  if (props.wsId) load()
})
</script>

<style scoped>
.todo-pane {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}
.todo-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  font-size: 0.78rem;
}
.todo-title {
  font-weight: 600;
}
.todo-count {
  opacity: 0.6;
}
.todo-warn {
  color: rgb(var(--v-theme-warning));
}
.todo-spacer {
  flex: 1 1 auto;
}
.todo-act {
  padding: 2px 8px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: rgb(var(--v-theme-primary));
  font-size: 0.74rem;
  cursor: pointer;
}
.todo-act:disabled {
  opacity: 0.5;
  cursor: default;
}
.todo-tip {
  margin: 12px;
  font-size: 0.8rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.todo-tip.bad {
  color: rgb(var(--v-theme-error));
}
.todo-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 4px;
}
.todo-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  font-size: 0.78rem;
  text-align: left;
  cursor: pointer;
}
.todo-row:hover {
  background: rgba(var(--v-theme-primary), 0.1);
}
.todo-kind {
  flex: 0 0 auto;
  padding: 0 6px;
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-size: 0.7rem;
}
.todo-kind.todo {
  color: rgb(var(--v-theme-info));
}
.todo-kind.fixme,
.todo-kind.hack {
  color: rgb(var(--v-theme-warning));
}
.todo-kind.xxx {
  color: rgb(var(--v-theme-error));
}
.todo-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.todo-path {
  flex: 0 0 auto;
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
  max-width: 40%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.72rem;
  opacity: 0.55;
}
</style>
