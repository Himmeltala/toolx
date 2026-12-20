<!--
 * @Author: Himmeltala
 * @Date: 2026-11-24 00:56:55
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-14 00:00:00
 * @FilePath: \idex\web\src\App.vue
 * @Description: idex 网页入口：工作区列表、页签面板、顶栏指标与主题设置。
-->

<template>
  <v-app>
    <v-app-bar density="comfortable" flat border="b" class="app-bar">
      <v-app-bar-nav-icon
        :title="sideOpen ? '收起左侧列表' : '展开左侧列表'"
        @click="sideOpen = !sideOpen"
      />
      <v-app-bar-title>
        <span class="brand">idex</span>
      </v-app-bar-title>
      <v-spacer />
      <RecentWorkspaces
        v-if="header.recent"
        :workspaces="state.workspaces"
        :ids="recent"
        :current="currentId || ''"
        @select="select"
        @drop="dropRecent"
        @clear="clearRecent"
      />
      <component
        :is="item.component"
        v-for="item in headerItems"
        :key="item.key"
        :services="item.services"
        :settings="item.settings"
      />
      <StartingServices
        v-if="header.services"
        :workspaces="state.workspaces"
        @open="openService"
      />
      <Metrics
        v-if="showMetrics"
        :dark="dark"
        :metrics="metrics"
        :visible="header.metrics"
        class="ml-5"
      />
      <v-btn
        v-if="header.theme"
        :icon="dark ? 'mdi-weather-sunny' : 'mdi-weather-night'"
        variant="text"
        title="切换深浅色"
        @click="toggleTheme"
      />
    </v-app-bar>

    <ToastHost v-model="snack.on" :text="snack.text" :color="snack.color" />
    <SettingsDialog v-model="settingsOpen" />
    <CommandPalette v-model="commandOpen" :ws-id="currentId || ''" />
    <QuickOpen v-model="quickOpen" :ws-id="currentId || ''" />

    <v-main class="fill-height">
      <div ref="shellRef" class="shell">
        <div
          class="side-slot"
          :style="{ width: sideOpen ? `${sideWidth}px` : '0px' }"
        />
        <div class="side-layer" :class="{ folded: !sideOpen }" :style="{ width: `${sideWidth}px` }">
          <aside class="side">
            <WorkspaceList
              :workspaces="state.workspaces"
              :groups="state.groups"
              :current="currentId"
              :dirs="api.dirs"
              :save-alias="api.setAlias"
              :texts="wsTexts"
              :scan="true"
              storage-key="idex-ws-collapsed"
              @select="select"
              @add="addWorkspace"
              @scan="scanWorkspaces"
              @remove="removeWorkspace"
              @remove-many="removeWorkspaces"
              @changed="refresh"
              @groups-change="setGroups"
              @notice="toast($event.text, $event.color)"
            >
              <template #title-extra="{ ws }">
                <v-icon size="14" class="vcs" :title="capabilitiesOf(ws.vcs).workspaceLabel">
                  {{ capabilitiesOf(ws.vcs).icon }}
                </v-icon>
              </template>
            </WorkspaceList>
          </aside>
        </div>
        <SplitHandle
          v-show="sideOpen"
          axis="x"
          :active="resizing"
          @start="startSplit"
          @reset="resetSplit"
        />
        <main class="content">
          <div v-if="current" class="panelwrap">
            <WorkspacePanel :key="current.id" :ws="current" :focus="focus" />
          </div>
          <EmptyState
            v-else
            icon="mdi-source-branch"
            title="先加一个工作副本"
            hint="选一个 SVN 工作副本、Git 仓库或普通目录，加了之后这里列出它的未提交变更、最近的提交日志，也能拉取、推送、切换分支、更新、提交，以及在资源管理器里看代码；普通目录只有资源管理器；右键列表空白处即可添加。"
          />
        </main>
      </div>
      <DockShell :ws-id="currentId || ''" :ws="current">
        <template #panel-bar="{ view }">
          <TerminalGroups
            v-if="view?.id === 'terminal'"
            :workspaces="state.workspaces"
            :current="currentId || ''"
          />
        </template>
        <template #actions>
          <DockItem icon="mdi-cog-outline" label="设置" @click="settingsOpen = true" />
        </template>
      </DockShell>
    </v-main>
  </v-app>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import WorkspacePanel from './features/workspaces/components/WorkspacePanel.vue'
