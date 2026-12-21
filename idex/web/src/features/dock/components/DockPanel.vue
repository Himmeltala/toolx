<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\dock\components\DockPanel.vue
 * @Description: 内嵌 Dock 面板：在布局流里占位，按指定一侧排列视图入口与内容。
-->
<template>
  <div class="dock-inline" :class="`bar-${barPosition}`" :style="openStyle">
    <div class="inline-bar" role="tablist">
      <div
        v-for="item in views"
        :key="item.id"
        class="bar-entry"
        :class="{ active: dock.open && dock.view === item.id }"
      >
        <component
          :is="entryOf(item)"
          v-if="item.entry"
          @open="openView(item.id)"
        />
        <DockItem
          v-else
          :icon="item.icon"
          :label="item.title"
          @click="openView(item.id)"
        />
      </div>
      <slot name="actions" />
    </div>
    <div v-if="dock.open && activeView" class="inline-panel">
      <div class="inline-head">
        <v-icon size="16">{{ activeView.icon }}</v-icon>
        <span class="inline-title">{{ activeView.title }}</span>
        <slot name="panel-bar" :view="activeView" />
        <div class="inline-actions">
          <v-btn
            icon="mdi-close"
            size="x-small"
            variant="text"
            title="收起面板"
            @click="dock.open = false"
          />
        </div>
      </div>
      <div class="inline-body">
        <DockViewHost
          v-if="currentView"
          :view="currentView"
          :ws-id="wsId"
          :services="activeContributed ? activeServices : undefined"
          :settings="activeContributed ? activeSettings : undefined"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'
import { useDockViews } from '../composables/useDockViews.js'
import DockItem from './DockItem.vue'
import DockViewHost from './DockViewHost.vue'

const props = defineProps({
  wsId: { type: String, default: '' },
  ws: { type: Object, default: null },
  barPosition: {
    type: String,
    default: 'top',
    validator: (value) => ['top', 'bottom', 'left', 'right'].includes(value),
  },
  viewIds: { type: Array, default: null },
  // 挂载时自动展开当前视图；当前视图不在清单里就打开第一个可用视图。
  autoOpen: { type: Boolean, default: false },
  // 展开时沿排列主轴占用的 CSS 尺寸；不传由外层布局决定。
  panelSize: { type: String, default: '' },
})

const { dock, views, activeView, currentView, activeContributed, activeServices, activeSettings, entryOf, openView } =
  useDockViews(computed(() => props.ws), computed(() => props.viewIds))

const openStyle = computed(() => {
  if (!props.panelSize || !dock.open || !activeView.value) return null
  const vertical = props.barPosition === 'top' || props.barPosition === 'bottom'
  return vertical ? { height: props.panelSize } : { width: props.panelSize }
})

watch(
  [() => props.autoOpen, () => (activeView.value ? activeView.value.id : ''), views],
  ([autoOpen, activeId, list]) => {
    if (!autoOpen) return
    if (activeId) {
      if (!dock.open) dock.open = true
      return
    }
    if (list.length) dock.show(list[0].id)
  },
  { immediate: true },
)
</script>

<style scoped>
.dock-inline {
  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: rgb(var(--v-theme-surface));
}
.dock-inline.bar-top {
  flex-direction: column;
}
.dock-inline.bar-bottom {
  flex-direction: column-reverse;
}
.dock-inline.bar-left {
  flex-direction: row;
}
.dock-inline.bar-right {
  flex-direction: row-reverse;
}
.inline-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  overflow: auto;
  background: rgb(var(--v-theme-surface));
}
.bar-top .inline-bar {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.bar-bottom .inline-bar {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.bar-left .inline-bar,
.bar-right .inline-bar {
  flex-direction: column;
  padding: 6px 4px;
}
.bar-left .inline-bar {
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.bar-right .inline-bar {
  border-left: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.bar-entry {
  display: flex;
  border-radius: 10px;
}
.bar-entry.active {
  background: rgba(var(--v-theme-primary), 0.12);
}
.inline-panel {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.inline-head {
  flex: 0 0 34px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  user-select: none;
}
.inline-title {
  flex: 0 0 auto;
  font-size: 0.78rem;
  font-weight: 600;
  white-space: nowrap;
}
.inline-actions {
  flex: 0 0 auto;
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 2px;
}
.inline-body {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
</style>
