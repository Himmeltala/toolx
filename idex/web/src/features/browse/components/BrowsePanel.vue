<!--
 * @Author: Himmeltala
 * @Date: 2026-11-12 18:48:07
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 19:50:00
 * @FilePath: \idex\web\src\features\browse\components\BrowsePanel.vue
 * @Description: 浏览工作副本目录，预览、编辑、新建、重命名与删除文件。
-->
<template>
  <div
    class="panel"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDropFiles"
  >
    <div ref="splitRef" class="body" :class="{ resizing }">
      <BrowseTree
        ref="treeRef"
        :ws="ws"
        :active-path="activePath"
        :width="treeWidth"
        :selected-paths="selectedPaths"
        :selection-menu="selectionMenu"
        :drag-on="dragOn"
        :drop-dir="dropDir"
        :icon-of="treeIcon"
        :extra-menu="explorerExtraMenu"
        @update:searching="searching = $event"
        @pick="pick"
        @action="onTreeAction"
        @select="toggleNodeSelection"
        @clear-selection="clearSelection"
        @open="openHit"
      />

      <SplitHandle axis="x" :active="resizing" @start="startSplit" @reset="resetSplit" />

      <div class="main">
        <BrowseTabBar
          ref="tabbarRef"
          :tabs="tabs"
          :active-path="activePath"
          :drag="tabDrag"
          :icon-of="tabIcon"
          @select="onTabClick"
          @pointer-down="onTabPointerDown"
          @close="closeTab"
          @menu="openTabMenu"
        />

        <div class="panes">
          <BrowsePane
            v-for="tab in tabs"
            v-show="tab.path === activePath"
            :key="tab.path"
            :tab="tab"
            :mode="paneMode(tab)"
            :viewer="viewerPane(tab)"
            :held="heldPane(tab)"
            :editor="editorPane(tab)"
            @source="toggleSource(tab.path)"
            @download="downloadHeld"
            @mode-change="rememberViewMode"
            @saved="onSaved"
            @dirty="setDirty"
            @edit="onEditorEdit"
            @definition="onDefinition"
            @menu="openSymbolMenu"
            @rename="openRename"
            @caret="onCaret"
            @hover="onHover"
            @hover-end="onHoverEnd"
            @diffhunk="openDiffHunk"
          />
          <EmptyState
            v-if="!tabs.length"
            icon="mdi-file-outline"
            hint="从左边选一个文件，右边显示它的内容。"
          />
        </div>
      </div>
    </div>

    <BrowseStatusBar
      :visible="!!activePath"
      :caret="caret"
      :language-label="languageLabel"
      :server-ready="serverReady"
      :server-label="serverLabel"
      :server-title="serverTitle"
      :items="statusbarItems"
      @goto="openGotoLine"
      @run="runStatusbarItem"
    />

    <NameDialog
      v-model="nameAsk.on"
      :title="nameTitle"
      :label="nameLabel"
      :initial="nameAsk.value"
      :error="nameAsk.error"
      :busy="nameAsk.busy"
      @submit="onNameSubmit"
    />

    <DeleteDialog
      v-model="delAsk.on"
      :path="delAsk.node ? delAsk.node.path : ''"
      :is-dir="!!(delAsk.node && delAsk.node.type === 'dir')"
      :error="delAsk.error"
      :busy="delAsk.busy"
      @submit="submitDelete"
    />

    <SelectionDeleteDialog
      v-model="selDel.on"
      :count="selectedPaths.length"
      :error="selDel.error"
      :busy="selDel.busy"
      @submit="submitSelectionDelete"
    />

    <DefinitionDialog
      v-model="defAsk.on"
      :word="defAsk.word"
      :title="defAsk.title"
      :list="defAsk.list"
      @pick="openLocation"
    />

    <RenameDialog
      v-model="renameAsk.on"
      :word="renameAsk.word"
      :step="renameAsk.step"
      :value="renameAsk.value"
      :files="renameAsk.files"
      :total="renameAsk.total"
      :error="renameAsk.error"
      :busy="renameAsk.busy"
      @update:value="renameAsk.value = $event"
      @preview="previewRename"
      @apply="applyRename"
      @back="renameAsk.step = 'input'"
    />

    <ProblemsDialog
      v-model="problemsAsk.on"
      :loading="problemsLoading"
      :stats="problemStats"
      :problems="problems"
      @pick="onProblem"
    />

    <OutlineDialog
      v-model="outlineAsk.on"
      :loading="outlineAsk.loading"
      :error="outlineAsk.error"
      :filter="outlineAsk.filter"
      :rows="outlineRows"
      @update:filter="outlineAsk.filter = $event"
      @pick="pickSymbol"
    />


    <input
      ref="uploadInput"
      type="file"
      multiple
      class="upload-input"
      @change="onUploadPicked"
    />

    <Transition name="upload-pop">
      <div v-if="uploads.length" class="upload-panel">
        <div class="upload-head">
          <span>{{ uploadBusy ? '正在上传' : '上传完成' }}</span>
          <button type="button" class="upload-close" title="关闭" @click="clearUploads">
            <v-icon size="14">mdi-close</v-icon>
          </button>
        </div>
        <div v-for="item in uploads" :key="item.id" class="upload-row">
          <div class="upload-line">
            <span class="upload-name" :title="item.error || item.name">{{ item.name }}</span>
            <span class="upload-state" :class="item.state">{{ uploadStateText(item) }}</span>
          </div>
          <v-progress-linear
            v-if="item.state === 'uploading'"
            :model-value="item.percent"
            height="3"
            color="primary"
          />
        </div>
      </div>
    </Transition>

    <UploadConflictDialog
      v-model="uploadAsk.on"
      :name="uploadAsk.name"
      @decide="answerUpload"
    />

    <PropertiesDialog
      v-model="propsAsk.on"
      :loading="propsAsk.loading"
      :error="propsAsk.error"
      :rows="propsRows"
    />

    <GotoLineDialog v-model="gotoOpen" :initial="gotoInitial" @submit="submitGotoLine" />

    <HoverDialog v-model="hoverAsk.on" :word="hoverAsk.word" :text="hoverAsk.text" />

    <div
      v-if="hoverTip.on"
      class="hover-tip"
      :style="{ left: `${hoverTip.x}px`, top: `${hoverTip.y}px` }"
    >
      <pre class="hover-tip-text mono">{{ hoverTip.text }}</pre>
    </div>

    <ContextMenu
      v-model="tabMenu.on"
      :x="tabMenu.x"
      :y="tabMenu.y"
      :items="tabMenuItems"
      @select="onTabAction"
    />

    <ContextMenu
      v-model="symMenu.on"
      :x="symMenu.x"
      :y="symMenu.y"
      :items="symMenu.items"
      @select="runEditorMenu"
    />

    <div
      v-if="diffMenu.on"
      class="sym-menu diff-menu"
      :style="{ left: `${diffMenu.x}px`, top: `${diffMenu.y}px` }"
    >
      <p class="diff-menu-title">这一块的原文</p>
      <pre class="diff-menu-text mono">{{ diffMenu.original }}</pre>
      <div class="diff-menu-actions">
        <v-btn size="small" variant="text" @click="diffMenu.on = false">关闭</v-btn>
        <v-btn
          size="small"
          color="primary"
          variant="flat"
          :loading="diffMenu.busy"
          @click="restoreHunk"
        >
          还原此块
        </v-btn>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { api } from '../../../utils/api'
