<!--
 * @Author: Himmeltala
 * @Date: 2026-11-23 23:09:19
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-17 00:00:00
 * @FilePath: \idex\web\src\features\workspaces\components\WorkspacePanel.vue
 * @Description: 工作区右侧的页签容器：按版本库与引擎能力切换变更、日志、同步、浏览与引擎页面。
-->

<template>
  <div class="wp">
    <div class="tabsbar">
      <v-tabs
        :model-value="shownTab"
        density="compact"
        color="primary"
        @update:model-value="tab = $event"
      >
        <v-tab v-for="item in tabItems" :key="item.id" :value="item.id">
          <v-icon start size="18">{{ item.icon }}</v-icon>
          {{ item.label }}
          <v-chip v-if="item.id === 'changes' && count" class="badge" size="x-small" variant="flat" color="primary">
            {{ count }}
          </v-chip>
        </v-tab>
      </v-tabs>
    </div>

    <div class="tabbody">
      <ChangesPanel
        v-if="shownTab === 'changes'"
        :ws="ws"
        :refresh="changesKey"
        @loaded="count = $event"
      />
      <LogPanel v-else-if="shownTab === 'log'" :ws="ws" :refresh="repoKey" />
      <NodePanel v-else-if="shownTab === 'node'" :ws="ws" :focus="focus" />
      <JvmPanel v-else-if="shownTab === 'jvm'" :ws="ws" :focus="focus" />
      <BrowsePanel
        v-else-if="shownTab === 'browse'"
        :ws="ws"
        :refresh="filesKey"
        :changed-paths="filePaths"
      />
      <component
        :is="pluginTab.component"
        v-else-if="pluginTab"
        :ws="ws"
        :services="pluginTab.services"
        :settings="pluginTab.settings"
      />
    </div>
  </div>
</template>

<script>
// 自动探测按工作区记账；换走再回来会重建组件，这个集合让每个工作区只触发一次。
const detected = new Set()
</script>

<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
// 浏览页是默认页，随首屏一起打进来；其余三个面板按要看的页签再拉，首包小一截。
import BrowsePanel from '../../browse/components/BrowsePanel.vue'

const ChangesPanel = defineAsyncComponent(() => import('../../changes/components/ChangesPanel.vue'))
const LogPanel = defineAsyncComponent(() => import('../../log/components/LogPanel.vue'))
// 引擎页签只在工作区真有这项能力时出现，面板按需再拉。
const NodePanel = defineAsyncComponent(() => import('../../engines/components/NodePanel.vue'))
const JvmPanel = defineAsyncComponent(() => import('../../engines/components/JvmPanel.vue'))
import { filesEventsUrl, workspaceEventsUrl } from '../../../utils/api'
import { toolsApi } from '../../engines/lib/toolApi'
import { needsToolDetection, workspaceTabs } from '../lib/workspaceTabs'
import { usePreferencesStore } from '../../../stores/preferences'
import { useExtensionsStore } from '../../../stores/extensions'
import { useSettingsStore } from '../../../stores/settings'
import { useShortcutBindings } from '../../settings/composables/useSettings'
import { matchesBinding } from '../../settings/lib/shortcuts'
import { extensionHost } from '../../extensions/index.js'
import { extensionServicesFor } from '../../extensions/lib/services.js'
import { lazyComponentOf } from '../../extensions/lib/lazyComponent.js'

const props = defineProps({
  ws: { type: Object, required: true },
  // 顶栏跳转带来的定位信息，交给引擎页签高亮对应行。
  focus: { type: Object, default: null },
})

// 内置页签的标题、图标与顺序；插件页签缺省排在内置页签后面。
const TAB_META = {
  changes: { icon: 'mdi-source-branch', label: '版本管理', order: 10 },
  log: { icon: 'mdi-history', label: '提交记录', order: 20 },
  browse: { icon: 'mdi-folder-open-outline', label: '资源管理器', order: 30 },
  node: { icon: 'mdi-nodejs', label: 'Node', order: 40 },
  jvm: { icon: 'mdi-language-java', label: 'JVM', order: 50 },
}

// 页签选择与查看方式一样记在全局偏好里，换工作副本也停在原处。
const preferences = usePreferencesStore()
const extensions = useExtensionsStore()
const settingsStore = useSettingsStore()
const shortcuts = useShortcutBindings()
const { activeTab: tab, pendingSearch } = storeToRefs(preferences)
// 不是 SVN 工作副本或 Git 仓库时留资源管理器，探测到 Node 或 JVM 工程再加对应页签。
// 插件页签按 available 判断是否出现在当前工作区，id 加插件前缀避免与内置页签冲突。
const tabItems = computed(() => {
  const builtin = workspaceTabs(props.ws).map((id) => ({
    id,
    label: TAB_META[id].label,
    icon: TAB_META[id].icon,
    order: TAB_META[id].order,
    builtin: true,
  }))
  const contributed = extensionHost
    .contributions('workspace.tabs', extensions.installed)
    .filter(
      ({ value }) =>
        value &&
        typeof value.id === 'string' &&
        value.id &&
        typeof value.title === 'string' &&
        value.title &&
        typeof value.load === 'function',
    )
    .filter(({ value }) => {
      if (typeof value.available !== 'function') return true
      try {
        return !!value.available(props.ws)
      } catch (err) {
        console.warn(`[idex] 工作区页签 ${value.id} 的 available 出错`, err)
        return false
      }
    })
    .map(({ extension, value }) => ({
      id: `ext.${extension.id}.${value.id}`,
      label: value.title,
      icon: value.icon || 'mdi-puzzle-outline',
      order: Number.isFinite(Number(value.order)) ? Number(value.order) : 100,
      builtin: false,
      component: lazyComponentOf(value.load),
      services: extensionServicesFor(extension.id),
      settings: settingsStore.settingsFor(extension.id),
    }))
  return [...builtin, ...contributed].sort(
    (left, right) => left.order - right.order || left.id.localeCompare(right.id),
  )
})
const tabIds = computed(() => tabItems.value.map((item) => item.id))
// 当前页签不可用时回到资源管理器；普通目录默认停在它，引擎页签按探测结果追加。
const shownTab = computed(() => {
  if (tabIds.value.includes(tab.value)) return tab.value
  return tabIds.value.includes('browse') ? 'browse' : tabIds.value[0] || ''
})
const currentTab = computed(() => tabItems.value.find((item) => item.id === shownTab.value) || null)
const pluginTab = computed(() => (currentTab.value && !currentTab.value.builtin ? currentTab.value : null))

