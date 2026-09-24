<!--
 * @Author: Himmeltala
 * @Date: 2026-11-11 18:40:32
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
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
    storage-key="idex-ws-collapsed"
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
})

defineEmits(['groups-change'])

const loadDirs = (path) => api.dirs(path)
const saveAlias = (id, alias) => api.setAlias(id, alias)
const texts = {
  headTitle: '工作副本',
  empty: '还没有添加过工作副本',
  forgetTitle: '移出列表',
  addTitle: '添加工作副本',
  addTip: '选 SVN 工作副本、Git 仓库或普通目录；普通目录只能浏览和编辑文件。',
  addLabel: '工作副本目录',
  addPlaceholder: '输入目录路径，如 ~/project 或 ~/.config/tool',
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
