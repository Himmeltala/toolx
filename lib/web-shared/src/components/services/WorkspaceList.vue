<!--
 * @Author: Himmeltala
 * @Date: 2026-11-11 18:40:32
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 02:00:00
 * @FilePath: \lib\web-shared\src\components\services\WorkspaceList.vue
 * @Description: 
-->

<template>
  <div class="list" @contextmenu.prevent.stop="blankMenu">
    <div class="head">
      <v-text-field
        v-if="searchOpen"
        ref="searchRef"
        v-model="searchText"
        density="compact"
        variant="solo-filled"
        rounded="lg"
        flat
        hide-details
        :placeholder="labels.searchPlaceholder"
        append-inner-icon="mdi-close"
        class="search"
        @click:append-inner="closeSearch"
        @keydown.esc="closeSearch"
      />
      <template v-else>
        <v-btn
          icon="mdi-magnify"
          size="x-small"
          variant="text"
          class="head-btn"
          :title="labels.searchTitle"
          @click="openSearch()"
        />
        <span v-if="labels.headTitle" class="head-title">{{ labels.headTitle }}</span>
        <div class="head-actions">
          <v-btn
            v-if="groupCount"
            size="x-small"
            density="comfortable"
            variant="text"
            :icon="true"
            :title="collapsedAll ? labels.expandAll : labels.collapseAll"
            :disabled="searching"
            @click="toggleAll"
          >
            <v-icon size="16">
              {{ collapsedAll ? 'mdi-unfold-more-horizontal' : 'mdi-unfold-less-horizontal' }}
            </v-icon>
          </v-btn>
          <v-btn
            size="x-small"
            density="comfortable"
            variant="text"
            :icon="true"
            :title="labels.resetOrder"
            @click="resetOrder"
          >
            <v-icon size="16">mdi-sort-variant</v-icon>
          </v-btn>
          <v-btn
            v-if="scan"
            size="x-small"
            density="comfortable"
            variant="text"
            :icon="true"
            :title="labels.refreshAll"
            :disabled="!refreshPaths.length"
            @click="refreshAll"
          >
            <v-icon size="16">mdi-refresh</v-icon>
          </v-btn>
        </div>
      </template>
    </div>

    <EmptyState
      v-if="searching && !rows.length"
      icon="mdi-magnify"
      :icon-size="40"
      :title="labels.searchEmpty"
    />

    <EmptyState
      v-if="!searching && !workspaces.length && !groupCount"
      icon="mdi-folder-open-outline"
      :icon-size="44"
      :title="labels.empty"
    />

    <v-list density="compact" nav class="items">
      <v-list-item
        v-for="row in rows"
        :key="row.key"
        :data-row-key="row.key"
        :active="row.kind === 'ws' && row.id === current"
        color="primary"
        :style="{ paddingLeft: `${12 + row.depth * 18}px` }"
        :class="[rowClass(row), { picked: isPicked(row) }]"
        @pointerdown="onRowPointerDown($event, row)"
        @click="onRowClick(row, $event)"
        @contextmenu.prevent.stop="rowMenu($event, row)"
      >
        <!-- 分组层级参考线：放到父级图标的竖中线上，子项层级一眼能看出来。 -->
        <span
          v-for="level in row.depth"
          :key="level"
          class="guide"
          :style="{ left: `${20 + (level - 1) * 18}px` }"
        />
        <v-list-item-title v-if="row.kind === 'group'" class="gname">
          <v-icon size="16">
            {{ !searching && collapsedIds.has(row.id) ? 'mdi-chevron-right' : 'mdi-chevron-down' }}
          </v-icon>
          <v-icon size="16">mdi-folder-outline</v-icon>
          <span class="gtext">{{ row.name }}</span>
        </v-list-item-title>
        <template v-else>
          <v-list-item-title class="name" :title="row.ws.alias ? row.ws.root : ''">
            <span class="nm">{{ row.ws.alias || baseName(row.ws.root) }}</span>
            <slot name="title-extra" :ws="row.ws" />
          </v-list-item-title>
          <v-list-item-subtitle class="path" :title="row.ws.url || row.ws.root">
            {{ row.ws.url || row.ws.root }}
          </v-list-item-subtitle>
        </template>
      </v-list-item>
    </v-list>

    <ContextMenu
      v-model="menu.open"
      :x="menu.x"
      :y="menu.y"
      :items="menuItems"
      @select="runMenu"
    />

    <FloatingDialog
      v-model="aliasOn"
      :initial-width="460"
      :initial-height="320"
      :min-width="360"
      :min-height="240"
    >
      <template #title>{{ labels.aliasTitle }}</template>
      <p class="tip">{{ aliasTarget ? aliasTarget.root : '' }}</p>
      <v-text-field
        v-model="aliasText"
        label="别名"
        density="compact"
        variant="outlined"
        maxlength="80"
        clearable
        autofocus
        @keyup.enter="saveAlias"
      />
      <p class="tip">{{ labels.aliasHint }}</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="aliasOn = false">取消</v-btn>
        <v-btn color="primary" variant="flat" :loading="aliasSaving" @click="saveAlias">
          保存
        </v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="renameOn"
      :initial-width="440"
      :initial-height="260"
      :min-width="340"
      :min-height="200"
    >
      <template #title>分组名称</template>
      <v-text-field
        v-model="renameText"
        label="名称"
        density="compact"
        variant="outlined"
        maxlength="80"
        autofocus
        @keyup.enter="saveRename"
      />
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="renameOn = false">取消</v-btn>
        <v-btn color="primary" variant="flat" :disabled="!renameText.trim()" @click="saveRename">
          保存
        </v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="deleteOn"
      :initial-width="440"
      :initial-height="240"
      :min-width="340"
      :min-height="200"
    >
      <template #title>删除分组</template>
      {{ deleteTarget ? deleteTarget.name : '' }}
      <p class="tip">里面的子分组与工作区移到上一级，工作区本身不动。</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="deleteOn = false">取消</v-btn>
        <v-btn color="error" variant="flat" @click="doDeleteGroup">删除</v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="dialog"
      :initial-width="620"
      :initial-height="460"
      :min-width="420"
      :min-height="300"
    >
      <template #title>{{ labels.addTitle }}</template>
      <DirectoryPicker
        :key="dialogKey"
        v-model="path"
        :label="labels.addLabel"
        :placeholder="labels.addPlaceholder"
        :loader="dirs"
        @update:valid="pathOk = $event"
      />
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="dialog = false">取消</v-btn>
        <v-btn v-if="scan" variant="text" :disabled="!path.trim() || !pathOk" @click="scanPath">
          {{ labels.scan }}
        </v-btn>
        <v-btn color="primary" variant="flat" :disabled="!path.trim() || !pathOk" @click="submit">
          {{ labels.addConfirm }}
        </v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="batchAsking"
      :initial-width="460"
      :initial-height="260"
      :min-width="340"
      :min-height="200"
    >
      <template #title>移出工作副本</template>
      {{ pickedIds.length ? `选中的 ${pickedIds.length} 个工作副本要移出列表吗？` : '' }}
      <p class="tip">{{ labels.removeText }}</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="batchAsking = false">取消</v-btn>
        <v-btn color="error" variant="flat" @click="dropBatch">移出</v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="batchGroupAsking"
      :initial-width="460"
      :initial-height="260"
      :min-width="340"
      :min-height="200"
    >
      <template #title>删除分组</template>
      {{ pickedGroupIds.length ? `选中的 ${pickedGroupIds.length} 个分组要删除吗？` : '' }}
      <p class="tip">里面的子分组与工作区移到上一级，工作区本身不动。</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="batchGroupAsking = false">取消</v-btn>
        <v-btn color="error" variant="flat" @click="dropGroups">删除</v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="batchDeleteAllAsking"
      :initial-width="460"
      :initial-height="260"
      :min-width="340"
      :min-height="200"
    >
      <template #title>移出并删除</template>
      移出选中的工作副本并删除选中的分组。
      <p class="tip">分组内的内容上移到上一级。</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="batchDeleteAllAsking = false">取消</v-btn>
        <v-btn color="error" variant="flat" @click="dropAll">删除</v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="asking"
      :initial-width="440"
      :initial-height="260"
      :min-width="340"
      :min-height="200"
    >
      <template #title>{{ labels.removeTitle }}</template>
      {{ asking ? asking.root : '' }}
      <p class="tip">{{ labels.removeText }}</p>
      <template #actions>
        <v-spacer />
        <v-btn variant="text" @click="asking = null">取消</v-btn>
        <v-btn color="error" variant="flat" @click="drop">{{ labels.removeConfirm }}</v-btn>
      </template>
    </FloatingDialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import ContextMenu from '../../feedbacks/commons/ContextMenu.vue'
