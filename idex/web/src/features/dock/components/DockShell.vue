<!--
 * @Author: Himmeltala
 * @Date: 2026-11-25 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:03:48
 * @FilePath: \idex\web\src\features\dock\components\DockShell.vue
 * @Description: Dock 面板：由功能圆盘或服务呼出，按配置方向展开与拖动。
-->
<template>
  <Transition :name="`sheet-${placement}`">
    <div
      v-if="dock.open && currentView"
      class="dock-panel"
      :class="`dock-panel-${placement}`"
      :style="panelStyle"
    >
      <SplitHandle
        class="edge"
        :axis="horizontal ? 'x' : 'y'"
        :active="dragging"
        @start="startDrag"
        @reset="resetDrag"
      />
      <div class="dock-panel-inner">
        <div class="dock-panel-bar">
          <v-icon size="16">{{ activeView?.icon }}</v-icon>
          <span class="dock-panel-title">{{ activeView?.title }}</span>
          <slot name="panel-bar" :view="activeView" />
          <div class="dock-panel-actions">
            <v-btn
              v-for="side in SIDES"
              :key="side.value"
              class="dock-hover-action"
              :icon="side.icon"
              :title="side.title"
              :color="placement === side.value ? 'primary' : undefined"
              size="x-small"
              variant="text"
              @click="dock.setPlacement(activeView?.id, side.value)"
            />
            <v-btn
              :icon="collapseIcon"
              size="x-small"
              variant="text"
              title="收起面板"
              @click="dock.open = false"
            />
          </div>
        </div>
        <div class="dock-panel-body">
          <DockViewHost
            :view="currentView"
            :ws-id="wsId"
            :services="activeContributed ? activeServices : undefined"
            :settings="activeContributed ? activeSettings : undefined"
          />
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { SplitHandle } from '@toolx/web-shared/layouts'
import { DEFAULT_DOCK_HEIGHT, DEFAULT_DOCK_WIDTH } from '../../../stores/dock'
import { useDockViews } from '../composables/useDockViews.js'
import { focusDetachedTerminal } from '../../terminal/composables/useDetachedTerminal'
import DockViewHost from './DockViewHost.vue'

const props = defineProps({
  wsId: { type: String, default: '' },
  // 可选：当前工作区对象，视图按能力决定自己出现不出现。
  ws: { type: Object, default: null },
  // 可选：只列出这些视图 id，按数组顺序排；不传用全部可用视图。
  viewIds: { type: Array, default: null },
})

const { dock, activeView, currentView, activeContributed, activeServices, activeSettings } =
  useDockViews(computed(() => props.ws), computed(() => props.viewIds))

// 呼出方向按视图分开记：改终端的方向不影响日志。
const SIDES = [
  { value: 'left', icon: 'mdi-dock-left', title: '从左侧呼出' },
  { value: 'bottom', icon: 'mdi-dock-bottom', title: '从下方呼出' },
  { value: 'top', icon: 'mdi-dock-top', title: '从上方呼出' },
  { value: 'right', icon: 'mdi-dock-right', title: '从右侧呼出' },
]
const placement = computed(() =>
  dock.placementOf(activeView.value?.id, activeView.value?.placement || 'bottom'),
)
// 左右呼出时拖宽度，上下呼出时拖高度。
const horizontal = computed(() => placement.value === 'left' || placement.value === 'right')
// 收起按钮朝面板贴边的那一侧收，方向跟着呼出方向变。
const collapseIcon = computed(
  () =>
    ({
      bottom: 'mdi-chevron-down',
      top: 'mdi-chevron-up',
      left: 'mdi-chevron-left',
      right: 'mdi-chevron-right',
    })[placement.value] || 'mdi-chevron-down',
)
const panelStyle = computed(() =>
  horizontal.value
    ? { width: `${Math.min(dock.width, Math.round(window.innerWidth * 0.9))}px` }
    : { height: `${dock.height}px` },
)

watch(
  () => dock.open,
  (on) => {
    if (on && dock.view === 'terminal' && focusDetachedTerminal()) dock.open = false
  },
)

