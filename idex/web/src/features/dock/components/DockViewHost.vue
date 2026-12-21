<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\dock\components\DockViewHost.vue
 * @Description: Dock 视图宿主：挂载当前视图组件并按需传入插件上下文。
-->
<template>
  <component
    :is="view"
    :ws-id="wsId"
    :services="services"
    :settings="settings"
  />
</template>

<script setup>
defineProps({
  view: { type: [Object, Function], required: true },
  wsId: { type: String, default: '' },
  services: { type: Object, default: undefined },
  settings: { type: Object, default: undefined },
})
</script>
