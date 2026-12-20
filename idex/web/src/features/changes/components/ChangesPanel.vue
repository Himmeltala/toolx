<!--
 * @Author: Himmeltala
 * @Date: 2026-11-12 15:44:39
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 01:42:44
 * @FilePath: \idex\web\src\features\changes\components\ChangesPanel.vue
 * @Description: 列出工作副本的未提交变更，按文件查看差异并直接编辑保存。
-->
<template>
  <div class="panel">
    <div ref="splitRef" class="split" :class="{ resizing }">
      <section class="side" :style="{ width: `${listWidth}px` }">
        <SyncBar
          :ws="ws"
          :files="files"
          :staged="stagedFiles"
          :refresh="refresh"
          :mode="mode"
          @update:mode="mode = $event"
          @done="load"
        />
        <ChangesFileList
          :groups="groupViews"
          :mode="mode"
          :loading="loading"
          :empty="!files.length"
          @pick="pick"
          @menu="openChangeMenu"
          @group-action="actGroup"
          @row-action="(group, file) => actRow(group.key, file)"
          @toggle-dir="(group, path) => toggleDir(group.key, path)"
        />
      </section>

      <SplitHandle axis="x" :active="resizing" @start="startSplit" @reset="resetSplit" />

      <section class="view">
        <EmptyState
          v-if="awaitingLoad"
          icon="mdi-file-hidden"
          :icon-size="28"
          :path="selected.path"
          :hint="`这是锁文件、构建产物，或单行超过 ${viewSettings.wideLine} 字符的文件，默认不加载差异。`"
          action="加载差异"
          action-icon="mdi-eye-outline"
          @action="showDeferred"
        />
        <EmptyState
          v-else-if="selected && diffError"
          icon="mdi-file-alert-outline"
          :icon-size="28"
          :path="selected.path"
          title="这个文件看不了"
          :hint="diffError"
        />
        <div v-else-if="selected" class="rich-diff">
          <div class="rich-actions">
            <v-chip v-if="!canEdit" size="x-small" variant="flat">只读</v-chip>
            <v-spacer />
            <v-btn-toggle
              v-model="diffScope"
              class="diff-modes"
              variant="text"
              divided
              mandatory
            >
              <v-btn value="hunks" size="x-small" icon title="只显示改动的片段">
                <v-icon>mdi-arrow-collapse-vertical</v-icon>
              </v-btn>
              <v-btn value="file" size="x-small" icon title="显示整份文件，改动的行照样标出来">
                <v-icon>mdi-arrow-expand-vertical</v-icon>
              </v-btn>
            </v-btn-toggle>
            <v-btn-toggle
              v-model="mergeInline"
              class="layout-modes"
              variant="text"
              divided
              mandatory
            >
              <v-btn :value="false" size="x-small" icon title="左右对照">
                <v-icon>mdi-view-column-outline</v-icon>
              </v-btn>
              <v-btn :value="true" size="x-small" icon title="单栏内联差异">
                <v-icon>mdi-view-day-outline</v-icon>
              </v-btn>
            </v-btn-toggle>
            <v-chip v-if="dirty" size="x-small" variant="flat" color="modified">未保存</v-chip>
            <v-btn v-if="dirty" size="small" variant="text" color="primary" :loading="saving" @click="saveNow">
              保存
            </v-btn>
            <v-btn v-if="dirty" size="small" variant="text" :disabled="saving" @click="discard">放弃</v-btn>
          </div>
          <MergeDiffEditor
            ref="mergeRef"
            v-model="richText"
            :original="originalState.text"
            :path="selected.path"
            :writable="canEdit"
            :inline="mergeInline"
            :collapse="diffScope === 'hunks'"
            :minimap="editorSettings.minimap"
            :minimap-width="editorSettings.minimapWidth"
            :minimap-text-opacity="editorSettings.minimapTextOpacity"
            :minimap-row="editorSettings.minimapRow"
            :minimap-syntax="editorSettings.minimapSyntax"
            :markers="markers"
            :complete="complete"
            :format="formatText"
            :capabilities="capabilities"
            :can-define="mergeCanDefine"
            :notice="(text) => toast(text, 'warning')"
            @edit="onMergeTyping"
            @definition="onMergeDefinition"
            @hover="onMergeHover"
            @hover-end="onMergeHoverEnd"
          />
          <pre
            v-if="mergeHover.on"
            class="merge-hover mono"
            :style="{ left: `${mergeHover.x}px`, top: `${mergeHover.y}px` }"
          >{{ mergeHover.text }}</pre>
        </div>
        <EmptyState
          v-else
          icon="mdi-source-branch"
          :icon-size="32"
          hint="从左边选一个文件，右边显示差异。"
        />
      </section>
    </div>

    <ContextMenu
      v-model="changeMenu.on"
      :x="changeMenu.x"
      :y="changeMenu.y"
      :items="changeMenuItems"
      @select="runChangeMenu"
    />

    <FloatingDialog
      v-model="discardAsk.on"
      :initial-width="440"
      :initial-height="240"
      :min-width="360"
      :min-height="200"
      persistent
    >
      <template #title>放弃更改</template>
      <p class="ask-path mono">{{ discardAsk.entry && discardAsk.entry.file.path }}</p>
      已纳入版本控制的文件还原成版本库里的样子，未纳管的文件从磁盘删除。这一步不能撤销。
      <template #actions>
        <v-btn variant="text" @click="discardAsk.on = false">取消</v-btn>
        <v-spacer />
        <v-btn variant="flat" color="error" :loading="acting === discardKey" @click="confirmDiscard">
          放弃更改
        </v-btn>
      </template>
    </FloatingDialog>

    <FloatingDialog
      v-model="asking"
      :initial-width="420"
      :initial-height="260"
      :min-width="340"
      :min-height="200"
      persistent
    >
      <template #title>还没保存</template>
      当前文件在差异里改过，还没写回工作副本。
      <template #actions>
        <v-btn variant="text" @click="answerLeave('cancel')">取消</v-btn>
        <v-spacer />
        <v-btn variant="text" color="error" @click="answerLeave('drop')">放弃改动</v-btn>
        <v-btn variant="flat" color="primary" :loading="saving" @click="answerLeave('save')">
          保存
        </v-btn>
      </template>
    </FloatingDialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { Text } from '@codemirror/state'