import StartingServices from './features/workspaces/components/StartingServices.vue'
import RecentWorkspaces from './features/workspaces/components/RecentWorkspaces.vue'
import { pruneRecent, pushRecent } from './features/workspaces/lib/recent'
import SettingsDialog from './features/settings/components/SettingsDialog.vue'
import DockItem from './features/dock/components/DockItem.vue'
import DockShell from './features/dock/components/DockShell.vue'
import TerminalGroups from './features/terminal/components/TerminalGroups.vue'
import { useThemeToggle } from '@toolx/web-shared/theme'
import { EmptyState } from '@toolx/web-shared/layouts'
import { ToastHost } from '@toolx/web-shared/feedbacks'
import { SplitHandle } from '@toolx/web-shared/layouts'
import { applyAnimation, WorkspaceList } from '@toolx/web-shared'
import { useSplitPane } from '@toolx/web-shared/split'
import { Metrics } from '@toolx/web-shared/metrics'
import { api, metricsEventsUrl, stateEventsUrl } from './utils/api'
import { capabilitiesOf } from './utils/vcs'
import { snack, toast } from './utils/notice'
import { usePreferencesStore } from './stores/preferences'
import { useSettingsStore } from './stores/settings'
import { useAppTheme } from './features/theme/composables/useAppTheme'
import {
  useAnimationSettings,
  useEditorSettings,
  useHeaderSettings,
  useShortcutBindings,
} from './features/settings/composables/useSettings'
import { applyEditorFont } from './features/editor/core/fonts'
import { useTerminalsStore } from './stores/terminals'
import { useDockStore } from './stores/dock'
import { useExtensionsStore } from './stores/extensions'
import { extensionHost } from './features/extensions/index.js'
import { extensionServicesFor } from './features/extensions/lib/services.js'
import { lazyComponentOf } from './features/extensions/lib/lazyComponent.js'
import { setExtensionWorkspace } from './features/extensions/lib/scope.js'
import { emitEvent } from './features/extensions/lib/events.js'
import CommandPalette from './features/extensions/components/CommandPalette.vue'
import QuickOpen from './features/browse/components/QuickOpen.vue'
import { rememberTheme } from './plugins/vuetify'
import { useGlobalKeys } from './composables/useGlobalKeys'
import { useExtensionHost } from './composables/useExtensionHost'

const VIEW_KEY = 'idex-ws'
const wsTexts = {
  headTitle: '工作副本',
  empty: '还没有添加过工作副本',
  forgetTitle: '移出列表',
  addTitle: '添加工作副本',
  addLabel: '工作副本目录',
  addPlaceholder: '输入目录路径，如 ~/project 或 ~/.config/tool',
  scan: '扫描此目录',
  removeTitle: '移出列表',
  removeText: '只是不在这里显示，工作副本本身不动，也不会跑任何修改版本库或工作副本的命令。',
}

const { dark, toggle: toggleTheme } = useThemeToggle({ rememberTheme })
const state = reactive({ workspaces: [], groups: [] })
const currentId = useLocalStorage(VIEW_KEY, '', { writeDefaults: false })
// 最近打开的工作区只存 id，按打开顺序排在顶栏菜单里；名称与路径每次从登记表取。
const recent = useLocalStorage('idex-ws-recent', [], { writeDefaults: false })
const settingsOpen = ref(false)
// 顶栏点正在启动的服务时记下目标，右侧页签据此滚动并高亮那一行。
const focus = ref(null)

// 左侧工作副本列表的宽度随分隔条拖动改变，双击分隔条还原；记在本地下次打开接着用。
const shellRef = ref(null)
// 左侧列表是否展开；用头部按钮收起，收起后正文占满。状态记在浏览器里，下次打开接着用。
const sideOpen = useLocalStorage('idex.side-open', true)
const { size: sideWidth, resizing, start: startSplit, reset: resetSplit } = useSplitPane({
  area: shellRef,
  initial: 268,
  min: 200,
  rightMin: 420,
  persist: 'idex.shell.side-width',
})

// 头部性能指标：CPU、内存、磁盘与网速，单独一条推送。
const metrics = ref(null)
let source = null
let metricsSource = null

function select(id) {
  currentId.value = id || ''
}

const preferences = usePreferencesStore()
const settings = useSettingsStore()
// 插件读设置的唯一入口：设置仓库就绪后接上，插件开关和贡献点都按这里取值。
extensionHost.setSettingsProvider((extension) => settings.settingsFor(extension.id))
const terminals = useTerminalsStore()
const dock = useDockStore()
const extensions = useExtensionsStore()
useAppTheme()
// 顶栏插件图标：按 order 排在最近工作区旁边，组件拿插件自己的 services 与设置入口。
const headerItems = computed(() =>
  extensionHost
    .contributions('header.items', extensions.installed)
    .filter(({ value }) => value && typeof value.id === 'string' && typeof value.load === 'function')
    .map(({ extension, value }) => ({
      key: `${extension.id}.${value.id}`,
      order: Number.isFinite(Number(value.order)) ? Number(value.order) : 0,
      component: lazyComponentOf(value.load),
      services: extensionServicesFor(extension.id),
      settings: settings.settingsFor(extension.id),
    }))
    .filter((item) => item.component)
    .sort((left, right) => left.order - right.order || left.key.localeCompare(right.key)),
)
const commandOpen = ref(false)
// 快速打开是全局的：任何页签下按 Ctrl+P 都能打开，选完文件再切到资源管理器。
const quickOpen = ref(false)
// 插件能力全局注册一次：换页签、关掉资源管理器后，Dock 视图与插件命令照样能用。
const current = computed(() => state.workspaces.find((w) => w.id === currentId.value) || null)

