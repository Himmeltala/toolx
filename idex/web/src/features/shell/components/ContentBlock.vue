<!--
 * @Author: Himmeltala
 * @Date: 2026-12-21 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-21 00:00:00
 * @FilePath: \idex\web\src\features\shell\components\ContentBlock.vue
 * @Description: 正文积木：显示当前工作副本的页签面板，没有工作副本时显示空状态。
-->
<template>
  <main class="content">
    <div v-if="workspaces.current" class="panelwrap">
      <WorkspacePanel
        :key="workspaces.current.id"
        :ws="workspaces.current"
        :focus="workspaces.focus"
      />
    </div>
    <EmptyState
      v-else
      :icon="props.emptyIcon"
      :title="props.emptyTitle"
      :hint="props.emptyHint"
    />
  </main>
</template>

<script setup>
import { EmptyState } from '@toolx/web-shared/layouts'
import { useWorkspacesStore } from '../../../stores/workspaces'
import WorkspacePanel from '../../workspaces/components/WorkspacePanel.vue'

const props = defineProps({
  emptyIcon: { type: String, default: 'mdi-source-branch' },
  emptyTitle: { type: String, default: '先加一个工作副本' },
  emptyHint: {
    type: String,
    default:
      '选一个 SVN 工作副本、Git 仓库或普通目录，加了之后这里列出它的未提交变更、最近的提交日志，也能拉取、推送、切换分支、更新、提交，以及在资源管理器里看代码；普通目录只有资源管理器；右键列表空白处即可添加。',
  },
})

const workspaces = useWorkspacesStore()
</script>

<style scoped>
.content {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.panelwrap {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