import { useBrowseProps } from '../composables/useBrowseProps'
import { useBrowseUploads } from '../composables/useBrowseUploads'
import { useBrowseDiskSync } from '../composables/useBrowseDiskSync'
import { fileIcon, usePointerDrag } from '@toolx/web-shared'
import { EmptyState, SplitHandle } from '@toolx/web-shared/layouts'
import { ContextMenu } from '@toolx/web-shared/feedbacks'
import './dialogs/dialogStyles.css'
import BrowseTree from './BrowseTree.vue'
import BrowseTabBar from './BrowseTabBar.vue'
import BrowseStatusBar from './BrowseStatusBar.vue'
import BrowsePane from './BrowsePane.vue'
import NameDialog from './dialogs/NameDialog.vue'
import DeleteDialog from './dialogs/DeleteDialog.vue'
import SelectionDeleteDialog from './dialogs/SelectionDeleteDialog.vue'
import DefinitionDialog from './dialogs/DefinitionDialog.vue'
import RenameDialog from './dialogs/RenameDialog.vue'
import ProblemsDialog from './dialogs/ProblemsDialog.vue'
import OutlineDialog from './dialogs/OutlineDialog.vue'
import UploadConflictDialog from './dialogs/UploadConflictDialog.vue'
import PropertiesDialog from './dialogs/PropertiesDialog.vue'
import GotoLineDialog from './dialogs/GotoLineDialog.vue'
import HoverDialog from './dialogs/HoverDialog.vue'
import { isHeldNode } from '../lib/browseOps'
import { sharesParent, togglePath } from '../lib/browseSelection'
import { TAB_MENU } from '../lib/browseMenus'
import { editorHost, extensionHost } from '../../extensions/index.js'
import { iconResolver, themedIconSets } from '../../extensions/lib/fileIcons.js'
import { extensionServices, extensionServicesFor } from '../../extensions/lib/services.js'
import { lazyComponentOf } from '../../extensions/lib/lazyComponent.js'
import { emitEvent } from '../../extensions/lib/events.js'
import { activeFile } from '../lib/activeFile.js'
import { setActiveEditorApi } from '../../editor/lib/activeEditor.js'
import { matchesBinding } from '../../settings/lib/shortcuts'
import { useDiagnostics } from '../../editor/composables/useDiagnostics'
import { useCodeIndex } from '../../editor/composables/useCodeIndex'
import { handlerOf } from '../../editor/core/handlers/registry'
import { handlerOf as fileHandlerOf } from '../../editor/file-pane/registry'
import { useBrowseEditors } from '../composables/useBrowseEditors'
import { useBrowseNavigation } from '../composables/useBrowseNavigation'
import { useBrowseDiff } from '../composables/useBrowseDiff'
import { useBrowseSymbolMenu } from '../composables/useBrowseSymbolMenu'
import { useBrowseViewers } from '../composables/useBrowseViewers'
import { useBrowseArchiveOps } from '../composables/useBrowseArchiveOps'
import { useBrowseTabMenu } from '../composables/useBrowseTabMenu'
import { useBrowseFiles } from '../composables/useBrowseFiles'
import { tabOf, updateTab } from '../lib/browseTabs'
import { saveSession, sessionOf } from '../lib/browseSessions'
import { rememberPath } from '../lib/browseRecent'
import { toast } from '../../../utils/notice'
import { dirName } from '../../../utils/format'
import { usePreferencesStore } from '../../../stores/preferences'
import { useSettingsStore } from '../../../stores/settings'
import { useExtensionsStore } from '../../../stores/extensions'
import { useEditorSettings, useExplorerSettings, useShortcutBindings, useViewSettings } from '../../settings/composables/useSettings'
import { useSplitPane } from '@toolx/web-shared/split'

const props = defineProps({
  ws: { type: Object, required: true },
  // 文件系统的变动计数：外部有变动就加一，浏览页据此重读目录并标记已打开的文件。
  refresh: { type: Number, default: 0 },
  // 这一轮变动的路径；为空表示只知道变了，不知道是哪几处。
  changedPaths: { type: Array, default: () => [] },
})

const treeRef = ref(null)
const tabbarRef = ref(null)
// 打开过的文件各占一个页签，每个页签一个编辑器实例：草稿、视图与滚动都留在各自那份里。
// 面板换走再回来（换工作区、切到别的页签）接上次的样子：页签、阅读位置与没保存的草稿都按工作区留着。
const kept = sessionOf(props.ws.id)
// 左侧树上次展开到哪些目录；换回这个工作区时原样摊开。
const keptExpanded = kept && kept.expanded ? kept.expanded : []