// 旧记录还没探测过引擎能力：切到这个工作区时自动补一次，失败就保持原样，
// 用户可以在页面里手动重扫。每个工作区只自动触发一次。
function detectTools() {
  if (!props.ws || !props.ws.id || !needsToolDetection(props.ws)) return
  if (detected.has(props.ws.id)) return
  detected.add(props.ws.id)
  toolsApi.rescan(props.ws.id).catch(() => {})
}
const count = ref(0)
// changes 只影响变更页；files 是文件系统的变动，只影响浏览页。
const changesKey = ref(0)
const filesKey = ref(0)
// 这一轮变动的路径；浏览页只重读这些文件所在的目录。
const filePaths = ref([])
const repoKey = ref(0)
let events = null
let fileEvents = null

function closeWorkspaceEvents() {
  if (events) {
    events.close()
    events = null
  }
}

function closeFileEvents() {
  if (fileEvents) {
    fileEvents.close()
    fileEvents = null
  }
}

function openWorkspaceEvents() {
  closeWorkspaceEvents()
  // 页面在后台就不占着服务端的检查线程，回到前台再连，首推会补上这段变化。
  if (!props.ws || !props.ws.id || document.hidden) return
  events = new EventSource(workspaceEventsUrl(props.ws.id))
  events.addEventListener('changes', (event) => {
    let data = {}
    try {
      data = JSON.parse(event.data)
    } catch (err) {
      data = {}
    }
    if (typeof data.count === 'number') count.value = data.count
    changesKey.value += 1
  })
  // 一次写操作结束，日志、同步信息与变更都可能变了。
  events.addEventListener('repo', () => {
    filePaths.value = []
    filesKey.value += 1
    changesKey.value += 1
    repoKey.value += 1
  })
  // 外面提交或更新过：日志与同步信息要重读。
  events.addEventListener('head', () => {
    repoKey.value += 1
  })
  // 连接断了 EventSource 会自己重连，不必在这里处理。
}

function openFileEvents() {
  closeFileEvents()
  if (!props.ws || !props.ws.id || document.hidden || shownTab.value !== 'browse') return
  // 文件系统的变动单独一条流：只在资源管理器页签打开时订阅，路径来自服务端的目录快照比对。
  fileEvents = new EventSource(filesEventsUrl(props.ws.id))
  fileEvents.addEventListener('files', (event) => {
    let data = {}
    try {
      data = JSON.parse(event.data)
    } catch (err) {
      data = {}
    }
    filePaths.value = Array.isArray(data.paths) ? data.paths : []
    filesKey.value += 1
  })
}

function onVisibility() {
  if (document.hidden) {
    closeWorkspaceEvents()
    closeFileEvents()
    return
  }
  openWorkspaceEvents()
  openFileEvents()
}

watch(shownTab, (value) => {
  if (value === 'browse') openFileEvents()
  else closeFileEvents()
})

// 换工作副本时清掉上一个目录的变更数，页签保持不动。
watch(
  () => props.ws.id,
  () => {
    count.value = 0
    filePaths.value = []
    detectTools()
    openWorkspaceEvents()
    openFileEvents()
  }
)
// 全局搜索快捷键：不论停在哪个页签，都切到资源管理器并打开对应模式。
function openSearch(mode, event) {
  event.preventDefault()
  preferences.activeTab = 'browse'
  pendingSearch.value = { mode, seq: Date.now() }
}

function onGlobalKey(event) {
  if (matchesBinding(shortcuts.value.browseSearch, event)) {
    openSearch('name', event)
    return
  }
  if (matchesBinding(shortcuts.value.browseContentSearch, event)) {
    openSearch('content', event)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
  document.addEventListener('visibilitychange', onVisibility)
  detectTools()
  openWorkspaceEvents()
  openFileEvents()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKey)
  document.removeEventListener('visibilitychange', onVisibility)
  closeWorkspaceEvents()
  closeFileEvents()
})
</script>

<style scoped>
.wp {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.tabsbar {
  flex: 0 0 auto;
  margin: 8px 0 0;
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}
.badge {
  margin-left: 4px;
}
.tabbody {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin: 8px 0 0;
  border-radius: 10px;
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}
</style>