useExtensionHost({
  preferences,
  settings,
  settingsOpen,
  commandOpen,
  currentId,
  current,
  state,
  terminals,
  dock,
  extensions,
  toggleTheme,
})

// 插件启用即启动，卸载即清理。
watch(
  () => extensions.installed,
  (ids) => {
    extensionHost.setEnabled(ids)
    // 后端同一套插件也跟着装/卸；没开放写权限时忽略同步失败。
    api.setExtensionsEnabled(ids).catch(() => {})
  },
  { deep: true, immediate: true },
)
// 插件设置整份同步给后端：普通插件拿到自己的配置，语言服务器认约定键。
function syncExtensionSettings() {
  api.setExtensionSettings(settings.backendSettings).catch(() => {})
}
watch(() => JSON.stringify(settings.backendSettings), syncExtensionSettings, { immediate: true })
// 工作区作用域的插件设置跟随当前工作区；切换时广播给插件。
watch(
  currentId,
  (id) => {
    setExtensionWorkspace(id)
    emitEvent('workspace.changed', id ? { id } : { id: '' })
  },
  { immediate: true },
)
const shortcuts = useShortcutBindings()
const header = useHeaderSettings()
const editorSettings = useEditorSettings()
const animationSettings = useAnimationSettings()

// 全局快捷键：面板、终端与插件命令都挂到 window 上，随应用一起装卸。
useGlobalKeys({ shortcuts, extensions, commandOpen, quickOpen, currentId, dock, terminals })

// 五个指标一个都不显示时整块隐藏，右上角不留空白。
const showMetrics = computed(() => Object.values(header.value.metrics).some(Boolean))

// 当前工作区一变就记进最近列表；启动时上次选中的那个也补进来。
watch(
  currentId,
  (id) => {
    if (id) recent.value = pushRecent(recent.value, id)
  },
  { immediate: true }
)

// 从最近列表里去掉一个：工作区仍在左侧登记表里，下次打开还会再加回来。
function dropRecent(id) {
  recent.value = recent.value.filter((item) => item !== id)
}

function clearRecent() {
  recent.value = []
}

// 服务端设置的副作用只在这里落一次：动画变量与编辑器字体写根节点。
watch(animationSettings, (value) => applyAnimation(value), { deep: true, immediate: true })
watch(() => editorSettings.value.font, (font) => applyEditorFont(font), { deep: true, immediate: true })
// 代码地图底色透明度：0–100 的百分比换成 CSS alpha，主题切换时底色跟着 surface 走。
watch(
  () => editorSettings.value.minimapOpacity,
  (percent) => {
    const alpha = Math.max(0, Math.min(100, Number(percent) || 0)) / 100
    document.documentElement.style.setProperty('--idex-minimap-alpha', String(alpha))
  },
  { immediate: true },
)

// 顶栏点一条正在启动的服务：切到它的工作区与 Node / JVM 页签。
function openService(item) {
  if (!item || !item.wsId) return
  select(item.wsId)
  preferences.activeTab = item.kind
  focus.value = { kind: item.kind, svcId: item.svcId, seq: Date.now() }
}

// 分组结构先照着页面的改法摆上，存失败再退回服务端那一份。
async function setGroups(nodes) {
  const before = state.groups
  state.groups = nodes
  try {
    const data = await api.saveGroups(nodes)
    if (data && data.groups) state.groups = data.groups
  } catch (err) {
    state.groups = before
    toast(`保存分组失败：${err.message}`, 'error')
  }
}

