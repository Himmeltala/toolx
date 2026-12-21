<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\HeaderNavBlock.vue
 * @Description: 顶栏侧栏开关积木：布局里有侧栏时才显示。
-->
<template>
  <v-app-bar-nav-icon
    v-if="shell.hasSidebar"
    :title="shell.sideOpen ? '收起侧栏' : '展开侧栏'"
    @click="shell.sideOpen = !shell.sideOpen"
  />
</template>

<script setup>
import { useShellStore } from '../../../stores/shell'

const shell = useShellStore()
</script>
