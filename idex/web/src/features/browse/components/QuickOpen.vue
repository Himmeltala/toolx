<!--
 * @Author: Himmeltala
 * @Date: 2026-12-05 01:45:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-05 01:45:00
 * @FilePath: \idex\web\src\features\browse\components\QuickOpen.vue
 * @Description: 全局快速打开：顶部居中的紧凑面板，输入文件名或 > 命令，回车打开。
-->
<template>
  <Teleport to="body">
    <Transition name="quick">
      <div v-if="modelValue" class="quick-mask" @mousedown.self="close">
      <div class="quick-card" role="dialog" aria-label="快速打开">
        <div class="quick-head">
          <v-icon size="18" class="quick-icon">mdi-magnify</v-icon>
          <input
            ref="inputRef"
            v-model="filter"
            class="quick-input"
            type="text"
            spellcheck="false"
            :placeholder="
              mode === 'command'
                ? '输入命令名'
                : mode === 'symbol'
                  ? '输入符号名'
                  : '输入文件名；前缀 > 查命令，@ 查符号'
            "
            @keydown.down.prevent="move(1)"
            @keydown.up.prevent="move(-1)"
            @keydown.enter.prevent="pick(active)"
            @keydown.esc.prevent="close"
          />
          <span class="quick-mode">{{ mode === 'command' ? '命令' : mode === 'symbol' ? '符号' : '文件' }}</span>
        </div>
        <div class="quick-body">
          <LoadingState
            v-if="loading || symbolLoading"
            :hint="mode === 'symbol' ? '正在查符号…' : '正在列文件…'"
          />
          <p v-else-if="error || symbolError" class="ask-error">{{ error || symbolError }}</p>
          <EmptyState
            v-else-if="!results.length"
            icon="mdi-file-search-outline"
            :icon-size="32"
            :hint="
              mode === 'command'
                ? '没有匹配的命令。'
                : mode === 'symbol'
                  ? filter.trim().length > 1
                    ? '没有匹配的符号。'
                    : '输入符号名开始搜索。'
                  : filter.trim()
                    ? '没有匹配的文件。'
                    : '这个工作副本里没有可打开的文件。'
            "
          />
          <div v-else ref="listRef" class="quick-list">
            <button
              v-for="(item, index) in results"
              :key="item.key"
              type="button"
              class="quick-row"
              :class="{ active: index === active }"
              @click="pick(index)"
              @mousemove="active = index"
            >
              <v-icon size="16" class="quick-row-icon">{{ item.icon }}</v-icon>
              <span class="quick-name mono">{{ item.name }}</span>
              <span v-if="item.dir" class="quick-dir mono">{{ item.dir }}</span>
          <span v-if="item.line" class="quick-line mono">:{{ item.line }}</span>
              <span v-if="item.hint" class="quick-hint">{{ item.hint }}</span>
              <span v-if="item.ext" class="quick-ext mono">{{ item.ext }}</span>
            </button>
          </div>
        </div>
        <div class="quick-foot">
          <span><b>↑↓</b> 选择</span>
          <span><b>Enter</b> 打开</span>
          <span><b>Esc</b> 关闭</span>
          <span class="quick-prefixes"><code>&gt;</code> 命令 <code>@</code> 符号</span>
        </div>
      </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { EmptyState, LoadingState } from '@toolx/web-shared/layouts'
import { api } from '../../../utils/api'
import { toast } from '../../../utils/notice'
import { useCommandsStore } from '../../../stores/commands'
import { useExtensionsStore } from '../../../stores/extensions'
import { usePreferencesStore } from '../../../stores/preferences'
import { extensionCommands, workspaceHost } from '../../extensions/index.js'
import { filterPrepared, preparePaths } from '../lib/fuzzyMatch'
import { recentPaths, rememberPath } from '../lib/browseRecent'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  wsId: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

