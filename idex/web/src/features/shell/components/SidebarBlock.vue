<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-24 00:35:00
 * @FilePath: \idex\web\src\features\shell\components\SidebarBlock.vue
 * @Description: 工作副本侧栏积木：展开收起、拖动改宽与工作副本列表操作。
-->
<template>
  <div
    ref="rootRef"
    class="sidebar-block"
    :class="{ folded: !shell.sideOpen, 'handle-left': handleSide === 'left', resizing }"
    :style="{ width: shell.sideOpen ? `${sideWidth}px` : '0px' }"
  >
    <aside class="side">
      <WorkspaceList
        :workspaces="workspaces.workspaces"
        :groups="workspaces.groups"
        :current="workspaces.currentId"
        :dirs="api.dirs"
        :save-alias="api.setAlias"
        :texts="wsTexts"
        :scan="true"
        storage-key="idex-ws-collapsed"
        @select="workspaces.select"
        @add="workspaces.addWorkspace"
        @scan="workspaces.scanWorkspaces"
        @refresh-all="workspaces.refreshAllWorkspaces"
        @remove="workspaces.removeWorkspace"
        @remove-many="workspaces.removeWorkspaces"
        @changed="workspaces.refresh"
        @groups-change="workspaces.setGroups"
        @notice="notice"
      >
        <template #title-extra="{ ws }">
          <v-icon size="14" class="vcs" :title="capabilitiesOf(ws.vcs).workspaceLabel">
            {{ capabilitiesOf(ws.vcs).icon }}
          </v-icon>
        </template>
      </WorkspaceList>
    </aside>
    <SplitHandle
      v-show="shell.sideOpen"
      class="handle"
      axis="x"
      :active="resizing"
      @start="startSplit"
      @reset="resetSplit"
    />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { WorkspaceList } from '@toolx/web-shared'
import { SplitHandle } from '@toolx/web-shared/layouts'
import { api } from '../../../utils/api'
import { capabilitiesOf } from '../../../utils/vcs'
import { toast } from '../../../utils/notice'
import { useShellStore } from '../../../stores/shell'
import { useWorkspacesStore } from '../../../stores/workspaces'
import { useSidebarResize } from '../composables/useSidebarResize.js'

const wsTexts = {
  headTitle: '',
  empty: '还没有添加过工作副本',
  forgetTitle: '移出列表',
  addTitle: '添加工作副本',
  addLabel: '工作副本目录',
  addPlaceholder: '输入目录路径，如 ~/project 或 ~/.config/tool',
  scan: '扫描此目录',
  removeTitle: '移出列表',
  removeText:
    '只是不在这里显示，工作副本本身不动，也不会跑任何修改版本库或工作副本的命令；已经开着的终端组会留在终端面板里。',
}

const props = defineProps({
  // 侧栏放在正文右边时传 left，让拖动条贴在靠正文的一侧。
  handleSide: {
    type: String,
    default: 'right',
    validator: (value) => value === 'left' || value === 'right',
  },
  initialWidth: { type: Number, default: 268 },
  minWidth: { type: Number, default: 200 },
  // 另一侧至少留出的宽度，布局插件按容器实际情况传。
  rightMin: { type: Number, default: 420 },
  // 拖宽后记在本地这个键下；不同布局要各自记就传不同键。
  storageKey: { type: String, default: 'idex.shell.side-width' },
  // 在最近的匹配容器上量总宽度；找不到时退回父元素。
  areaSelector: { type: String, default: '[data-idex-layout-area]' },
})

const shell = useShellStore()
const workspaces = useWorkspacesStore()
const rootRef = ref(null)
const layoutArea = ref(null)
const {
  size: sideWidth,
  resizing,
  start: startSplit,
  reset: resetSplit,
} = useSidebarResize({
  area: layoutArea,
  initial: props.initialWidth > 0 ? props.initialWidth : 268,
  min: props.minWidth >= 0 ? props.minWidth : 200,
  rightMin: props.rightMin >= 0 ? props.rightMin : 420,
  invert: props.handleSide === 'left',
  persist: props.storageKey,
})

let releaseSidebar = null
onMounted(() => {
  const root = rootRef.value
  if (root) {
    let area = null
    if (props.areaSelector) {
      try {
        area = root.closest(props.areaSelector)
      } catch (err) {
        area = null
      }
    }
    layoutArea.value = area || root.parentElement
  }
  releaseSidebar = shell.mountSidebar()
})
onBeforeUnmount(() => {
  if (releaseSidebar) releaseSidebar()
})

function notice(event) {
  toast(event.text, event.color)
}
</script>

<style scoped>
.sidebar-block {
  position: relative;
  z-index: 2;
  flex: 0 0 auto;
  display: flex;
  height: 100%;
  min-width: 0;
  overflow: visible;
  transition: width 0.18s ease, opacity 0.14s ease;
}
.sidebar-block.resizing {
  transition: none;
}
.sidebar-block.folded {
  opacity: 0;
  pointer-events: none;
}
.sidebar-block :deep(.handle) {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 100%;
  z-index: 3;
  width: 7px;
  transform: translateX(-3px);
}
.sidebar-block.handle-left :deep(.handle) {
  left: 0;
}
.sidebar-block :deep(.handle.x::after) {
  left: 3px;
}
.side {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  background: rgb(var(--v-theme-surface));
  overflow: hidden auto;
}
.vcs {
  flex: 0 0 auto;
  opacity: 0.65;
}
</style>
