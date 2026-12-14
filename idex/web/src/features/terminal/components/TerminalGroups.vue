<!--
 * @Author: Himmeltala
 * @Date: 2026-11-26 10:26:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-12 00:00:00
 * @FilePath: \idex\web\src\features\terminal\components\TerminalGroups.vue
 * @Description: Dock 与独立窗口标题栏的终端导航：每个终端组后面跟它自己的终端，整行横向滚动。
-->
<template>
  <div class="nav">
    <div ref="navEl" class="groups" @wheel="onWheel">
      <template v-for="row in rows" :key="row.groupId">
        <button
          type="button"
          class="group"
          :class="{ active: row.groupId === currentGroupId }"
          :title="row.wsId === current ? '当前工作区的终端组' : '只看这一组终端，不切换工作区'"
          @click="selectGroup(row.groupId)"
          @contextmenu.prevent.stop="openGroupMenu(row, $event)"
        >
          {{ row.name }}
          <span class="count">{{ row.count }}</span>
        </button>
        <button
          v-for="slot in store.list(row.groupId)"
          :key="slot.key"
          type="button"
          class="term"
          :class="{ active: isActive(row.groupId, slot.key), exited: slot.status === 'exited' }"
          :title="slot.title"
          @click="selectSlot(row.groupId, slot.key)"
          @contextmenu.prevent.stop="openSlotMenu(row.groupId, slot, $event)"
        >
          <v-icon size="13">mdi-console-line</v-icon>
          <span class="name">{{ slot.title || '终端' }}</span>
        </button>
        <v-btn
          v-if="row.groupId === currentGroupId"
          icon="mdi-plus"
          size="x-small"
          variant="text"
          density="comfortable"
          :title="`在「${row.name}」新建终端`"
          @click="store.createSlot(row.groupId)"
        />
      </template>
    </div>
    <div class="nav-actions">
      <v-btn
        icon="mdi-plus"
        size="x-small"
        variant="text"
        title="新建终端组"
        :disabled="!current"
        @click="addGroup"
      />
      <v-btn
        v-if="currentGroup && !detached"
        icon="mdi-open-in-new"
        size="x-small"
        variant="text"
        title="分离到独立窗口"
        @click="detach"
      />
    </div>
  </div>

  <ContextMenu
    v-model="groupMenu.open"
    :x="groupMenu.x"
    :y="groupMenu.y"
    :items="GROUP_ACTIONS"
    @select="onGroupAction"
  />

  <ContextMenu
    v-model="slotMenu.open"
    :x="slotMenu.x"
    :y="slotMenu.y"
    :items="SLOT_ACTIONS"
    @select="onSlotAction"
  />

  <FloatingDialog
    v-model="groupRename.on"
    :initial-width="460"
    :initial-height="260"
    :min-width="360"
    :min-height="200"
    :z-index="3300"
  >
    <template #title>重命名终端组</template>
    <v-text-field
      v-model="groupRename.text"
      label="名称"
      density="compact"
      variant="outlined"
      maxlength="80"
      autofocus
      @keyup.enter="saveGroupRename"
    />
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="groupRename.on = false">取消</v-btn>
      <v-btn color="primary" variant="flat" :disabled="!groupRename.text.trim()" @click="saveGroupRename">
        保存
      </v-btn>
    </template>
  </FloatingDialog>

  <FloatingDialog
    v-model="slotRename.on"
    :initial-width="440"
    :initial-height="240"
    :min-width="340"
    :min-height="200"
    :z-index="3300"
  >
    <template #title>重命名终端</template>
    <v-text-field
      v-model="slotRename.text"
      label="名称"
      density="compact"
      variant="outlined"
      maxlength="40"
      autofocus
      @keyup.enter="saveSlotRename"
    />
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="slotRename.on = false">取消</v-btn>
      <v-btn color="primary" variant="flat" :disabled="!slotRename.text.trim()" @click="saveSlotRename">
        保存
      </v-btn>
    </template>
  </FloatingDialog>

  <FloatingDialog
    v-model="groupRemove.on"
    :initial-width="460"
    :initial-height="220"
    :min-width="360"
    :min-height="180"
    :z-index="3300"
  >
    <template #title>移除终端组</template>
    <p class="remove-text">
      关掉「{{ groupRemove.name }}」终端组里的全部 {{ groupRemove.count }} 个终端，并移除这个组。工作副本本身不动。
    </p>
    <template #actions>
      <v-spacer />
      <v-btn variant="text" @click="groupRemove.on = false">取消</v-btn>
      <v-btn color="error" variant="flat" @click="confirmRemove">移除</v-btn>
    </template>
  </FloatingDialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ContextMenu, FloatingDialog } from '@toolx/web-shared/feedbacks'
import { useTerminalsStore } from '../../../stores/terminals'
import { detachTerminal } from '../composables/useDetachedTerminal'
import { groupRows } from '../lib/groups'

const props = defineProps({
  workspaces: { type: Array, default: () => [] },
  current: { type: String, default: '' },
  // 独立窗口里已经是分离态，不再给第二个分离入口。
  detached: { type: Boolean, default: false },
})

const store = useTerminalsStore()
const navEl = ref(null)
const GROUP_ACTIONS = [
  { action: 'new', label: '新建终端', icon: 'mdi-plus' },
  { sep: true },
  { action: 'rename', label: '重命名终端组', icon: 'mdi-rename-box' },
  { sep: true },
  { action: 'remove', label: '移除终端组', icon: 'mdi-delete-outline' },
]
const SLOT_ACTIONS = [
  { action: 'rename', label: '重命名', icon: 'mdi-rename-box' },
  { sep: true },
  { action: 'close', label: '关闭终端', icon: 'mdi-close' },
]
const rows = computed(() => groupRows(store.groups, props.workspaces, store.groupNames))
// 正在显示哪一组：查看组还有终端就是它，否则回落到当前工作区的第一组。
const currentGroupId = computed(() => {
  if (store.list(store.viewGroupId).length) return store.viewGroupId
  return store.firstGroup(props.current)?.id || ''
})
const currentGroup = computed(() =>
  currentGroupId.value ? store.groups[currentGroupId.value] : null,
)