// 包装成函数声明：导航历史在下面创建，回调到用户操作时才真正调用。
function recordNav(pos) {
  return navigation.record(pos)
}

function currentPos() {
  return navigation.position()
}

// 页签、编辑器实例与草稿交给组合式函数；读文件内容时顺手刷新诊断。
const {
  tabs,
  activePath,
  activeTab,
  drafts,
  editorOf,
  editorVersion,
  setEditor,
  takeDrafts,
  takeViews,
  setDirty,
  show,
  activate,
  closeTab,
  moveTab,
} = useBrowseEditors({
  kept,
  refreshDiagnostics: (path) => refreshDiagnostics(path),
  // 读完文件记下这一代已核对；组合式函数在后面创建，回调到时才用到。
  onLoaded: (path) => {
    diskSync.markSynced(path)
    refreshStatusbarNow()
  },
  // 每次跳走前记下当前位置，鼠标侧键与 Ctrl+G 跳行都靠这份历史回去。
  onNavigate: recordNav,
  position: currentPos,
})
// 空标记与按路径隔离的差异、活动状态：一个页签的更新不牵动其余页签的编辑器。
const EMPTY_MARKERS = {}
const paneCache = new Map()

function buildEditorPane(path) {
  const tab = tabOf(tabs.value, path)
  const active = path === activePath.value
  return {
    rootName: rootName.value,
    loader: loadFile,
    saver: saveFile,
    beforeSave: beforeSaveFile,
    // 视图偏好按处理器 id 记，核心不认识具体插件提供了哪些模式。
    initialMode: preferences.viewModeOf(fileHandlerOf(path, fileHandlers.value).id),
    handlers: fileHandlers.value,
    settings: editorSettings.value,
    markers: active ? markers.value : EMPTY_MARKERS,
    diff: diffCache.value[path] || null,
    active,
    canDefine,
    viewProps: editorViewProps.value,
    headAction: tab && viewerFor(tab) ? viewerLabel(tab) : '',
    setEditor,
  }
}

function editorPane(tab) {
  const path = tab.path
  let holder = paneCache.get(path)
  if (!holder) {
    holder = computed(() => buildEditorPane(path))
    paneCache.set(path, holder)
  }
  return holder.value
}

watch(
  () => tabs.value.map((tab) => tab.path).join('\u0000'),
  () => {
    const alive = new Set(tabs.value.map((tab) => tab.path))
    for (const key of [...paneCache.keys()]) {
      if (!alive.has(key)) paneCache.delete(key)
    }
  },
)
// 预览切回源码的页签；不改源码的类型一直走预览。
const sourceView = reactive(new Set())
// 状态栏的光标位置留在这一侧，代码索引那边只读它。
const caret = reactive({ line: 1, column: 1 })
// 前进后退历史：跳转都走这里；navigate 与 show 到调用时才用。
const navigation = useBrowseNavigation({
  activePath: () => activePath.value,
  caret,
  navigate: (target) =>
    show(
      { path: target.path, name: target.path.split('/').pop(), type: 'file' },
      target.line,
      { record: false, column: target.column },
    ),
})
// 鼠标侧键接面板自己的前进后退。
const onNavMouse = navigation.onMouse
// 代码索引：定义、引用、重命名、悬停、大纲与语言服务器状态。
const {
  defining,
  defAsk,
  renameAsk,
  servers,
  serversLoaded,
  outlineAsk,
  outlineRows,
  hoverAsk,
  hoverTip,
  languageLabel,
  serverReady,
  serverLabel,
  serverTitle,
  loadServers,
  onDefinition,
  canDefine,
  askLocations,
  openRename,
  previewRename,
  applyRename,
  openOutline,
  symbolIcon,
  pickSymbol,
  onHover,
  onHoverEnd,
  showHoverAtCaret,
  openHover,
  dispose: disposeCodeIndex,
} = useCodeIndex({
  wsId: () => props.ws.id,
  activePath,
  activeTab,
  editorOf,
  caret,
  openLocation: (loc, origin) => openLocation(loc, origin),
  reloadDir: (path) => treeRef.value?.reloadDir(dirName(path)),
  flash: (text) => flash(text),
  disabledServers: () => lspDisabledServers(),
  hoverProvider: ({ path, text, line, character }) =>
    editorHost.hover({ path, text, line, character }, extensions.installed),
})

// 关掉的语言插件对应的服务器：设置项在各自的插件分类里。
function lspDisabledServers() {
  return new Set(settings.disabledLanguageServers)
}

// 代码编辑器的补全与格式化适配器：拿当前工作区、当前草稿全文去问服务端。
function capabilitiesOf(path) {
  const id = handlerOf(path).server
  if (id && lspDisabledServers().has(id)) return {}
  const info = id ? servers.value.find((item) => item.id === id) : null
  return (info && info.capabilities) || {}
}

