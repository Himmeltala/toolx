<!--
 * @Author: Himmeltala
 * @Date: 2026-11-24 13:20:10
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \llmx\web\src\views\settings\claude\widgets\ClaudeMemories.vue
 * @Description: Claude 记忆文件列表与编辑。
-->

<template>
  <div ref="area" class="memories">
    <div class="side-pane" :style="{ flexBasis: `${size}px` }">
      <aside class="side">
      <div class="bar">
        <v-text-field
          v-model="query"
          density="compact"
          variant="solo-filled"
          rounded="lg"
          flat
          hide-details
          placeholder="搜索记忆文件"
          class="search"
          @keydown.esc="query = ''"
        />
        <v-menu location="bottom end">
          <template #activator="{ props: menuProps }">
            <v-btn
              v-bind="menuProps"
              icon="mdi-dots-horizontal"
              size="x-small"
              variant="text"
              class="head-btn"
              title="更多"
              aria-label="更多"
            />
          </template>
          <v-list density="compact">
            <v-list-item @click="garbageOpen = true">
              <template #prepend>
                <v-icon size="18">mdi-trash-can-outline</v-icon>
              </template>
              <v-list-item-title>回收站</v-list-item-title>
            </v-list-item>
            <v-list-item :disabled="!selected.length" @click="deleteOpen = true">
              <template #prepend>
                <v-icon size="18">mdi-delete-sweep-outline</v-icon>
              </template>
              <v-list-item-title>移进回收目录</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>
      </div>
      <div class="files">
        <v-list
          v-if="visibleProjects.length"
          v-model:opened="opened"
          density="compact"
          nav
          color="primary"
          class="list"
        >
          <v-list-group
            v-for="group in visibleProjects"
            :key="group.id"
            :value="group.id"
            fluid
          >
            <template #activator="{ props: activatorProps }">
              <v-list-item
                v-bind="activatorProps"
                :title="group.id"
                prepend-icon="mdi-folder-outline"
              />
            </template>
            <v-list-item
              v-for="file in group.files"
              :key="fileKey(group.id, file.name)"
              :active="isActive(group.id, file.name)"
              @click="open(group.id, file.name)"
            >
              <template #prepend>
                <v-checkbox-btn
                  :model-value="selected.includes(fileKey(group.id, file.name))"
                  @click.stop
                  @update:model-value="toggle(fileKey(group.id, file.name))"
                />
              </template>
              <v-list-item-title class="mono">{{ file.name }}</v-list-item-title>
              <v-list-item-subtitle>
                {{ formatBytes(file.size) }} · {{ file.updated }}
              </v-list-item-subtitle>
            </v-list-item>
          </v-list-group>
        </v-list>
        <EmptyState
          v-else-if="projects.length"
          icon="mdi-file-search-outline"
          hint="没有匹配的记忆文件。"
        />
        <EmptyState v-else icon="mdi-note-multiple-outline" hint="还没有记忆文件。" />
      </div>
      </aside>
    </div>

    <SplitHandle axis="x" :active="resizing" @start="start" @reset="reset" />

    <div class="editor">
      <FileEditor
        v-if="name"
        ref="editorRef"
        root-name="Claude Code"
        :loader="loadFile"
        :saver="saveFile"
      />
      <EmptyState v-else icon="mdi-file-outline" hint="左边选一个记忆文件。" />
    </div>

    <SessionsGarbageDialog
      v-model="garbageOpen"
      what="记忆"
      :load="loadGarbage"
      :restore="restore"
      :purge="purge"
    />
    <SessionsDeleteDialog
      v-model="deleteOpen"
      :rows="selectedRows"
      :garbage="garbagePath"
      what="记忆"
      :note="note"
      :submit="remove"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { toast } from '../../../../composables/notice'
import { FileEditor } from '@toolx/web-shared/editor'
import { useSplitPane } from '@toolx/web-shared/split'
import { EmptyState, SplitHandle } from '@toolx/web-shared/layouts'
import { formatBytes } from '@toolx/web-shared/format'
import { get, post } from '../../../../composables/useApi'
import SessionsDeleteDialog from '../../shared/modals/SessionsDeleteDialog.vue'
import SessionsGarbageDialog from '../../shared/modals/SessionsGarbageDialog.vue'

const projects = ref([])
const activeProject = ref('')
const name = ref('')
const info = ref({ path: '', exists: false, text: '', size: 0 })
const error = ref('')
watch(error, (text) => text && toast(text, 'error'))
const editorRef = ref(null)
const selected = ref([])
const opened = ref([])
const garbageOpen = ref(false)
const deleteOpen = ref(false)
const garbagePath = ref('')
let knownProjects = new Set()

// 左侧文件列表宽度可拖动，双击分隔条还原。
const area = ref(null)
const { size, resizing, start, reset } = useSplitPane({
  area,
  initial: 260,
  min: 200,
  max: 480,
  rightMin: 420,
  persist: 'llmx.memories-split',
})