import MergeDiffEditor from '../../editor/components/MergeDiffEditor.vue'
import { handlerOf } from '../../editor/core/handlers/registry'
import { useDiagnostics } from '../../editor/composables/useDiagnostics'
import { EmptyState } from '@toolx/web-shared/layouts'
import { api } from '../../../utils/api'
import { SplitHandle } from '@toolx/web-shared/layouts'
import { ContextMenu, FloatingDialog } from '@toolx/web-shared/feedbacks'
import { copyText, fileIcon } from '@toolx/web-shared'
import { extensionHost } from '../../extensions/index.js'
import { iconResolver, themedIconSets } from '../../extensions/lib/fileIcons.js'
import { useExtensionsStore } from '../../../stores/extensions'
import { useSettingsStore } from '../../../stores/settings'
import { baseName, dirName, statusOf } from '../../../utils/format'
import { groupsFor, keyOf, menuOf, rowActionOf, scopeOf } from '../lib/changesView'
import ChangesFileList from './ChangesFileList.vue'
import { capabilitiesOf } from '../../../utils/vcs'
import SyncBar from '../../sync/components/SyncBar.vue'
import { useLeaveGuard } from '../composables/useLeaveGuard'
import { isDeferred } from '../../../utils/deferred'
import { toast } from '../../../utils/notice'
import { usePreferencesStore } from '../../../stores/preferences'
import { useEditorSettings, useShortcutBindings, useViewSettings } from '../../settings/composables/useSettings'
import { matchesBinding } from '../../settings/lib/shortcuts'
import { useFileTree } from '@toolx/web-shared'
import { useSplitPane } from '@toolx/web-shared/split'

