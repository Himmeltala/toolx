<!--
 * @Author: Himmeltala
 * @Date: 2026-12-22 20:56:49
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 20:56:49
 * @FilePath: \idex\web\src\features\shell\components\WorkspaceSwitcherBlock.vue
 * @Description: 工作副本快速切换浮层积木。
-->
<template>
  <WorkspaceSwitcher
    v-model="shell.workspaceSwitcher"
    :workspaces="workspaces.workspaces"
    :ids="workspaces.recent"
    :current="workspaces.currentId || ''"
    :switch-seq="shell.workspaceSwitchSeq"
    @select="workspaces.select"
    @drop="workspaces.dropRecent"
    @clear="workspaces.clearRecent"
  />
</template>

<script setup>
import { useShellStore } from '../../../stores/shell'
import { useWorkspacesStore } from '../../../stores/workspaces'
import WorkspaceSwitcher from '../../workspaces/components/WorkspaceSwitcher.vue'

const shell = useShellStore()
const workspaces = useWorkspacesStore()
</script>
