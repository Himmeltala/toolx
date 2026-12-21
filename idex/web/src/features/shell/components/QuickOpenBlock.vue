<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\QuickOpenBlock.vue
 * @Description: 快速打开积木。
-->
<template>
  <QuickOpen v-model="shell.quickOpen" :ws-id="workspaces.currentId || ''" />
</template>

<script setup>
import { useShellStore } from '../../../stores/shell'
import { useWorkspacesStore } from '../../../stores/workspaces'
import QuickOpen from '../../browse/components/QuickOpen.vue'

const shell = useShellStore()
const workspaces = useWorkspacesStore()
</script>
