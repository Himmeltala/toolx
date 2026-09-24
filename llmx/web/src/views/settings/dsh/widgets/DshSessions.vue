<!--
 * @Author: Himmeltala
 * @Date: 2026-12-03 14:20:50
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-13 02:16:41
 * @FilePath: \llmx\web\src\views\settings\dsh\widgets\DshSessions.vue
 * @Description: 
-->

<template>
  <SessionBrowser
    :sessions="sessions"
    :headers="headers"
    :decorate="decorate"
    no-data-text="还没有 DSH 会话"
    unit="个会话"
  >
    <template #item.id="{ item }">
      <span class="mono" :title="item.id">{{ item.id }}</span>
    </template>
  </SessionBrowser>
</template>

<script setup>
import { reactive } from 'vue'
import { formatBytes } from '@toolx/web-shared/format'
import { useSessionList } from '../../shared/composables/useSessionList'
import SessionBrowser from '../../shared/widgets/SessionBrowser.vue'

const sessions = reactive(useSessionList('/dsh'))

const headers = [
  { title: '会话', key: 'id', width: 'auto' },
  { title: '项目', key: 'project' },
  { title: '文件', key: 'files', width: 90 },
  { title: '大小', key: 'sizeText', width: 110 },
  { title: '更新时间', key: 'updated', width: 160 },
]

function decorate(row) {
  return { ...row, sizeText: formatBytes(row.size) }
}
</script>

<style scoped>
.mono {
  font-family: 'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 0.78rem;
}
</style>