const props = defineProps({
  ws: { type: Object, required: true },
  refresh: { type: Number, default: 0 },
})
const emit = defineEmits(['loaded'])

const files = ref([])
// 有暂存区时分索引、工作区与冲突三组；没有暂存区时只有一份工作区更改。
const status = ref(null)
const truncated = ref(false)
const selected = ref(null)
const acting = ref('')
const content = ref({ text: '', kind: 'diff', truncated: false })
const loading = ref(false)
const diffLoading = ref(false)
const error = ref('')
const diffError = ref('')
const mergeRef = ref(null)
const richText = ref('')
const originalState = ref({ text: '', truncated: false, error: false })
const servers = ref([])
const mergeHover = reactive({ on: false, x: 0, y: 0, text: '' })
// 差异行里直接改：工作副本快照给行内容与写回位置，读不出来就只能看。
const editState = ref({ editable: false, baseText: '', reason: '' })
const dirty = ref(false)
const saving = ref(false)
const saveError = ref('')
// 文件行右键菜单与放弃改动的确认；菜单记住自己是哪一行弹出来的。
const changeMenu = reactive({ on: false, x: 0, y: 0 })
const changeMenuEntry = ref(null)
const discardAsk = reactive({ on: false, entry: null })
let pendingRefresh = false
let pickSeq = 0

watch(error, (text) => {
  if (text) toast(text, 'error')
})
watch(saveError, (text) => {
  if (text) toast(text, 'error')
})

// 查看方式来自全局偏好，所有工作区共用；树形默认全部展开。
const preferences = usePreferencesStore()
const editorSettings = useEditorSettings()
const viewSettings = useViewSettings()
const shortcuts = useShortcutBindings()
const { changesMode: mode, diffScope, changesDiffInline: mergeInline } = storeToRefs(preferences)
// 左侧列表的宽度随分隔条拖动改变，双击分隔条还原。
const splitRef = ref(null)
const { size: listWidth, resizing, start: startSplit, reset: resetSplit } = useSplitPane({
  area: splitRef,
  initial: 320,
  min: 200,
  rightMin: 280,
  persist: 'idex.changes.list-width',
})

const caps = computed(() => capabilitiesOf(props.ws.vcs))
// 未保存改动的离店询问：保存与丢弃的动作留在页面，询问本身交给组合式函数。
const {
  asking,
  confirmLeave,
  answer: answerLeave,
  cancel: cancelLeave,
} = useLeaveGuard({
  isDirty: () => dirty.value,
  save: () => saveNow(),
  drop: () => discard(),
})
// 锁文件、构建产物与单行过长的文件不自动取差异；点过“加载差异”的文件记在这里，换回来不再拦。
// 键带上差异口径：同一个文件在已暂存与更改里是两份内容。
const revealed = ref(new Set())
const widePaths = ref(new Set())
const marked = (group, path) => isDeferred(path) || widePaths.value.has(keyOf(group, path))
const awaitingLoad = computed(() => {
  if (!selected.value) return false
  const { group, path } = selected.value
  return marked(group, path) && !revealed.value.has(keyOf(group, path))
})
// 只有工作区里存在可写文本时才允许编辑；其余状态仍用同一个差异编辑器，但只读。
const canEdit = computed(
  () =>
    !!selected.value &&
    selected.value.group !== 'staged' &&
    selected.value.file.item !== 'conflicted' &&
    selected.value.file.item !== 'deleted' &&
    selected.value.file.item !== 'missing' &&
    editState.value.editable &&
    !content.value.truncated &&
    !originalState.value.truncated &&
    !originalState.value.error,
)

