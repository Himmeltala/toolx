<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\bottom-dock-layout-ext\src\Layout.vue
 * @Description: 底部面板布局：左侧工作副本、上方正文与底部内嵌 Dock。
-->
<template>
  <component :is="blocks.header" />
  <component :is="blocks.overlays" />
  <v-main class="fill-height">
    <div class="bottom-layout" data-idex-layout-area>
      <div class="bottom-main">
        <component
          :is="blocks.sidebar"
          class="bottom-side"
          :initial-width="252"
          :min-width="216"
          :right-min="520"
          storage-key="idex.layout.bottom-dock.side-width"
        />
        <div class="bottom-content">
          <component :is="blocks.content" />
        </div>
      </div>
      <div class="bottom-tray">
        <component
          :is="blocks.dockPanel"
          bar-position="bottom"
          auto-open
          panel-size="clamp(210px, 27vh, 320px)"
        />
      </div>
    </div>
  </v-main>
</template>

<script setup>
import { onBeforeUnmount } from 'vue'

const props = defineProps({
  blocks: { type: Object, required: true },
  services: { type: Object, default: null },
  settings: { type: Object, default: null },
})

onBeforeUnmount(() => {
  props.services?.layout?.dock?.close()
})
</script>

<style scoped>
.bottom-layout {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 56px);
  overflow: hidden;
  background: rgb(var(--v-theme-background));
}
.bottom-main {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.bottom-side {
  flex: 0 0 auto;
}
.bottom-content {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 0 12px 8px 4px;
}
.bottom-tray {
  flex: 0 0 auto;
  min-height: 0;
  display: flex;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.045);
}
.bottom-tray :deep(.dock-inline) {
  width: 100%;
}
</style>