// 工作区被移除或视图不再可用时，别把 Dock 藏在一个空面板后面。
watch(
  activeView,
  (item) => {
    if (!item) dock.open = false
  },
  { immediate: true },
)

onBeforeUnmount(stopDrag)

const dragging = ref(false)
let startX = 0
let startY = 0
let startSize = 0

function startDrag(event) {
  if (event.button !== 0) return
  dragging.value = true
  startX = event.clientX
  startY = event.clientY
  startSize = horizontal.value ? dock.width : dock.height
  event.preventDefault()
  document.body.classList.add('web-shared-resizing')
  window.addEventListener('pointermove', onDrag)
  window.addEventListener('pointerup', stopDrag, { once: true })
}

function onDrag(event) {
  // 往面板里侧拖是变大，方向按呼出边换。
  const delta = horizontal.value
    ? placement.value === 'left'
      ? event.clientX - startX
      : startX - event.clientX
    : placement.value === 'top'
      ? event.clientY - startY
      : startY - event.clientY
  const next = startSize + delta
  if (horizontal.value) {
    dock.width = Math.max(260, Math.min(window.innerWidth - 360, next))
  } else {
    dock.height = Math.max(160, Math.min(window.innerHeight - 220, next))
  }
}

function stopDrag() {
  if (!dragging.value) return
  dragging.value = false
  document.body.classList.remove('web-shared-resizing')
  window.removeEventListener('pointermove', onDrag)
}

function resetDrag() {
  if (horizontal.value) dock.width = DEFAULT_DOCK_WIDTH
  else dock.height = DEFAULT_DOCK_HEIGHT
}
</script>

<style scoped>
.dock-panel {
  position: fixed;
  z-index: 3090;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 -12px 30px rgba(0, 0, 0, 0.22);
}
.dock-panel-left,
.dock-panel-right {
  flex-direction: row;
}
.dock-panel-top .edge,
.dock-panel-left .edge {
  order: 10;
}
.dock-panel-inner {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.dock-panel-bottom {
  left: 0;
  right: 0;
  bottom: 0;
}
.dock-panel-top {
  left: 0;
  right: 0;
  top: 0;
}
.dock-panel-left {
  left: 0;
  top: 0;
  bottom: 0;
}
.dock-panel-right {
  right: 0;
  top: 0;
  bottom: 0;
}
.sheet-bottom-enter-active,
.sheet-bottom-leave-active,
.sheet-top-enter-active,
.sheet-top-leave-active,
.sheet-left-enter-active,
.sheet-left-leave-active,
.sheet-right-enter-active,
.sheet-right-leave-active {
  transition: transform var(--toolx-anim-dur) var(--toolx-anim-ease), opacity var(--toolx-anim-dur) var(--toolx-anim-ease);
}
.sheet-bottom-enter-from,
.sheet-bottom-leave-to {
  transform: translateY(100%);
  opacity: 0.6;
}
.sheet-top-enter-from,
.sheet-top-leave-to {
  transform: translateY(-100%);
  opacity: 0.6;
}
.sheet-left-enter-from,
.sheet-left-leave-to {
  transform: translateX(-100%);
  opacity: 0.6;
}
.sheet-right-enter-from,
.sheet-right-leave-to {
  transform: translateX(100%);
  opacity: 0.6;
}
.dock-panel-bar {
  flex: 0 0 34px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  user-select: none;
}
.dock-panel-title {
  flex: 0 0 auto;
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
}
.dock-panel-bar > .v-icon {
  flex: 0 0 auto;
}
.dock-panel-actions {
  flex: 0 0 auto;
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 2px;
}
.dock-panel-bar {
  --dock-hover-opacity: 0;
  --dock-hover-shift: 4px;
  --dock-hover-pointer: none;
}
.dock-panel-bar:hover,
.dock-panel-bar:focus-within {
  --dock-hover-opacity: 1;
  --dock-hover-shift: 0px;
  --dock-hover-pointer: auto;
}
.dock-hover-action {
  opacity: var(--dock-hover-opacity, 1);
  pointer-events: var(--dock-hover-pointer, auto);
  transform: translateX(var(--dock-hover-shift, 0px));
  transition:
    opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease),
    transform var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.dock-panel-body {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
</style>