const groupMenu = reactive({ open: false, x: 0, y: 0, groupId: '' })
const slotMenu = reactive({ open: false, x: 0, y: 0, groupId: '', key: '' })
const groupRename = reactive({ on: false, groupId: '', text: '' })
const slotRename = reactive({ on: false, key: '', text: '' })
const groupRemove = reactive({ on: false, groupId: '', wsId: '', name: '', count: 0 })

// 组和终端都在这一行，激活项移出可视区时横向滚进来。
watch(
  () => [currentGroupId.value, store.activeSlot(currentGroupId.value)?.key],
  () => {
    nextTick(() => {
      navEl.value?.querySelector('.term.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  },
)

function onWheel(event) {
  const el = event.currentTarget
  if (!el || el.scrollWidth <= el.clientWidth) return
  event.preventDefault()
  el.scrollLeft += event.deltaY + event.deltaX
}

function isActive(groupId, key) {
  return currentGroupId.value === groupId && store.activeSlot(groupId)?.key === key
}

function selectGroup(groupId) {
  store.setView(groupId)
}

function selectSlot(groupId, key) {
  store.setActive(groupId, key)
}

// 加号看当前激活的组：正在看当前工作区的组，就再建一个组；
// 正在看别的组，就先回到当前工作区已有的组，没有才新建。
function addGroup() {
  const wsId = props.current
  if (!wsId) return
  if (store.wsOf(store.viewGroupId) !== wsId) {
    const own = store.firstGroup(wsId)
    if (own) {
      store.setView(own.id)
      return
    }
  }
  store.createGroup(wsId)
}

function detach() {
  if (currentGroupId.value) detachTerminal(currentGroupId.value)
}

function openGroupMenu(row, event) {
  groupMenu.groupId = row.groupId
  groupMenu.x = event.clientX
  groupMenu.y = event.clientY
  groupMenu.open = true
}

function onGroupAction(action) {
  const row = rows.value.find((item) => item.groupId === groupMenu.groupId)
  if (action === 'new') {
    if (row) store.createSlot(row.groupId)
    return
  }
  if (action === 'rename') {
    groupRename.groupId = groupMenu.groupId
    groupRename.text = row?.name || ''
    groupRename.on = true
    return
  }
  if (action === 'remove') {
    groupRemove.groupId = groupMenu.groupId
    groupRemove.wsId = row?.wsId || ''
    groupRemove.name = row?.name || ''
    groupRemove.count = row?.count || 0
    groupRemove.on = true
  }
}

function saveGroupRename() {
  const text = (groupRename.text || '').trim()
  if (!text || !groupRename.groupId) return
  store.renameGroup(groupRename.groupId, text)
  groupRename.on = false
}

async function confirmRemove() {
  const id = groupRemove.groupId
  const wsId = groupRemove.wsId
  const wasView = store.viewGroupId === id || currentGroupId.value === id
  groupRemove.on = false
  if (!id) return
  await store.removeGroup(id)
  if (wasView) {
    const next = store.firstGroup(wsId) || store.firstGroup(props.current)
    store.setView(next?.id || '')
  }
}

function openSlotMenu(groupId, slot, event) {
  slotMenu.groupId = groupId
  slotMenu.key = slot.key
  slotMenu.x = event.clientX
  slotMenu.y = event.clientY
  slotMenu.open = true
}

function onSlotAction(action) {
  if (action === 'close') {
    closeTerminal()
    return
  }
  const slot = store.list(slotMenu.groupId).find((item) => item.key === slotMenu.key)
  if (!slot) return
  slotRename.key = slot.key
  slotRename.text = slot.title || ''
  slotRename.on = true
}

function saveSlotRename() {
  const text = (slotRename.text || '').trim()
  if (!text || !slotRename.key) return
  store.renameSlot(slotRename.key, text)
  slotRename.on = false
}

async function closeTerminal() {
  const groupId = slotMenu.groupId
  const key = slotMenu.key
  const group = store.groups[groupId]
  if (!group) return
  const wasView = currentGroupId.value === groupId
  const wsId = group.wsId
  await store.closeSlot(groupId, key)
  if (store.list(groupId).length) return
  // 组关空了：还在看它就把查看目标移走，面板继续保持打开。
  if (!wasView) return
  const next = store.firstGroup(wsId) || store.firstGroup(props.current)
  store.setView(next?.id || '')
}
</script>

<style scoped>
.nav {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 2px;
}
.nav-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 2px;
  opacity: var(--dock-hover-opacity, 1);
  pointer-events: var(--dock-hover-pointer, auto);
  transform: translateX(var(--dock-hover-shift, 0px));
  transition:
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.groups {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  scrollbar-width: none;
}
.groups::-webkit-scrollbar {
  display: none;
}
.group {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  margin-left: 4px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}
.group.active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}
.count {
  font-weight: 400;
  opacity: 0.7;
}
.term {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 160px;
  height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: rgb(var(--v-theme-on-surface-variant));
  font: inherit;
  font-size: 0.74rem;
  cursor: pointer;
}
.term:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.term.active {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-on-surface));
}
.term.exited .name {
  text-decoration: line-through;
  opacity: 0.7;
}
.name {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.remove-text {
  font-size: 13px;
  line-height: 1.6;
  opacity: 0.85;
}
</style>
