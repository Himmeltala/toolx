<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\DockPanelBlock.vue
 * @Description: 内嵌 Dock 积木：放进布局流里，自带终端组栏与设置入口。
-->
<template>
  <DockPanel
    :ws-id="workspaces.currentId || ''"
    :ws="workspaces.current"
    :bar-position="barPosition"
    :view-ids="viewIds"
    :auto-open="autoOpen"
    :panel-size="panelSize"
  >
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
  </DockPanel>
</template>

<script setup>
import DockPanel from '../../dock/components/DockPanel.vue'
import DockItem from '../../dock/components/DockItem.vue'
import TerminalGroups from '../../terminal/components/TerminalGroups.vue'
import { useShellStore } from '../../../stores/shell'
import { useWorkspacesStore } from '../../../stores/workspaces'

defineProps({
  barPosition: {
    type: String,
    default: 'top',
    validator: (value) => ['top', 'bottom', 'left', 'right'].includes(value),
  },
  viewIds: { type: Array, default: null },
  autoOpen: { type: Boolean, default: false },
  panelSize: { type: String, default: '' },
})

const shell = useShellStore()
const workspaces = useWorkspacesStore()
</script>
