<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\DefaultLayout.vue
 * @Description: idex 内置布局：顶栏、左侧工作副本栏、右侧正文与底部 Dock。
-->
<template>
  <component :is="blocks.header" />
  <component :is="blocks.overlays" />
  <component :is="blocks.dock" />
  <v-main class="fill-height">
    <div class="shell" data-idex-layout-area>
      <component :is="blocks.sidebar" />
      <component :is="blocks.content" />
    </div>
  </v-main>
</template>

<script setup>
defineOptions({ inheritAttrs: false })

defineProps({
  blocks: { type: Object, required: true },
})
</script>

<style scoped>
.shell {
  position: relative;
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
}
</style>