const editorViewProps = computed(() => ({
  // 插件补全与语言服务器结果合并，同名的先留插件那条。
  complete: async ({ path, text, line, character, trigger, signal }) => {
    // 超过预览上限的文件服务端本来就不做索引，不再发必然失败的全量请求。
    if (text.length > viewSettings.value.previewMax) return { items: [] }
    const items = await editorHost.completions(
      { path, text, line, character, trigger, signal },
      extensions.installed,
    )
    // 没装语言服务器时只给插件补全，不再发必然失败的请求。
    if (!capabilitiesOf(path).completion) return { items }
    try {
      const data = await api.completion(
        props.ws.id,
        path,
        text,
        line,
        character,
        trigger,
        signal ? { signal } : {},
      )
      const more = data && Array.isArray(data.items) ? data.items : []
      const seen = new Set(items.map((item) => item && item.label))
      return { items: [...items, ...more.filter((item) => item && !seen.has(item.label))] }
    } catch (err) {
      // 语言服务器临时不可用不该拖累插件补全；请求被取消时也不报错。
      return { items }
    }
  },
  // 先问插件（Prettier 有配置才接），不接再交给语言服务器。
  format: async ({ path, text }) => {
    const formatted = await editorHost.format({
      wsId: props.ws.id,
      path,
      text,
      readFile: loadFile,
      enabled: extensions.installed,
    })
    if (typeof formatted === 'string') return { text: formatted }
    if (!capabilitiesOf(path).formatting) {
      throw new Error('没有可用的格式化工具：未找到 Prettier 配置，语言服务器也不支持格式化')
    }
    const options = handlerOf(path).formatOptions?.(path) || {}
    return api.format(
      props.ws.id,
      path,
      text,
      options.tabSize ?? 4,
      options.insertSpaces ?? true,
    )
  },
  capabilities: capabilitiesOf,
  notice: (text) => flash(text),
  // 插件装饰：行样式、行尾文字与 gutter，输入停下再由编辑器来问。
  // 插件不读 text 时就不拼整份字符串，文本由 getText 懒取。
  decorate: (payload) =>
    editorHost.decorations(
      { wsId: props.ws.id, ...payload },
      extensions.installed,
    ),
}))

const gotoOpen = ref(false)
const gotoInitial = ref(1)
// 诊断：当前文件的错误与警告，行号前的圆点与问题列表都用这份。
const {
  problems,
  problemsAsk,
  problemsLoading,
  problemStats,
  markers,
  refreshDiagnostics,
  onEdit,
  onProblem,
} = useDiagnostics({
  wsId: () => props.ws.id,
  activePath,
  editorOf,
  onOpen: (loc) => openLocation(loc),
  extraDiagnostics: ({ path, text }) =>
    editorHost.diagnostics({ path, text }, extensions.installed),
  serverDisabled: (path) => {
    const id = handlerOf(path).server
    return !!(id && lspDisabledServers().has(id))
  },
})


// 打开过的文件记进本机的最近清单，快速打开空查询时先列它们；活动文件同时广播给插件。
watch(activePath, (path) => {
  if (path) rememberPath(props.ws.id, path)
  activeFile.value = path || ''
  emitEvent('editor.active', { path: path || '' })
}, { immediate: true })

// 未提交差异：行级标记与改动块菜单都在组合式函数里。
const {
  cache: diffCache,
  menu: diffMenu,
  load: loadDiff,
  openHunk: openDiffHunk,
  restore: restoreHunk,
} = useBrowseDiff({
  ws: () => props.ws,
  activePath,
  editorOf,
  flash,
  markSynced: (path) => diskSync.markSynced(path),
  refreshDiagnostics,
})

// 左侧目录树的宽度随分隔条拖动改变，双击分隔条还原。
const splitRef = ref(null)
const { size: treeWidth, resizing, start: startSplit, reset: resetSplit } = useSplitPane({
  area: splitRef,
  initial: 300,
  min: 180,
  rightMin: 320,
  persist: 'idex.browse.tree-width',
})
// 搜索：query 非空时左侧换成结果列表，模式在文件名与内容之间切换。
const preferences = usePreferencesStore()
const settings = useSettingsStore()
const extensions = useExtensionsStore()
const editorSettings = useEditorSettings()
const explorerSettings = useExplorerSettings()
const viewSettings = useViewSettings()
const shortcuts = useShortcutBindings()

// 可编辑文件类型由插件贡献：Markdown 的源码/视图/双栏不在核心，插件没装就只剩源码。
const warnedHandlerConflicts = new Set()
function warnHandlerConflicts(items) {
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const left = items[i]
      const right = items[j]
      const shared = (left.value.extensions || [])
        .filter((ext) => (right.value.extensions || []).includes(ext))
      if (!shared.length) continue
      const key = [left.extension.id, right.extension.id, shared.join(',')].sort().join('|')
      if (warnedHandlerConflicts.has(key)) continue
      warnedHandlerConflicts.add(key)
      console.warn(
        `[idex] 文件处理器冲突：${left.extension.id}/${left.value.id} 与 ${right.extension.id}/${right.value.id} 都声明了 ${shared.join('、')}，按插件加载顺序取前者`,
      )
    }
  }
}
const fileHandlers = computed(() => {
  const items = extensionHost.contributions('editor.fileHandlers', extensions.installed)
  warnHandlerConflicts(items)
  return items.map(({ value }) => value)
})

// 预览器、预览地址与内容形态交给组合式函数。
const { viewerFor, viewerLabel, viewerActionsOf, paneMode, viewerPane, heldPane } = useBrowseViewers({
  wsId: () => props.ws.id,
  extensions,
  settings,
  sourceView,
  previewMax: () => viewSettings.value.previewMax,
})

// 编辑区右键菜单：符号动作、编辑命令与插件贡献项合成一张表。
const { symMenu, openSymbolMenu, runEditorMenu } = useBrowseSymbolMenu({
  wsId: () => props.ws.id,
  editorOf,
  capabilitiesOf,
  extensions,
  flash,
  openRename,
  openHover,
  askLocations,
})

// 页签右键菜单与关闭动作。
const { tabMenu, openTabMenu, tabAction } = useBrowseTabMenu({
  wsRoot: () => props.ws.root,
  tabs,
  closeTab,
  flash,
  symMenu,
})

// 文件类型自己的动作（导出之类）加在页签右键菜单末尾，平铺，不套子菜单。
// 预览器也能带文档级动作：同一文件既没处理器接管、又有预览器时，动作来自预览器。
const fileActions = computed(() => {
  if (!tabMenu.path) return []
  const actions = [...(fileHandlerOf(tabMenu.path, fileHandlers.value).actions || [])]
  for (const action of viewerActionsOf(tabMenu.path)) {
    if (!actions.some((item) => item.id === action.id)) actions.push(action)
  }
  return actions
})
const tabMenuItems = computed(() => [
  ...TAB_MENU,
  ...(fileActions.value.length
    ? [
      { sep: true },
      ...fileActions.value.map((action) => ({
        action: `file-action:${action.id}`,
        label: action.title,
        icon: action.icon,
      })),
    ]
    : []),
])

