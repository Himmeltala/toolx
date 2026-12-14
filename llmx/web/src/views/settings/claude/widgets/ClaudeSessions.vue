<!--
 * @Author: Himmeltala
 * @Date: 2026-11-16 11:32:33
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-14 00:00:00
 * @FilePath: \llmx\web\src\views\settings\claude\widgets\ClaudeSessions.vue
 * @Description: 
-->

<template>
  <div class="wrap">
    <SessionBrowser
      :sessions="sessions"
      :headers="headers"
      :decorate="decorate"
      :extra-filter="byProject"
      no-data-text="还没有 Claude Code 会话"
      unit="个文件"
    >
      <template #filters>
        <v-select
          v-model="project"
          :items="projectOptions"
          label="项目"
          density="compact"
          variant="outlined"
          hide-details
          class="pick"
        />
      </template>
      <template #item.id="{ item }">
        <span class="mono" :title="item.id">{{ item.id }}</span>
      </template>
      <template #item.actions="{ item }">
        <v-btn size="small" variant="text" @click="detailId = item.id">详情</v-btn>
      </template>
    </SessionBrowser>

    <SessionDetailDialog
      v-model="detailOpen"
      :id="detailId"
      :load="sessions.detail"
      :load-messages="sessions.messages"
      :load-message="sessions.readMessage"
      :save-message="sessions.saveMessage"
      :remove-matches="sessions.removeMatches"
      :export-session="sessions.exportSession"
    />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { formatBytes, formatCompact, formatMoney } from '@toolx/web-shared/format'
import { useClaudeSessions } from '../composables/useClaudeSessions'
import SessionBrowser from '../../shared/widgets/SessionBrowser.vue'
import SessionDetailDialog from '../modals/ClaudeSessionDetailDialog.vue'

const sessions = useClaudeSessions()
const project = ref('')
const detailId = ref('')

const detailOpen = computed({
  get: () => !!detailId.value,
  set: (value) => {
    if (!value) detailId.value = ''
  },
})

const headers = [
  { title: '会话', key: 'id', width: 'auto' },
  { title: '项目', key: 'project' },
  { title: '开始', key: 'started', width: 160 },
  { title: '最后活动', key: 'ended', width: 160 },
  { title: '请求', key: 'requests', width: 110 },
  { title: 'token', key: 'tokensText', width: 100 },
  { title: '费用', key: 'costText', width: 100 },
  { title: '大小', key: 'sizeText', width: 120 },
  { title: '', key: 'actions', sortable: false, width: 80 },
]

const projects = computed(() =>
  [...new Set(sessions.items.map((item) => item.project).filter(Boolean))].sort(),
)

// 空字符串表示不筛选；给它一个可见的选项，别让下拉框显示空白。
const projectOptions = computed(() => [
  { title: '全部项目', value: '' },
  ...projects.value.map((name) => ({ title: name, value: name })),
])

function byProject(row) {
  return project.value ? row.project === project.value : true
}

function decorate(row) {
  return {
    ...row,
    tokensText: row.total_tokens ? formatCompact(row.total_tokens) : '-',
    costText: row.cost == null ? '-' : `¥${formatMoney(row.cost)}`,
    sizeText: formatBytes(row.size),
  }
}
</script>

<style scoped>
.wrap {
  height: 100%;
  min-height: 0;
}

.pick {
  flex: 0 0 12rem;
}

.mono {
  font-family: 'JetBrains Mono', Roboto, 'Noto Sans SC', 'Source Han Sans SC',
    'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 0.78rem;
}
</style>
