<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 09:40:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 09:40:00
 * @FilePath: \lib\exts\idex\tasks-ext\src\TasksView.vue
 * @Description: 任务视图：列可跑的任务，点一项在后台起进程，输出跟在下面滚动。
-->
<template>
  <div class="tasks-pane">
    <div class="tasks-head">
      <span class="tasks-title">任务</span>
      <span class="tasks-count">{{ tasks.length }} 项</span>
      <span class="tasks-spacer" />
      <button type="button" class="tasks-act" :disabled="loading" @click="load(true)">
        {{ loading ? '读取中…' : '刷新' }}
      </button>
    </div>
    <p v-if="error" class="tasks-tip bad">{{ error }}</p>
    <div class="tasks-body">
      <div class="tasks-list">
        <p v-if="loading && !tasks.length" class="tasks-tip">正在列举任务…</p>
        <p v-else-if="!tasks.length" class="tasks-tip">这个工作区里没有可列的任务。</p>
        <button
          v-for="task in tasks"
          :key="task.id"
          type="button"
          class="task-row"
          :class="{ busy: run && run.state === 'running' }"
          :title="task.dir ? `${task.group} / ${task.dir}` : task.group"
          @click="start(task)"
        >
          <span class="task-kind" :class="task.kind">{{ task.kind }}</span>
          <span class="task-label mono">{{ task.label }}</span>
          <span class="task-group">{{ task.group }}<template v-if="task.dir"> / {{ task.dir }}</template></span>
        </button>
      </div>
      <div v-if="run" class="task-log">
        <div class="log-head">
          <span class="log-dot" :class="run.state" />
          <span class="log-label mono">{{ run.label }}</span>
          <span class="log-state">{{ stateText }}</span>
          <span class="tasks-spacer" />
          <button v-if="run.state === 'running'" type="button" class="tasks-act stop" @click="stop">
            停止
          </button>
          <button v-else type="button" class="tasks-act" @click="run = null">清空</button>
        </div>
        <pre ref="outputRef" class="log-body">{{ run.output || '（还没有输出）' }}</pre>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const API = '/__idex/api'
const POLL_MS = 700

const props = defineProps({
  wsId: { type: String, default: '' },
  // Dock 宿主传下来的 idex 能力；这个视图暂时用不到，留着与别的视图同形。
  services: { type: Object, default: () => ({}) },
  // 本插件的设置入口，值来自设置弹窗的「任务」分类。
  settings: { type: Object, default: () => ({}) },
})

const tasks = ref([])
const loading = ref(false)
const error = ref('')
const run = ref(null)
const outputRef = ref(null)
let timer = 0
let requestId = 0

function setting(key, fallback) {
  const value = props.settings && typeof props.settings.get === 'function'
    ? props.settings.get(key)
    : undefined
  return value === undefined || value === null ? fallback : value
}

const kinds = computed(() =>
  ['npm', 'maven', 'gradle'].filter((kind) => setting(kind, true)).join(','),
)

const stateText = computed(() => {
  if (!run.value) return ''
  if (run.value.state === 'running') return '运行中'
  const code = run.value.exitCode
  return code === 0 ? '已完成' : `已退出（${code}）`
})

function params(extra) {
  return new URLSearchParams({ ws: props.wsId, kinds: kinds.value, ...extra })
}

async function load(refresh = false) {
  if (!props.wsId || loading.value) return
  loading.value = true
  error.value = ''
  try {
    const data = await getJson(`${API}/tasks/list?${params(refresh ? { refresh: '1' } : {})}`)
    if (data.error) throw new Error(data.error)
    tasks.value = Array.isArray(data.tasks) ? data.tasks : []
  } catch (err) {
    error.value = err && err.message ? err.message : '列举任务失败'
  } finally {
    loading.value = false
  }
}

async function getJson(url, init) {
  const res = await fetch(url, init)
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || `请求失败：HTTP ${res.status}`)
  return data
}

