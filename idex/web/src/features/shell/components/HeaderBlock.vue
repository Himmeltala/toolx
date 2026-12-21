<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\HeaderBlock.vue
 * @Description: 顶栏积木：把侧栏开关、品牌、最近工作区、插件项、运行服务、指标与深浅色开关拼成完整顶栏。
-->
<template>
  <v-app-bar density="comfortable" flat border="b" class="app-bar">
    <HeaderNavBlock />
    <HeaderBrandBlock />
    <v-spacer />
    <HeaderRecentBlock />
    <HeaderPluginItems />
    <HeaderServicesBlock />
    <HeaderMetrics />
    <HeaderThemeBlock />
  </v-app-bar>
</template>

<script setup>
import HeaderNavBlock from './HeaderNavBlock.vue'
import HeaderBrandBlock from './HeaderBrandBlock.vue'
import HeaderRecentBlock from './HeaderRecentBlock.vue'
import HeaderPluginItems from './HeaderPluginItems.vue'
import HeaderServicesBlock from './HeaderServicesBlock.vue'
import HeaderMetrics from './HeaderMetrics.vue'
import HeaderThemeBlock from './HeaderThemeBlock.vue'
</script>

<style scoped>
.app-bar {
  background: rgb(var(--v-theme-surface));
}
</style>
