<!--
 * @Author: Himmeltala
 * @Date: 2026-12-06 05:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-06 05:00:00
 * @FilePath: \idex\web\src\features\browse\components\BrowseTabBar.vue
 * @Description: 文件页签条：图标、未保存与磁盘更新标记、关闭；拖拽状态由父组件传进来。
-->
<template>
  <div ref="root" v-if="tabs.length" class="tabbar">
    <div
      v-for="(tab, index) in tabs"
      :key="tab.path"
      class="tab"
      :class="{
        active: tab.path === activePath,
        dragging: drag.active && drag.path === tab.path,
        'drop-before': drag.active && drag.drop === index,
        'drop-after': drag.active && drag.drop === tabs.length && index === tabs.length - 1,
      }"
      :data-path="tab.path"
      :title="tab.path"
      @click="emit('select', tab)"
      @pointerdown="emit('pointer-down', tab, $event)"
      @mousedown.middle.prevent="emit('close', tab)"
      @contextmenu.prevent="emit('menu', tab, $event)"
    >
      <v-icon
        size="14"
        class="tab-icon"
        :style="iconOf(tab).color ? { color: iconOf(tab).color } : null"
      >
        {{ iconOf(tab).icon }}
      </v-icon>
      <span class="tab-name">{{ tab.name }}</span>
      <span v-if="tab.dirty" class="tab-dirty" title="还没保存" />
      <span v-if="tab.stale" class="tab-stale" title="磁盘上已更新，点页签重新载入" />
      <button class="tab-close" type="button" :title="`关闭 ${tab.name}`" @click.stop="emit('close', tab)">
        <v-icon size="14">mdi-close</v-icon>
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
  tabs: { type: Array, default: () => [] },
  activePath: { type: String, default: '' },
  // 拖拽中：{ active, path, drop }，由 useBrowseTabDrag 维护。
  drag: { type: Object, default: () => ({ active: false, path: '', drop: -1 }) },
  // 页签图标按文件名取；父组件把插件图标表包一层传进来。
  iconOf: { type: Function, required: true },
})
const emit = defineEmits(['select', 'pointer-down', 'close', 'menu'])

const root = ref(null)
// 拖拽落点要量每个页签的位置，组合式函数拿这个根节点。
defineExpose({ rootEl: root })
</script>

<style scoped>
.tabbar {
  flex: 0 0 auto;
  display: flex;
  overflow-x: auto;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12);
}
.tabbar::-webkit-scrollbar {
  height: 6px;
}
.tab {
  position: relative;
  flex: 0 0 auto;
  max-width: 220px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 4px 4px 8px;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.78rem;
  cursor: pointer;
  user-select: none;
}
.tab.dragging {
  opacity: 0.45;
}
.tab.drop-before::before,
.tab.drop-after::after {
  content: '';
  position: absolute;
  top: 4px;
  bottom: 4px;
  width: 2px;
  border-radius: 1px;
  background: rgb(var(--v-theme-primary));
}
.tab.drop-before::before {
  left: -1px;
}
.tab.drop-after::after {
  right: -1px;
}
body.browse-tab-dragging .tab {
  cursor: grabbing;
}
.tab:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.tab.active {
  color: rgb(var(--v-theme-on-surface));
  background: rgb(var(--v-theme-surface));
  box-shadow: inset 0 -2px 0 rgb(var(--v-theme-primary));
}
.tab-icon {
  flex: 0 0 auto;
}
.tab-name {
  flex: 0 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tab-dirty {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgb(var(--v-theme-modified));
}
.tab-stale {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
}
.tab-close {
  flex: 0 0 auto;
  display: flex;
  padding: 1px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  opacity: 0;
  cursor: pointer;
}
.tab:hover .tab-close,
.tab.active .tab-close {
  opacity: 0.7;
}
.tab .tab-close:hover {
  opacity: 1;
  background: rgba(var(--v-theme-on-surface), 0.12);
}
</style>