const query = ref('')
const visibleProjects = computed(() => {
  const text = query.value.trim().toLowerCase()
  if (!text) return projects.value
  return projects.value
    .map((group) => ({
      ...group,
      files: group.files.filter((file) => file.name.toLowerCase().includes(text)),
    }))
    .filter((group) => group.files.length)
})

function fileKey(projectId, fileName) {
  return `${projectId}\u0000${fileName}`
}

function isActive(projectId, fileName) {
  return activeProject.value === projectId && name.value === fileName
}

const selectedRows = computed(() => {
  const rows = []
  for (const group of projects.value) {
    for (const file of group.files) {
      const key = fileKey(group.id, file.name)
      if (selected.value.includes(key)) {
        rows.push({ id: key, name: file.name, project: group.id, size: file.size })
      }
    }
  }
  return rows
})

const note = computed(
  () => `文件会移到 ${garbagePath.value}，编辑页里不再显示；要腾空间时自己清。`
)

async function refresh() {
  const data = await get('/claude/memories')
  projects.value = data.projects || []
  garbagePath.value = data.garbage || ''

  const ids = new Set(projects.value.map((item) => item.id))
  opened.value = opened.value.filter((id) => ids.has(id))
  for (const id of ids) {
    if (!knownProjects.has(id)) opened.value.push(id)
  }
  knownProjects = ids

  const validKeys = new Set()
  for (const group of projects.value) {
    for (const file of group.files) validKeys.add(fileKey(group.id, file.name))
  }
  selected.value = selected.value.filter((key) => validKeys.has(key))

  if (
    name.value &&
    !projects.value.some(
      (group) =>
        group.id === activeProject.value &&
        group.files.some((file) => file.name === name.value)
    )
  ) {
    activeProject.value = ''
    name.value = ''
  }
  if (query.value.trim()) {
    opened.value = visibleProjects.value.map((group) => group.id)
  }
}

function toggle(key) {
  const index = selected.value.indexOf(key)
  if (index >= 0) selected.value.splice(index, 1)
  else selected.value.push(key)
}

async function open(projectId, fileName) {
  if (!projectId || !fileName) return
  activeProject.value = projectId
  name.value = fileName
  info.value = await get(
    `/claude/memories?project=${encodeURIComponent(projectId)}&name=${encodeURIComponent(fileName)}`
  )
  // 第一次选文件时编辑器还没挂上，等这一轮渲染完再打开。
  await nextTick()
  await editorRef.value?.open(info.value.path)
}

function loadFile() {
  return Promise.resolve(info.value)
}

async function saveFile(target, text) {
  const data = await post('/claude/memories', {
    project: activeProject.value,
    name: name.value,
    text,
  })
  info.value = { ...info.value, text, size: data.size, exists: true }
  await refresh()
  return data
}

async function remove(keys) {
  const items = keys.map((key) => {
    const [projectId, fileName] = key.split('\u0000')
    return { project: projectId, name: fileName }
  })
  const data = await post('/claude/memories/delete', { items })
  if (keys.includes(fileKey(activeProject.value, name.value))) {
    activeProject.value = ''
    name.value = ''
  }
  selected.value = []
  await refresh()
  toast(`已移走 ${data.moved} 个记忆文件`, 'success')
  return data
}

const loadGarbage = () => get('/claude/memories/garbage')

async function restore(ids) {
  const data = await post('/claude/memories/restore', { ids })
  await refresh()
  return data
}

const purge = (ids) => post('/claude/memories/purge', { ids })

watch(query, (text) => {
  if (text.trim()) opened.value = visibleProjects.value.map((group) => group.id)
})

async function openDefault() {
  const group = projects.value[0]
  if (!group) return
  const file = group.files.find((item) => item.name === 'MEMORY.md') || group.files[0]
  if (file) await open(group.id, file.name)
}

onMounted(async () => {
  try {
    await refresh()
    await openDefault()
  } catch (err) {
    error.value = err.message
  }
})
</script>

<style scoped>
.memories {
  display: flex;
  height: 100%;
  min-height: 0;
}
.side-pane {
  flex: 0 0 auto;
  display: flex;
  min-width: 0;
  min-height: 0;
}
.side {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 0.5rem;
}
.bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding-bottom: 0.5rem;
  /* 工具条与文件列表之间一条线，跟配置档页同一口径。 */
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.search {
  flex: 1 1 auto;
  min-width: 0;
}

.search :deep(.v-field) {
  --v-input-control-height: 32px;
  min-height: 32px;
}

.search :deep(.v-field__input) {
  min-height: 32px;
  padding-top: 0;
  padding-bottom: 0;
  font-size: 0.78rem;
}

.head-btn {
  flex: 0 0 auto;
  opacity: 0.86;
}

.head-btn:hover {
  opacity: 1;
}
.files {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
  padding-top: 0.4rem;
}
.list {
  background: transparent;
}
.editor {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  padding: 0.5rem;
}
.mono {
  font-family: 'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 0.78rem;
}
</style>
