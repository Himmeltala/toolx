<!--
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \llmx\web\src\views\settings\claude\widgets\ClaudeProfiles.vue
 * @Description: Claude 配置档列表、编辑与应用。
-->

<template>
  <div ref="area" class="profiles">
    <div class="list-pane" :style="{ flexBasis: `${size}px` }">
      <aside class="list">
      <div class="head">
        <v-text-field
          v-model="query"
          density="compact"
          variant="solo-filled"
          rounded="lg"
          flat
          hide-details
          placeholder="搜索配置档"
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
            <v-list-item :disabled="!profiles.writable" @click="openNew()">
              <template #prepend>
                <v-icon size="18">mdi-plus</v-icon>
              </template>
              <v-list-item-title>新建配置档</v-list-item-title>
            </v-list-item>
            <v-divider />
            <v-list-item @click="garbageOpen = true">
              <template #prepend>
                <v-icon size="18">mdi-trash-can-outline</v-icon>
              </template>
              <v-list-item-title>回收站</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>
      </div>

      <LoadingState v-if="!profiles.loaded" hint="正在读取配置档…" />
      <EmptyState
        v-else-if="!profiles.items.length"
        icon="mdi-account-cog-outline"
        hint="还没有配置档。新建一份，或从当前 settings.json 复制。"
      />
      <v-list v-else-if="visibleItems.length" nav density="compact" color="primary" class="items">
        <v-list-item
          v-for="item in visibleItems"
          :key="item.name"
          :active="selected?.name === item.name"
          @click="select(item)"
          @contextmenu.prevent="openItemMenu($event, item)"
        >
          <v-list-item-title>
            {{ item.name }}
            <v-chip v-if="item.applied" size="x-small" color="primary" variant="flat" class="ml-2">
              生效
            </v-chip>
            <v-chip v-if="item.active" size="x-small" color="success" variant="tonal" class="ml-2">
              同步
            </v-chip>
          </v-list-item-title>
          <v-list-item-subtitle>{{ item.updated.replace('T', ' ') }}</v-list-item-subtitle>
        </v-list-item>
      </v-list>
      <EmptyState v-else icon="mdi-account-search-outline" hint="没有匹配的配置档。" />
      </aside>
    </div>

    <SplitHandle axis="x" :active="resizing" @start="start" @reset="reset" />

    <div class="edit-pane">
      <section class="pane">
      <div class="bar">
        <span class="name">{{ selected ? selected.name : '未选择配置档' }}</span>
        <v-chip v-if="changed" size="x-small" variant="tonal" color="warning">已改动</v-chip>
        <v-spacer />
        <span v-if="applyHint" class="hint">{{ applyHint }}</span>
        <v-btn
          color="primary"
          variant="flat"
          :disabled="!canApply"
          @click="startApply"
        >
          应用
        </v-btn>
      </div>
        <div class="editor">
          <FileEditor
            ref="editorRef"
            root-name="Claude Code"
            :loader="loadFile"
            :saver="saveFile"
            @saved="onSaved"
          />
        </div>
      </section>
    </div>

    <ContextMenu
      v-model="itemMenu.open"
      :x="itemMenu.x"
      :y="itemMenu.y"
      :items="itemMenuItems"
      @select="runItemMenu"
    />

    <NewProfileDialog
      v-model="newOpen"
      :existing="names"
      :has-target="profiles.target.exists"
      :preset="preset"
      :submit="createProfile"
    />
    <RenameProfileDialog
      v-model="renameOpen"
      :current="renameTarget?.name || ''"
      :submit="renameProfile"
    />
    <DeleteProfileDialog
      v-model="deleteOpen"
      :name="deleteTarget?.name || ''"
      :submit="removeProfile"
    />
    <ApplyProfileDialog
      v-model="applyOpen"
      :name="applyTarget?.name || ''"
      :load="loadDiff"
      :submit="applySelected"
    />
    <SessionsGarbageDialog
      v-model="garbageOpen"
      what="配置档"
      :show-project="false"
      :load="loadGarbage"
      :restore="restoreGarbage"
      :purge="purgeGarbage"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ContextMenu } from '@toolx/web-shared/feedbacks'
import { FileEditor } from '@toolx/web-shared/editor'
import { useSplitPane } from '@toolx/web-shared/split'
import { EmptyState, LoadingState, SplitHandle } from '@toolx/web-shared/layouts'
import { toast } from '../../../../composables/notice'
import { useClaudeProfiles } from '../composables/useClaudeProfiles'
import NewProfileDialog from '../modals/ClaudeProfileNewDialog.vue'
import RenameProfileDialog from '../modals/ClaudeProfileRenameDialog.vue'
import DeleteProfileDialog from '../modals/ClaudeProfileDeleteDialog.vue'
import ApplyProfileDialog from '../modals/ClaudeProfileApplyDialog.vue'
import SessionsGarbageDialog from '../../shared/modals/SessionsGarbageDialog.vue'

const profiles = useClaudeProfiles()
const editorRef = ref(null)
const selected = ref(null)
const notice = ref('')

// 左侧配置档列表宽度可拖动，双击分隔条还原。
const area = ref(null)
const { size, resizing, start, reset } = useSplitPane({
  area,
  initial: 260,
  min: 200,
  max: 480,
  rightMin: 420,
  persist: 'llmx.profiles-split',
})

watch(notice, (text) => {
  if (!text) return
  toast(text, 'primary')
  notice.value = ''
})
watch(
  () => profiles.error,
  (text) => {
    if (text) toast(text, 'error')
  }
)

const newOpen = ref(false)
const preset = ref(null)
const renameTarget = ref(null)
const deleteTarget = ref(null)
const applyTarget = ref(null)
const garbageOpen = ref(false)

