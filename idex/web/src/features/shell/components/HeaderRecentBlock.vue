<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\HeaderRecentBlock.vue
 * @Description: 顶栏最近打开积木：按顶栏设置决定是否显示。
-->
<template>
  <RecentWorkspaces
    v-if="header.recent"
    :workspaces="workspaces.workspaces"
    :ids="workspaces.recent"
    :current="workspaces.currentId || ''"
    @select="workspaces.select"
    @drop="workspaces.dropRecent"
    @clear="workspaces.clearRecent"
  />
</template>

<script setup>
import { useHeaderSettings } from '../../settings/composables/useSettings'
import { useWorkspacesStore } from '../../../stores/workspaces'
import RecentWorkspaces from '../../workspaces/components/RecentWorkspaces.vue'

const header = useHeaderSettings()
const workspaces = useWorkspacesStore()
</script>