// 差异编辑器里的“编辑器”就是右侧工作副本，诊断据此取正文。
// 正在编辑时直接取编辑器文档，未改动时取加载进来的正文。
function currentMergeText() {
  if (dirty.value) {
    const live = mergeRef.value?.getText?.()
    if (live !== null && live !== undefined) return live
  }
  return richText.value
}

let baseDocText = null
let baseDocValue = null
function baseDocOf(text) {
  const value = String(text ?? '')
  if (baseDocText === value) return baseDocValue
  baseDocText = value
  baseDocValue = Text.of(value.split('\n'))
  return baseDocValue
}

function editorOfRich(path) {
  if (!selected.value || selected.value.path !== path) return null
  return {
    path: selected.value.path,
    get text() { return currentMergeText() },
    get dirty() { return dirty.value },
  }
}

const { markers, refreshDiagnostics, onEdit: onDiagnosticsEdit } = useDiagnostics({
  wsId: () => props.ws.id,
  activePath: () => (selected.value ? selected.value.path : ''),
  editorOf: editorOfRich,
  onOpen: (loc) => openInBrowse(loc),
})

function onMergeTyping() {
  if (!selected.value) return
  // 文字变了，之前问过的定义结果不再作数。
  mergeDefineCache.clear()
  const doc = mergeRef.value?.getDoc?.()
  if (doc && canEdit.value) {
    const changed = !doc.eq(baseDocOf(editState.value.baseText))
    if (changed !== dirty.value) {
      dirty.value = changed
      if (!changed && pendingRefresh) {
        pendingRefresh = false
        load()
      }
    }
  }
  onDiagnosticsEdit({ path: selected.value.path })
}

watch(richText, (value) => {
  // 文字变了，之前问过的定义结果不再作数。
  mergeDefineCache.clear()
  if (!canEdit.value) return
  const changed = value !== editState.value.baseText
  if (changed === dirty.value) return
  dirty.value = changed
  if (!changed && pendingRefresh) {
    pendingRefresh = false
    load()
  }
})

function complete(payload) {
  // 超过预览上限的文件服务端不做索引，不再发必然失败的全量请求。
  if (payload.text.length > viewSettings.value.previewMax) return Promise.resolve({ items: [] })
  return api.completion(
    props.ws.id,
    payload.path,
    payload.text,
    payload.line,
    payload.character,
    payload.trigger,
    payload.signal ? { signal: payload.signal } : {},
  )
}

function formatText(payload) {
  const options = handlerOf(payload.path).formatOptions?.(payload.path) || {}
  return api.format(
    props.ws.id,
    payload.path,
    payload.text,
    options.tabSize ?? 4,
    options.insertSpaces ?? true,
  )
}

function capabilities(path) {
  const id = handlerOf(path).server
  const info = id ? servers.value.find((item) => item.id === id) : null
  return (info && info.capabilities) || {}
}

function onMergeHover(payload) {
  if (!selected.value || !payload) return
  const left = Math.max(8, Math.min(payload.x + 14, window.innerWidth - 448))
  const top = Math.max(8, Math.min(payload.y + 14, window.innerHeight - 228))
  Object.assign(mergeHover, { on: true, x: left, y: top, text: '读取悬停…' })
  api
    .hover(props.ws.id, selected.value.path, currentMergeText(), payload.line, payload.character)
    .then((data) => {
      if (mergeHover.on) mergeHover.text = (data && data.hover && data.hover.text) || ''
    })
    .catch(() => {
      if (mergeHover.on) mergeHover.text = ''
    })
}

function onMergeHoverEnd() {
  mergeHover.on = false
}

// 悬浮提示：这个位置有没有定义，按文件与行列缓存，问过的不再问。
const mergeDefineCache = new Map()
function mergeCanDefine({ line, character }) {
  const target = selected.value
  if (!target) return false
  const key = `${target.path}\u0000${line}\u0000${character}`
  let pending = mergeDefineCache.get(key)
  if (!pending) {
    pending = api
      .definition(props.ws.id, target.path, currentMergeText(), line, character)
      .then((data) => !!((data && data.locations) || []).length)
      .catch(() => false)
    mergeDefineCache.set(key, pending)
    if (mergeDefineCache.size > 300) mergeDefineCache.delete(mergeDefineCache.keys().next().value)
  }
  return pending
}

