<!--
 * @Author: Himmeltala
 * @Date: 2026-12-20 00:00:00
 * @LastEditors: Himmeltala
 * @LastEditTime: 2026-12-23 23:40:00
 * @FilePath: \lib\exts\idex\workspace-watch-ext\src\HeaderStatus.vue
 * @Description: 顶栏待提交工作副本图标与列表。
-->
<template>
  <v-menu location="bottom end" :close-on-content-click="false">
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        icon
        variant="text"
        class="activator"
        :title="title"
      >
        <v-badge v-if="hasProblems" :content="badgeCount" :color="badgeColor">
          <v-icon>mdi-source-branch-sync</v-icon>
        </v-badge>
        <v-icon v-else>mdi-source-branch-sync</v-icon>
      </v-btn>
    </template>
    <v-list density="compact" class="menu" max-height="460">
      <EmptyState
        v-if="!state.items.length"
        icon="mdi-source-branch"
        :icon-size="32"
        hint="没有待提交改动。"
      />
      <v-list-item
        v-for="item in state.items"
        :key="item.id"
        class="row"
        @click="open(item)"
      >
        <v-list-item-title class="title-line">
          <span class="name">{{ item.alias || item.name || item.root }}</span>
          <v-chip v-if="item.branch" size="x-small" variant="tonal" class="branch">
            {{ item.branch }}
          </v-chip>
        </v-list-item-title>
        <v-list-item-subtitle class="path" :title="item.root">{{ item.root }}</v-list-item-subtitle>
        <div class="counts">
          <span v-if="item.uncommitted" class="count">未提交 {{ item.uncommitted }} 个文件</span>
          <span v-if="item.unpushed" class="count warn">待推送 {{ item.unpushed }} 个提交</span>
          <span v-if="item.truncated" class="count muted">未跟踪文件过多，已截断</span>
        </div>
        <div v-if="detailOf(item)" class="detail">{{ detailOf(item) }}</div>
        <template #prepend>
          <v-icon size="18" :title="item.vcs === 'git' ? 'Git' : 'SVN'">
            {{ item.vcs === 'git' ? 'mdi-git' : 'mdi-source-repository' }}
          </v-icon>
        </template>
      </v-list-item>
      <template v-if="state.lastError || state.errors.length">
        <v-divider />
        <v-list-item class="warning-row" :title="errorTitle">
          <template #prepend>
            <v-icon size="18" color="warning">mdi-alert-outline</v-icon>
          </template>
          <v-list-item-title class="warning-text">{{ errorText }}</v-list-item-title>
        </v-list-item>
      </template>
      <v-divider />
      <div class="actions">
        <v-btn size="small" variant="text" :loading="state.checking" @click="refresh">
          刷新
        </v-btn>
        <v-btn
          v-if="missingIds.length"
          size="small"
          variant="text"
          color="warning"
          :loading="cleaning"
          :disabled="state.checking"
          @click="cleanMissing"
        >
          清理
        </v-btn>
      </div>
    </v-list>
  </v-menu>
</template>

<script setup>
import { computed, ref } from 'vue'
import { EmptyState } from '@toolx/web-shared/layouts'
import { refreshNow } from './index.js'
import { watchState as state } from './watchStore.js'

const props = defineProps({
  services: { type: Object, default: () => ({}) },
  settings: { type: Object, default: () => ({}) },
})

const CATEGORY_LABELS = [
  ['modified', '修改'],
  ['added', '新增'],
  ['deleted', '删除'],
  ['renamed', '重命名'],
  ['unversioned', '未跟踪'],
  ['conflicted', '冲突'],
]

function clockOf(timestamp) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const cleaning = ref(false)
const hasProblems = computed(() => state.items.length > 0 || state.errors.length > 0 || !!state.lastError)
const badgeCount = computed(() => state.items.length || state.errors.length || 1)
const badgeColor = computed(() => (state.items.length ? 'warning' : 'error'))
const missingIds = computed(() =>
  state.errors
    .filter((item) => item && item.missing && item.id)
    .map((item) => item.id),
)

const title = computed(() => {
  const parts = []
  if (state.items.length) parts.push(`${state.items.length} 个工作副本有待提交改动`)
  else if (state.errors.length) parts.push(`${state.errors.length} 个工作副本检查失败`)
  else if (state.lastError) parts.push('工作副本检查失败')
  if (state.checkedAt) parts.push(`上次检查 ${clockOf(state.checkedAt)}`)
  if (state.nextAt) parts.push(`下次检查 ${clockOf(state.nextAt)}`)
  return parts.join('，')
})

const errorText = computed(() => {
  if (state.lastError) return `检查失败：${state.lastError}`
  return `${state.errors.length} 个工作副本检查失败`
})

const errorTitle = computed(() => {
  if (state.lastError) return state.lastError
  return state.errors
    .map((item) => `${item.name || item.id || item.root}：${item.error || '检查失败'}`)
    .join('\n')
})

function detailOf(item) {
  const counts = item.counts || {}
  const parts = []
  for (const [key, label] of CATEGORY_LABELS) {
    const value = Number(counts[key]) || 0
    if (value > 0) parts.push(`${label} ${value}`)
  }
  return parts.join(' ')
}

function open(item) {
  props.services?.workspace?.select?.(item.id)
}

async function refresh() {
  await refreshNow()
}

async function cleanMissing() {
  const removeMany = props.services?.workspace?.removeMany
  if (!missingIds.value.length || typeof removeMany !== 'function') return
  cleaning.value = true
  try {
    await removeMany(missingIds.value)
    await refreshNow()
  } finally {
    cleaning.value = false
  }
}
</script>

<style scoped>
.activator {
  margin-left: 4px;
}
.menu {
  min-width: 380px;
  max-width: 560px;
}
.row {
  cursor: pointer;
}
.title-line {
  display: flex;
  align-items: center;
  gap: 6px;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.branch {
  flex: 0 0 auto;
  height: 18px;
}
.path {
  margin-top: 2px;
  font-size: 0.72rem;
  line-height: 1.35;
  opacity: 0.6;
  word-break: break-all;
  white-space: normal;
}
.counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
  font-size: 0.72rem;
}
.count {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-warning));
}
.count.warn {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
}
.count.muted {
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgb(var(--v-theme-on-surface-variant));
}
.detail {
  margin-top: 3px;
  font-size: 0.68rem;
  color: rgb(var(--v-theme-on-surface-variant));
}
.warning-row {
  cursor: default;
}
.warning-text {
  font-size: 0.74rem;
  color: rgb(var(--v-theme-warning));
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  padding: 4px 8px;
}
.menu :deep(.v-list-item__content) {
  padding-right: 8px;
}
</style>
