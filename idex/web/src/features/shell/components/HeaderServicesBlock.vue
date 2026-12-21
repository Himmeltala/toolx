<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\HeaderServicesBlock.vue
 * @Description: 顶栏运行服务积木：按顶栏设置决定是否显示。
-->
<template>
  <StartingServices
    v-if="header.services"
    :workspaces="workspaces.workspaces"
    @open="workspaces.openService"
  />
</template>

<script setup>
import { useHeaderSettings } from '../../settings/composables/useSettings'
import { useWorkspacesStore } from '../../../stores/workspaces'
import StartingServices from '../../workspaces/components/StartingServices.vue'

const header = useHeaderSettings()
const workspaces = useWorkspacesStore()
</script>