async function onMergeDefinition(symbol) {
  if (!selected.value) return
  try {
    const data = await api.definition(
      props.ws.id,
      selected.value.path,
      currentMergeText(),
      symbol.line,
      symbol.character,
    )
    const list = (data && data.locations) || []
    if (!list.length) {
      toast(`没找到「${symbol.word}」的定义`, 'warning')
      return
    }
    const loc = list[0]
    if (loc.path === selected.value.path) {
      mergeRef.value?.locate(Number(loc.line || 0) + 1)
      return
    }
    openInBrowse(loc)
  } catch (err) {
    toast(err.message, 'error')
  }
}

function tone(file) {
  return `rgb(var(--v-theme-${statusOf(file.item).color}))`
}

// 与资源管理器共用同一套文件类型图标；主题在设置里选，只取选中那套。
const extensions = useExtensionsStore()
const settings = useSettingsStore()
const fileIconOf = computed(() =>
  iconResolver(
    themedIconSets(
      extensionHost.contributions('ui.fileIcons', extensions.installed),
      settings.get('ui.icon_theme'),
    ),
    fileIcon,
  ),
)

function iconOf(file) {
  return fileIconOf.value(file.path)
}

const groups = computed(() => groupsFor(caps.value))

function groupList(key) {
  if (!caps.value.stagingArea) return files.value
  return (status.value && status.value[key]) || []
}

const shownGroups = computed(() => groups.value.filter((group) => groupList(group.key).length))
// 提交条只关心已暂存列表；没有暂存区时按工作区文件展示。
const stagedFiles = computed(() => (caps.value.stagingArea ? groupList('staged') : []))

// 每组一棵树，收起状态互不影响；没有暂存区时只有“更改”组，复用这棵。
const trees = {
  staged: useFileTree(() => groupList('staged')),
  unstaged: useFileTree(() => groupList('unstaged')),
  conflicts: useFileTree(() => groupList('conflicts')),
}

function rowsOf(key) {
  const list = groupList(key)
  if (mode.value !== 'tree') {
    return list.map((file) => ({
      kind: 'file',
      name: baseName(file.path),
      path: file.path,
      depth: 0,
      file,
    }))
  }
  return trees[key].rows.value
}

function collapsedOf(key, path) {
  return !!trees[key].collapsed[path]
}

function toggleDir(key, path) {
  trees[key].toggle(path)
}

// 行内动作按工作副本类型与所在组选，规则在 changesView 里。
function rowAction(key, file) {
  return rowActionOf(key, file, caps.value)
}

const groupKey = (key) => `group:${key}`
const rowKey = (key, file) => `${key}:${file.path}`


// 列表只渲染传进来的行：状态字母、图标、目录、动作与忙碌态在这里一起算好。
const groupViews = computed(() =>
  shownGroups.value.map((group) => {
    const list = groupList(group.key)
    return {
      key: group.key,
      title: group.title,
      action: group.action,
      icon: group.icon,
      count: list.length,
      busy: acting.value === groupKey(group.key),
      rows: rowsOf(group.key).map((row) => {
        if (row.kind === 'dir') {
          return { ...row, collapsed: collapsedOf(group.key, row.path) }
        }
        return {
          ...row,
          active:
            !!selected.value &&
            selected.value.group === group.key &&
            selected.value.path === row.path,
          letter: statusOf(row.file.item).letter,
          tone: tone(row.file),
          icon: iconOf(row.file),
          dir: dirName(row.path),
          marked: marked(group.key, row.path),
          action: rowAction(group.key, row.file),
          busy: acting.value === rowKey(group.key, row.file),
        }
      }),
    }
  })
)