async function onTabAction(action) {
  if (!action.startsWith('file-action:')) {
    await tabAction(action)
    return
  }
  const target = fileActions.value.find((item) => item.id === action.slice('file-action:'.length))
  const path = tabMenu.path
  if (!target || !path) return
  const editor = editorOf(path)
  let text
  // 二进制预览的导出只认路径；把整份文件当文本读一遍既慢又可能读坏。
  if (target.needsText !== false) {
    text = editor && editor.path ? editor.text : undefined
    // 预览器、过大文件占位或还没读内容的页签没有可用草稿，现读一份再交给动作。
    if (text === undefined) {
      try {
        text = (await api.file(props.ws.id, path)).text || ''
      } catch (err) {
        toast(err.message, 'error')
        return
      }
    }
  }
  try {
    await target.run({
      text,
      path,
      wsId: props.ws.id,
      editor: {
        settings: editorSettings.value,
        markers: markers.value,
        viewProps: editorViewProps.value,
        canDefine,
      },
    })
  } catch (err) {
    toast(err && err.message ? err.message : '文件动作出错', 'error')
  }
}
const searching = ref(false)

const rootName = computed(
  () => String(props.ws.root || '').replace(/\/+$/, '').split('/').pop() || '/',
)
onBeforeUnmount(() => {
  cancelTabDrag()
})

function tabIcon(tab) {
  return treeIcon.value(tab.name)
}

// 切换页签时左侧树跟着走：展开到所在目录，把这一行滚进视野；搜索时树是藏着的，等退出搜索再定位。
async function locate(path) {
  if (!path) return
  await nextTick()
  const rows = tabbarRef.value?.rootEl?.querySelectorAll('[data-path]')
  for (const el of rows || []) {
    if (el.dataset.path !== path) continue
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    break
  }
  if (!explorerSettings.value.autoReveal) return
  if (searching.value) return
  await treeRef.value?.reveal(dirName(path))
  if (activePath.value !== path) return
  await nextTick()
  if (!treeRef.value?.scrollTo(path)) {
    await nextTick()
    treeRef.value?.scrollTo(path)
  }
}

// 一键收起左树：只合上当前展开的目录，根那层留着，读过的目录还在缓存里。
// 文件的取数与落盘留在这一侧，编辑器只认路径和文本。
const loadFile = (path) => api.file(props.ws.id, path)
const statFile = (path) => api.stat(props.ws.id, path)
// 落盘走这里：保存前给插件一次改写机会，保存后通知插件。
const saveFile = async (path, text) => {
  const saved = await api.save(props.ws.id, path, text)
  editorHost.afterSave({ wsId: props.ws.id, path, text }, extensions.installed)
  return saved
}
const beforeSaveFile = (path, text) =>
  editorHost.beforeSave({ wsId: props.ws.id, path, text, readFile: loadFile }, extensions.installed)

const held = computed(() =>
  isHeldNode(activeTab.value, viewSettings.value.previewMax) ? activeTab.value : null,
)
// 「过大文件」占位上的下载按钮取原文件地址。
const downloadOf = (node) => api.downloadUrl(props.ws.id, node.path)

// 多选：Ctrl/Cmd 点行加入或移出；多选时右键换成压缩、下载、删除这一套菜单。
const selectedPaths = ref([])
const sameParent = computed(() => sharesParent(selectedPaths.value))
const selectionMenu = computed(() => [
  {
    action: 'selection-compress',
    label: '压缩为 zip',
    icon: 'mdi-zip-box-outline',
    disabled: !sameParent.value,
  },
  // 下载不受同目录限制：跨目录时按工作区相对路径打进一个包。
  { action: 'selection-download', label: '下载', icon: 'mdi-download' },
  { action: 'selection-copy', label: '复制相对路径', icon: 'mdi-content-copy' },
  { sep: true },
  { action: 'selection-delete', label: '删除', icon: 'mdi-trash-can-outline', danger: true },
])

// 插件往资源管理器右键菜单加的项：节点信息与当前多选一起给。
function explorerExtraMenu(node, info) {
  return editorHost.explorerMenuItems(
    {
      wsId: props.ws.id,
      path: String((node && node.path) || ''),
      name: String((node && node.name) || ''),
      isDir: !!(info && info.dir),
      selected: selectedPaths.value.slice(),
    },
    extensions.installed,
  )
}

function toggleNodeSelection(node) {
  const path = String((node && node.path) || '')
  if (!path) return
  selectedPaths.value = togglePath(selectedPaths.value, path)
}

function clearSelection() {
  if (selectedPaths.value.length) selectedPaths.value = []
}

watch(
  () => props.ws.id,
  () => clearSelection(),
)

// 视图偏好属于界面：按处理器 id 记在浏览器里，组件只给参数与事件。
function rememberViewMode(payload) {
  if (!payload || !payload.mode || !payload.path) return
  const handler = fileHandlerOf(payload.path, fileHandlers.value)
  preferences.rememberViewMode(handler.id, payload.mode)
}

function pick(node) {
  return show(node)
}

// 预览与源码之间来回切；切回预览前有没保存的草稿先问一句，切回编辑器时把内容读进来。
async function toggleSource(path) {
  const editor = editorOf(path)
  if (sourceView.has(path)) {
    if (editor && editor.dirty && !(await editor.confirmLeave())) return
    sourceView.delete(path)
    return
  }
  sourceView.add(path)
  await activate({ path }, { record: false })
}

// 状态栏与 IDE 快捷键：快速打开、符号大纲、跳到行。
function onCaret(position) {
  if (!position || position.path !== activePath.value) return
  caret.line = position.line
  caret.column = position.column
}