import EmptyState from '../../layouts/commons/EmptyState.vue'
import DirectoryPicker from '../commons/DirectoryPicker/index.js'
import FloatingDialog from '../../feedbacks/commons/FloatingDialog.vue'
import { copyText } from '../../utils/commons/clipboard.js'
import { usePointerDrag } from '../../composables/commons/usePointerDrag.js'
import {
  adoptIntoGroup,
  flattenRows,
  fullNodes as buildNodes,
  inSubtree as isInside,
  listGroups,
  searchRows,
  sortSiblings,
} from '../../utils/services/workspaceLayout.js'

const props = defineProps({
  workspaces: { type: Array, required: true },
  current: { type: String, default: '' },
  // 选目录与存别名的接口由调用方给，组件不认具体后端。
  dirs: { type: Function, required: true },
  saveAlias: { type: Function, required: true },
  texts: { type: Object, default: () => ({}) },
  // 左侧分组结构：一张平铺的节点表，同一父级下的先后按数组位置。
  groups: { type: Array, default: () => [] },
  // 分组收起状态记在这个本地键下；不给就只在本次打开有效。
  storageKey: { type: String, default: '' },
  // 打开批量扫描入口：选中的目录整棵扫下去，找到的工作副本一次全部登记。
  scan: { type: Boolean, default: false },
})

