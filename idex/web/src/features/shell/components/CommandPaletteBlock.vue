<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\CommandPaletteBlock.vue
 * @Description: 命令面板积木。
-->
<template>
  <CommandPalette v-model="shell.commandOpen" :ws-id="workspaces.currentId || ''" />
</template>

<script setup>
import { useShellStore } from '../../../stores/shell'
import { useWorkspacesStore } from '../../../stores/workspaces'
import CommandPalette from '../../extensions/components/CommandPalette.vue'

const shell = useShellStore()
const workspaces = useWorkspacesStore()
</script>
