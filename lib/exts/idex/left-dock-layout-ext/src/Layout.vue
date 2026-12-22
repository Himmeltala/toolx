<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\left-dock-layout-ext\src\Layout.vue
 * @Description: 左侧面板布局：左侧活动栏展开 Dock 视图。
-->
<template>
  <component :is="blocks.header" />
  <component :is="blocks.overlays" />
  <v-main class="fill-height">
    <div class="left-dock-layout" data-idex-layout-area>
      <aside class="left-dock" :class="{ open: dockOpen }">
        <component :is="blocks.dockPanel" bar-position="left" />
      </aside>
      <component
        :is="blocks.sidebar"
        class="left-dock-side"
        :initial-width="244"
        :min-width="212"
        :right-min="560"
        storage-key="idex.layout.left-dock.side-width"
      />
      <div class="left-dock-content">
        <component :is="blocks.content" />
      </div>
    </div>
  </v-main>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  blocks: { type: Object, required: true },
  services: { type: Object, default: null },
  settings: { type: Object, default: null },
})

const dockOpen = ref(false)
let unsubscribe = null

onMounted(() => {
  const dock = props.services?.layout?.dock
  if (!dock) return
  dockOpen.value = dock.isOpen()
  unsubscribe = dock.onChange((open) => {
    dockOpen.value = open
  })
})

onBeforeUnmount(() => {
  if (unsubscribe) unsubscribe()
  props.services?.layout?.dock?.close()
})
</script>

<style scoped>
.left-dock-layout {
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
  background: rgb(var(--v-theme-background));
}
.left-dock {
  flex: 0 0 auto;
  width: 68px;
  height: 100%;
  display: flex;
  overflow: hidden;
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: rgb(var(--v-theme-surface));
  transition: width var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.left-dock.open {
  width: clamp(320px, 28vw, 420px);
}
.left-dock-side {
  flex: 0 0 auto;
}
.left-dock-content {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 0 12px 10px 4px;
}
</style>
