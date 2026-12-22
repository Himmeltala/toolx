<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\drawer-layout-ext\src\Layout.vue
 * @Description: 抽屉布局：正文占满全宽，工作副本栏浮层展开。
-->
<template>
  <component :is="blocks.header" />
  <component :is="blocks.overlays" />
  <component :is="blocks.dock" />
  <v-main class="fill-height">
    <div class="drawer-layout" data-idex-layout-area>
      <div class="drawer-content">
        <component :is="blocks.content" />
      </div>
      <Transition name="drawer-mask">
        <div v-if="sidebarOpen" class="drawer-mask" @click="closeSidebar" />
      </Transition>
      <div class="drawer-side" :class="{ open: sidebarOpen }">
        <component
          :is="blocks.sidebar"
          :initial-width="272"
          :min-width="220"
          :right-min="480"
          storage-key="idex.layout.drawer.side-width"
        />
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

const sidebarOpen = ref(false)
let initialOpen = false
let unsubscribe = null

onMounted(() => {
  const sidebar = props.services?.layout?.sidebar
  if (!sidebar) return
  initialOpen = sidebar.isOpen()
  unsubscribe = sidebar.onChange((open) => {
    sidebarOpen.value = open
  })
  // 抽屉布局默认收起侧栏，避免进入布局就被遮罩盖住正文。
  if (initialOpen) sidebar.close()
  sidebarOpen.value = sidebar.isOpen()
})

onBeforeUnmount(() => {
  if (unsubscribe) unsubscribe()
  const sidebar = props.services?.layout?.sidebar
  if (initialOpen && sidebar && !sidebar.isOpen()) sidebar.open()
})

function closeSidebar() {
  props.services?.layout?.sidebar?.close()
}
</script>

<style scoped>
.drawer-layout {
  position: relative;
  height: calc(100vh - 56px);
  overflow: hidden;
  background: rgb(var(--v-theme-background));
}
.drawer-content {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 0 12px 10px;
}
.drawer-side {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 5;
  display: flex;
  pointer-events: none;
  transition: box-shadow var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.drawer-side.open {
  pointer-events: auto;
  box-shadow: 12px 0 32px rgba(0, 0, 0, 0.18);
}
.drawer-mask {
  position: absolute;
  inset: 0;
  z-index: 4;
  background: rgba(0, 0, 0, 0.18);
  backdrop-filter: blur(1px);
}
.drawer-mask-enter-active,
.drawer-mask-leave-active {
  transition: opacity var(--toolx-anim-dur-fast) var(--toolx-anim-ease);
}
.drawer-mask-enter-from,
.drawer-mask-leave-to {
  opacity: 0;
}
</style>