async function start(task) {
  if (loading.value) return
  if (run.value && run.value.state === 'running') {
    error.value = '已有任务在跑，先停掉再看下一项。'
    return
  }
  error.value = ''
  try {
    const data = await getJson(`${API}/tasks/run?${params()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: task.id }),
    })
    if (data.error) throw new Error(data.error)
    run.value = {
      id: data.id,
      label: data.label,
      state: 'running',
      exitCode: null,
      output: '',
      truncated: false,
    }
    poll(data.id)
  } catch (err) {
    error.value = err && err.message ? err.message : '起任务失败'
  }
}

// 轮询输出；一轮回来若还在跑就再排下一轮，换工作区或重开别的任务靠序号作废旧轮询。
function poll(id) {
  const seq = ++requestId
  clearTimeout(timer)
  const tick = async () => {
    try {
      const data = await getJson(`${API}/tasks/log?ws=${props.wsId}&id=${id}`)
      if (seq !== requestId || !run.value || run.value.id !== id) return
      if (data.error) throw new Error(data.error)
      run.value = { ...run.value, ...data }
      scrollOutput()
      if (data.state === 'running') {
        timer = setTimeout(tick, POLL_MS)
        return
      }
    } catch (err) {
      if (seq !== requestId) return
      error.value = err && err.message ? err.message : '读取输出失败'
    }
    timer = 0
  }
  timer = setTimeout(tick, POLL_MS)
}

function stop() {
  if (!run.value) return
  const id = run.value.id
  getJson(`${API}/tasks/stop?${params()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  }).catch((err) => {
    error.value = err && err.message ? err.message : '停止任务失败'
  })
}

// 人停在底部时跟着滚；往上翻过去看历史就别硬拉回来。
function scrollOutput() {
  nextTick(() => {
    const node = outputRef.value
    if (!node) return
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 48
    if (nearBottom || node.scrollTop === 0) node.scrollTop = node.scrollHeight
  })
}

function dispose() {
  clearTimeout(timer)
  timer = 0
  requestId += 1
  run.value = null
}

onMounted(() => load())
onBeforeUnmount(dispose)

watch(() => props.wsId, () => {
  dispose()
  tasks.value = []
  load()
})

// 设置里改了要列哪几类，面板开着就按新值重列一遍。
watch(kinds, () => load())
</script>

<style scoped>
.tasks-pane {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  font-size: 0.82rem;
}
.tasks-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.tasks-title {
  font-weight: 600;
}
.tasks-count {
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.tasks-spacer {
  flex: 1 1 auto;
}
.tasks-act {
  height: 24px;
  padding: 0 10px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 6px;
  background: none;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.74rem;
  cursor: pointer;
}
.tasks-act:hover:not(:disabled) {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.tasks-act:disabled {
  opacity: 0.5;
  cursor: default;
}
.tasks-act.stop {
  border-color: rgba(var(--v-theme-error), 0.5);
  color: rgb(var(--v-theme-error));
}
.tasks-tip {
  margin: 10px;
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.tasks-tip.bad {
  color: rgb(var(--v-theme-error));
}
.tasks-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}
.tasks-list {
  flex: 1 1 auto;
  min-height: 80px;
  overflow: auto;
  padding: 4px;
}
.task-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 28px;
  padding: 3px 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.task-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.task-row.busy {
  opacity: 0.5;
}
.task-kind {
  flex: 0 0 auto;
  min-width: 46px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  font-size: 0.66rem;
  text-align: center;
  color: rgb(var(--v-theme-on-surface-variant));
}
.task-kind.npm {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}
.task-kind.maven {
  background: rgba(var(--v-theme-warning), 0.16);
  color: rgb(var(--v-theme-warning));
}
.task-kind.gradle {
  background: rgba(var(--v-theme-success), 0.16);
  color: rgb(var(--v-theme-success));
}
.task-label {
  flex: 0 0 auto;
  font-size: 0.8rem;
}
.task-group {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.72rem;
  color: rgb(var(--v-theme-on-surface-variant));
  opacity: 0.75;
}
.task-log {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 120px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}
.log-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  font-size: 0.74rem;
}
.log-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--v-theme-on-surface-variant));
}
.log-dot.running {
  background: rgb(var(--v-theme-primary));
}
.log-dot.done {
  background: rgb(var(--v-theme-success));
}
.log-label {
  max-width: 40%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.log-state {
  color: rgb(var(--v-theme-on-surface-variant));
}
.log-body {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  padding: 6px 10px 10px;
  overflow: auto;
  background: rgba(var(--v-theme-on-surface), 0.03);
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
  font-size: 0.72rem;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-all;
}
.mono {
  font-family: var(--idex-editor-font, var(--toolx-font-mono, monospace));
}
</style>
