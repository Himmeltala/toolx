<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\floating-dock-layout-ext\src\Layout.vue
 * @Description: 浮窗布局：Dock 以圆角浮窗停在右下角。
-->
<template>
  <component :is="blocks.header" />
  <component :is="blocks.overlays" />
  <v-main class="fill-height">
    <div class="floating-layout" data-idex-layout-area>
      <component
        :is="blocks.sidebar"
        class="floating-side"
        :initial-width="252"
        :min-width="216"
        :right-min="520"
        storage-key="idex.layout.floating-dock.side-width"
      />
      <div class="floating-content">
        <component :is="blocks.content" />
      </div>
      <div class="floating-dock" :class="{ open: dockOpen }">
        <component :is="blocks.dockPanel" bar-position="top" auto-open />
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
.floating-layout {
  position: relative;
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
  background: rgb(var(--v-theme-background));
}
.floating-side {
  flex: 0 0 auto;
}
.floating-content {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 0 12px 10px 4px;
}
.floating-dock {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 4;
  width: clamp(320px, 30vw, 420px);
  max-width: calc(100% - 32px);
  height: auto;
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  border-radius: 14px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.18);
  transition: height var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.floating-dock.open {
  height: clamp(240px, 32vh, 340px);
}
</style>
