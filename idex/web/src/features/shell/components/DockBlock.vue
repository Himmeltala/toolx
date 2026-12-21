<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\DockBlock.vue
 * @Description: Dock 积木：底部入口、终端组栏与设置入口。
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
    <template #actions>
      <DockItem icon="mdi-cog-outline" label="设置" @click="shell.settingsOpen = true" />
    </template>
  </DockShell>
</template>

<script setup>
import DockShell from '../../dock/components/DockShell.vue'
import DockItem from '../../dock/components/DockItem.vue'
import TerminalGroups from '../../terminal/components/TerminalGroups.vue'
import { useShellStore } from '../../../stores/shell'
import { useWorkspacesStore } from '../../../stores/workspaces'

defineProps({
  viewIds: { type: Array, default: null },
})

const shell = useShellStore()
const workspaces = useWorkspacesStore()
</script>