// 快捷键 ID 到处理函数的对应；绑定本身在设置里改。
const SHORTCUT_RUN = {
  save,
  gotoLine: openGotoLine,
  outline: openOutline,
  problems: () => {
    problemsAsk.on = true
  },
  hover: showHoverAtCaret,
}

function onPanelKey(event) {
  // 输入框、下拉与普通文本框里不抢键；编辑器内的 CodeMirror 快捷键仍照常处理。
  const target = event.target
  if (
    target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable="true"]') &&
    !target.closest('.cm-editor, .find-bar')
  ) {
    return
  }
  for (const [id, run] of Object.entries(SHORTCUT_RUN)) {
    if (!matchesBinding(shortcuts.value[id], event)) continue
    event.preventDefault()
    run()
    return
  }
}

function openGotoLine() {
  if (!activePath.value) return
  gotoInitial.value = caret.line || 1
  gotoOpen.value = true
}

async function submitGotoLine(line) {
  const tab = activeTab.value
  if (!tab) return
  gotoOpen.value = false
  await show(tab, line)
}

// 跳到定义处：可能是别的文件，新开一个页签并按行定位。
// 带 origin（发起跳转的符号位置）时按它记历史，回退能回到符号上，而不是碰巧停着的光标。
async function openLocation(loc, origin = null) {
  const from = origin || defAsk.origin
  defAsk.origin = null
  defAsk.on = false
  if (from) navigation.record(from)
  await show(
    { path: loc.path, name: loc.path.split('/').pop(), type: 'file' },
    (loc.line || 0) + 1,
    { record: !from }
  )
}

// 提示走全页共用的那条 snackbar，颜色沿用原来提示条的警示色。
function flash(text) {
  toast(text, 'warning')
}

function openHit(hit) {
  return show({ name: hit.name, path: hit.path, type: 'file', size: hit.size }, hit.line || 0)
}

