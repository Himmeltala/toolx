<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 21:16:09
 * @FilePath: \lib\exts\idex\workbench-layout-ext\src\Layout.vue
 * @Description: 工作台布局：左侧工作副本、中间正文与右侧内嵌 Dock。
-->
<template>
  <component :is="blocks.header" />
  <component :is="blocks.overlays" />
  <v-main class="fill-height">
    <div class="workbench" data-idex-layout-area>
      <component
        :is="blocks.sidebar"
        class="workbench-side"
        :initial-width="252"
        :min-width="216"
        :right-min="700"
        storage-key="idex.layout.workbench.side-width"
      />
      <div class="workbench-main">
        <component :is="blocks.content" />
      </div>
      <aside class="workbench-dock" :class="{ open: dockOpen }">
        <component :is="blocks.dockPanel" bar-position="right" auto-open />
      </aside>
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

const dockOpen = ref(props.services?.layout?.dock?.isOpen() ?? false)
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
.workbench {
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
  background: rgb(var(--v-theme-background));
}
.workbench-side {
  flex: 0 0 auto;
}
.workbench-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.workbench-dock {
  flex: 0 0 auto;
  width: 68px;
  height: 100%;
  min-width: 0;
  display: flex;
  overflow: hidden;
  border-left: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: rgb(var(--v-theme-surface));
  transition: width var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.workbench-dock.open {
  width: clamp(300px, 26vw, 420px);
}
</style>