function applyState(data) {
  state.workspaces = data.workspaces || []
  state.groups = data.groups || []
  // 登记表里已经没有的工作区，从最近列表里一并清掉，菜单里不留死项。
  const kept = pruneRecent(recent.value, state.workspaces.map((w) => w.id))
  if (kept.length !== recent.value.length) recent.value = kept
  // 工作区被移出后，它名下的终端组也跟着收掉，别把 Dock 留在一个不存在的组上。
  for (const found of Object.values(terminals.groups)) {
    if (!state.workspaces.some((w) => w.id === found.wsId)) terminals.disposeGroup(found.id)
  }
  const viewWs = terminals.wsOf(terminals.viewGroupId)
  if (terminals.viewGroupId && (!viewWs || !state.workspaces.some((w) => w.id === viewWs))) {
    terminals.setView('')
  }
  // 刷新后一次性接回所有工作区的终端会话，Dock 分组不会只剩当前这一组。
  terminals.restoreAll(state.workspaces).catch(() => {})
  // 没选中或选中的已经移出时，落到第一个；列表空着就清空选中。
  if (!currentId.value && state.workspaces.length) select(state.workspaces[0].id)
  else if (currentId.value && !current.value) select('')
  // 列表刚载入时路径才齐，补一次带 root 的事件。
  const ws = current.value
  emitEvent('workspace.changed', ws ? { id: ws.id, root: ws.root, vcs: ws.vcs } : { id: '' })
}

async function refresh() {
  try {
    applyState(await api.state())
  } catch (err) {
    // 取不到就先留着现有列表，下一次推送再补。
  }
}

// 登记表一变就推过来，页面不用再定时来取。
function connectState() {
  source = new EventSource(stateEventsUrl())
  // 后端重启后内存里的插件设置没了，连上就再推一份。
  source.addEventListener('open', syncExtensionSettings)
  source.addEventListener('state', (ev) => {
    try {
      applyState(JSON.parse(ev.data))
    } catch (err) {
      // 单条坏了跳过，下一次推送再补。
    }
  })
}

function connectMetrics() {
  metricsSource = new EventSource(metricsEventsUrl())
  metricsSource.addEventListener('metrics', (ev) => {
    try {
      metrics.value = JSON.parse(ev.data)
    } catch (err) {
      // 单条坏了跳过，下一份再补。
    }
  })
}

async function addWorkspace(root) {
  const path = root || ''
  try {
    const data = await api.addWorkspace(path)
    await refresh()
    if (data.workspace) select(data.workspace.id)
    toast('已添加', 'primary')
  } catch (err) {
    toast(`添加失败：${err.message}`, 'error')
  }
}

async function scanWorkspaces(root) {
  const path = root || ''
  if (!path) return
  try {
    const data = await api.scanWorkspaces(path)
    await refresh()
    const added = data && data.added ? data.added : 0
    const existing = data && data.existing ? data.existing : 0
    if (added) {
      toast(`扫描完成：新增 ${added} 个工作副本，已有 ${existing} 个`, 'primary')
    } else {
      toast(existing ? `没有新的工作副本，已有 ${existing} 个` : '这个目录下没有找到工作副本', 'info')
    }
  } catch (err) {
    toast(`扫描失败：${err.message}`, 'error')
  }
}

// 多选移出：逐个注销登记，全部结束后统一刷新一次列表。
async function removeWorkspaces(ids) {
  const list = Array.isArray(ids) ? ids.filter(Boolean) : []
  if (!list.length) return
  let done = 0
  for (const id of list) {
    try {
      await api.forgetWorkspace(id)
      done += 1
    } catch (err) {
      // 失败的留在列表里，最后的提示里报数量。
    }
  }
  if (list.includes(currentId.value)) select('')
  await refresh()
  const failed = list.length - done
  toast(
    failed ? `已移出 ${done} 个，${failed} 个没移出` : `已移出 ${done} 个工作副本`,
    failed ? 'warning' : 'primary',
  )
}

async function removeWorkspace(id) {
  try {
    await api.forgetWorkspace(id)
    if (currentId.value === id) select('')
    toast('已移出列表')
  } catch (err) {
    toast(`移出失败：${err.message}`, 'error')
  }
  await refresh()
}

onMounted(async () => {
  connectState()
  connectMetrics()
  try {
    await settings.load()
  } catch (err) {
    // 读不到设置就按登记表默认值跑，不影响页面打开。
  }
  await refresh()
})

onBeforeUnmount(() => {
  if (source) source.close()
  if (metricsSource) metricsSource.close()
})
</script>

<style scoped>
.app-bar {
  background: rgb(var(--v-theme-surface));
}
.brand {
  font-weight: 600;
  letter-spacing: 0.02em;
}
.shell {
  position: relative;
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
}
.side-slot {
  flex: 0 0 auto;
}
.side-layer {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 2;
  transition: transform 0.18s ease, opacity 0.14s ease;
}
.side-layer.folded {
  transform: translateX(-100%);
  opacity: 0;
  pointer-events: none;
}
.side {
  width: 100%;
  height: 100%;
  min-width: 0;
  background: rgb(var(--v-theme-surface));
  overflow: hidden auto;
}
.content {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.panelwrap {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.vcs {
  flex: 0 0 auto;
  opacity: 0.65;
}
</style>
