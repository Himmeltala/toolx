<!--
 * @Author: Himmeltala
 * @Date: 2026-11-11 18:40:32
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-14 00:00:00
 * @FilePath: \idex\web\src\features\workspaces\components\WorkspaceList.vue
 * @Description: 
-->

/*
 * @Author: Himmeltala
 * @Date: 2026-11-26 09:26:41
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-11-26 09:26:41
 * @FilePath: \idex\web\src\features\workspaces\components\WorkspaceList.vue
 * @Description: 工作副本列表的封装：补版本库图标、移除与分组事件。
 */
<template>
  <WorkspaceList
    :workspaces="workspaces"
    :current="current"
    :busy="busy"
    :groups="groups"
    :dirs="loadDirs"
    :save-alias="saveAlias"
    :texts="texts"
    :scan="scan"
    storage-key="idex-ws-collapsed"
    @scan="$emit('scan', $event)"
    @remove-many="$emit('remove-many', $event)"
    @groups-change="$emit('groups-change', $event)"
  >
    <template #title-extra="{ ws }">
      <v-icon size="14" class="vcs" :title="capsOf(ws.vcs).workspaceLabel">
        {{ capsOf(ws.vcs).icon }}
      </v-icon>
    </template>
  </WorkspaceList>
</template>

<script setup>
import { WorkspaceList } from '@toolx/web-shared'
import { api } from '../../../utils/api'
import { capabilitiesOf } from '../../../utils/vcs'

const capsOf = capabilitiesOf

defineProps({
  workspaces: { type: Array, required: true },
  current: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  groups: { type: Array, default: () => [] },
  scan: { type: Boolean, default: false },
})

defineEmits(['groups-change', 'scan', 'remove-many'])

const loadDirs = (path) => api.dirs(path)
const saveAlias = (id, alias) => api.setAlias(id, alias)
const texts = {
  headTitle: '工作副本',
  empty: '还没有添加过工作副本',
  forgetTitle: '移出列表',
  addTitle: '添加工作副本',
  addLabel: '工作副本目录',
  addPlaceholder: '输入目录路径，如 ~/project 或 ~/.config/tool',
  scan: '扫描此目录',
  removeTitle: '移出列表',
  removeText: '只是不在这里显示，工作副本本身不动，也不会跑任何修改版本库或工作副本的命令。',
}
</script>

<style scoped>
.vcs {
  flex: 0 0 auto;
  opacity: 0.65;
}
</style>