async function actGroup(group) {
  const paths = groupList(group.key).map((file) => file.path)
  if (!paths.length) return
  const call = group.key === 'staged' ? api.unstage : api.stage
  await runAction(groupKey(group.key), () => call(props.ws.id, paths))
}

// 行上的按钮各走各的接口：有暂存区走暂存与取消，没有暂存区走纳入与撤回纳入。
function rowCall(key, file) {
  if (!caps.value.stagingArea) return file.item === 'added' ? api.svnUnadd : api.svnAdd
  return key === 'staged' ? api.unstage : api.stage
}

async function actRow(key, file) {
  const call = rowCall(key, file)
  await runAction(rowKey(key, file), () => call(props.ws.id, [file.path]))
}

const changeMenuItems = computed(() =>
  changeMenuEntry.value
    ? menuOf(changeMenuEntry.value.group, changeMenuEntry.value.file, caps.value)
    : [],
)
const discardKey = computed(() =>
  discardAsk.entry ? rowKey(discardAsk.entry.group, discardAsk.entry.file) : '',
)

function openChangeMenu(file, group, event) {
  changeMenuEntry.value = { group, file }
  Object.assign(changeMenu, {
    on: true,
    x: Math.max(0, Math.min(event.clientX, window.innerWidth - 220)),
    y: Math.max(0, Math.min(event.clientY, window.innerHeight - 280)),
  })
}

async function copyPath(text) {
  if (!(await copyText(text))) toast('复制失败', 'warning')
}

// 菜单动作只作用于右键点中的那一行，不改当前选中的文件。
function runChangeMenu(action) {
  const entry = changeMenuEntry.value
  if (!entry) return
  const { file, group } = entry
  if (action === 'open') {
    openInBrowse({ path: file.path })
    return
  }
  if (action === 'diff') {
    pick(file, group)
    return
  }
  if (action === 'copy-path') {
    copyPath(file.path)
    return
  }
  if (action === 'copy-abs') {
    copyPath(`${String(props.ws.root || '').replace(/\/+$/, '')}/${file.path}`)
    return
  }
  if (action === 'discard') {
    discardAsk.entry = entry
    discardAsk.on = true
    return
  }
  if (action === 'stage' || action === 'unstage' || action === 'add' || action === 'unadd') {
    actRow(group, file)
  }
}

async function confirmDiscard() {
  const entry = discardAsk.entry
  discardAsk.on = false
  if (!entry) return
  await runAction(rowKey(entry.group, entry.file), () =>
    api.discard(props.ws.id, [entry.file.path]),
  )
}

// 写接口返回的就是变更清单，直接换掉页面上的这份，不再多取一遍。
// 动作会改索引、还可能换掉选中项，先处理完没保存的改动再动。
async function runAction(key, task) {
  if (acting.value) return
  if (!(await confirmLeave())) return
  // 服务端在写操作里就会推 repo 事件；响应本身已经带回新清单，这一轮事件不必再取一遍。
  localWriteAt = Date.now()
  acting.value = key
  error.value = ''
  try {
    await apply(await task())
  } catch (err) {
    error.value = err.message
  } finally {
    acting.value = ''
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    await apply(await api.changes(props.ws.id))
  } catch (err) {
    error.value = err.message
    emit('loaded', 0)
  } finally {
    loading.value = false
  }
}

function findIn(group, path) {
  const file = groupList(group).find((item) => item.path === path)
  return file ? { group, file } : null
}

function findAnywhere(path) {
  for (const group of groups.value) {
    const hit = findIn(group.key, path)
    if (hit) return hit
  }
  return null
}

function firstEntry() {
  for (const group of groups.value) {
    const file = groupList(group.key)[0]
    if (file) return { group: group.key, file }
  }
  return null
}

