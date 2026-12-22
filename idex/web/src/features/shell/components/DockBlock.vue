<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-22 23:03:48
 * @FilePath: \idex\web\src\features\shell\components\DockBlock.vue
 * @Description: Dock 积木：Dock 面板与终端组栏。
-->
<template>
  <DockShell :ws-id="workspaces.currentId || ''" :ws="workspaces.current" :view-ids="viewIds">
    <template #panel-bar="{ view }">
      <TerminalGroups
        v-if="view?.id === 'terminal'"
        :workspaces="workspaces.workspaces"
        :current="workspaces.currentId || ''"
      />
    </template>
  </DockShell>
</template>

<script setup>
import DockShell from '../../dock/components/DockShell.vue'
import TerminalGroups from '../../terminal/components/TerminalGroups.vue'
import { useWorkspacesStore } from '../../../stores/workspaces'

defineProps({
  viewIds: { type: Array, default: null },
})

const workspaces = useWorkspacesStore()
</script>