function downloadHeld() {
  if (!held.value) return
  const link = document.createElement('a')
  link.href = downloadOf(held.value)
  link.download = held.value.name
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

watch(activePath, (path) => {
  caret.line = 1
  caret.column = 1
  problems.value = []
  refreshDiagnostics(path)
  locate(path)
  scheduleStatusbar(0)
  // 换到一个在外部被改过的页签：只打标记，点它才换内容。
  diskSync.markActiveStale()
})

watch(
  () => explorerSettings.value.autoReveal,
  (on) => {
    if (on) locate(activePath.value)
  },
)

// 其他页签要打开某个文件的某一行：消费一次，打开后清掉。
let pendingSeq = 0
watch(
  () => preferences.pendingOpen,
  async (target) => {
    if (!target || !target.path || target.seq === pendingSeq) return
    pendingSeq = target.seq
    preferences.pendingOpen = null
    const name = String(target.path).split('/').pop()
    await show({ name, path: target.path, type: 'file' }, Number(target.line) || 0)
  },
  { immediate: true },
)
watch(searching, (on) => {
  if (on) clearSelection()
  if (!on) {
    // 搜索期间攒下的外部变化，退出搜索时把目录树补读一遍。
    diskSync.flushSearchStale()
    locate(activePath.value)
  }
})

// 新建、改名、拖动移动与删除交给组合式函数：目录树只报动作，页签跟着路径走。
const {
  nameAsk,
  delAsk,
  nameTitle,
  nameLabel,
  onTreeAction: onBrowseAction,
  moveNode,
  submitName,
  submitDelete,
  deleteMany,
} = useBrowseFiles({
  wsId: () => props.ws.id,
  tabs,
  activePath,
  drafts,
  editorOf,
  show,
  reveal: (dir) => treeRef.value?.reveal(dir),
  reload: (dir) => treeRef.value?.reloadDir(dir),
})

// 压缩、解压与多选的删除、下载、复制都走组合式函数，目录树只报动作。
const {
  selDel,
  submitSelectionDelete,
  compressDir,
  extractArchive,
  compressSelection,
  downloadSelection,
  copySelection,
} = useBrowseArchiveOps({
  wsId: () => props.ws.id,
  selectedPaths,
  clearSelection,
  treeRef,
  flash,
  deleteMany,
})

// 名字对话框只负责输入；写回 ask 之后仍走组合函数里的校验与提交。
function onNameSubmit(value) {
  nameAsk.value = value
  submitName()
}

// 目录树右键：上传与属性留在本组件，其余动作照旧交给组合式函数。
function onTreeAction(payload) {
  if (payload.action === 'refresh') {
    // 目录连同下面展开过的层一起重读，文件只重读所在的那层。
    const node = payload.node
    if (!node) return
    if (node.type === 'dir') treeRef.value?.reloadSubtree(node.path)
    else treeRef.value?.reloadDir(dirName(node.path))
    return
  }
  if (payload.action === 'move') {
    moveNode(payload.node, payload.dir).catch((err) => {
      flash(err && err.message ? err.message : '移动失败')
    })
    return
  }
  if (payload.action === 'upload') {
    pickUpload(payload.node && payload.node.path)
    return
  }
  if (payload.action === 'compress') {
    compressDir(payload.node)
    return
  }
  if (payload.action === 'extract') {
    extractArchive(payload.node)
    return
  }
  if (payload.action === 'selection-compress') {
    compressSelection()
    return
  }
  if (payload.action === 'selection-download') {
    downloadSelection()
    return
  }
  if (payload.action === 'selection-copy') {
    copySelection()
    return
  }
  if (payload.action === 'selection-delete') {
    Object.assign(selDel, { on: true, error: '', busy: false })
    return
  }
  if (payload.action === 'props') {
    openProps(payload.node ? payload.node.path : '')
    return
  }
  return onBrowseAction(payload)
}

// 属性：文件或目录的基础信息，只有看的份，不改磁盘上的东西。
const { propsAsk, propsRows, openProps } = useBrowseProps({
  wsId: () => props.ws.id,
})

function save() {
  editorOf(activePath.value)?.save()
}

// 保存成功后刷新：页签与目录树里记着的那一份要跟上。
function onSaved({ path, data }) {
  // 保存期间可能已经切到别的页签，那边的内容不能被这份草稿盖掉。
  if (tabOf(tabs.value, path)) tabs.value = updateTab(tabs.value, path, { size: data.size })
  treeRef.value?.reloadDir(dirName(path))
  refreshDiagnostics(path)
  loadDiff(path)
  emitEvent('file.saved', { path, size: data.size })
}

// 图标主题在设置里选；只把选中那套交给解析器。
const treeIcon = computed(() =>
  iconResolver(
    themedIconSets(
      extensionHost.contributions('ui.fileIcons', extensions.installed),
      settings.get('ui.icon_theme'),
    ),
    fileIcon,
  ),
)


// 外部变化的重读：事件合并、只重读展开的层、打开的文件只打标记，细节在同名组合式函数里。
const diskSync = useBrowseDiskSync({
  refresh: () => props.refresh,
  changedPaths: () => props.changedPaths,
  tabs,
  activeTab,
  editorOf,
  loadFile,
  statFile,
  refreshDiagnostics,
  activate,
  searching,
  treeRef,
})
const { activateTab } = diskSync

// 页签拖拽：指针按住挪出一点开始拖，落点按页签位置算，松手后移动页签。
const tabDrag = reactive({ active: false, path: '', drop: -1 })
const {
  onPointerDown: startTabDrag,
  consumeClick: consumeTabClick,
  cancel: cancelTabDrag,
} = usePointerDrag({
  threshold: 4,
  bodyClass: 'browse-tab-dragging',
  onStart(tab, event) {
    tabDrag.active = true
    tabDrag.path = tab.path
    tabDrag.drop = tabs.value.findIndex((item) => item.path === tab.path)
    updateTabDrop(event.clientX)
  },
  onMove(tab, event) {
    updateTabDrop(event.clientX)
  },
  onDrop(tab) {
    const from = tabDrag.path || tab.path
    const drop = tabDrag.drop
    resetTabDrag()
    const index = tabs.value.findIndex((item) => item.path === from)
    if (index < 0 || drop < 0) return
    const target = drop > index ? drop - 1 : drop
    if (target !== index) moveTab(from, target)
  },
  onCancel() {
    resetTabDrag()
  },
})

function resetTabDrag() {
  tabDrag.active = false
  tabDrag.path = ''
  tabDrag.drop = -1
}

function updateTabDrop(x) {
  const root = tabbarRef.value?.rootEl || null
  const nodes = root ? [...root.querySelectorAll('.tab')] : []
  let drop = nodes.length
  for (const [index, node] of nodes.entries()) {
    const rect = node.getBoundingClientRect()
    if (x < rect.left + rect.width / 2) {
      drop = index
      break
    }
  }
  tabDrag.drop = drop
}

function onTabPointerDown(tab, event) {
  if (event.target?.closest?.('.tab-close')) return
  startTabDrag(tab, event)
}

function onTabClick(tab) {
  if (consumeTabClick()) return
  activateTab(tab)
}

// 上传：选文件或拖进来，逐个传，各自显示进度；同名文件逐个问要不要覆盖。
// 拖进来的目录会一层层摊开整份传，落点目录由拖到的那一行决定。
const {
  uploadInput,
  uploads,
  uploadBusy,
  dragOn,
  dropDir,
  uploadAsk,
  pickUpload,
  onUploadPicked,
  onDragOver,
  onDragLeave,
  onDropFiles,
  uploadStateText,
  clearUploads,
  answerUpload,
} = useBrowseUploads({
  wsId: () => props.ws.id,
  activeDir: () => (activeTab.value && activeTab.value.path ? dirName(activeTab.value.path) : ''),
  notice: (text) => flash(text),
  reload: async (dir) => {
    await treeRef.value?.reloadDir(dir)
    await treeRef.value?.reveal(dir)
  },
})

// 回来时把树摊回原来的层次，读出停着的那一个页签，草稿跟着放回去；其余页签等点开再读。
// 浏览页给插件的常用能力：发提示、按行打开文件。

// 状态栏上的插件条目，点一下执行自己的命令。文案可以是函数，跟着当前文件变。
const statusbarEntries = computed(() =>
  extensionHost
    .contributions('statusbar.items', extensions.installed)
    .filter(({ value }) => value && value.id && (value.text || value.title || value.component)),
)

// 状态栏读的正文按停顿刷新，不让每个按键都触发整块面板与插件状态项重算。
const statusbarText = ref('')
const statusbarTick = ref(0)
let statusbarTimer = 0

function currentEditorText() {
  const path = activePath.value
  if (!path) return ''
  const editor = editorOf(path)
  return editor && editor.path ? editor.text : ''
}

function refreshStatusbarNow() {
  clearTimeout(statusbarTimer)
  statusbarTimer = 0
  statusbarText.value = currentEditorText()
  statusbarTick.value += 1
}

function scheduleStatusbar(delay = 250) {
  clearTimeout(statusbarTimer)
  statusbarTimer = setTimeout(refreshStatusbarNow, delay)
}

function onEditorEdit(payload) {
  onEdit(payload)
  scheduleStatusbar(250)
}

function statusbarContext(extensionId, text = currentEditorText()) {
  const entry = statusbarEntries.value.find(({ extension }) => extension.id === extensionId)
  const editor = activePath.value ? editorOf(activePath.value) : null
  return {
    wsId: props.ws.id,
    path: activePath.value,
    text,
    // 磁盘上的换行风格：编辑器草稿里已经统一成 \n。
    newline: editor && editor.newline ? editor.newline : '',
    settings: entry ? extensionHost.settingsOf(entry.extension) : { get: () => undefined },
    services: extensionId ? extensionServicesFor(extensionId) : extensionServices(),
  }
}

const statusbarItems = computed(() => {
  statusbarTick.value
  return statusbarEntries.value
    .map(({ extension, value }) => {
      const ctx = statusbarContext(extension.id, statusbarText.value)
      try {
        const text = typeof value.text === 'function' ? value.text(ctx) : value.text
        const title = typeof value.title === 'function' ? value.title(ctx) : value.title
        // 插件给了组件就整块交给它画；没给才用 text / icon 的通用样子。
        const component = value.component ? lazyComponentOf(value.component.load) : null
        if (!text && !title && !component) return null
        return {
          ...value,
          extension: extension.id,
          text: String(text || ''),
          title: String(title || ''),
          component,
          props: component ? value.component.props || {} : {},
        }
      } catch (err) {
        console.warn(`[idex] 插件 ${extension.id} 的状态栏条目 ${value.id} 出错`, err)
        return null
      }
    })
    .filter(Boolean)
})

watch(editorVersion, () => scheduleStatusbar(0))
// 插件编辑器（如 Markdown）的改动不经过 CodeMirror 的 edit 事件，按文档版本刷新状态栏。
watch(
  () => {
    editorVersion.value
    const path = activePath.value
    const editor = path ? editorOf(path) : null
    return editor && editor.path ? editor.revision : 0
  },
  () => scheduleStatusbar(250),
)

function runStatusbarItem(item) {
  try {
    item.run(statusbarContext(item.extension || ''))
  } catch (err) {
    toast(err && err.message ? err.message : '插件命令出错', 'error')
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onPanelKey)
  window.addEventListener('mousedown', onNavMouse, true)
  window.addEventListener('mouseup', onNavMouse, true)
  window.addEventListener('auxclick', onNavMouse, true)
  window.addEventListener('pagehide', rememberSession)
  // 插件经 services.editor 读写当前编辑器时走这里。
  setActiveEditorApi({
    selection: () => {
      const editor = activePath.value ? editorOf(activePath.value) : null
      return editor && typeof editor.selection === 'function' ? editor.selection() : null
    },
    applyEdit: (range, text) => {
      const editor = activePath.value ? editorOf(activePath.value) : null
      if (!editor || typeof editor.applyEdit !== 'function') throw new Error('当前没有打开的编辑器')
      return editor.applyEdit(range, text)
    },
  })
  loadServers()
  if (keptExpanded.length) treeRef.value?.restoreExpanded(keptExpanded)
  const tab = tabOf(tabs.value, activePath.value) || tabs.value[0] || null
  if (!tab) return
  if (tab.path !== activePath.value) activePath.value = tab.path
  // 回到这个工作区不是一次跳转，别把开局位置记进历史。
  await show(tab, 0, { record: false })
  locate(activePath.value)
})