const itemMenu = reactive({ open: false, x: 0, y: 0, target: null })
const itemMenuItems = [
  { action: 'rename', label: '重命名', icon: 'mdi-pencil-outline' },
  { action: 'copy', label: '复制一份', icon: 'mdi-content-copy' },
  { sep: true },
  { action: 'delete', label: '移进回收目录', icon: 'mdi-trash-can-outline', danger: true },
]

function openItemMenu(event, item) {
  const rect = event.currentTarget.getBoundingClientRect()
  itemMenu.x = event.clientX || rect.left
  itemMenu.y = event.clientY || rect.bottom
  itemMenu.target = item
  itemMenu.open = true
}

function runItemMenu(action) {
  const item = itemMenu.target
  if (!item) return
  if (action === 'rename') renameTarget.value = item
  else if (action === 'copy') openNew(item)
  else if (action === 'delete') deleteTarget.value = item
}

const renameOpen = computed({
  get: () => !!renameTarget.value,
  set: (value) => {
    if (!value) renameTarget.value = null
  },
})
const deleteOpen = computed({
  get: () => !!deleteTarget.value,
  set: (value) => {
    if (!value) deleteTarget.value = null
  },
})
const applyOpen = computed({
  get: () => !!applyTarget.value,
  set: (value) => {
    if (!value) applyTarget.value = null
  },
})

const names = computed(() => profiles.items.map((item) => item.name))
const query = ref('')
const visibleItems = computed(() => {
  const text = query.value.trim().toLowerCase()
  if (!text) return profiles.items
  return profiles.items.filter((item) => item.name.toLowerCase().includes(text))
})
const changed = computed(
  () => profiles.target.exists && !profiles.items.some((item) => item.applied),
)
const canApply = computed(
  () => !!selected.value && !selected.value.applied && profiles.writable,
)

// 不允许本机应用时写出原因。
const applyHint = computed(() => {
  if (!selected.value) return ''
  if (!profiles.writable) return '只允许本机应用配置'
  return ''
})

function loadFile() {
  if (!selected.value) return Promise.reject(new Error('还没选配置档'))
  return profiles.load(selected.value.name)
}

function saveFile(path, text) {
  return profiles.save(selected.value.name, text)
}

async function select(item) {
  if (selected.value?.name === item.name) return
  const editor = editorRef.value
  if (editor?.dirty) {
    const leave = await editor.confirmLeave()
    if (!leave) return
  }
  selected.value = item
  notice.value = ''
  await nextTick()
  await editorRef.value?.open(`${item.name}.json`)
}

function refreshSelected() {
  if (!selected.value) return
  const fresh = profiles.items.find((item) => item.name === selected.value.name)
  if (fresh) selected.value = fresh
}

// 保存后连选中项一起更新，生效标记不会停留在旧快照上。
async function onSaved() {
  await profiles.refresh()
  refreshSelected()
}

function openNew(item = null) {
  preset.value = item
    ? { name: `${item.name} 副本`, from: 'profile', source: item.name }
    : null
  newOpen.value = true
}

async function createProfile(payload) {
  const data = await profiles.create(payload)
  const item = profiles.items.find((entry) => entry.name === data.name)
  if (item) await select(item)
  return data
}

async function renameProfile(to) {
  const from = renameTarget.value?.name
  if (!from) return
  if (editorRef.value?.dirty && selected.value?.name === from) {
    throw new Error('这份配置档还有未保存的改动，先保存再改名')
  }
  const data = await profiles.rename(from, to)
  if (selected.value?.name === from) {
    selected.value = profiles.items.find((item) => item.name === to) || {
      ...selected.value,
      name: to,
    }
    await nextTick()
    await editorRef.value?.open(`${to}.json`)
  }
  return data
}

async function removeProfile() {
  const name = deleteTarget.value?.name
  if (!name) return
  const data = await profiles.remove(name)
  if (selected.value?.name === name) {
    editorRef.value?.close()
    selected.value = null
    const next = profiles.items[0]
    if (next) await select(next)
  }
  return data
}

const loadGarbage = () => profiles.garbageList()
const restoreGarbage = (ids) => profiles.restore(ids)
const purgeGarbage = (ids) => profiles.purge(ids)

function startApply() {
  if (editorRef.value?.dirty) {
    notice.value = '这份配置档还有未保存的改动，先保存再应用'
    return
  }
  notice.value = ''
  applyTarget.value = selected.value
}

function loadDiff(name) {
  return profiles.diff(name)
}

async function applySelected() {
  const data = await profiles.apply(applyTarget.value.name)
  refreshSelected()
  notice.value = data.backup
    ? `已应用，原配置备份在 ${data.backup}`
    : '已应用，目标文件原来不存在，没有备份'
  return data
}

onMounted(async () => {
  await profiles.refresh()
  const first = profiles.items.find((item) => item.applied) || profiles.items[0]
  if (first) await select(first)
})
</script>

<style scoped>
.profiles {
  display: flex;
  height: 100%;
  min-height: 0;
}

.list-pane {
  flex: 0 0 auto;
  display: flex;
  min-width: 0;
  min-height: 0;
}

.list {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}

.head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.5rem 0.4rem;
  /* 列表头部与列表之间一条线，跟右侧编辑区的工具条同一口径。 */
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

.items {
  flex: 1 1 auto;
  overflow: auto;
}

.edit-pane {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.pane {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.5rem;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  flex: none;
}

.name {
  font-weight: 600;
}

.editor {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  padding: 0.5rem;
}

.hint {
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface-variant));
  padding: 0.25rem 0;
}

.hint.bad {
  color: rgb(var(--v-theme-error));
}
</style>