async function apply(data) {
  files.value = data.files || []
  status.value = data.status || null
  truncated.value = !!data.truncated
  emit('loaded', files.value.length)
  // 选中的文件还在原组就留着；换组了（暂存、取消暂存）按路径跟过去，都没有就退回第一项。
  const prev = selected.value
  const keep = prev && findIn(prev.group, prev.path)
  if (keep) {
    selected.value = { group: keep.group, path: keep.file.path, file: keep.file }
    // 纳入或撤回纳入不换组，但状态变了，差异口径跟着变，得重新取一次。
    if (keep.file.item !== prev.file.item) {
      await pick(keep.file, keep.group, { skipGuard: true })
    }
    return
  }
  const next = (prev && findAnywhere(prev.path)) || firstEntry()
  if (next) {
    // 交给 pick 换选中项；它问完未保存的改动之前，不能先清掉正在编辑的内容。
    await pick(next.file, next.group)
    return
  }
  selected.value = null
  content.value = { text: '', kind: 'diff', truncated: false }
}

// 读一份工作副本快照：改的是这份内容，写回也按它的行号定位。
async function snapshotOf(file) {
  if (file.item === 'deleted' || file.item === 'missing') {
    return { editable: false, baseText: '', reason: '文件已删除，没有可改的内容' }
  }
  try {
    const data = await api.file(props.ws.id, file.path)
    return { editable: true, baseText: (data.text || '').replace(/\r\n?/g, '\n'), reason: '' }
  } catch (err) {
    return { editable: false, baseText: '', reason: err.message }
  }
}

async function pick(file, group, { skipGuard = false } = {}) {
  if (!skipGuard && !(await confirmLeave())) return
  const mine = ++pickSeq
  const key = keyOf(group, file.path)
  selected.value = { group, path: file.path, file }
  diffError.value = ''
  saveError.value = ''
  editState.value = { editable: false, baseText: '', reason: '' }
  richText.value = ''
  dirty.value = false
  originalState.value = { text: '', truncated: false, error: false }
  if (marked(group, file.path) && !revealed.value.has(key)) {
    // 连工作副本快照都不取：大文件只在用户点了“加载差异”之后才读。
    content.value = { text: '', kind: 'diff', truncated: false }
    diffLoading.value = false
    return
  }
  diffLoading.value = true
  try {
    // 已暂存看 HEAD 与索引；其余看原始版本与工作副本。全部用差异编辑器渲染，只读或可写。
    const staged = group === 'staged'
    const [data, snap, original, indexText] = await Promise.all([
      api.diff(props.ws.id, file.path, file.item, diffScope.value === 'file', scopeOf(group)),
      staged ? null : snapshotOf(file),
      api
        .original(props.ws.id, file.path, staged ? 'staged' : scopeOf(group))
        .catch(() => ({ text: '', truncated: false, error: true })),
      staged
        ? api
            .original(props.ws.id, file.path, 'worktree')
            .catch(() => ({ text: '', truncated: false, error: true }))
        : null,
    ])
    if (mine !== pickSeq) return
    if (data.wide && !revealed.value.has(key)) {
      // 单行太长：差异已经取到也不渲染，先记下路径，换回来直接走占位。
      widePaths.value.add(key)
      content.value = { text: '', kind: 'diff', truncated: false }
      return
    }
    content.value = data
    originalState.value = original || { text: '', truncated: false, error: false }
    if (originalState.value.error) toast('原始版本取不到，只显示现有内容', 'warning')
    if (staged) {
      richText.value = (indexText && indexText.text) || ''
      editState.value = { editable: false, baseText: richText.value, reason: '' }
    } else {
      const baseText = (snap && snap.baseText) || ''
      richText.value = baseText
      if (data.truncated) {
        editState.value = { editable: false, baseText, reason: '差异已截断，不能直接在差异里编辑' }
      } else if (originalState.value.truncated) {
        editState.value = { editable: false, baseText, reason: '原始版本太长，只能看差异' }
      } else {
        editState.value = snap
      }
    }
    if (editState.value.editable) refreshDiagnostics(file.path)
  } catch (err) {
    if (mine !== pickSeq) return
    content.value = { text: '', kind: 'diff', truncated: false }
    diffError.value = err.message
  } finally {
    if (mine === pickSeq) diffLoading.value = false
  }
}