// 换走或刷新之前把页签、草稿、各文件视图位置与树的展开层次收进这个工作区的 session，下次回来接着用。
function rememberSession() {
  takeDrafts()
  const views = takeViews()
  saveSession(props.ws.id, {
    tabs: tabs.value.map((tab) => ({ ...tab, dirty: drafts.has(tab.path) })),
    active: activePath.value,
    drafts,
    views,
    expanded: treeRef.value ? treeRef.value.expandedKeys() : keptExpanded,
  })
}

onBeforeUnmount(() => {
  clearTimeout(statusbarTimer)
  rememberSession()
  setActiveEditorApi(null)
  window.removeEventListener('keydown', onPanelKey)
  window.removeEventListener('mousedown', onNavMouse, true)
  window.removeEventListener('mouseup', onNavMouse, true)
  window.removeEventListener('auxclick', onNavMouse, true)
  window.removeEventListener('pagehide', rememberSession)
  disposeCodeIndex()
})
</script>

<style scoped>
.panel {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}
.panel :deep(.row.drop-target) {
  outline: 2px dashed rgb(var(--v-theme-primary));
  outline-offset: -2px;
  border-radius: 4px;
  background: rgba(var(--v-theme-primary), 0.08);
}
.upload-input {
  display: none;
}
.upload-pop-enter-active,
.upload-pop-leave-active {
  transition: opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.upload-pop-enter-from,
.upload-pop-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
.upload-panel {
  position: absolute;
  right: 16px;
  bottom: 32px;
  z-index: 20;
  width: 280px;
  max-height: 240px;
  overflow-y: auto;
  padding: 8px 8px;
  border-radius: 10px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}
.upload-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
  font-size: 0.8rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.upload-close {
  display: flex;
  padding: 2px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  cursor: pointer;
}
.upload-row + .upload-row {
  margin-top: 4px;
}
.upload-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
}
.upload-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.upload-state {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-on-surface-variant));
}
.upload-state.done {
  color: rgb(var(--v-theme-ready));
}
.upload-state.failed {
  color: rgb(var(--v-theme-error));
}
.busy {
  flex: 0 0 auto;
  margin-right: 4px;
}
.hover-tip {
  position: fixed;
  z-index: 3000;
  max-width: 440px;
  max-height: 260px;
  overflow: hidden;
  padding: 8px 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.24);
  pointer-events: none;
}
.hover-tip-text {
  margin: 0;
  max-height: 244px;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 0.76rem;
}
.sym-menu {
  position: fixed;
  z-index: 3000;
  min-width: 196px;
  padding: 4px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 8px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.24);
}
.diff-menu {
  width: 320px;
  padding: 8px;
}
.diff-menu-title {
  margin: 0 0 4px;
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface-variant));
}
.diff-menu-text {
  max-height: 180px;
  margin: 0;
  overflow: auto;
  white-space: pre;
  font-size: 12px;
  line-height: 1.5;
}
.diff-menu-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}
.body {
  flex: 1 1 auto;
  display: flex;
  min-height: 0;
}
.body.resizing {
  cursor: col-resize;
  user-select: none;
}
.main {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.panes {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
}
.hint {
  margin: 16px;
  font-size: 0.84rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.hint.bad {
  color: rgb(var(--v-theme-error));
}

</style>