const extensions = useExtensionsStore()
const preferences = usePreferencesStore()
const commands = useCommandsStore()
const filter = ref('')
const active = ref(0)
const inputRef = ref(null)
const listRef = ref(null)
const loading = ref(false)
const error = ref('')
const prepared = ref([])
const recent = ref([])
const symbolRows = ref([])
const symbolLoading = ref(false)
const symbolError = ref('')
let loaded = false
let loadedAt = 0
let symbolSeq = 0
let symbolTimer = 0
// 清单缓存半分钟：新加的文件重新打开面板能刷出来，连续打开不重复请求。
const FILES_TTL = 30000
const SYMBOL_ICONS = {
  file: 'mdi-file-outline',
  module: 'mdi-package-variant',
  namespace: 'mdi-folder-outline',
  package: 'mdi-package-variant-closed',
  class: 'mdi-shape-outline',
  method: 'mdi-function-variant',
  property: 'mdi-tag-outline',
  field: 'mdi-tag-outline',
  constructor: 'mdi-function-variant',
  enum: 'mdi-format-list-bulleted-square',
  interface: 'mdi-shape-outline',
  function: 'mdi-function-variant',
  variable: 'mdi-variable',
  constant: 'mdi-variable-box',
  struct: 'mdi-shape-outline',
  typeParameter: 'mdi-format-letter-case',
}

const mode = computed(() => {
  const head = filter.value.trimStart()
  if (head.startsWith('>')) return 'command'
  if (head.startsWith('@')) return 'symbol'
  return 'file'
})

const symbolQuery = computed(() => filter.value.trimStart().slice(1).trim())

const fileRows = computed(() =>
  filterPrepared(prepared.value, filter.value, 100, recent.value).map((path) => {
    const cut = path.lastIndexOf('/')
    return {
      key: path,
      name: cut < 0 ? path : path.slice(cut + 1),
      dir: cut < 0 ? '' : path.slice(0, cut),
      hint: '',
      ext: '',
      icon: 'mdi-file-outline',
      path,
    }
  }),
)

const commandRows = computed(() => {
  const query = filter.value.trimStart().slice(1).trim().toLowerCase()
  const all = [
    ...commands.items.map((item) => ({ ...item, extensionId: '' })),
    ...extensionCommands.list(extensions.installed),
  ]
  return all
    .filter((item) => {
      if (!query) return true
      return [item.label, item.id, item.description || ''].join(' ').toLowerCase().includes(query)
    })
    .map((item) => ({
      key: item.id,
      name: item.label,
      dir: '',
      hint: item.description || '',
      ext: item.extensionId || 'idex',
      icon: 'mdi-console-line',
      run: item.run,
    }))
})

const results = computed(() => {
  if (mode.value === 'command') return commandRows.value
  if (mode.value === 'symbol') return symbolRows.value
  return fileRows.value
})

function close() {
  emit('update:modelValue', false)
}

// 焦点不在输入框时（比如点了结果列表），Esc 也要能关。
function onEsc(event) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  close()
}

function move(step) {
  const count = results.value.length
  if (!count) return
  active.value = (active.value + step + count) % count
  nextTick(scrollActiveIntoView)
}

// 键盘选择移出可见区时把当前行滚进列表，只滚最近的容器，不动页面。
function scrollActiveIntoView() {
  const list = listRef.value
  if (!list) return
  const row = list.children[active.value]
  if (row) row.scrollIntoView({ block: 'nearest' })
}

async function loadFiles() {
  if (!props.wsId) return
  if (loaded && Date.now() - loadedAt < FILES_TTL) return
  // 已有旧清单时后台刷新，面板先按旧清单出结果。
  loading.value = !loaded
  try {
    const data = await api.files(props.wsId)
    prepared.value = preparePaths(data.files || [])
    loaded = true
    loadedAt = Date.now()
  } catch (err) {
    if (!loaded) error.value = err.message
  } finally {
    loading.value = false
  }
}

// 符号查询走宿主：先收插件提供的，再补语言服务器的工作区符号。
async function loadSymbols() {
  const query = symbolQuery.value
  if (!query) {
    symbolRows.value = []
    symbolError.value = ''
    return
  }
  const seq = ++symbolSeq
  symbolLoading.value = true
  symbolError.value = ''
  try {
    const rows = await workspaceHost.symbols(
      { wsId: props.wsId, query },
      extensions.installed,
      { limit: 200 },
    )
    if (seq !== symbolSeq) return
    symbolRows.value = rows.map((row) => ({
      key: `${row.path}:${row.line}:${row.character}:${row.name}`,
      name: row.name,
      dir: row.path,
      line: row.line + 1,
      hint: row.container || row.kind,
      ext: row.kind,
      icon: SYMBOL_ICONS[row.kind] || 'mdi-symbol',
      path: row.path,
      targetLine: row.line + 1,
    }))
  } catch (err) {
    if (seq === symbolSeq) {
      symbolRows.value = []
      symbolError.value = err && err.message ? err.message : '查询符号出错'
    }
  } finally {
    if (seq === symbolSeq) symbolLoading.value = false
  }
}