const DEFAULTS = {
  headTitle: '工作区',
  collapseAll: '一键收起分组',
  expandAll: '一键展开分组',
  resetOrder: '恢复默认排序',
  refreshAll: '刷新所有工作副本',
  searchTitle: '搜索项目',
  searchPlaceholder: '搜索项目',
  searchEmpty: '没有匹配的项目',
  empty: '还没有工作区',
  forgetTitle: '移出工作区',
  menuAlias: '设置别名',
  menuAddInGroup: '新增工作区',
  copyRel: '复制相对路径',
  copyAbs: '复制绝对路径',
  aliasTitle: '设置别名',
  aliasHint: '留空表示不用别名，显示目录名。',
  aliasSaved: '别名已保存',
  aliasFailed: '保存别名失败：',
  copied: '已复制：',
  copyFailed: '复制失败，浏览器不允许访问剪贴板',
  addTitle: '添加工作区',
  addLabel: '工程目录',
  addPlaceholder: '~/pros/项目名',
  addConfirm: '添加此目录',
  scan: '扫描此目录',
  removeTitle: '移出工作区',
  removeText: '只是从列表里移出，工程目录本身不动。',
  removeConfirm: '移出',
}
const labels = computed(() => ({ ...DEFAULTS, ...props.texts }))

const emit = defineEmits(['select', 'add', 'scan', 'refresh-all', 'remove', 'remove-many', 'changed', 'notice', 'groups-change'])

// 分组结构只决定左侧怎么摆，服务端登记的工作区列表与默认选中都不动。
// 收起的那些记在本地，下次打开还是这个样子。
const collapsedStore = props.storageKey
  ? useLocalStorage(props.storageKey, [], { writeDefaults: false })
  : ref([])
const collapsedIds = computed(
  () => new Set(Array.isArray(collapsedStore.value) ? collapsedStore.value : []),
)
const searchRef = ref(null)
const searchOpen = ref(false)
const searchText = ref('')
const searching = computed(() => !!searchText.value.trim())
const dragItem = ref(null)
const dropTarget = ref(null)

const groupCount = computed(() => props.groups.filter((n) => n && n.kind === 'group').length)
// 一键收起/展开：所有分组都收着时按钮改成展开。
const allGroupIds = computed(() =>
  props.groups.filter((node) => node.kind === 'group').map((node) => node.id),
)
const collapsedAll = computed(
  () => allGroupIds.value.length > 0 && allGroupIds.value.every((id) => collapsedIds.value.has(id)),
)

function toggleAll() {
  setCollapsed(collapsedAll.value ? new Set() : new Set(allGroupIds.value))
}