// 用户在右侧点了“加载差异”：记住这个文件，再走正常的取差异流程。
function showDeferred() {
  if (!selected.value) return
  revealed.value.add(keyOf(selected.value.group, selected.value.path))
  pick(selected.value.file, selected.value.group, { skipGuard: true })
}

function discard() {
  pendingRefresh = false
  saveError.value = ''
  const base = editState.value.baseText
  richText.value = base
  mergeRef.value?.setText?.(base)
  dirty.value = false
}

// 跨文件的定义跳到资源管理器打开对应位置。
function openInBrowse(loc) {
  if (!loc || !loc.path) return
  preferences.activeTab = 'browse'
  preferences.pendingOpen = {
    path: loc.path,
    line: Number(loc.line || 0) + 1,
    seq: Date.now(),
  }
}

async function saveNow() {
  if (!canEdit.value || !selected.value) return false
  if (!dirty.value || saving.value) return false
  saving.value = true
  saveError.value = ''
  try {
    const path = selected.value.path
    // 先读磁盘：编辑期间别人改过就不写，避免盖掉外部改动。
    const snap = await api.file(props.ws.id, path)
    const disk = (snap.text || '').replace(/\r\n?/g, '\n')
    if (disk !== editState.value.baseText) {
      throw new Error('文件在编辑期间被改过，先刷新再改')
    }
    const text = currentMergeText()
    await api.save(props.ws.id, path, text)
    richText.value = text
    editState.value = { ...editState.value, baseText: text }
    dirty.value = false
    pendingRefresh = false
    await load()
    if (selected.value) {
      await pick(selected.value.file, selected.value.group, { skipGuard: true })
    }
    return true
  } catch (err) {
    saveError.value = err.message
    return false
  } finally {
    saving.value = false
  }
}


function onKeySave(event) {
  if (!matchesBinding(shortcuts.value.save, event)) return
  if (!dirty.value || saving.value) return
  event.preventDefault()
  saveNow()
}

watch(() => props.ws.id, load)
let localWriteAt = 0
// 外部变化（含刚保存的那次）不打断正在改的内容，等改完再刷新。
watch(() => props.refresh, () => {
  // 自己刚写完的那一轮：响应已经换上新清单，跳过紧随其后的推送刷新。
  if (Date.now() - localWriteAt < 1200) return
  if (saving.value) return
  if (dirty.value) {
    pendingRefresh = true
    return
  }
  load()
})
onMounted(() => {
  document.addEventListener('keydown', onKeySave)
  api.lspStatus().then((data) => {
    servers.value = data.servers || []
  }).catch(() => {})
  load()
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeySave)
  cancelLeave()
})

defineExpose({ load })
</script>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}
.split {
  flex: 1 1 auto;
  display: flex;
  min-height: 0;
}
.side {
  flex: 0 0 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.split.resizing {
  cursor: col-resize;
  user-select: none;
}
.rich-diff {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.rich-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.rich-actions :deep(.v-btn-toggle) {
  height: 24px;
}
.rich-actions :deep(.v-btn-toggle .v-btn) {
  height: 24px !important;
  min-height: 24px;
}
.view {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.merge-hover {
  position: fixed;
  z-index: 20;
  max-width: 420px;
  max-height: 210px;
  overflow: auto;
  margin: 0;
  padding: 8px 8px;
  border-radius: 6px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  font-size: 0.74rem;
  white-space: pre-wrap;
  pointer-events: none;
}
.ask-path {
  margin: 0 0 8px;
  word-break: break-all;
  font-size: 0.8rem;
}
</style>
