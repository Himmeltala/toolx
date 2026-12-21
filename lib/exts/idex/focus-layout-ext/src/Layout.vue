<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \lib\exts\idex\focus-layout-ext\src\Layout.vue
 * @Description: 专注布局：正文在左，工作副本栏右置，浮动 Dock。
-->
<template>
  <component :is="blocks.header" />
  <component :is="blocks.overlays" />
  <component :is="blocks.dock" />
  <v-main class="fill-height">
    <div class="focus-layout" data-idex-layout-area>
      <div class="focus-content">
        <component :is="blocks.content" />
      </div>
      <component
        :is="blocks.sidebar"
        class="focus-side"
        handle-side="left"
        :initial-width="260"
        :min-width="220"
        :right-min="620"
        storage-key="idex.layout.focus.side-width"
      />
    </div>
  </v-main>
</template>

<script setup>
defineProps({
  blocks: { type: Object, required: true },
  services: { type: Object, default: null },
  settings: { type: Object, default: null },
})
</script>

<style scoped>
.focus-layout {
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
  background: rgb(var(--v-theme-background));
}
.focus-content {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 0 4px 10px 12px;
}
.focus-side {
  flex: 0 0 auto;
  border-left: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
</style>