const refreshPaths = computed(() => {
  const byId = new Map()
  for (const node of props.groups) {
    if (node && node.kind === 'group' && node.id) byId.set(node.id, node)
  }
  const seen = new Set()
  const paths = []
  for (const group of props.groups) {
    if (!group || group.kind !== 'group' || !group.path) continue
    let parentId = String(group.parent || '')
    const visited = new Set()
    let covered = false
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId)
      const parent = byId.get(parentId)
      if (!parent) break
      if (parent.path) {
        covered = true
        break
      }
      parentId = String(parent.parent || '')
    }
    if (covered || seen.has(group.path)) continue
    seen.add(group.path)
    paths.push(group.path)
  }
  return paths
})

function refreshAll() {
  if (!refreshPaths.value.length) return
  emit('refresh-all', refreshPaths.value)
}

function openSearch() {
  searchOpen.value = true
  nextTick(() => {
    const field = searchRef.value && searchRef.value.$el
    const input = field && field.querySelector('input')
    if (input) input.focus()
  })
}

function closeSearch() {
  searchText.value = ''
  searchOpen.value = false
}

function resetOrder() {
  const nodes = fullNodes().map((node) => {
    if (!('order' in node)) return node
    const rest = { ...node }
    delete rest.order
    return rest
  })
  commit(nodes)
}

const rows = computed(() => {
  const list = flattenRows(props.groups, props.workspaces, searching.value ? new Set() : collapsedIds.value)
  if (!searching.value) return list
  return searchRows(list, searchText.value, (ws) =>
    [ws.alias, baseName(ws.root), ws.root, ws.url].filter(Boolean).join(' '),
  )
})
const groupChoices = computed(() => listGroups(props.groups))

// 改结构之前先补成一张完整的表：没登记的工作区补到最外层，已经移出的丢掉。
function fullNodes() {
  return buildNodes(props.groups, props.workspaces)
}

function inSubtree(rootId, groupId) {
  return isInside(props.groups, rootId, groupId)
}

function commit(nodes) {
  emit('groups-change', nodes)
}

function setParent(nodes, kind, id, parent) {
  const hit = nodes.find((node) => node.kind === kind && node.id === id)
  if (hit) hit.parent = parent
  else nodes.push({ kind, id, parent })
}