function scheduleSymbols() {
  clearTimeout(symbolTimer)
  symbolRows.value = []
  symbolLoading.value = false
  symbolSeq += 1
  if (!symbolQuery.value) {
    symbolError.value = ''
    return
  }
  symbolTimer = setTimeout(loadSymbols, 250)
}

function pick(index) {
  const item = results.value[index]
  if (!item) return
  if (mode.value === 'command') {
    close()
    try {
      item.run({ wsId: props.wsId })
    } catch (err) {
      toast(err && err.message ? err.message : '命令执行出错', 'error')
    }
    return
  }
  rememberPath(props.wsId, item.path)
  preferences.activeTab = 'browse'
  preferences.pendingOpen = {
    path: item.path,
    line: item.targetLine || 1,
    seq: Date.now(),
  }
  close()
}

watch(
  () => props.modelValue,
  (on) => {
    if (!on) {
      window.removeEventListener('keydown', onEsc, true)
      clearTimeout(symbolTimer)
      symbolSeq += 1
      symbolRows.value = []
      return
    }
    window.addEventListener('keydown', onEsc, true)
    filter.value = ''
    error.value = ''
    active.value = 0
    recent.value = recentPaths(props.wsId)
    loadFiles()
    nextTick(() => inputRef.value?.focus())
  },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onEsc, true)
  clearTimeout(symbolTimer)
  symbolSeq += 1
})

// 换工作区时丢掉上一条清单与符号结果。
watch(
  () => props.wsId,
  () => {
    loaded = false
    prepared.value = []
    recent.value = recentPaths(props.wsId)
    clearTimeout(symbolTimer)
    symbolSeq += 1
    symbolRows.value = []
    if (props.modelValue) loadFiles()
  },
)

watch(filter, () => {
  active.value = 0
  if (mode.value === 'symbol') scheduleSymbols()
  nextTick(scrollActiveIntoView)
})

watch(results, (rows) => {
  if (active.value >= rows.length) active.value = 0
})
</script>

<style scoped>
.quick-enter-active,
.quick-leave-active {
  transition: opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.quick-enter-active .quick-card,
.quick-leave-active .quick-card {
  transition:
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.quick-enter-from,
.quick-leave-to {
  opacity: 0;
}
.quick-enter-from .quick-card,
.quick-leave-to .quick-card {
  transform: translateY(-6px) scale(0.98);
  opacity: 0;
}
.quick-mask {
  position: fixed;
  inset: 0;
  z-index: 3300;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 8vh 16px 0;
  background: rgba(0, 0, 0, 0.25);
}
.quick-card {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: 60vh;
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.35);
}
.quick-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}
.quick-icon {
  opacity: 0.6;
}
.quick-input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: none;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 0.92rem;
}
.quick-mode {
  flex: 0 0 auto;
  padding: 1px 8px;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
  font-size: 0.7rem;
}
.quick-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 4px;
}
.quick-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.quick-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  font-size: 0.8rem;
  text-align: left;
  cursor: pointer;
}
.quick-row.active {
  background: rgba(var(--v-theme-primary), 0.14);
}
.quick-row-icon {
  flex: 0 0 auto;
  opacity: 0.7;
}
.quick-name {
  flex: 0 0 auto;
  max-width: 60%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quick-dir,
.quick-hint {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.74rem;
  opacity: 0.55;
}
.quick-line {
  flex: 0 0 auto;
  font-size: 0.7rem;
  opacity: 0.4;
}
.quick-ext {
  flex: 0 0 auto;
  font-size: 0.7rem;
  opacity: 0.4;
}
.quick-foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
  padding: 4px 12px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  font-size: 0.7rem;
  opacity: 0.75;
}
.quick-foot b {
  font-weight: 600;
}
.quick-prefixes {
  margin-left: auto;
}
.quick-prefixes code {
  padding: 0 3px;
  border-radius: 3px;
  background: rgba(var(--v-theme-on-surface), 0.1);
}
.ask-error {
  margin: 8px 0 0;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-error));
}
</style>