function newGroupId() {
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function setCollapsed(ids) {
  collapsedStore.value = [...ids]
}

// 按住 Ctrl（macOS 上是 Cmd）点工作副本或分组切多选，不切当前工作区；普通点击照旧并清空多选。
const selected = ref(new Set())
const batchAsking = ref(false)
const batchGroupAsking = ref(false)
const batchDeleteAllAsking = ref(false)
const pickedIds = computed(() => props.workspaces.filter((ws) => selected.value.has(ws.id)).map((ws) => ws.id))
const pickedGroupIds = computed(() =>
  props.groups.filter((node) => node.kind === 'group' && selected.value.has(node.id)).map((node) => node.id),
)

function isPicked(row) {
  return selected.value.has(row.id)
}

function togglePicked(id) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

const { onPointerDown: startRowDrag, consumeClick } = usePointerDrag({
  onStart(item, event) {
    dragItem.value = { kind: item.kind, id: item.id }
    dropTarget.value = null
    updateDrop(event)
  },
  onMove(item, event) {
    updateDrop(event)
  },
  onDrop() {
    dropRow()
  },
  onCancel() {
    dragEnd()
  },
})

function onRowPointerDown(event, row) {
  if (searching.value || event.target?.closest?.('button, a, input')) return
  startRowDrag(row, event)
}

function onRowClick(row, event) {
  if (consumeClick()) return
  rowClick(row, event)
}

function rowClick(row, event) {
  if (event && (event.ctrlKey || event.metaKey)) {
    togglePicked(row.id)
    return
  }
  selected.value = new Set()
  if (row.kind !== 'group') {
    emit('select', row.id)
    return
  }
  if (searching.value) return
  const next = new Set(collapsedIds.value)
  if (next.has(row.id)) next.delete(row.id)
  else next.add(row.id)
  setCollapsed(next)
}

// 工作副本被移出、分组被删掉后，多选里不再保留它们。
watch(
  () => [props.workspaces.map((ws) => ws.id).join('\n'), props.groups.map((node) => node.id).join('\n')],
  () => {
    const alive = new Set([
      ...props.workspaces.map((ws) => ws.id),
      ...props.groups.map((node) => node.id),
    ])
    const next = new Set([...selected.value].filter((id) => alive.has(id)))
    if (next.size !== selected.value.size) selected.value = next
  },
)

function expandGroup(id) {
  if (!collapsedIds.value.has(id)) return
  const next = new Set(collapsedIds.value)
  next.delete(id)
  setCollapsed(next)
}

function rowClass(row) {
  const item = dragItem.value
  const target = dropTarget.value
  const here = (mode) => !!target && target.mode === mode && target.kind === row.kind && target.id === row.id
  return {
    'drag-src': !!item && item.kind === row.kind && item.id === row.id,
    'drop-before': here('before'),
    'drop-after': here('after'),
    'drop-into': here('into'),
  }
}

// 拖动：工作区与分组都能拖；落在分组中间一半就放进这个分组。
function updateDrop(event) {
  const item = dragItem.value
  if (!item) return
  const el = document.elementFromPoint(event.clientX, event.clientY)
  const rowEl = el?.closest?.('.v-list-item')
  const row = rows.value.find((candidate) => candidate.key === rowEl?.dataset?.rowKey)
  if (!row || (item.kind === row.kind && item.id === row.id)) {
    dropTarget.value = null
    return
  }
  const box = rowEl.getBoundingClientRect()
  const y = event.clientY - box.top
  let mode = y > box.height / 2 ? 'after' : 'before'
  if (row.kind === 'group') {
    if (y < box.height * 0.25) mode = 'before'
    else if (y > box.height * 0.75) mode = 'after'
    else mode = 'into'
  }
  // 分组不能拖进自己或自己的子孙，否则层级里会绕成环。
  if (item.kind === 'group' && inSubtree(item.id, mode === 'into' ? row.id : row.parent)) {
    dropTarget.value = null
    return
  }
  dropTarget.value = { kind: row.kind, id: row.id, mode }
}

function dropRow() {
  const item = dragItem.value
  const target = dropTarget.value
  if (!item || !target) return dragEnd()
  const nodes = fullNodes()
  const from = nodes.findIndex((node) => node.kind === item.kind && node.id === item.id)
  if (from < 0) return dragEnd()
  const moving = nodes.splice(from, 1)[0]
  const byId = new Map(props.workspaces.map((ws) => [ws.id, ws]))
  let parent = ''
  let siblings = []
  if (target.mode === 'into') {
    parent = target.id
    siblings = [...sortSiblings(nodes.filter((node) => (node.parent || '') === parent), byId), moving]
    expandGroup(target.id)
  } else {
    const targetRow = rows.value.find((row) => row.kind === target.kind && row.id === target.id)
    parent = targetRow ? targetRow.parent : ''
    siblings = sortSiblings(nodes.filter((node) => (node.parent || '') === parent), byId)
    const at = siblings.findIndex((node) => node.kind === target.kind && node.id === target.id)
    if (at < 0) siblings.push(moving)
    else siblings.splice(target.mode === 'before' ? at : at + 1, 0, moving)
  }
  moving.parent = parent
  siblings.forEach((node, index) => {
    node.order = index
  })
  nodes.push(moving)
  commit(nodes)
  dragEnd()
}

function dragEnd() {
  dragItem.value = null
  dropTarget.value = null
}

const dialog = ref(false)
const path = ref('')
const pathOk = ref(false)
// 每次打开换一个 key，目录树重新从家目录拉，不带着上次展开的状态。
const dialogKey = ref(0)
const asking = ref(null)

// mode: ws 工作区菜单、pick 选分组、group 分组菜单、blank 空白处菜单。
const menu = reactive({ open: false, x: 0, y: 0, mode: 'blank', target: null })
const aliasOn = ref(false)
const aliasTarget = ref(null)
const aliasText = ref('')
const aliasSaving = ref(false)

const renameOn = ref(false)
const renameTarget = ref(null)
const renameText = ref('')
const deleteOn = ref(false)
const deleteTarget = ref(null)

function placeMenu(event) {
  // 位置先按鼠标给，贴边时的收放交给 ContextMenu。
  menu.x = event.clientX
  menu.y = event.clientY
}

function rowMenu(event, row) {
  placeMenu(event)
  // 在多选里的行上右键走批量菜单；右键别的行先清掉多选。
  if (!selected.value.has(row.id)) selected.value = new Set()
  const batch = selected.value.size > 1
  if (row.kind === 'group') {
    menu.mode = batch ? 'batch' : 'group'
    menu.target = row.group
  } else {
    menu.mode = batch ? 'batch' : 'ws'
    menu.target = row.ws
  }
  menu.open = true
}

// 列表留白处右键：只管新建一级分组，标题栏那一行不算。
function blankMenu(event) {
  if (event.target.closest && event.target.closest('.head')) return
  placeMenu(event)
  menu.mode = 'blank'
  menu.target = null
  menu.open = true
}

function closeMenu() {
  menu.open = false
}

// 菜单项按当前模式给：工作区、选分组、分组、空白处各一套。
const menuItems = computed(() => {
  if (menu.mode === 'pick') {
    return [
      { action: 'move-out', label: '移出分组', icon: 'mdi-format-list-bulleted' },
      ...groupChoices.value.map((g) => ({
        action: `move:${g.id}`,
        label: g.name,
        icon: 'mdi-folder-outline',
        indent: g.depth,
      })),
      { sep: true },
      { action: 'new-group-move', label: '新建分组并移入', icon: 'mdi-folder-plus-outline' },
    ]
  }
  if (menu.mode === 'group') {
    const items = [
      { action: 'add-in-group', label: labels.value.menuAddInGroup, icon: 'mdi-plus' },
      { action: 'new-subgroup', label: '新建子分组', icon: 'mdi-folder-plus-outline' },
      { sep: true },
    ]
    if (menu.target?.path) {
      items.push(
        { action: 'scan-group', label: '刷新此分组', icon: 'mdi-refresh' },
        { sep: true },
      )
    }
    items.push(
      { action: 'rename-group', label: '重命名', icon: 'mdi-rename-box' },
      { sep: true },
      { action: 'delete-group', label: '删除分组', icon: 'mdi-trash-can-outline', danger: true },
    )
    return items
  }
  if (menu.mode === 'batch') {
    const items = []
    if (pickedIds.value.length) {
      items.push({
        action: 'batch-remove',
        label: labels.value.forgetTitle,
        icon: 'mdi-close-circle-outline',
        danger: true,
      })
    }
    if (pickedIds.value.length && pickedGroupIds.value.length) {
      items.push({ sep: true })
    }
    if (pickedGroupIds.value.length) {
      items.push({
        action: 'batch-delete-groups',
        label: '删除分组',
        icon: 'mdi-trash-can-outline',
        danger: true,
      })
    }
    if (pickedIds.value.length && pickedGroupIds.value.length) {
      items.push({
        action: 'batch-delete-all',
        label: '移出并删除',
        icon: 'mdi-delete-sweep-outline',
        danger: true,
      })
    }
    return items
  }
  if (menu.mode === 'ws') {
    return [
      { action: 'alias', label: labels.value.menuAlias, icon: 'mdi-rename-box' },
      { sep: true },
      { action: 'copy-rel', label: labels.value.copyRel, icon: 'mdi-content-copy' },
      { action: 'copy-abs', label: labels.value.copyAbs, icon: 'mdi-content-copy' },
      { sep: true },
      { action: 'pick', label: '移到分组', icon: 'mdi-folder-move-outline', keepOpen: true },
      { sep: true },
      { action: 'remove', label: labels.value.forgetTitle, icon: 'mdi-close-circle-outline', danger: true },
    ]
  }
  return [
    { action: 'add-top', label: labels.value.menuAddInGroup, icon: 'mdi-plus' },
    { action: 'new-top-group', label: '新建分组', icon: 'mdi-folder-plus-outline' },
  ]
})

function runMenu(action) {
  if (action === 'batch-remove') return askBatchRemove()
  if (action === 'batch-delete-groups') return askBatchDeleteGroups()
  if (action === 'batch-delete-all') return askBatchDeleteAll()
  if (action === 'pick') {
    menu.mode = 'pick'
    return
  }
  if (action === 'alias') return startAlias(menu.target)
  if (action === 'copy-rel') return copyPath(menu.target, 'rel')
  if (action === 'copy-abs') return copyPath(menu.target, 'abs')
  if (action === 'remove') return confirm(menu.target)
  if (action === 'move-out') return moveTo('')
  if (action === 'new-group-move') return newGroupAndMove()
  if (action === 'add-in-group') return addInGroup(menu.target)
  if (action === 'new-subgroup') return newSubGroup()
  if (action === 'scan-group') {
    const path = menu.target?.path
    menu.open = false
    addParent.value = ''
    if (path) emit('scan', path)
    return
  }
  if (action === 'rename-group') return startRename(menu.target)
  if (action === 'delete-group') return askDeleteGroup()
  if (action === 'add-top') {
    menu.open = false
    return openDialog()
  }
  if (action === 'new-top-group') return newTopGroup()
  if (action.startsWith('move:')) return moveTo(action.slice(5))
}

function startRename(group) {
  renameTarget.value = { id: group.id }
  renameText.value = group.name || ''
  renameOn.value = true
  closeMenu()
}

function saveRename() {
  const name = (renameText.value || '').trim().slice(0, 80)
  if (!name || !renameTarget.value) return
  const nodes = fullNodes().map((node) =>
    node.kind === 'group' && node.id === renameTarget.value.id ? { ...node, name } : node
  )
  commit(nodes)
  renameOn.value = false
}

function newTopGroup() {
  const nodes = fullNodes()
  const group = { kind: 'group', id: newGroupId(), name: '新分组', parent: '' }
  nodes.push(group)
  commit(nodes)
  closeMenu()
  startRename(group)
}

function newSubGroup() {
  const parent = menu.target
  if (!parent) return
  const nodes = fullNodes()
  const group = { kind: 'group', id: newGroupId(), name: '新分组', parent: parent.id }
  nodes.push(group)
  commit(nodes)
  expandGroup(parent.id)
  closeMenu()
  startRename(group)
}

function newGroupAndMove() {
  const ws = menu.target
  if (!ws) return
  const nodes = fullNodes()
  const group = { kind: 'group', id: newGroupId(), name: '新分组', parent: '' }
  nodes.push(group)
  setParent(nodes, 'ws', ws.id, group.id)
  commit(nodes)
  closeMenu()
  startRename(group)
}

function moveTo(parent) {
  if (!menu.target) return
  const nodes = fullNodes()
  setParent(nodes, 'ws', menu.target.id, parent)
  commit(nodes)
  if (parent) expandGroup(parent)
  closeMenu()
}

function askDeleteGroup() {
  deleteTarget.value = menu.target
  deleteOn.value = true
  closeMenu()
}

// 删分组不连坐：里面的子分组与工作区上提到被删分组原来的位置。
function doDeleteGroup() {
  const id = deleteTarget.value ? deleteTarget.value.id : ''
  if (id) {
    const nodes = fullNodes()
    const at = nodes.findIndex((node) => node.kind === 'group' && node.id === id)
    if (at >= 0) {
      const parent = nodes[at].parent || ''
      nodes.splice(at, 1)
      for (const node of nodes) {
        if ((node.parent || '') === id) node.parent = parent
      }
      commit(nodes)
    }
  }
  deleteOn.value = false
}

function startAlias(ws) {
  aliasTarget.value = ws
  aliasText.value = ws.alias || ''
  aliasOn.value = true
  closeMenu()
}

async function saveAlias() {
  if (!aliasTarget.value) return
  aliasSaving.value = true
  try {
    await props.saveAlias(aliasTarget.value.id, (aliasText.value || '').trim())
    aliasOn.value = false
    emit('changed')
    emit('notice', { text: labels.value.aliasSaved, color: 'primary' })
  } catch (err) {
    emit('notice', { text: `${labels.value.aliasFailed}${err.message}`, color: 'error' })
  } finally {
    aliasSaving.value = false
  }
}

async function copyPath(ws, kind) {
  const text = kind === 'rel' ? ws.rel || ws.root : ws.root
  const ok = await copyText(text)
  emit('notice', {
    text: ok ? `${labels.value.copied}${text}` : labels.value.copyFailed,
    color: ok ? 'primary' : 'error',
  })
  closeMenu()
}


function baseName(full) {
  const parts = String(full || '').split('/').filter(Boolean)
  return parts.length ? parts[parts.length - 1] : full
}

// 右键分组新加的工作区：加完挂到这个分组下，等列表里出现新 id 再落位。
const addParent = ref('')
let knownIds = new Set(props.workspaces.map((ws) => ws.id))

function addInGroup(group) {
  menu.open = false
  openDialog()
  addParent.value = group ? group.id : ''
}

watch(
  () => props.workspaces.map((ws) => ws.id).join(','),
  () => {
    const fresh = props.workspaces.filter((ws) => !knownIds.has(ws.id)).map((ws) => ws.id)
    knownIds = new Set(props.workspaces.map((ws) => ws.id))
    if (!addParent.value || !fresh.length) return
    const parent = addParent.value
    addParent.value = ''
    emit('groups-change', adoptIntoGroup(buildNodes(props.groups, props.workspaces), fresh, parent))
  },
)

function openDialog() {
  addParent.value = ''
  path.value = ''
  pathOk.value = false
  dialogKey.value += 1
  dialog.value = true
}

function submit() {
  const value = path.value.trim()
  if (!value) return
  dialog.value = false
  emit('add', value)
}

function scanPath() {
  const value = path.value.trim()
  if (!value) return
  addParent.value = ''
  dialog.value = false
  emit('scan', value)
}

function askBatchRemove() {
  closeMenu()
  batchAsking.value = true
}

function dropBatch() {
  const ids = pickedIds.value
  batchAsking.value = false
  selected.value = new Set()
  if (ids.length) emit('remove-many', ids)
}

function askBatchDeleteGroups() {
  closeMenu()
  batchGroupAsking.value = true
}

function askBatchDeleteAll() {
  closeMenu()
  batchDeleteAllAsking.value = true
}

function deleteGroupsFrom(nodes, ids) {
  for (const id of ids) {
    const at = nodes.findIndex((node) => node.kind === 'group' && node.id === id)
    if (at < 0) continue
    const parent = nodes[at].parent || ''
    nodes.splice(at, 1)
    for (const node of nodes) {
      if ((node.parent || '') === id) node.parent = parent
    }
  }
  return nodes
}

// 批量删分组同样不连坐：每个分组的子分组与工作区上提到它原来的位置。
function dropGroups() {
  const ids = new Set(pickedGroupIds.value)
  batchGroupAsking.value = false
  selected.value = new Set()
  if (!ids.size) return
  commit(deleteGroupsFrom(fullNodes(), ids))
}

function dropAll() {
  const ids = pickedIds.value
  const groupIds = new Set(pickedGroupIds.value)
  batchDeleteAllAsking.value = false
  selected.value = new Set()
  const removed = new Set(ids)
  let nodes = fullNodes().filter((node) => !(node.kind === 'ws' && removed.has(node.id)))
  if (groupIds.size) nodes = deleteGroupsFrom(nodes, groupIds)
  if (groupIds.size) commit(nodes)
  if (ids.length) emit('remove-many', ids)
}

function confirm(ws) {
  closeMenu()
  asking.value = ws
}

function drop() {
  const ws = asking.value
  asking.value = null
  if (ws) emit('remove', ws.id)
}
</script>

<style scoped>
.list {
  
  min-height: 100%;
  padding: 8px 4px 16px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 12px;
}
.head-title {
  flex: 0 0 auto;
  font-size: 0.82rem;
  letter-spacing: 0.06em;
  color: rgb(var(--v-theme-on-surface-variant));
}
.search {
  width: 100%;
}
.head-btn {
  opacity: 0.86;
}
.head-btn:hover {
  opacity: 1;
}
.head-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
.items :deep(.v-list-item) {
  border-radius: 8px;
  position: relative;
}

.guide {
  position: absolute;
  top: 3px;
  bottom: 3px;
  width: 1px;
  background: rgba(var(--v-theme-on-surface), 0.14);
  pointer-events: none;
}

.items :deep(.drag-src) {
  opacity: 0.45;
}
.items :deep(.picked) {
  background: rgba(var(--v-theme-primary), 0.12);
}
.items :deep(.drop-before) {
  box-shadow: inset 0 2px 0 rgb(var(--v-theme-primary));
}
.items :deep(.drop-after) {
  box-shadow: inset 0 -2px 0 rgb(var(--v-theme-primary));
}

.items :deep(.drop-into) {
  background: rgba(var(--v-theme-primary), 0.14);
}
.gname {
  display: flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface-variant));
}
.gtext {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.name {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-weight: 500;
}
.nm {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.path {
  font-size: 0.74rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tip {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.86rem;
  margin: 0 0 12px;
}
</style>
